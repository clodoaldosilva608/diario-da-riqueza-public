import 'server-only';

/**
 * Armazenamento remoto unificado (server-side) — 2 backends, degradação honesta:
 * 1. Upstash / Vercel KV via REST (KV_REST_API_URL + KV_REST_API_TOKEN);
 * 2. Vercel Blob (BLOB_READ_WRITE_TOKEN) — first-party, sem conta externa.
 *
 * Complementa src/lib/kv.ts: quando o KV não está configurado, o Blob assume;
 * sem ambos, os stores caem para arquivo → memória (comportamento anterior).
 *
 * Nota: os backends são independentes — dados gravados no Blob só aparecem no
 * KV se migrados manualmente. A troca de backend é transparente para o app
 * porque cada leitura sempre vai direto ao backend ativo (sem cache longo).
 *
 * Segurança do Blob (store público): sync guarda apenas envelope CIFRADO no
 * cliente; push guarda endpoint + chaves efêmeras (inúteis sem a VAPID private,
 * que nunca sai do servidor). A URL do blob é não-ameritável (subdomínio
 * aleatório por store) e a listagem exige o token de escrita.
 */

import { del, head, put } from '@vercel/blob';
import { kvGet, kvSet, isKVConfigured } from './kv';

const BLOB_TOKEN = process.env.BLOB_READ_WRITE_TOKEN;

export type RemoteMode = 'kv' | 'blob' | 'nenhum';

export function remoteMode(): RemoteMode {
  if (isKVConfigured()) return 'kv';
  if (BLOB_TOKEN) return 'blob';
  return 'nenhum';
}

/** Vercel Blob configurado? (mídia binária só persiste de verdade aqui) */
export function isBlobConfigured(): boolean {
  return Boolean(BLOB_TOKEN);
}

/** Pathnames do Blob só aceitam [a-zA-Z0-9/_-] — chaves de KV usam ':'; converte. */
function blobPath(key: string): string {
  return key.replace(/:/g, '/');
}

/** GET key → string | null. null também quando nenhum backend configurado. */
export async function remoteGet(key: string): Promise<string | null> {
  if (isKVConfigured()) return kvGet(key);
  if (BLOB_TOKEN) {
    try {
      const meta = await head(blobPath(key));
      if (!meta) return null;
      const res = await fetch(meta.downloadUrl ?? meta.url, { cache: 'no-store' });
      if (!res.ok) return null;
      return await res.text();
    } catch {
      return null;
    }
  }
  return null;
}

/** SET key value. Retorna false se não havia backend ou a gravação falhou. */
export async function remoteSet(key: string, value: string): Promise<boolean> {
  if (isKVConfigured()) return kvSet(key, value);
  if (BLOB_TOKEN) {
    try {
      await put(blobPath(key), value, {
        access: 'public',
        addRandomSuffix: false,
        allowOverwrite: true,
      });
      return true;
    } catch {
      return false;
    }
  }
  return false;
}

/* ============================ BINÁRIOS (Blob) ============================ *
 * Mídia (imagem/anexo de aviso) não cabe bem como string no KV (base64
 * infla ~33% e esbarra em limite de valor), então binário persiste só
 * no Vercel Blob, por pathname próprio. Sem Blob, quem chama decide o
 * fallback (arquivo → memória) e sinaliza a degradação — nunca finge.
 * O contentType gravado é octet-stream de propósito: quem serve o
 * arquivo é a rota da aplicação, com a política de tipo/disposição
 * dela; a URL do blob (UUID não-adivinhável) não deve renderizar nada
 * por conta própria.
 */

/** Grava um binário no Blob. Retorna false sem Blob ou em falha. */
export async function blobPutBinary(
  pathname: string,
  buf: Buffer,
): Promise<boolean> {
  if (!BLOB_TOKEN) return false;
  try {
    await put(pathname, buf, {
      access: 'public',
      addRandomSuffix: false,
      allowOverwrite: true,
      contentType: 'application/octet-stream',
    });
    return true;
  } catch {
    return false;
  }
}

/** Lê um binário do Blob. null sem Blob, ausente ou em falha. */
export async function blobGetBinary(pathname: string): Promise<Buffer | null> {
  if (!BLOB_TOKEN) return null;
  try {
    const meta = await head(pathname);
    if (!meta) return null;
    const res = await fetch(meta.downloadUrl ?? meta.url, { cache: 'no-store' });
    if (!res.ok) return null;
    return Buffer.from(await res.arrayBuffer());
  } catch {
    return null;
  }
}

/** Remove um binário do Blob (best-effort; erros ignorados). */
export async function blobDelete(pathname: string): Promise<void> {
  if (!BLOB_TOKEN) return;
  try {
    await del(pathname);
  } catch {
    /* já ausente / falha remota: ok */
  }
}
