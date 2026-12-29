import { NextResponse } from 'next/server';
import { startProTrial } from '@/lib/pro-server';
import { clientIpFromHeaders, createRateLimiter } from '@/lib/rate-limit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** POST /api/pro/trial { deviceId } — trial PRO de 14 dias, sem cartão. */
const limiter = createRateLimiter({ limit: 10, windowMs: 10 * 60 * 1000 });

function json(body: unknown, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: { 'Cache-Control': 'no-store' },
  });
}

export async function POST(req: Request) {
  const limit = limiter.check(clientIpFromHeaders(req.headers));
  if (!limit.allowed) {
    return json({ ok: false, error: 'Muitas tentativas. Aguarde e tente de novo.' }, 429);
  }
  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return json({ ok: false, error: 'Dados inválidos.' }, 400);
  }
  const deviceId = typeof body.deviceId === 'string' ? body.deviceId.trim() : '';
  if (!deviceId || deviceId.length > 128) {
    return json({ ok: false, error: 'Dados inválidos.' }, 400);
  }
  const result = await startProTrial(deviceId);
  if (!result.ok) {
    if (result.reason === 'invalid') {
      return json({
        ok: false,
        error: 'O teste gratuito deste aparelho já foi usado. O plano grátis continua completo no núcleo — e o PRO pode ser ativado a qualquer momento.',
      }, 409);
    }
    return json({ ok: false, error: 'Teste indisponível no momento. Tente de novo em alguns minutos.' }, 503);
  }
  return json({ ok: true, ...result.activation });
}
