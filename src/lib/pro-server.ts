import 'server-only';

/**
 * pro-server — entitlement PRO no servidor (Fase 1 da monetização).
 *
 * Sem conta de usuário: a compra aprovada na Cakto chega pelo webhook
 * autenticado e vira um registro de direito de ativação guardado no
 * armazenamento remoto existente (KV/Blob), SOMENTE com hashes HMAC
 * (e-mail e pedido nunca em claro). O comprador ativa no app com o
 * e-mail da compra + código do pedido; o servidor confere fail-closed
 * e devolve token assinado (limite de 3 aparelhos). Reembolso,
 * chargeback, cancelamento ou pausa revogam o registro — os dados do
 * usuário nunca são apagados, só os recursos PRO pausam.
 *
 * Trial: token assinado de 14 dias por aparelho, registrado por hash
 * do aparelho para não reiniciar trocando de aba. Sem armazenamento
 * remoto, o trial ainda é emitido (assinado), mas o anti-reinício fica
 * best-effort — degradação honesta, igual ao resto do app.
 *
 * Segredo de assinatura/hash: reaproveita segredos server-side já
 * configurados (CAKTO_WEBHOOK_TOKEN ou ADMIN_SESSION_SECRET) — nenhum
 * valor sai do servidor nem entra em log/resposta.
 */

import { createHmac, timingSafeEqual } from 'crypto';
import { caktoProductIdOf, proPlanByProductId, type ProPlanId } from './cakto';
import {
  PRO_MAX_DEVICES, PRO_TRIAL_DAYS, extendedExpiry, proEventAction,
  type ProSource,
} from './pro';
import { remoteGet, remoteSet, remoteMode } from './remote-store';

const PURCHASES_KEY = 'dr:pro:purchases';
const TRIALS_KEY = 'dr:pro:trials';
const MAX_PURCHASES = 5000;
const MAX_TRIALS = 20000;
const DAY_MS = 24 * 60 * 60 * 1000;

function pepper(): string | null {
  return process.env.CAKTO_WEBHOOK_TOKEN
    || process.env.ADMIN_SESSION_SECRET
    || null;
}

export function proServerConfigured(): boolean {
  return pepper() !== null;
}

function hmacHex(value: string): string {
  const secret = pepper();
  if (!secret) throw new Error('pro_not_configured');
  return createHmac('sha256', secret).update(value).digest('hex');
}

/** Hash de identidade (e-mail/pedido/aparelho) — nunca o valor em claro */
export function proHash(kind: string, value: string): string {
  return hmacHex(`${kind}:${value.trim().toLowerCase()}`).slice(0, 32);
}

/* ============================== REGISTROS ============================== */

export interface ProPurchase {
  emailHash: string;
  orderHash: string;
  plan: ProPlanId;
  status: 'active' | 'revoked';
  expiresAt: string | null;
  devices: string[];
  updatedAt: string;
}

interface ProTrial {
  deviceHash: string;
  startedAt: string;
  expiresAt: string;
}

async function loadList<T>(key: string): Promise<T[] | null> {
  if (remoteMode() === 'nenhum') return null;
  const raw = await remoteGet(key);
  if (raw === null) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as T[]) : null;
  } catch {
    return null; // ilegível: não sobrescrever (fail-closed na leitura)
  }
}

async function saveList<T>(key: string, list: T[]): Promise<boolean> {
  if (remoteMode() === 'nenhum') return false;
  return remoteSet(key, JSON.stringify(list));
}

/* ============================== TOKEN ============================== */

interface ProTokenPayload {
  v: 1;
  source: ProSource;
  /** hash do registro (compra) ou do aparelho (trial) */
  ref: string;
  deviceHash: string;
  expiresAt: string | null;
  iat: number;
}

function signToken(payload: ProTokenPayload): string {
  const body = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  return `${body}.${hmacHex(`token:${body}`).slice(0, 43)}`;
}

export function verifyProToken(token: unknown): ProTokenPayload | null {
  if (typeof token !== 'string' || !proServerConfigured()) return null;
  const [body, sig] = token.split('.');
  if (!body || !sig) return null;
  const expected = hmacHex(`token:${body}`).slice(0, 43);
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const payload = JSON.parse(
      Buffer.from(body, 'base64url').toString('utf8'),
    ) as ProTokenPayload;
    if (payload.v !== 1 || typeof payload.ref !== 'string') return null;
    return payload;
  } catch {
    return null;
  }
}

/* ============================== WEBHOOK ============================== */

function asRecord(v: unknown): Record<string, unknown> {
  return typeof v === 'object' && v !== null ? (v as Record<string, unknown>) : {};
}

function strField(obj: Record<string, unknown>, keys: string[]): string | null {
  for (const k of keys) {
    const v = obj[k];
    if (typeof v === 'string' && v.trim()) return v.trim().slice(0, 256);
    if (typeof v === 'number' && Number.isFinite(v)) return String(v);
  }
  return null;
}

