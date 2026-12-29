import 'server-only';

/**
 * STORE dos cofres de sincronização — 4 camadas (remoto → arquivo → memória).
 *
 * O servidor NUNCA vê a senha: guarda apenas {vaultId → envelope cifrado}.
 * Limite: 5 MB por blob, 2.000 cofres no total (inclusive no modo
 * remoto — auditoria A6). vaultId é a chave (DR-XXXX-…) e também a
 * credencial de capacidade do envelope; ver o modelo e o risco
 * residual em src/lib/sync/validation.ts.
 *
 * Teto no modo remoto: um índice best-effort (`dr:sync:vault-index`,
 * lista de vaultIds) é mantido ao lado dos cofres. Sem varrer o
 * Blob/KV inteiro a cada PUT, é a única contagem viável — com limites
 * honestos: (1) cofres criados antes do índice só entram nele quando
 * atualizam (backfill oportunista); (2) criações simultâneas podem
 * perder uma entrada na corrida leitura→escrita do índice; (3) se o
 * índice estiver ilegível/corrompido, o PUT é ACEITO (não trancar o
 * usuário) e o índice não é sobrescrito. Ou seja: o teto contém
 * abuso de armazenamento, não é contabilidade exata. Cofre EXISTENTE
 * sempre pode atualizar — o teto só barra cofre NOVO.
 */

import { mkdir, readFile, writeFile } from 'fs/promises';
import path from 'path';
import { remoteGet, remoteSet, remoteMode } from './remote-store';
import {
  isValidVaultId,
  normalizeVaultId,
  validateSyncEnvelope,
} from './sync/validation';

const DATA_DIR = path.join(process.cwd(), 'data');
const FILE = path.join(DATA_DIR, 'sync-vaults.json');
const KV_KEY_PREFIX = 'dr:sync:vault:';
const INDEX_KEY = 'dr:sync:vault-index';
const MAX_VAULTS = 2000;
/** Backup versionado PRO: versões anteriores guardadas por cofre */
const MAX_VERSIONS = 5;
const VERSIONS_KEY_SUFFIX = ':versions';

export interface SyncVault {
  vaultId: string;
  iv: string;
  blob: string;
  updatedAt: string;
}

let memoryMap = new Map<string, SyncVault>();
let memoryVersions = new Map<string, SyncVault[]>();
let memoryOnly = false;

/**
 * Guarda a versão anterior do cofre antes de sobrescrever (backup
 * versionado do PRO). Best-effort: falha aqui nunca bloqueia o PUT —
 * o sync manual gratuito continua igual. Versões idênticas ou muito
 * próximas (<10 min da última guardada) não geram cópia nova.
 */
async function snapshotVersion(previous: SyncVault | null, nextBlob: string): Promise<void> {
  if (!previous || previous.blob === nextBlob) return;
  try {
    if (remoteMode() !== 'nenhum') {
      const key = KV_KEY_PREFIX + previous.vaultId + VERSIONS_KEY_SUFFIX;
      const raw = await remoteGet(key);
      let versions: SyncVault[] = [];
      if (raw) {
        const parsed = JSON.parse(raw) as unknown;
        if (Array.isArray(parsed)) {
          versions = parsed.filter(
            (v): v is SyncVault =>
              typeof (v as SyncVault)?.blob === 'string'
              && typeof (v as SyncVault)?.updatedAt === 'string',
          );
        }
      }
      const last = versions[versions.length - 1];
      if (last && Date.parse(previous.updatedAt) - Date.parse(last.updatedAt) < 10 * 60 * 1000) return;
      versions.push(previous);
      await remoteSet(key, JSON.stringify(versions.slice(-MAX_VERSIONS)));
      return;
    }
    const versions = memoryVersions.get(previous.vaultId) ?? [];
    const last = versions[versions.length - 1];
    if (last && Date.parse(previous.updatedAt) - Date.parse(last.updatedAt) < 10 * 60 * 1000) return;
    versions.push(previous);
    memoryVersions.set(previous.vaultId, versions.slice(-MAX_VERSIONS));
  } catch {
    /* best-effort */
  }
}

/** Metadados das versões guardadas (sem blob) — recurso PRO */
export async function listVaultVersions(
  vaultId: string,
): Promise<Array<{ updatedAt: string }>> {
  const versions = await loadVaultVersions(vaultId);
  return versions.map((v) => ({ updatedAt: v.updatedAt }));
}

/** Envelope de uma versão anterior específica — recurso PRO */
export async function getVaultVersion(
  vaultId: string,
  updatedAt: string,
): Promise<SyncVault | null> {
  const versions = await loadVaultVersions(vaultId);
  return versions.find((v) => v.updatedAt === updatedAt) ?? null;
}

