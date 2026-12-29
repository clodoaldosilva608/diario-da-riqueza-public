import 'server-only';

/**
 * STORE de inscrições push — 4 camadas com degradação honesta:
 * 1. remoto (KV Upstash OU Vercel Blob — ver src/lib/remote-store.ts) →
 *    persistência REAL na Vercel (recomendado para produção);
 * 2. arquivo data/push-subscriptions.json (preview/self-host);
 * 3. memória da instância (última linha, com aviso no painel).
 *
 * Cada inscrição: { endpoint, keys:{p256dh,auth}, createdAt }. Endpoint é a
 * chave natural (único por navegador). Limite duro de 5.000 inscrições:
 * ao atingir, inscrições NOVAS são recusadas (auditoria A7 — antes um
 * flood expulsava inscritos reais via slice); quem já está inscrito
 * sempre pode atualizar a própria inscrição.
 */

import { mkdir, readFile, writeFile } from 'fs/promises';
import path from 'path';
import { timingSafeEqual } from 'crypto';
import { remoteGet, remoteSet, remoteMode } from './remote-store';
import {
  validatePushSubscription,
  type PushSubscriptionLike,
} from './push-validation';

const DATA_DIR = path.join(process.cwd(), 'data');
const FILE = path.join(DATA_DIR, 'push-subscriptions.json');
const KV_KEY = 'dr:push:subscriptions';
const MAX_SUBS = 5000;

interface StoredSub extends PushSubscriptionLike {
  createdAt: string;
}

let memoryList: StoredSub[] = [];
let memoryOnly = false;

/** Onde as inscrições estão sendo gravadas agora (diagnóstico p/ admin) */
export function pushPersistenceMode(): 'kv' | 'blob' | 'arquivo' | 'memoria' {
  const remote = remoteMode();
  // memoryOnly = última escrita remota E de arquivo falharam → dizer a verdade
  if (remote !== 'nenhum' && !memoryOnly) return remote;
  return memoryOnly ? 'memoria' : 'arquivo';
}

/**
 * Coerção defensiva de inscrição JÁ GRAVADA (leitura). Mantém o
 * formato histórico para não apagar inscrição antiga na leitura; a
 * validação estrita (host allowlist + chaves) roda na ENTRADA
 * (upsertSubscription) e de novo no envio (src/lib/push.ts), então
 * registro legado com host arbitrário nunca é chamado.
 */
function coerce(raw: unknown): StoredSub | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const endpoint = typeof r.endpoint === 'string' ? r.endpoint : '';
  const keys = r.keys as Record<string, unknown> | undefined;
  if (!endpoint.startsWith('https://') || endpoint.length > 500) return null;
  if (!keys || typeof keys.p256dh !== 'string' || typeof keys.auth !== 'string') return null;
  if (keys.p256dh.length > 300 || keys.auth.length > 300) return null;
  return {
    endpoint,
    keys: { p256dh: keys.p256dh, auth: keys.auth },
    createdAt: typeof r.createdAt === 'string' ? r.createdAt : new Date().toISOString(),
  };
}

async function loadList(): Promise<StoredSub[]> {
  // 1) Remoto (KV ou Blob)
  if (remoteMode() !== 'nenhum') {
    const raw = await remoteGet(KV_KEY);
    if (raw) {
      try {
        const parsed = JSON.parse(raw) as unknown[];
        memoryList = parsed.map(coerce).filter((s): s is StoredSub => s !== null);
        return memoryList;
      } catch {
        /* JSON corrompido no remoto → segue para arquivo/memória */
      }
    }
  }
  // 2) Arquivo
  try {
    const raw = await readFile(FILE, 'utf8');
    const parsed = JSON.parse(raw) as unknown[];
    memoryList = parsed.map(coerce).filter((s): s is StoredSub => s !== null);
    return memoryList;
  } catch {
    return memoryList;
  }
}

async function persist(list: StoredSub[]): Promise<void> {
  memoryList = list;
  const json = JSON.stringify(list);
  if (remoteMode() !== 'nenhum') {
    const ok = await remoteSet(KV_KEY, json);
    if (ok) return;
  }
  try {
    await mkdir(DATA_DIR, { recursive: true });
    await writeFile(FILE, json, 'utf8');
  } catch {
    memoryOnly = true; // Vercel EROFS → memória
  }
}

export async function listSubscriptions(): Promise<StoredSub[]> {
  return loadList();
}

export async function countSubscriptions(): Promise<number> {
  return (await loadList()).length;
}

export type UpsertSubscriptionResult =
  | { status: 'ok'; total: number; created: boolean }
  | { status: 'full'; total: number }
  | { status: 'invalid' };

/**
 * Insere/atualiza inscrição (endpoint = chave) com validação estrita
 * na entrada. No teto, inscrição nova é recusada ('full') em vez de
 * expulsar as mais antigas; atualização de existente sempre passa e
 * preserva o createdAt original.
 */
export async function upsertSubscription(
  sub: PushSubscriptionLike,
): Promise<UpsertSubscriptionResult> {
  const validated = validatePushSubscription(sub);
  if (!validated.ok) return { status: 'invalid' };
  const list = await loadList();
  const existing = list.findIndex((s) => s.endpoint === validated.value.endpoint);
  if (existing < 0 && list.length >= MAX_SUBS) {
    return { status: 'full', total: list.length };
  }
  const entry: StoredSub = {
    ...validated.value,
    createdAt:
      existing >= 0 ? list[existing].createdAt : new Date().toISOString(),
  };
  if (existing >= 0) list[existing] = entry;
  else list.push(entry);
  await persist(list);
  return { status: 'ok', total: list.length, created: existing < 0 };
}

/** Remove por endpoint (higiene interna: 404/410 do serviço de push) */
export async function removeSubscription(endpoint: string): Promise<void> {
  await removeSubscriptions([endpoint]);
}

/** Remove vários endpoints numa escrita só (limpeza pós-envio em lote) */
export async function removeSubscriptions(endpoints: string[]): Promise<void> {
  if (endpoints.length === 0) return;
  const drop = new Set(endpoints);
  const list = await loadList();
  const next = list.filter((s) => !drop.has(s.endpoint));
  if (next.length !== list.length) await persist(next);
}

function timingSafeStrEq(a: string, b: string): boolean {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  return ba.length === bb.length && timingSafeEqual(ba, bb);
}

export type UnsubscribeResult = 'removed' | 'not-found' | 'forbidden';

/**
 * Remove a inscrição a pedido do navegador, com prova mínima: além do
 * endpoint, exige a chave `auth` registrada (só o navegador inscrito
 * a conhece). Endpoint inexistente devolve 'not-found' sem vazar se
 * já existiu. Inscrição legada sem auth comparável (vazia) é removida
 * só com o endpoint — não há prova possível contra ela, e mantê-la
 * seria pior; registros novos sempre têm auth validada.
 */
export async function removeSubscriptionWithProof(
  endpoint: string,
  auth: string | undefined,
): Promise<UnsubscribeResult> {
  const list = await loadList();
  const existing = list.find((s) => s.endpoint === endpoint);
  if (!existing) return 'not-found';
  if (existing.keys.auth && (!auth || !timingSafeStrEq(auth, existing.keys.auth))) {
    return 'forbidden';
  }
  await persist(list.filter((s) => s.endpoint !== endpoint));
  return 'removed';
}
