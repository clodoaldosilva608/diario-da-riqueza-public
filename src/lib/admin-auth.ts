/**
 * Diário da Riqueza — autenticação do painel /admin (SERVER-ONLY).
 *
 * ⚠️ NUNCA importar em código client.
 *
 * Modelo: credenciais em env vars (ADMIN_EMAIL + ADMIN_PASSWORD) →
 * cookie de sessão assinado com HMAC-SHA256 (ADMIN_SESSION_SECRET),
 * formato v2 com iat/exp/jti (src/lib/admin-session.ts) e expiração
 * absoluta de 8h (reduzível via ADMIN_SESSION_TTL_HOURS, 1–8).
 * - Cookie: httpOnly (inacessível a JS), sameSite=lax, secure em
 *   produção, path=/.
 * - Comparação de senha, de e-mail e de HMAC sempre em tempo constante.
 * - Sem usuários/roles: é um painel de um único operador (o criador).
 * - Fail-closed: sem env vars configuradas, login negado e páginas
 *   protegidas redirecionam para /admin/login.
 * - Rate limit em memória no login (5 tentativas / 15 min por IP) para
 *   conter força-bruta — proteção primeira instância (por serverless);
 *   o IP vem de x-real-ip/x-forwarded-for atrás do proxy da Vercel
 *   (self-host sem proxy confiável: headers forjáveis, contenção só).
 * - REVOGAÇÃO (Fase 3): logout registra o jti da sessão numa lista
 *   (memória da instância + remote-store KV/Blob quando houver) e a
 *   verificação assíncrona a consulta — cópia do cookie deixa de
 *   valer no logout, não só na expiração. Best-effort honesto: se o
 *   storage estiver fora, a verificação NÃO derruba o login (vale a
 *   memória local + assinatura/expiração); sessão legada sem jti não
 *   é revogável individualmente (expira em ≤8h, ou na hora ao definir
 *   ADMIN_SESSION_EPOCH, que invalida todas as sessões).
 *
 * O painel é desacoplado do app: rotas próprias, layout próprio,
 * bloqueado no robots.txt.
 */

import 'server-only';
import { timingSafeEqual } from 'crypto';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { remoteGet, remoteSet } from './remote-store';
import {
  makeSessionValue,
  parseRevokedList,
  parseSessionValue,
  pruneRevoked,
  sessionTtlMs,
  type RevokedSession,
} from './admin-session';

export { verifySessionValue, sessionTtlMs } from './admin-session';

export const ADMIN_COOKIE = 'dr_admin';

function timingSafeStrEq(a: string, b: string): boolean {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  return ba.length === bb.length && timingSafeEqual(ba, bb);
}

/** Credenciais do operador configuradas? (fail-closed quando ausentes) */
export function adminConfigured(): boolean {
  return Boolean(
    process.env.ADMIN_EMAIL &&
      process.env.ADMIN_PASSWORD &&
      process.env.ADMIN_SESSION_SECRET,
  );
}

function normalizeEmail(raw: string): string {
  return raw.trim().toLowerCase();
}

/**
 * Confere e-mail + senha do operador em tempo constante.
 * E-mail normalizado (trim + lowercase) antes da comparação.
 */
export function checkCredentials(email: string, password: string): boolean {
  const expectedEmail = process.env.ADMIN_EMAIL;
  const expectedPassword = process.env.ADMIN_PASSWORD;
  if (!expectedEmail || !expectedPassword) return false;
  return (
    timingSafeStrEq(normalizeEmail(email), normalizeEmail(expectedEmail)) &&
    timingSafeStrEq(password, expectedPassword)
  );
}

/* =================== rate limit do login (1ª instância) =================== */

const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const LOGIN_MAX_ATTEMPTS = 5;
const loginFailures = new Map<string, { count: number; firstAt: number }>();

/** A chave (IP) já estourou o limite de tentativas? */
export function loginBlocked(key: string): boolean {
  const entry = loginFailures.get(key);
  if (!entry) return false;
  if (Date.now() - entry.firstAt > LOGIN_WINDOW_MS) {
    loginFailures.delete(key);
    return false;
  }
  return entry.count >= LOGIN_MAX_ATTEMPTS;
}