/** E-mail do comprador em qualquer formato conhecido do payload Cakto */
export function extractBuyerEmail(payload: unknown): string | null {
  const p = asRecord(payload);
  const data = { ...p, ...asRecord(p.data) };
  const customer = asRecord(data.customer);
  const email = strField(customer, ['email'])
    ?? strField(data, ['email', 'customerEmail', 'customer_email', 'buyerEmail']);
  return email && email.includes('@') ? email.toLowerCase() : null;
}

/** Código do pedido/assinatura em qualquer formato conhecido */
export function extractOrderId(payload: unknown): string | null {
  const p = asRecord(payload);
  const data = { ...p, ...asRecord(p.data) };
  return strField(data, [
    'refId', 'orderId', 'order_id', 'subscriptionId', 'subscription_id', 'id',
  ]);
}

export type ProWebhookResult =
  | 'ignored'        // não é plano PRO ou evento sem ação
  | 'stored'         // direito registrado/revogado
  | 'no_storage'     // sem KV/Blob: nada fingido
  | 'not_configured'
  | 'missing_fields';

/**
 * Aplica um evento Cakto já autenticado ao registro PRO. Idempotente
 * por pedido: reenvio do mesmo grant não estende a validade duas
 * vezes na mesma janela (updatedAt recente + mesmo plano = no-op).
 */
export async function applyProWebhook(
  payload: unknown,
  nowMs: number = Date.now(),
): Promise<ProWebhookResult> {
  if (!proServerConfigured()) return 'not_configured';
  const p = asRecord(payload);
  const data = { ...p, ...asRecord(p.data) };
  const event = strField(p, ['event', 'type']) ?? '';
  const action = proEventAction(event);
  const productId = caktoProductIdOf(data.product)
    ?? strField(data, ['productId', 'product_id']);
  const plan = proPlanByProductId(productId);
  if (!action || !plan) return 'ignored';

  const email = extractBuyerEmail(payload);
  const orderId = extractOrderId(payload);
  if (!email || !orderId) return 'missing_fields';

  const purchases = await loadList<ProPurchase>(PURCHASES_KEY);
  if (purchases === null) return 'no_storage';

  const emailHash = proHash('email', email);
  const orderHash = proHash('order', orderId);
  const nowIso = new Date(nowMs).toISOString();
  const existing = purchases.find(
    (x) => x.orderHash === orderHash && x.emailHash === emailHash,
  );

  if (action === 'revoke') {
    if (existing) {
      existing.status = 'revoked';
      existing.updatedAt = nowIso;
      return (await saveList(PURCHASES_KEY, purchases)) ? 'stored' : 'no_storage';
    }
    // Revogação antes do grant (ordem trocada): registra revogado para
    // um grant atrasado não ressuscitar direito reembolsado.
    purchases.push({
      emailHash, orderHash, plan: plan.id, status: 'revoked',
      expiresAt: null, devices: [], updatedAt: nowIso,
    });
    return (await saveList(PURCHASES_KEY, purchases.slice(-MAX_PURCHASES)))
      ? 'stored' : 'no_storage';
  }

  // grant
  if (existing?.status === 'revoked') return 'ignored';
  if (existing) {
    const lastMs = Date.parse(existing.updatedAt);
    const sameWindow = Number.isFinite(lastMs) && nowMs - lastMs < DAY_MS;
    if (!sameWindow || existing.plan !== plan.id) {
      existing.plan = plan.id;
      existing.expiresAt = extendedExpiry(plan, existing.expiresAt, nowMs);
    }
    existing.updatedAt = nowIso;
  } else {
    purchases.push({
      emailHash, orderHash, plan: plan.id, status: 'active',
      expiresAt: extendedExpiry(plan, null, nowMs),
      devices: [], updatedAt: nowIso,
    });
  }
  return (await saveList(PURCHASES_KEY, purchases.slice(-MAX_PURCHASES)))
    ? 'stored' : 'no_storage';
}

/* ============================== ATIVAÇÃO ============================== */

export interface ProActivation {
  source: ProSource;
  token: string;
  expiresAt: string | null;
}

export type ActivateResult =
  | { ok: true; activation: ProActivation }
  | { ok: false; reason: 'invalid' | 'device_limit' | 'not_configured' | 'no_storage' };

/**
 * Ativa (ou recupera) o PRO neste aparelho com e-mail + código do
 * pedido. Resposta genérica para credencial errada (anti-enumeração):
 * quem chama não distingue e-mail inexistente de pedido errado.
 */
