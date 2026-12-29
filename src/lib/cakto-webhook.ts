/**
 * cakto-webhook — extração PURA e defensiva de eventos da Cakto.
 *
 * Sem IO e sem dependência de servidor (só `crypto` para hash), para ser
 * testável em scripts/test_cakto.ts. O registro/idempotência fica em
 * src/lib/cakto-webhook-store.ts e a rota em
 * src/app/api/cakto/webhook/route.ts.
 *
 * Privacidade: o resumo extraído NÃO contém nome, e-mail, documento,
 * telefone ou qualquer PII do pagador. Identificadores de pedido/
 * assinatura são guardados apenas como hash truncado; produto/oferta
 * só aparecem em claro quando são IDs conhecidos deste projeto.
 *
 * Assinatura: não conhecemos um esquema de assinatura HMAC da Cakto
 * para estes webhooks, então nenhum é inventado aqui — a autenticação
 * é o token compartilhado validado na rota (query ?key= ou headers).
 */

import { createHash } from 'crypto';
import {
  CAKTO_WEBHOOK_EVENTS, caktoProductIdOf, isDrProductId,
} from '@/lib/cakto';

/** Resumo sem PII de um evento de webhook, pronto para registrar/logar */
export interface CaktoWebhookRecord {
  /** tipo do evento (ex.: "purchase_approved"), truncado */
  event: string;
  /** o evento está na lista conhecida da aplicação? */
  knownEvent: boolean;
  /** status do pedido/assinatura, se vier (truncado) */
  status: string | null;
  /** valor da operação em reais, se vier numérico */
  amount: number | null;
  /** id de produto conhecido do projeto, ou hash truncado se desconhecido */
  productRef: string | null;
  /** hash truncado do id da oferta, se vier */
  offerRef: string | null;
  /** hash truncado do id do pedido/assinatura/evento, se vier */
  orderRef: string | null;
  /** timestamp do evento (ISO) ou do recebimento, se não vier válido */
  eventAt: string;
  /** quando o servidor recebeu (ISO) */
  receivedAt: string;
  /** chave de idempotência: evento + id do pedido/evento + status */
  dedupeKey: string;
}

/** Hash truncado (16 hex) — identifica sem expor o id original */
export function hashRef(value: string): string {
  return createHash('sha256').update(value).digest('hex').slice(0, 16);
}

function asRecord(v: unknown): Record<string, unknown> {
  return typeof v === 'object' && v !== null
    ? (v as Record<string, unknown>)
    : {};
}

function strField(obj: Record<string, unknown>, keys: string[]): string | null {
  for (const k of keys) {
    const v = obj[k];
    if (typeof v === 'string' && v.trim()) return v.trim().slice(0, 128);
    if (typeof v === 'number' && Number.isFinite(v)) return String(v);
  }
  return null;
}

function amountField(obj: Record<string, unknown>): number | null {
  for (const k of ['amount', 'total', 'price', 'value', 'paidAmount']) {
    const v = obj[k];
    const n = typeof v === 'number' ? v
      : typeof v === 'string' ? Number(v.replace(',', '.'))
      : NaN;
    if (Number.isFinite(n) && n >= 0 && n <= 1_000_000) {
      return Math.round(n * 100) / 100;
    }
  }
  return null;
}

function isoField(obj: Record<string, unknown>, keys: string[]): string | null {
  const raw = strField(obj, keys);
  if (!raw) return null;
  const ms = Date.parse(raw);
  return Number.isFinite(ms) ? new Date(ms).toISOString() : null;
}

/**
 * Extrai o resumo sem PII de um payload já validado por
 * looksLikeCaktoEvent. Nunca lança: campo estranho vira null.
 */
export function extractCaktoWebhookRecord(
  payload: unknown,
  receivedAt: Date = new Date(),
): CaktoWebhookRecord {
  const p = asRecord(payload);
  const data = { ...p, ...asRecord(p.data) };

  const event = (strField(p, ['event', 'type']) ?? 'unknown').slice(0, 64);
  const status = strField(data, ['status'])?.slice(0, 64) ?? null;
  const amount = amountField(data);

  const productId = caktoProductIdOf(data.product)
    ?? strField(data, ['productId', 'product_id']);
  const productRef = productId
    ? (isDrProductId(productId) ? productId : `hash:${hashRef(productId)}`)
    : null;

  const offerId = caktoProductIdOf(data.offer)
    ?? strField(data, ['offerId', 'offer_id']);
  const offerRef = offerId ? hashRef(offerId) : null;

  const orderId = strField(data, [
    'refId', 'orderId', 'order_id', 'subscriptionId', 'subscription_id', 'id',
  ]);
  const orderRef = orderId ? hashRef(orderId) : null;

  const receivedIso = receivedAt.toISOString();
  const eventAt = isoField(data, [
    'createdAt', 'created_at', 'updatedAt', 'updated_at', 'date', 'timestamp',
  ]) ?? receivedIso;

  // Idempotência: mesmo evento + mesmo pedido/assinatura + mesmo status
  // é reenvio. Sem id, cai para o hash do resumo (reenvio idêntico).
  const dedupeBase = orderId
    ? `${event}:${orderId}:${status ?? ''}`
    : `${event}:${status ?? ''}:${amount ?? ''}:${eventAt}:${productRef ?? ''}`;

  return {
    event,
    knownEvent: (CAKTO_WEBHOOK_EVENTS as readonly string[]).includes(event),
    status,
    amount,
    productRef,
    offerRef,
    orderRef,
    eventAt,
    receivedAt: receivedIso,
    dedupeKey: hashRef(dedupeBase),
  };
}
