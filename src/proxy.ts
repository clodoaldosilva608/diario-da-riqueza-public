import { NextRequest, NextResponse } from 'next/server';
import { CANONICAL_HOST, shouldRedirectToCanonical } from '@/lib/host-redirect';

/**
 * Proxy (convenção do Next 16, substitui o antigo middleware.ts):
 * redireciona SOMENTE o host legado conhecido para o canônico.
 * Localhost, previews e /api/* nunca são redirecionados.
 */
export function proxy(req: NextRequest) {
  if (!shouldRedirectToCanonical(req.headers.get('host'), req.nextUrl.pathname)) {
    return NextResponse.next();
  }
  const url = req.nextUrl.clone();
  url.protocol = 'https:';
  url.host = CANONICAL_HOST;
  url.port = '';
  return NextResponse.redirect(url, 308);
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'],
};
