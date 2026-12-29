import { NextResponse } from 'next/server';
import { activatePro } from '@/lib/pro-server';
import { clientIpFromHeaders, createRateLimiter } from '@/lib/rate-limit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * POST /api/pro/activate { email, orderId, deviceId }
 * Ativa/recupera o PRO com e-mail da compra + código do pedido.
 * Erro genérico para credencial inválida (anti-enumeração), rate-limit
 * por IP. Nenhum dado do usuário é tocado aqui.
 */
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
  const email = typeof body.email === 'string' ? body.email.trim() : '';
  const orderId = typeof body.orderId === 'string' ? body.orderId.trim() : '';
  const deviceId = typeof body.deviceId === 'string' ? body.deviceId.trim() : '';
  if (!email.includes('@') || email.length > 254 || !orderId || orderId.length > 128
    || !deviceId || deviceId.length > 128) {
    return json({ ok: false, error: 'Confira o e-mail da compra e o código do pedido.' }, 400);
  }
  const result = await activatePro(email, orderId, deviceId);
  if (!result.ok) {
    if (result.reason === 'device_limit') {
      return json({
        ok: false,
        error: 'Limite de 3 aparelhos atingido para esta compra. Fale com o suporte para liberar um aparelho.',
      }, 409);
    }
    if (result.reason === 'not_configured' || result.reason === 'no_storage') {
      return json({ ok: false, error: 'Ativação indisponível no momento. Tente de novo em alguns minutos.' }, 503);
    }
    return json({
      ok: false,
      error: 'Não encontramos uma compra PRO ativa com esses dados. Confira o e-mail e o código do pedido do e-mail de confirmação da Cakto.',
    }, 404);
  }
  return json({ ok: true, ...result.activation });
}
