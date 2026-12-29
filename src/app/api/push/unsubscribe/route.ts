import { NextResponse } from 'next/server';
import { removeSubscriptionWithProof } from '@/lib/push-store';
import {
  clientIpFromHeaders,
  createRateLimiter,
  readBodyTextCapped,
} from '@/lib/rate-limit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * POST /api/push/unsubscribe — remove a inscrição deste navegador.
 * Corpo: { endpoint, auth } (auth = chave da própria inscrição, prova
 * mínima de posse — auditoria A7). Também aceita { endpoint, keys:
 * { auth } }. Endpoint inexistente responde ok (idempotente, sem
 * vazar existência); prova errada → 403 e nada é removido.
 */

const limiter = createRateLimiter({ limit: 20, windowMs: 10 * 60 * 1000 });
const MAX_BODY_BYTES = 2048;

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
    const record =
      body && typeof body === 'object' ? (body as Record<string, unknown>) : {};
    const endpoint = typeof record.endpoint === 'string' ? record.endpoint : '';
    const keys =
      record.keys && typeof record.keys === 'object'
        ? (record.keys as Record<string, unknown>)
        : undefined;
    const auth =
      typeof record.auth === 'string'
        ? record.auth
        : typeof keys?.auth === 'string'
          ? keys.auth
          : undefined;
    if (!endpoint || endpoint.length > 500 || !endpoint.startsWith('https://')) {
      return NextResponse.json({ ok: false, error: 'endpoint ausente' }, { status: 400, headers: { 'Cache-Control': 'no-store' } });
    }
    const result = await removeSubscriptionWithProof(endpoint, auth);
    if (result === 'forbidden') {
      return NextResponse.json(
        { ok: false, error: 'Prova de inscrição inválida.' },
        { status: 403, headers: { 'Cache-Control': 'no-store' } },
      );
    }
    return NextResponse.json({ ok: true }, { headers: { 'Cache-Control': 'no-store' } });
  } catch {
    return NextResponse.json({ ok: false, error: 'Corpo inválido.' }, { status: 400, headers: { 'Cache-Control': 'no-store' } });
  }
}
