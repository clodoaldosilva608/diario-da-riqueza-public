/**
 * Validação estrita do cofre de sync — módulo PURO (cliente e servidor).
 *
 * Formato real gerado por generateVaultId (src/lib/sync/crypto.ts):
 * `DR-XXXX-XXXX-XXXX`, alfabeto de 31 símbolos sem ambíguos
 * (23456789ABCDEFGHJKMNPQRSTUVWXYZ — sem 0/O/1/I/L), 12 símbolos
 * sorteados ≈ 59 bits. A regex abaixo aceita EXATAMENTE esse formato
 * (maiúsculas após normalização) e rejeita qualquer outra coisa.
 *
 * Modelo de capacidade (risco residual documentado, Fase 3): o
 * vaultId é a credencial de acesso ao envelope — quem souber o código
 * baixa o blob cifrado e pode sobrescrevê-lo. A SENHA (PBKDF2 250k +
 * AES-GCM, nunca sai do dispositivo) protege a LEITURA; sobrescrita
 * destrói o backup, não vaza conteúdo. Não exigimos prova de posse
 * derivada da senha nesta fase: clientes antigos em cache de PWA
 * seriam trancados fora do próprio cofre ao primeiro PUT/GET após o
 * registro da prova. Mitigações aplicadas: rate-limit por IP, teto
 * global de cofres, envelope validado e tamanho limitado. Trate o
 * código como senha: não publique.
 */

/** Alfabeto do código de cofre (31 símbolos, sem 0/O/1/I/L). */
export const VAULT_ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';

const VAULT_ID_RE = /^DR-[2-9A-HJKMNP-Z]{4}-[2-9A-HJKMNP-Z]{4}-[2-9A-HJKMNP-Z]{4}$/;

/** Teto do blob cifrado (base64), igual ao histórico: 5 MB. */
export const MAX_BLOB_CHARS = 5 * 1024 * 1024;
/** IV AES-GCM de 96 bits = 12 bytes = 16 caracteres base64 sem padding. */
const IV_B64_RE = /^[A-Za-z0-9+/]{16}$/;
/** Base64 canônico (padding só no fim, no máximo 2). */
const BASE64_RE = /^[A-Za-z0-9+/]+={0,2}$/;

export function normalizeVaultId(code: string): string {
  return code.trim().toUpperCase();
}

export function isValidVaultId(code: string): boolean {
  return VAULT_ID_RE.test(normalizeVaultId(code));
}

function isCanonicalBase64(value: string): boolean {
  return value.length % 4 === 0 && BASE64_RE.test(value);
}

/** Bytes decodificados de um base64 canônico (sem decodificar de fato). */
function base64DecodedBytes(value: string): number {
  const padding = value.endsWith('==') ? 2 : value.endsWith('=') ? 1 : 0;
  return (value.length / 4) * 3 - padding;
}

export interface SyncEnvelopeInput {
  vaultId: string;
  iv: string;
  blob: string;
}

export type SyncValidation =
  | { ok: true; value: SyncEnvelopeInput }
  | { ok: false; error: string; status: 400 | 413 };

/**
 * Valida o corpo do PUT /api/sync: objeto com SOMENTE
 * {vaultId, iv, blob} strings, vaultId no formato gerado, iv base64
 * de 12 bytes, blob base64 canônico de até 5 MB (e pelo menos a tag
 * GCM de 16 bytes — envelope menor que isso não é um cofre real).
 */
export function validateSyncEnvelope(raw: unknown): SyncValidation {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, error: 'Corpo inválido.', status: 400 };
  }
  const body = raw as Record<string, unknown>;
  for (const key of Object.keys(body)) {
    if (key !== 'vaultId' && key !== 'iv' && key !== 'blob') {
      return { ok: false, error: 'Campo inesperado no corpo.', status: 400 };
    }
  }
  const { vaultId, iv, blob } = body;
  if (typeof vaultId !== 'string' || typeof iv !== 'string' || typeof blob !== 'string') {
    return { ok: false, error: 'Campos ausentes.', status: 400 };
  }
  const id = normalizeVaultId(vaultId);
  if (!VAULT_ID_RE.test(id)) {
    return { ok: false, error: 'Código de cofre inválido.', status: 400 };
  }
  if (!IV_B64_RE.test(iv)) {
    return { ok: false, error: 'Envelope inválido.', status: 400 };
  }
  if (blob.length > MAX_BLOB_CHARS) {
    return { ok: false, error: 'Blob maior que 5 MB.', status: 413 };
  }
  if (!isCanonicalBase64(blob) || base64DecodedBytes(blob) < 16) {
    return { ok: false, error: 'Envelope inválido.', status: 400 };
  }
  return { ok: true, value: { vaultId: id, iv, blob } };
}
