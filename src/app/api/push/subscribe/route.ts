import { NextResponse } from 'next/server';
import { isPushConfigured } from '@/lib/push';
import { upsertSubscription } from '@/lib/push-store';
import { validatePushSubscription } from '@/lib/push-validation';
import {
  clientIpFromHeaders,
  createRateLimiter,
  readBodyTextCapped,
} from '@/lib/rate-limit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * POST /api/push/subscribe — registra a inscrição deste navegador.
 * Corpo: { subscription: PushSubscriptionJSON }. Sem PII — só o
 * endpoint opaco do serviço de push + chaves públicas efêmeras.
 *
 * Segurança (auditoria A7, Fase 3): rate-limit por IP (janela em
 * memória por instância), corpo pequeno com teto, validação estrita
 * na entrada (host de push conhecido + chaves plausíveis) ANTES de
 * gravar, e teto de inscrições que recusa novos sem expulsar reais.
 */

const limiter = createRateLimiter({ limit: 20, windowMs: 10 * 60 * 1000 });
const MAX_BODY_BYTES = 4096;

export async function POST(req: Request) {
  const limit = limiter.check(clientIpFromHeaders(req.headers));
  if (!limit.allowed) {
    return NextResponse.json(
      { ok: false, error: 'Muitas requisições. Aguarde e tente de novo.' },
      { status: 429, headers: { 'Retry-After': String(limit.retryAfterSec), 'Cache-Control': 'no-store' } },
    );
  }
  try {
    const text = await readBodyTextCapped(req, MAX_BODY_BYTES);
    if (text === null) {
      return NextResponse.json(
        { ok: false, error: 'Corpo muito grande.' },
        { status: 413, headers: { 'Cache-Control': 'no-store' } },
      );
    }
    let body: unknown;
    try {
      body = JSON.parse(text);
    } catch {
      return NextResponse.json({ ok: false, error: 'Corpo inválido.' }, { status: 400, headers: { 'Cache-Control': 'no-store' } });
    }
    const subscription =
      body && typeof body === 'object'
        ? (body as Record<string, unknown>).subscription
        : undefined;
    const validated = validatePushSubscription(subscription);
    if (!validated.ok) {
      return NextResponse.json({ ok: false, error: validated.error }, { status: 400, headers: { 'Cache-Control': 'no-store' } });
    }
    if (!isPushConfigured()) {
      return NextResponse.json(
        { ok: false, error: 'Push não configurado no servidor.' },
        { status: 503, headers: { 'Cache-Control': 'no-store' } },
      );
    }
    const result = await upsertSubscription(validated.value);
    if (result.status === 'full') {
      return NextResponse.json(
        { ok: false, error: 'Limite de inscrições atingido. Tente mais tarde.' },
        { status: 503, headers: { 'Cache-Control': 'no-store' } },
      );
    }
    if (result.status !== 'ok') {
      return NextResponse.json({ ok: false, error: 'Inscrição inválida.' }, { status: 400, headers: { 'Cache-Control': 'no-store' } });
    }
    return NextResponse.json({ ok: true, total: result.total }, { headers: { 'Cache-Control': 'no-store' } });
  } catch {
    return NextResponse.json({ ok: false, error: 'Corpo inválido.' }, { status: 400, headers: { 'Cache-Control': 'no-store' } });
  }
}