async function loadVaultVersions(vaultId: string): Promise<SyncVault[]> {
  const id = normalizeVaultId(vaultId);
  if (!isValidVaultId(id)) return [];
  if (remoteMode() !== 'nenhum') {
    const raw = await remoteGet(KV_KEY_PREFIX + id + VERSIONS_KEY_SUFFIX);
    if (!raw) return [];
    try {
      const parsed = JSON.parse(raw) as unknown;
      if (!Array.isArray(parsed)) return [];
      return parsed.filter(
        (v): v is SyncVault =>
          typeof (v as SyncVault)?.blob === 'string'
          && typeof (v as SyncVault)?.iv === 'string'
          && typeof (v as SyncVault)?.updatedAt === 'string',
      );
    } catch {
      return [];
    }
  }
  return memoryVersions.get(id) ?? [];
}

export function syncPersistenceMode(): 'kv' | 'blob' | 'arquivo' | 'memoria' {
  const remote = remoteMode();
  // memoryOnly = última escrita remota E de arquivo falharam → dizer a verdade
  if (remote !== 'nenhum' && !memoryOnly) return remote;
  return memoryOnly ? 'memoria' : 'arquivo';
}

async function loadMap(): Promise<Map<string, SyncVault>> {
  if (remoteMode() !== 'nenhum') {
    // No modo remoto (KV/Blob) cada cofre é uma chave própria — o mapa em
    // disco é fallback apenas quando não há backend. Para listagem evitamos
    // SCAN/listagem (não exposto aqui).
    return memoryMap;
  }
  try {
    const raw = await readFile(FILE, 'utf8');
    const parsed = JSON.parse(raw) as Record<string, SyncVault>;
    const map = new Map<string, SyncVault>();
    for (const [k, v] of Object.entries(parsed)) {
      if (isValidVaultId(k) && typeof v?.blob === 'string') map.set(k, v);
    }
    memoryMap = map;
    return map;
  } catch {
    return memoryMap;
  }
}

export async function getVault(vaultId: string): Promise<SyncVault | null> {
  const id = normalizeVaultId(vaultId);
  if (!isValidVaultId(id)) return null;
  if (remoteMode() !== 'nenhum') {
    const raw = await remoteGet(KV_KEY_PREFIX + id);
    if (raw) {
      try {
        const v = JSON.parse(raw) as SyncVault;
        if (typeof v.blob === 'string' && typeof v.iv === 'string') return v;
      } catch {
        /* cai para memória */
      }
    }
    return memoryMap.get(id) ?? null;
  }
  const map = await loadMap();
  return map.get(id) ?? null;
}

/**
 * Índice remoto de cofres: lista de ids, `null` quando ainda não
 * existe, ou 'ilegivel' quando existe mas não parseia (nesse caso não
 * sobrescrevemos — ver cabeçalho).
 */
async function loadRemoteIndex(): Promise<string[] | null | 'ilegivel'> {
  const raw = await remoteGet(INDEX_KEY);
  if (raw === null) return null;
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return 'ilegivel';
    return parsed.filter(
      (id): id is string => typeof id === 'string' && isValidVaultId(id),
    );
  } catch {
    return 'ilegivel';
  }
}

export type PutVaultResult = 'ok' | 'invalid' | 'full';

export async function putVault(
  vaultId: string,
  iv: string,
  blob: string,
): Promise<PutVaultResult> {
  const validated = validateSyncEnvelope({ vaultId, iv, blob });
  if (!validated.ok) return 'invalid';
  const id = validated.value.vaultId;
  const vault: SyncVault = {
    vaultId: id,
    iv: validated.value.iv,
    blob: validated.value.blob,
    updatedAt: new Date().toISOString(),
  };

  if (remoteMode() !== 'nenhum') {
    const existing = await getVault(id);
    const index = await loadRemoteIndex();
    const known = index !== null && index !== 'ilegivel' ? index : null;
    if (!existing && known && known.length >= MAX_VAULTS && !known.includes(id)) {
      return 'full';
    }
    await snapshotVersion(existing, vault.blob);
    const ok = await remoteSet(KV_KEY_PREFIX + id, JSON.stringify(vault));
    if (ok) {
      memoryMap.set(id, vault);
      // Mantém o índice (criação nova ou backfill de cofre antigo).
      // Falha aqui não desfaz o PUT: teto é best-effort, usuário não
      // fica trancado por causa do contador.
      if (index === null) {
        await remoteSet(INDEX_KEY, JSON.stringify([id]));
      } else if (known && !known.includes(id)) {
        await remoteSet(INDEX_KEY, JSON.stringify([...known, id]));
      }
      return 'ok';
    }
    // Escrita remota falhou → degrada para arquivo/memória abaixo,
    // com o mesmo teto aplicado ao mapa local.
  }

  const map = await loadMap();
  if (!map.has(id) && map.size >= MAX_VAULTS) return 'full';
  await snapshotVersion(map.get(id) ?? null, vault.blob);
  map.set(id, vault);
  memoryMap = map;
  try {
    const obj: Record<string, SyncVault> = {};
    for (const [k, v] of map) obj[k] = v;
    await mkdir(DATA_DIR, { recursive: true });
    await writeFile(FILE, JSON.stringify(obj), 'utf8');
    return 'ok';
  } catch {
    memoryOnly = true;
    return 'ok'; // dados em memória desta instância
  }
}