export async function activatePro(
  email: string,
  orderId: string,
  deviceId: string,
  nowMs: number = Date.now(),
): Promise<ActivateResult> {
  if (!proServerConfigured()) return { ok: false, reason: 'not_configured' };
  const purchases = await loadList<ProPurchase>(PURCHASES_KEY);
  if (purchases === null) return { ok: false, reason: 'no_storage' };

  const emailHash = proHash('email', email);
  const orderHash = proHash('order', orderId);
  const purchase = purchases.find(
    (x) => x.emailHash === emailHash && x.orderHash === orderHash,
  );
  if (!purchase || purchase.status !== 'active') return { ok: false, reason: 'invalid' };
  if (purchase.expiresAt !== null && Date.parse(purchase.expiresAt) <= nowMs) {
    return { ok: false, reason: 'invalid' };
  }

  const deviceHash = proHash('device', deviceId);
  if (!purchase.devices.includes(deviceHash)) {
    if (purchase.devices.length >= PRO_MAX_DEVICES) {
      return { ok: false, reason: 'device_limit' };
    }
    purchase.devices.push(deviceHash);
    purchase.updatedAt = new Date(nowMs).toISOString();
    if (!(await saveList(PURCHASES_KEY, purchases))) {
      return { ok: false, reason: 'no_storage' };
    }
  }

  return {
    ok: true,
    activation: {
      source: purchase.plan,
      expiresAt: purchase.expiresAt,
      token: signToken({
        v: 1, source: purchase.plan, ref: orderHash, deviceHash,
        expiresAt: purchase.expiresAt, iat: nowMs,
      }),
    },
  };
}

/** Trial de 14 dias por aparelho (uma vez; reinstalar não reinicia) */
export async function startProTrial(
  deviceId: string,
  nowMs: number = Date.now(),
): Promise<ActivateResult> {
  if (!proServerConfigured()) return { ok: false, reason: 'not_configured' };
  const deviceHash = proHash('device', deviceId);
  const trials = await loadList<ProTrial>(TRIALS_KEY);
  if (trials !== null) {
    const existing = trials.find((t) => t.deviceHash === deviceHash);
    if (existing) {
      if (Date.parse(existing.expiresAt) <= nowMs) {
        return { ok: false, reason: 'invalid' }; // trial já usado e vencido
      }
      return {
        ok: true,
        activation: {
          source: 'trial',
          expiresAt: existing.expiresAt,
          token: signToken({
            v: 1, source: 'trial', ref: deviceHash, deviceHash,
            expiresAt: existing.expiresAt, iat: nowMs,
          }),
        },
      };
    }
    const expiresAt = new Date(nowMs + PRO_TRIAL_DAYS * DAY_MS).toISOString();
    trials.push({ deviceHash, startedAt: new Date(nowMs).toISOString(), expiresAt });
    await saveList(TRIALS_KEY, trials.slice(-MAX_TRIALS));
    return {
      ok: true,
      activation: {
        source: 'trial', expiresAt,
        token: signToken({
          v: 1, source: 'trial', ref: deviceHash, deviceHash, expiresAt, iat: nowMs,
        }),
      },
    };
  }
  // Sem armazenamento: emite assinado mesmo assim (anti-reinício
  // best-effort) — nunca finge que registrou.
  const expiresAt = new Date(nowMs + PRO_TRIAL_DAYS * DAY_MS).toISOString();
  return {
    ok: true,
    activation: {
      source: 'trial', expiresAt,
      token: signToken({
        v: 1, source: 'trial', ref: deviceHash, deviceHash, expiresAt, iat: nowMs,
      }),
    },
  };
}

/**
 * Revalida um token: assinatura + validade + registro ainda ativo
 * (revogação alcança o aparelho). Trial valida pela assinatura.
 */
export async function validateProToken(
  token: unknown,
  deviceId: string,
  nowMs: number = Date.now(),
): Promise<ProActivation | null> {
  const payload = verifyProToken(token);
  if (!payload) return null;
  if (payload.deviceHash !== proHash('device', deviceId)) return null;
  if (payload.expiresAt !== null && Date.parse(payload.expiresAt) <= nowMs) {
    return null;
  }
  if (payload.source === 'trial') {
    return { source: 'trial', token: token as string, expiresAt: payload.expiresAt };
  }
  const purchases = await loadList<ProPurchase>(PURCHASES_KEY);
  if (purchases === null) return null; // fail-closed sem registro legível
  const purchase = purchases.find((x) => x.orderHash === payload.ref);
  if (!purchase || purchase.status !== 'active') return null;
  if (purchase.expiresAt !== null && Date.parse(purchase.expiresAt) <= nowMs) {
    return null;
  }
  return {
    source: purchase.plan,
    expiresAt: purchase.expiresAt,
    token: signToken({
      v: 1, source: purchase.plan, ref: payload.ref,
      deviceHash: payload.deviceHash, expiresAt: purchase.expiresAt, iat: nowMs,
    }),
  };
}