/** Registra uma tentativa falha; limpa janelas antigas ocasionalmente */
export function registerLoginFailure(key: string): void {
  // varredura oportunista: mantém o Map pequeno em instâncias longevas
  if (loginFailures.size > 500) {
    const now = Date.now();
    for (const [k, v] of loginFailures) {
      if (now - v.firstAt > LOGIN_WINDOW_MS) loginFailures.delete(k);
    }
  }
  const entry = loginFailures.get(key);
  if (!entry || Date.now() - entry.firstAt > LOGIN_WINDOW_MS) {
    loginFailures.set(key, { count: 1, firstAt: Date.now() });
    return;
  }
  entry.count += 1;
}

/** Sucesso no login — zera as tentativas da chave */
export function clearLoginFailures(key: string): void {
  loginFailures.delete(key);
}

/* ========================= revogação de sessão ========================= */

const REVOKED_KEY = 'dr:admin:revoked-sessions';
const REVOKED_CACHE_MS = 30_000;
let revokedMemory: RevokedSession[] = [];
let revokedCacheAt = 0;

async function loadRevoked(): Promise<RevokedSession[]> {
  const now = Date.now();
  if (now - revokedCacheAt < REVOKED_CACHE_MS) {
    return pruneRevoked(revokedMemory, now);
  }
  revokedCacheAt = now;
  try {
    const remote = parseRevokedList(await remoteGet(REVOKED_KEY));
    // União memória ∪ remoto: revogação feita nesta instância vale
    // mesmo se a escrita remota falhou ou ainda não propagou.
    const byJti = new Map<string, RevokedSession>();
    for (const r of [...remote, ...revokedMemory]) byJti.set(r.jti, r);
    revokedMemory = pruneRevoked([...byJti.values()], now);
  } catch {
    // Storage fora: segue com a memória local (não derrubar o login).
    revokedMemory = pruneRevoked(revokedMemory, now);
  }
  return revokedMemory;
}

/**
 * Sessão válida E não revogada? É ESTA a verificação das rotas
 * protegidas. Consulta de revogação é best-effort (ver cabeçalho).
 */
export async function verifySessionValueAsync(
  value: string | undefined,
): Promise<boolean> {
  const session = parseSessionValue(value);
  if (!session) return false;
  if (!session.jti) return true; // legada: sem jti p/ revogar
  const revoked = await loadRevoked();
  return !revoked.some((r) => r.jti === session.jti);
}

/**
 * Revoga a sessão do cookie (logout). Só aceita cookie com assinatura
 * válida — ninguém enche a lista com jti inventado. Best-effort:
 * memória sempre, remoto quando disponível.
 */
export async function revokeSessionValue(
  value: string | undefined,
): Promise<void> {
  const session = parseSessionValue(value);
  if (!session?.jti) return;
  const entry: RevokedSession = {
    jti: session.jti,
    expiresAt: session.expiresAt,
  };
  revokedMemory = pruneRevoked([...revokedMemory, entry]);
  revokedCacheAt = Date.now();
  try {
    const remote = parseRevokedList(await remoteGet(REVOKED_KEY));
    const byJti = new Map<string, RevokedSession>();
    for (const r of [...remote, ...revokedMemory]) byJti.set(r.jti, r);
    await remoteSet(
      REVOKED_KEY,
      JSON.stringify(pruneRevoked([...byJti.values()])),
    );
  } catch {
    /* memória local já revogou nesta instância */
  }
}

/** Cookie de sessão recém-emitido (opções prontas para cookies().set) */
export function sessionCookieOptions(now: number) {
  return {
    name: ADMIN_COOKIE,
    value: makeSessionValue(now),
    httpOnly: true,
    sameSite: 'lax' as const,
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: Math.floor(sessionTtlMs() / 1000),
  };
}

/**
 * Guarda das páginas protegidas: exige sessão válida (e não revogada)
 * ou redireciona ao login. Usar no topo de cada server component /
 * server action do /admin.
 */
export async function requireAdmin(): Promise<void> {
  const store = await cookies();
  if (!(await verifySessionValueAsync(store.get(ADMIN_COOKIE)?.value))) {
    redirect('/admin/login');
  }
}
