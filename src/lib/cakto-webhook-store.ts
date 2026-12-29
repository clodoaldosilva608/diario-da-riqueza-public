import 'server-only';

/**
 * STORE de eventos do webhook Cakto — registro idempotente sem PII.
 *
 * Reusa o remote-store existente (KV Upstash ou Vercel Blob):
 * - uma chave por evento: dr:cakto:webhook:<dedupeKey> (idempotência —
 *   reenvio da Cakto encontra a chave e não duplica);
 * - um índice limitado: dr:cakto:webhook:index (últimos 500 resumos,
 *   para auditoria no futuro painel).
 *
 * Sem backend remoto configurado (remoteMode() === 'nenhum') ou com
 * falha de gravação, retorna stored:false — quem chama loga de forma
 * estruturada e responde stored:false, sem fingir persistência.
 * Nenhum benefício é liberado a partir daqui.
 */

import { remoteGet, remoteSet, remoteMode } from './remote-store';
import type { CaktoWebhookRecord } from './cakto-webhook';

const KEY_PREFIX = 'dr:cakto:webhook:';
const INDEX_KEY = 'dr:cakto:webhook:index';
const INDEX_MAX = 500;

export interface WebhookStoreResult {
  /** o resumo ficou persistido no armazenamento remoto? */
  stored: boolean;
  /** já existia um registro com a mesma chave de idempotência? */
  duplicate: boolean;
  /** backend ativo no momento ('kv' | 'blob' | 'nenhum') */
  storage: 'kv' | 'blob' | 'nenhum';
}

export async function recordCaktoWebhookEvent(
  record: CaktoWebhookRecord,
): Promise<WebhookStoreResult> {
  const storage = remoteMode();
  if (storage === 'nenhum') {
    return { stored: false, duplicate: false, storage };
  }

  const key = KEY_PREFIX + record.dedupeKey;
  try {
    const existing = await remoteGet(key);
    if (existing) {
      return { stored: true, duplicate: true, storage };
    }

    const ok = await remoteSet(key, JSON.stringify(record));
    if (!ok) return { stored: false, duplicate: false, storage };

    // Índice de auditoria (best-effort: falhar aqui não desfaz o registro)
    try {
      const raw = await remoteGet(INDEX_KEY);
      const list: unknown[] = raw ? (JSON.parse(raw) as unknown[]) : [];
      const next = [...(Array.isArray(list) ? list : []), record]
        .slice(-INDEX_MAX);
      await remoteSet(INDEX_KEY, JSON.stringify(next));
    } catch {
      /* índice é acessório; o registro por chave já persistiu */
    }

    return { stored: true, duplicate: false, storage };
  } catch {
    return { stored: false, duplicate: false, storage };
  }
}
