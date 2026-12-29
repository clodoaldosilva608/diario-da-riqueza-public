/**
 * Criptografia do sync multi-dispositivo — AES-GCM 256 + PBKDF2.
 *
 * Modelo de confiança (igual ao Actual Budget, mas com senha do usuário):
 * - O servidor armazena APENAS o blob cifrado (nunca vê a senha);
 * - A chave deriva de: senha + vaultId (salt estável do cofre);
 * - 250.000 iterações PBKDF2-SHA256 (OWASP 2023+);
 * - IV aleatório de 96 bits por envio (GCM nunca reutiliza IV com a chave).
 *
 * Tudo via WebCrypto nativo — zero dependências.
 */

import { VAULT_ALPHABET } from './validation';

const PBKDF2_ITERATIONS = 250_000;

async function deriveKey(passphrase: string, salt: string): Promise<CryptoKey> {
  const enc = new TextEncoder();
  const baseKey = await crypto.subtle.importKey(
    'raw',
    enc.encode(passphrase),
    'PBKDF2',
    false,
    ['deriveKey'],
  );
  return crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: enc.encode(salt),
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

function bufToB64(buf: ArrayBuffer | Uint8Array): string {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

function b64ToBuf(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export interface EncryptedEnvelope {
  /** IV em base64 (96 bits) */
  iv: string;
  /** Ciphertext em base64 (JSON do dump) */
  blob: string;
}

/** Criptografa qualquer objeto serializável para o cofre */
export async function encryptForVault(
  data: unknown,
  passphrase: string,
  vaultId: string,
): Promise<EncryptedEnvelope> {
  const key = await deriveKey(passphrase, vaultId);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const plaintext = new TextEncoder().encode(JSON.stringify(data));
  const cipher = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: iv as BufferSource },
    key,
    plaintext as BufferSource,
  );
  return { iv: bufToB64(iv), blob: bufToB64(cipher) };
}

/** Descriptografa o envelope do cofre (lança erro se senha/cofre errados) */
export async function decryptFromVault<T = unknown>(
  envelope: EncryptedEnvelope,
  passphrase: string,
  vaultId: string,
): Promise<T> {
  const key = await deriveKey(passphrase, vaultId);
  const iv = b64ToBuf(envelope.iv);
  const cipher = b64ToBuf(envelope.blob);
  const plain = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: iv as BufferSource },
    key,
    cipher as BufferSource,
  );
  return JSON.parse(new TextDecoder().decode(plain)) as T;
}

export { isValidVaultId } from './validation';

/**
 * Código de cofre legível: DR-XXXX-XXXX-XXXX (sem caracteres ambíguos
 * 0/O/1/I/L) — digitável entre dispositivos.
 *
 * Sorteio sem viés de módulo (auditoria B7): o alfabeto tem 31
 * símbolos e 256 não é múltiplo de 31, então `byte % 31` favorecia os
 * primeiros símbolos. Rejection sampling: descarta bytes ≥ 248
 * (maior múltiplo de 31 que cabe num byte) e sorteia de novo.
 * Formato/alfabeto inalterados — códigos já emitidos seguem válidos.
 */
export function generateVaultId(): string {
  const limit = 256 - (256 % VAULT_ALPHABET.length); // 248 p/ 31 símbolos
  const chars: string[] = [];
  while (chars.length < 12) {
    for (const byte of crypto.getRandomValues(new Uint8Array(16))) {
      if (byte >= limit) continue;
      chars.push(VAULT_ALPHABET[byte % VAULT_ALPHABET.length]);
      if (chars.length === 12) break;
    }
  }
  const code = chars.join('');
  return `DR-${code.slice(0, 4)}-${code.slice(4, 8)}-${code.slice(8, 12)}`;
}
