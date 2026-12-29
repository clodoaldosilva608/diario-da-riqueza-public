/**
 * Validação estrita de inscrição Web Push — módulo PURO.
 *
 * Antes (auditoria A7) o subscribe aceitava qualquer endpoint https e
 * o servidor depois fazia POST nele via web-push (SSRF limitado) e um
 * flood expulsava inscritos reais. Agora a ENTRADA valida:
 * - endpoint https, sem credenciais na URL, porta padrão, e host de
 *   serviço de push CONHECIDO (allowlist abaixo — subdomínios
 *   oficiais permitidos, IP/localhost/host arbitrário rejeitados);
 * - chaves p256dh/auth em base64url com tamanhos plausíveis
 *   (p256dh = ponto P-256 não comprimido, 65 bytes; auth = segredo
 *   de 16 bytes nos navegadores atuais, aceitamos 12–64).
 *
 * Hosts reais dos serviços de push:
 * - Chrome/Edge/Opera (FCM): fcm.googleapis.com
 *   (legado GCM: android.googleapis.com);
 * - Firefox (Mozilla autopush): updates.push.services.mozilla.com;
 * - Safari (APNs web): web.push.apple.com;
 * - Edge/Windows (WNS): *.notify.windows.com.
 */

export interface PushSubscriptionLike {
  endpoint: string;
  keys: { p256dh: string; auth: string };
}

const EXACT_HOSTS = new Set([
  'fcm.googleapis.com',
  'android.googleapis.com',
  'updates.push.services.mozilla.com',
  'web.push.apple.com',
]);

/** Sufixos oficiais com subdomínio variável (ex.: db5p.notify.windows.com). */
const HOST_SUFFIXES = ['.notify.windows.com'];

export function isAllowedPushHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  if (EXACT_HOSTS.has(host)) return true;
  return HOST_SUFFIXES.some(
    (suffix) => host.endsWith(suffix) && host.length > suffix.length,
  );
}

const BASE64URL_RE = /^[A-Za-z0-9_-]+={0,2}$/;

function base64UrlDecodedBytes(value: string): number | null {
  if (!BASE64URL_RE.test(value)) return null;
  const unpadded = value.replace(/=+$/, '');
  // Comprimento ≡ 1 (mod 4) não é base64 válido.
  if (unpadded.length % 4 === 1) return null;
  return Math.floor((unpadded.length * 6) / 8);
}

export type PushValidation =
  | { ok: true; value: PushSubscriptionLike }
  | { ok: false; error: string };

/** Valida/coage uma inscrição desconhecida; null vira erro legível. */
export function validatePushSubscription(raw: unknown): PushValidation {
  const invalid: PushValidation = { ok: false, error: 'Inscrição inválida.' };
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return invalid;
  const r = raw as Record<string, unknown>;
  const endpoint = typeof r.endpoint === 'string' ? r.endpoint : '';
  const keys = r.keys as Record<string, unknown> | undefined;
  if (!endpoint || endpoint.length > 500) return invalid;
  if (!keys || typeof keys.p256dh !== 'string' || typeof keys.auth !== 'string') {
    return invalid;
  }
  let url: URL;
  try {
    url = new URL(endpoint);
  } catch {
    return invalid;
  }
  if (
    url.protocol !== 'https:' ||
    url.username ||
    url.password ||
    (url.port !== '' && url.port !== '443') ||
    !isAllowedPushHost(url.hostname)
  ) {
    return invalid;
  }
  const p256dhBytes = base64UrlDecodedBytes(keys.p256dh);
  const authBytes = base64UrlDecodedBytes(keys.auth);
  if (p256dhBytes !== 65 || authBytes === null || authBytes < 12 || authBytes > 64) {
    return invalid;
  }
  return {
    ok: true,
    value: { endpoint, keys: { p256dh: keys.p256dh, auth: keys.auth } },
  };
}

/**
 * O endpoint pode ser chamado pelo servidor? Defesa em profundidade
 * no ENVIO: inscrições gravadas antes da allowlist (host arbitrário)
 * nunca são chamadas, mesmo que ainda estejam no store.
 */
export function isCallablePushEndpoint(endpoint: string): boolean {
  try {
    const url = new URL(endpoint);
    return (
      url.protocol === 'https:' &&
      !url.username &&
      !url.password &&
      (url.port === '' || url.port === '443') &&
      isAllowedPushHost(url.hostname)
    );
  } catch {
    return false;
  }
}
