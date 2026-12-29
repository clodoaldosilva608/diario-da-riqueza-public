/**
 * Sessão do painel /admin — formato e verificação (módulo puro,
 * sem next/headers, para ser testável isolado).
 *
 * Formato v2 (Fase 3, auditoria B3): `v2.{iatMs}.{expMs}.{jti}.{hmac}`
 * - iat/exp: emissão e expiração absolutas (sem renovação deslizante);
 * - jti: id aleatório por login — permite REVOGAR uma sessão no
 *   logout (lista em src/lib/admin-auth.ts) em vez de a cópia do
 *   cookie valer até expirar;
 * - hmac: HMAC-SHA256 sobre `v2|{epoch}|{iat}|{exp}|{jti}` com
 *   ADMIN_SESSION_SECRET, comparado em tempo constante;
 * - epoch: ADMIN_SESSION_EPOCH (opcional). Trocar o valor invalida
 *   TODAS as sessões de uma vez (botão de emergência do operador).
 *
 * Compatibilidade: o formato legado `{expMs}.{hmac}` continua aceito
 * até expirar (no máximo o TTL após o deploy) para não derrubar o
 * operador logado — mas sessão legada não tem jti, logo não é
 * revogável individualmente; definir ADMIN_SESSION_EPOCH a rejeita
 * na hora. TTL padrão segue 8h (UX atual); o operador pode reduzir
 * via ADMIN_SESSION_TTL_HOURS (1–8).
 */

import { createHmac, randomBytes, timingSafeEqual } from 'crypto';

const DEFAULT_TTL_HOURS = 8;
const CLOCK_SKEW_MS = 60_000;

export function sessionTtlMs(env: NodeJS.ProcessEnv = process.env): number {
  const raw = Number(env.ADMIN_SESSION_TTL_HOURS ?? '');
  const hours =
    Number.isFinite(raw) && raw > 0
      ? Math.min(DEFAULT_TTL_HOURS, Math.max(1, raw))
      : DEFAULT_TTL_HOURS;
  return Math.round(hours * 60 * 60 * 1000);
}

function sessionEpoch(env: NodeJS.ProcessEnv): string {
  return (env.ADMIN_SESSION_EPOCH ?? '').trim().slice(0, 64);
}

function timingSafeStrEq(a: string, b: string): boolean {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  return ba.length === bb.length && timingSafeEqual(ba, bb);
}

function sign(payload: string, secret: string): string {
  return createHmac('sha256', secret).update(payload).digest('hex');
}

export interface ParsedSession {
  /** null em sessão legada (sem jti, não revogável individualmente). */
  jti: string | null;
  expiresAt: number;
}

/** Emite o valor do cookie de sessão v2. */
export function makeSessionValue(
  now: number,
  env: NodeJS.ProcessEnv = process.env,
): string {
  const secret = env.ADMIN_SESSION_SECRET!;
  const iat = now;
  const exp = now + sessionTtlMs(env);
  const jti = randomBytes(16).toString('hex');
  const mac = sign(`v2|${sessionEpoch(env)}|${iat}|${exp}|${jti}`, secret);
  return `v2.${iat}.${exp}.${jti}.${mac}`;
}

/**
 * Verifica assinatura + janela temporal. Devolve a sessão parseada
 * ou null. NÃO consulta revogação (isso é assíncrono e mora em
 * admin-auth.ts) — quem protege rota usa verifySessionValueAsync.
 */
export function parseSessionValue(
  value: string | undefined,
  now: number = Date.now(),
  env: NodeJS.ProcessEnv = process.env,
): ParsedSession | null {
  const secret = env.ADMIN_SESSION_SECRET;
  if (!secret || !value || value.length > 256) return null;

  if (value.startsWith('v2.')) {
    const parts = value.split('.');
    if (parts.length !== 5) return null;
    const [, iatRaw, expRaw, jti, mac] = parts;
    if (!/^\d+$/.test(iatRaw) || !/^\d+$/.test(expRaw)) return null;
    if (!/^[0-9a-f]{32}$/.test(jti)) return null;
    const iat = Number(iatRaw);
    const exp = Number(expRaw);
    if (exp <= now) return null;
    if (iat > now + CLOCK_SKEW_MS) return null;
    // Janela maior que o TTL máximo = cookie forjado/malformado.
    if (exp - iat > DEFAULT_TTL_HOURS * 60 * 60 * 1000 + CLOCK_SKEW_MS) {
      return null;
    }
    const expected = sign(
      `v2|${sessionEpoch(env)}|${iatRaw}|${expRaw}|${jti}`,
      secret,
    );
    return timingSafeStrEq(mac, expected) ? { jti, expiresAt: exp } : null;
  }

  // Legado `{expMs}.{hmac}` — aceito até expirar, salvo se o operador
  // definiu um epoch (sinal de "revogar tudo, inclusive legadas").
  if (sessionEpoch(env)) return null;
  const dot = value.indexOf('.');
  if (dot <= 0) return null;
  const expiresAt = value.slice(0, dot);
  const mac = value.slice(dot + 1);
  if (!/^\d+$/.test(expiresAt)) return null;
  if (Number(expiresAt) <= now) return null;
  return timingSafeStrEq(mac, sign(expiresAt, secret))
    ? { jti: null, expiresAt: Number(expiresAt) }
    : null;
}

export function verifySessionValue(
  value: string | undefined,
  now: number = Date.now(),
  env: NodeJS.ProcessEnv = process.env,
): boolean {
  return parseSessionValue(value, now, env) !== null;
}

/* ================= lista de revogação (helpers puros) ================= */

export interface RevokedSession {
  jti: string;
  expiresAt: number;
}

const MAX_REVOKED = 100;

/** Remove expiradas e limita o tamanho (mais recentes por último). */
export function pruneRevoked(
  list: RevokedSession[],
  now: number = Date.now(),
): RevokedSession[] {
  return list
    .filter(
      (r) =>
        typeof r?.jti === 'string' &&
        /^[0-9a-f]{32}$/.test(r.jti) &&
        typeof r.expiresAt === 'number' &&
        r.expiresAt > now,
    )
    .slice(-MAX_REVOKED);
}

export function parseRevokedList(raw: string | null): RevokedSession[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? pruneRevoked(parsed as RevokedSession[]) : [];
  } catch {
    return [];
  }
}
