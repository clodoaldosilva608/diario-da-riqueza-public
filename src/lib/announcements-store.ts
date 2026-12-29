import 'server-only';

/**
 * Portal de Notícias — PERSISTÊNCIA (SERVER-ONLY). ⚠️ Nunca importar em client.
 *
 * Mesmas camadas dos outros stores (push/sync), com degradação honesta:
 *
 * 1. Remoto (KV Upstash OU Vercel Blob, via src/lib/remote-store.ts) →
 *    persistência REAL na Vercel. A lista vive na chave
 *    `dr:announcements:list`; a mídia binária vive no Blob em
 *    `dr/announcements/media/<chave>` (binário não vai para o KV).
 * 2. Arquivo data/announcements.json + data/media/<chave> (preview /
 *    self-host com disco gravável).
 * 3. Memória da instância (última linha): funciona enquanto a lambda
 *    viver e persistenceMode() === 'memoria' avisa o painel — nunca
 *    fingimos persistência que não existe.
 *
 * O arquivo semeado no repo (data/announcements.json, hoje `[]`) é só o
 * estado INICIAL: ele é lido quando ainda não há nada no remoto nem em
 * memória, e NUNCA sobrescreve um estado já conhecido desta instância.
 * (Era o bug A3 da auditoria: a listagem relia o seed `[]` a cada
 * chamada e apagava o aviso recém-criado em produção.)
 *
 * Limite conhecido da mídia: sem Vercel Blob e sem disco gravável
 * (ex.: só KV configurado, ou nenhum storage na Vercel), imagem/anexo
 * ficam só na memória da instância e somem no restart/redeploy —
 * persistenceMode() sinaliza 'memoria' nesse caso. A lista, com KV,
 * persiste mesmo assim.
 *
 * Formato do JSON: um array de Announcement (src/lib/announcements.ts).
 * Binários NUNCA inline na lista: saveMedia() grava o arquivo e
 * devolve a chave.
 */

import { randomUUID } from 'crypto';
import { mkdir, readFile, rm, writeFile } from 'fs/promises';
import path from 'path';
import type { Announcement, AnnouncementMedia } from './announcements';
import { ANNOUNCEMENT_LIMITS } from './announcements';
import {
  blobDelete,
  blobGetBinary,
  blobPutBinary,
  isBlobConfigured,
  remoteGet,
  remoteMode,
  remoteSet,
  type RemoteMode,
} from './remote-store';

const DATA_DIR = path.join(process.cwd(), 'data');
const DB_FILE = path.join(DATA_DIR, 'announcements.json');
const MEDIA_DIR = path.join(DATA_DIR, 'media');
const KV_KEY = 'dr:announcements:list';
const MEDIA_BLOB_PREFIX = 'dr/announcements/media/';

/* ============================== CACHE / FALLBACK ============================== */

/** Último estado conhecido da lista nesta instância. */
let memoryList: Announcement[] = [];
/**
 * True quando memoryList já reflete um estado real (carregado do
 * remoto/arquivo ou salvo pelo painel). Com isso, o seed do repo
 * nunca mais sobrescreve a memória.
 */
let stateLoaded = false;
/** Onde a última gravação da lista foi parar (null = ainda não gravou). */
let lastSaveMode: RemoteMode | 'arquivo' | 'memoria' | null = null;
/** True quando alguma mídia caiu só na memória (risco continua até restart). */
let mediaDegradedToMemory = false;
/** Binários recebidos quando não há Blob nem disco gravável. */
const memoryMedia = new Map<string, { buf: Buffer; ext: string }>();

export type AnnouncementsPersistenceMode = RemoteMode | 'arquivo' | 'memoria';

/** Onde os avisos estão sendo gravados agora (diagnóstico p/ painel). */
export function persistenceMode(): AnnouncementsPersistenceMode {
  if (mediaDegradedToMemory || lastSaveMode === 'memoria') return 'memoria';
  if (lastSaveMode) return lastSaveMode;
  const remote = remoteMode();
  if (remote !== 'nenhum') return remote;
  // Sem storage remoto na Vercel o disco é somente leitura: o destino
  // real será a memória, e o painel deve saber disso desde o início.
  if (process.env.VERCEL) return 'memoria';
  return 'arquivo';
}

/* ============================== LISTA ============================== */

/** Converte um valor desconhecido em Announcement válido (ou descarta). */
function coerce(raw: unknown): Announcement | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const str = (v: unknown, max: number): string =>
    typeof v === 'string' ? v.slice(0, max) : '';
  const media = (v: unknown): AnnouncementMedia | undefined => {
    if (!v || typeof v !== 'object') return undefined;
    const m = v as Record<string, unknown>;
    if (typeof m.key !== 'string' || !m.key) return undefined;
    return {
      key: m.key.slice(0, 120),
      name: typeof m.name === 'string' ? m.name.slice(0, 120) : 'arquivo',
      size: typeof m.size === 'number' && m.size >= 0 ? m.size : 0,
    };
  };
  const title = str(r.title, ANNOUNCEMENT_LIMITS.title);
  const message = str(r.message, ANNOUNCEMENT_LIMITS.message);
  if (!title && !message) return null;
  return {
    id: typeof r.id === 'string' && r.id ? r.id.slice(0, 64) : randomUUID(),
    title,
    message,
    linkUrl: str(r.linkUrl, 500) || undefined,
    linkLabel: str(r.linkLabel, ANNOUNCEMENT_LIMITS.linkLabel) || undefined,
    image: media(r.image),
    file: media(r.file),
    active: r.active === true,
    createdAt: str(r.createdAt, 40) || new Date().toISOString(),
    updatedAt: str(r.updatedAt, 40) || new Date().toISOString(),
  };
}

