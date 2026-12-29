/**
 * Consolidação de domínio — lógica pura (testável sem Next).
 *
 * Só o host LEGADO conhecido redireciona para o canônico. Qualquer outro
 * host passa direto: localhost/dev, previews da Vercel (*.vercel.app de
 * preview), domínio customizado futuro e /api/* (webhook/cron precisam
 * ser testáveis no host onde foram chamados).
 *
 * Porquê consolidar: o app é local-first — localStorage/IndexedDB vivem
 * POR ORIGEM; quem alterna entre os dois endereços aparece como usuário
 * novo. O 308 preserva caminho + query (ex.: /landing).
 */

export const CANONICAL_HOST = 'diariodariqueza.vercel.app';
export const LEGACY_HOST = 'diario-da-riqueza.vercel.app';

/** true somente para o host legado conhecido, fora de /api/*. */
export function shouldRedirectToCanonical(host: string | null, pathname: string): boolean {
  if (!host) return false;
  // Host pode vir com porta — compara só o nome, em minúsculas.
  const name = host.toLowerCase().split(':')[0];
  if (name !== LEGACY_HOST) return false;
  if (pathname === '/api' || pathname.startsWith('/api/')) return false;
  return true;
}
