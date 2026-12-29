import { NextResponse } from 'next/server';
import { validateProToken } from '@/lib/pro-server';
import { clientIpFromHeaders, createRateLimiter } from '@/lib/rate-limit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * POST /api/pro/validate { token, deviceId }
 * Revalidação periódica: assinatura + registro ainda ativo (revogação
 * por reembolso/chargeback/cancelamento alcança o aparelho aqui).
 */
const limiter = createRateLimiter({ limit: 60, windowMs: 10 * 60 * 1000 });

function json(body: unknown, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: { 'Cache-Control': 'no-store' },
  });
}

export async function POST(req: Request) {
  const limit = limiter.check(clientIpFromHeaders(req.headers));
  if (!limit.allowed) return json({ ok: false }, 429);
  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return json({ ok: false }, 400);
  }
  const token = typeof body.token === 'string' ? body.token : '';
  const deviceId = typeof body.deviceId === 'string' ? body.deviceId.trim() : '';
  if (!token || !deviceId) return json({ ok: false }, 400);
  const activation = await validateProToken(token, deviceId);
  if (!activation) return json({ ok: false, active: false });
  return json({ ok: true, active: true, ...activation });
}
