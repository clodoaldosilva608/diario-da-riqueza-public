/**
 * Layout do painel /admin (grupo protegido) — exige sessão válida
 * (redireciona a /admin/login caso contrário) e renderiza a casca
 * profissional (AdminShell): header fixo com menu hambúrguer e gaveta
 * lateral sofisticada em qualquer tela, sem scroll horizontal.
 * Totalmente desacoplado do app principal.
 */

import { LogOut } from 'lucide-react';
import { requireAdmin } from '@/lib/admin-auth';
import { logoutAction } from '../actions';
import { AdminShell } from './nav';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'Painel — Diário da Riqueza',
  robots: { index: false, follow: false },
};

export default async function AdminDashLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  await requireAdmin();

  const logout = (
    <form action={logoutAction}>
      <button
        type="submit"
        className="flex h-11 w-full items-center gap-3 rounded-2xl px-3 text-sm font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground sm:w-auto sm:border sm:border-border sm:bg-card sm:shadow-sm sm:hover:border-gold/50"
      >
        <LogOut className="h-4 w-4 shrink-0" aria-hidden="true" />
        Sair
      </button>
    </form>
  );

  return <AdminShell logout={logout}>{children}</AdminShell>;
}
