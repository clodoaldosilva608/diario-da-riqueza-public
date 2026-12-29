/**
 * POST /api/cakto/webhook — recebe eventos da plataforma Cakto.
 *
 * Autenticação: token compartilhado (CAKTO_WEBHOOK_TOKEN) comparado em
 * tempo constante, aceito em ?key= (forma configurada na Cakto), no
 * header x-cakto-token ou em Authorization: Bearer. Não conhecemos um
 * esquema de assinatura HMAC da Cakto para estes webhooks, então nenhum
 * é inventado: token + HTTPS + shape mínimo são a defesa prática.
 * Sem CAKTO_WEBHOOK_TOKEN configurado, a rota é fail-closed (503, nada
 * é processado); token errado/ausente é 401.
 *
 * Processamento mínimo e seguro:
 * - corpo limitado (64 KB → 413), JSON inválido → 400, shape → 422;
 * - extrai só um resumo sem PII (evento, status, valor, timestamp e
 *   ids hasheados/truncados — ver src/lib/cakto-webhook.ts);
 * - registra de forma idempotente (evento + pedido + status) no
 *   armazenamento remoto já usado pelo app (KV/Blob), quando houver;
 * - sem armazenamento configurado, loga o resumo de forma estruturada
 *   e responde stored:false — sem fingir persistência;
 * - compra/renovação de plano PRO registra o direito de ativação
 *   (hash, sem PII — src/lib/pro-server.ts) e reembolso/chargeback/
 *   cancelamento revoga; o Mural lê o estado vivo da API da Cakto.
 *
 * GET exige o mesmo token (não expõe "configured" publicamente).
 */

import { NextResponse } from 'next/server';
import { createHash, timingSafeEqual } from 'crypto';
import { looksLikeCaktoEvent } from '@/lib/cakto';
import { extractCaktoWebhookRecord } from '@/lib/cakto-webhook';
import { recordCaktoWebhookEvent } from '@/lib/cakto-webhook-store';
import { applyProWebhook } from '@/lib/pro-server';
import { remoteMode } from '@/lib/remote-store';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/** Teto do corpo aceito (payloads da Cakto são pequenos) */
const MAX_BODY_BYTES = 64 * 1024;

/** Comparação em tempo constante via digest (sem vazar tamanho) */
function tokenMatches(received: string, expected: string): boolean {
  const a = createHash('sha256').update(received).digest();
  const b = createHash('sha256').update(expected).digest();
  return timingSafeEqual(a, b);
}

type AuthResult = 'ok' | 'unauthorized' | 'not_configured';

function authenticate(request: Request): AuthResult {
  const expected = process.env.CAKTO_WEBHOOK_TOKEN;
  if (!expected) return 'not_configured';

  const url = new URL(request.url);
  const bearer = request.headers.get('authorization');
  const candidates = [
    url.searchParams.get('key'),
    request.headers.get('x-cakto-token'),
    bearer?.toLowerCase().startsWith('bearer ')
      ? bearer.slice('bearer '.length).trim()
      : null,
  ].filter((c): c is string => Boolean(c));

  return candidates.some((c) => tokenMatches(c, expected))
    ? 'ok'
    : 'unauthorized';
}

function authError(result: Exclude<AuthResult, 'ok'>) {
  return result === 'not_configured'
    ? NextResponse.json({ error: 'webhook_not_configured' }, { status: 503, headers: { 'Cache-Control': 'no-store' } })
    : NextResponse.json({ error: 'unauthorized' }, { status: 401, headers: { 'Cache-Control': 'no-store' } });
}

export async function POST(request: Request) {
  const auth = authenticate(request);
  if (auth !== 'ok') return authError(auth);

  const declared = Number(request.headers.get('content-length') ?? '0');
  if (Number.isFinite(declared) && declared > MAX_BODY_BYTES) {
    return NextResponse.json({ error: 'payload_too_large' }, { status: 413, headers: { 'Cache-Control': 'no-store' } });
  }

  let raw: string;
  try {
    raw = await request.text();
  } catch {
    return NextResponse.json({ error: 'invalid_body' }, { status: 400, headers: { 'Cache-Control': 'no-store' } });
  }
  if (Buffer.byteLength(raw, 'utf8') > MAX_BODY_BYTES) {
    return NextResponse.json({ error: 'payload_too_large' }, { status: 413, headers: { 'Cache-Control': 'no-store' } });
  }

  let payload: unknown;
  try {
    payload = JSON.parse(raw);
  } catch {
    return NextResponse.json({ error: 'invalid_json' }, { status: 400, headers: { 'Cache-Control': 'no-store' } });
  }

  if (!looksLikeCaktoEvent(payload)) {
    return NextResponse.json({ error: 'invalid_shape' }, { status: 422, headers: { 'Cache-Control': 'no-store' } });
  }

  const record = extractCaktoWebhookRecord(payload);
  const result = await recordCaktoWebhookEvent(record);
  // Direito PRO (grant/revoke) — resultado sem PII, só o estado.
  const pro = await applyProWebhook(payload).catch(() => 'error' as const);

  // Log estruturado sem PII (visível nos logs da Vercel). Quando não há
  // armazenamento, este log é o único registro — e a resposta diz isso.
  console.log('[cakto-webhook]', JSON.stringify({
    ...record,
    stored: result.stored,
    duplicate: result.duplicate,
    storage: result.storage,
    pro,
  }));

  return NextResponse.json(
    {
      received: true,
      event: record.event,
      stored: result.stored,
      duplicate: result.duplicate,
      pro,
    },
    {
      headers: {
        'X-Cakto-Webhook-Stored': result.stored ? 'true' : 'false',
        'Cache-Control': 'no-store',
      },
    },
  );
}

export async function GET(request: Request) {
  const auth = authenticate(request);
  if (auth !== 'ok') return authError(auth);
  // Diagnóstico só para quem tem o token
  return NextResponse.json(
    { ok: true, configured: true, storage: remoteMode() },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}