function coerceList(raw: unknown): Announcement[] | null {
  if (!Array.isArray(raw)) return null;
  return raw
    .map(coerce)
    .filter((a): a is Announcement => a !== null)
    .slice(0, ANNOUNCEMENT_LIMITS.maxItems);
}

/** Lê o seed/arquivo local; null quando ausente ou corrompido. */
async function readFileList(): Promise<Announcement[] | null> {
  try {
    const raw = await readFile(DB_FILE, 'utf8');
    return coerceList(JSON.parse(raw) as unknown);
  } catch {
    return null;
  }
}

/**
 * Lista todos os avisos (ativos + rascunhos), mais recentes primeiro.
 * Nunca lança. Ordem: remoto → memória já conhecida → seed do arquivo.
 * O seed só entra quando não há estado nenhum; ele nunca apaga aviso
 * criado nesta instância nem o que está no remoto.
 */
export async function listAnnouncements(): Promise<Announcement[]> {
  if (remoteMode() !== 'nenhum') {
    const raw = await remoteGet(KV_KEY);
    if (raw) {
      try {
        const list = coerceList(JSON.parse(raw) as unknown);
        if (list) {
          memoryList = list;
          stateLoaded = true;
          return memoryList;
        }
      } catch {
        /* JSON corrompido no remoto → memória/seed abaixo */
      }
    }
    // Remoto vazio (ou ilegível): estado já conhecido vence o seed.
    if (stateLoaded) return memoryList;
    const seed = await readFileList();
    memoryList = seed ?? [];
    stateLoaded = true;
    return memoryList;
  }

  // Sem remoto: se a última gravação caiu na memória, ela é a verdade
  // desta instância — reler o arquivo (seed `[]` na Vercel) apagaria
  // o aviso recém-criado (bug A3).
  if (lastSaveMode === 'memoria' && stateLoaded) return memoryList;

  const fromFile = await readFileList();
  if (fromFile) {
    memoryList = fromFile;
    stateLoaded = true;
    return memoryList;
  }
  return memoryList;
}

/** Persiste a lista inteira (read-modify-write por ação do painel). */
export async function saveAnnouncements(list: Announcement[]): Promise<void> {
  const trimmed = list.slice(0, ANNOUNCEMENT_LIMITS.maxItems);
  memoryList = trimmed;
  stateLoaded = true;
  const json = JSON.stringify(trimmed, null, 2);

  if (remoteMode() !== 'nenhum') {
    const ok = await remoteSet(KV_KEY, json);
    if (ok) {
      lastSaveMode = remoteMode();
      return;
    }
    // Remoto falhou: tenta o arquivo antes de desistir para a memória.
  }
  try {
    await mkdir(DATA_DIR, { recursive: true });
    await writeFile(DB_FILE, json, 'utf8');
    lastSaveMode = 'arquivo';
  } catch {
    // Vercel (EROFS) ou qualquer falha de disco: segue em memória,
    // e a listagem passa a respeitar a memória (não o seed).
    lastSaveMode = 'memoria';
  }
}

/* ============================== MÍDIA ============================== */

const EXT_RE = /^[a-z0-9]{1,8}$/;

/** Nome seguro para o arquivo: UUID + extensão validada. */
function mediaFileName(ext: string): string {
  const safe = EXT_RE.test(ext) ? ext : 'bin';
  return `${randomUUID()}.${safe}`;
}

/** Chave → caminho (a chave já é o nome do arquivo; valida antes). */
function mediaPath(key: string): string | null {
  if (!/^[a-f0-9-]{36}\.[a-z0-9]{1,8}$/i.test(key)) return null;
  return path.join(MEDIA_DIR, path.basename(key));
}

/**
 * Grava um binário de mídia e devolve a chave pública dele.
 * Ordem: Vercel Blob (persistente) → arquivo local → memória da
 * instância (degradação sinalizada em persistenceMode()).
 */
export async function saveMedia(
  buf: Buffer,
  ext: string,
): Promise<string> {
  const fileName = mediaFileName(ext);
  if (isBlobConfigured()) {
    const ok = await blobPutBinary(MEDIA_BLOB_PREFIX + fileName, buf);
    if (ok) return fileName;
  }
  try {
    await mkdir(MEDIA_DIR, { recursive: true });
    await writeFile(path.join(MEDIA_DIR, fileName), buf);
    return fileName;
  } catch {
    mediaDegradedToMemory = true;
    memoryMedia.set(fileName, { buf, ext: EXT_RE.test(ext) ? ext : 'bin' });
    return fileName;
  }
}

/** Remove um binário (memória + Blob + arquivo). Erros ignorados. */
export async function deleteMedia(key: string): Promise<void> {
  memoryMedia.delete(key);
  const p = mediaPath(key);
  if (!p) return;
  await blobDelete(MEDIA_BLOB_PREFIX + path.basename(key));
  try {
    await rm(p, { force: true });
  } catch {
    /* arquivo já ausente / disco somente leitura: ok */
  }
}

/**
 * Lê um binário por chave. Ordem: memória → Blob → arquivo local.
 * Devolve null quando a chave é inválida ou o binário sumiu.
 */
export async function getMedia(
  key: string,
): Promise<{ buf: Buffer; ext: string } | null> {
  const p = mediaPath(key);
  if (!p) return null;
  const ext = key.split('.').pop() ?? 'bin';
  const mem = memoryMedia.get(key);
  if (mem) return mem;
  const fromBlob = await blobGetBinary(MEDIA_BLOB_PREFIX + path.basename(key));
  if (fromBlob) return { buf: fromBlob, ext };
  try {
    const buf = await readFile(p);
    return { buf, ext };
  } catch {
    return null;
  }
}
