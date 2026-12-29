/**
 * /admin/login — porta do painel administrativo.
 *
 * Página pública (única do admin sem sessão): formulário de e-mail + senha
 * server-side. Sem env vars configuradas mostra aviso "painel não
 * configurado" (fail-closed) — nada de credenciais no bundle.
 */

import { cookies, } from 'next/headers';
import { redirect } from 'next/navigation';
import { KeyRound, ShieldAlert } from 'lucide-react';
import { loginAction } from '../actions';
import {
  adminConfigured, sessionTtlMs, verifySessionValueAsync,
} from '@/lib/admin-auth';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'Painel — Diário da Riqueza',
  robots: { index: false, follow: false },
};

export default async function AdminLoginPage({
  searchParams,
}: {
  searchParams: Promise<{ erro?: string }>;
}) {
  // Já logado → direto ao painel
  const store = await cookies();
  if (await verifySessionValueAsync(store.get('dr_admin')?.value)) {
    redirect('/admin');
  }
  const { erro } = await searchParams;

  return (
    <main className="relative flex min-h-dvh items-center justify-center overflow-x-clip bg-background px-4 py-10">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0">
        <div className="absolute -top-32 left-1/2 h-72 w-[36rem] max-w-none -translate-x-1/2 rounded-full bg-gold/15 blur-3xl" />
        <div className="absolute bottom-0 right-0 h-56 w-56 rounded-full bg-emerald-500/10 blur-3xl" />
      </div>
      <div className="relative w-full max-w-sm rounded-[2rem] border border-border bg-card/90 p-8 shadow-[0_32px_80px_-32px_rgba(0,0,0,0.5)] backdrop-blur">
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-3xl bg-gradient-to-br from-gold-light to-gold shadow-[0_14px_30px_-10px_var(--gold)]">
          <KeyRound className="h-8 w-8 text-black" aria-hidden="true" />
        </div>
        <h1 className="mt-5 text-center font-display text-2xl font-black tracking-tight">
          Painel administrativo
        </h1>
        <p className="mt-1 text-center text-sm text-muted-foreground">
          Diário da Riqueza — área restrita do operador
        </p>

        {!adminConfigured() ? (
          <div className="mt-6 rounded-3xl border border-amber-500/40 bg-amber-500/10 p-4 text-sm">
            <p className="flex items-center gap-2 font-semibold text-amber-500">
              <ShieldAlert className="h-4 w-4" aria-hidden="true" />
              Painel não configurado
            </p>
            <p className="mt-2 leading-relaxed text-muted-foreground">
              Defina <code className="font-mono text-xs">ADMIN_EMAIL</code>,{' '}
              <code className="font-mono text-xs">ADMIN_PASSWORD</code> e{' '}
              <code className="font-mono text-xs">ADMIN_SESSION_SECRET</code> nas
              variáveis de ambiente do servidor para habilitar o acesso.
            </p>
          </div>
        ) : (
          <form action={loginAction} className="mt-6 space-y-3">
            <div>
              <label
                htmlFor="email"
                className="mb-1.5 block text-sm font-semibold"
              >
                E-mail do operador
              </label>
              <input
                id="email"
                name="email"
                type="email"
                inputMode="email"
                autoComplete="username"
                required
                autoFocus
                className="h-12 w-full rounded-2xl border border-border bg-background px-4 text-sm outline-none transition-shadow focus:border-gold/60 focus:ring-4 focus:ring-gold/15"
                aria-describedby={erro ? 'login-erro' : undefined}
              />
            </div>
            <div>
              <label
                htmlFor="password"
                className="mb-1.5 block text-sm font-semibold"
              >
                Senha
              </label>
              <input
                id="password"
                name="password"
                type="password"
                autoComplete="current-password"
                required
                className="h-12 w-full rounded-2xl border border-border bg-background px-4 text-sm outline-none transition-shadow focus:border-gold/60 focus:ring-4 focus:ring-gold/15"
                aria-describedby={erro ? 'login-erro' : undefined}
              />
            </div>
            {erro ? (
              <p
                id="login-erro"
                role="alert"
                className="rounded-2xl border border-red-500/40 bg-red-500/10 p-3 text-sm text-red-500"
              >
                {erro === 'config'
                  ? 'Painel não configurado no servidor.'
                  : erro === 'rate'
                    ? 'Muitas tentativas. Aguarde alguns minutos e tente novamente.'
                    : 'E-mail ou senha incorretos. Tente novamente.'}
              </p>
            ) : null}
            <button
              type="submit"
              className="h-12 w-full rounded-2xl bg-gradient-to-br from-gold-light to-gold text-base font-bold text-black shadow-[0_14px_30px_-12px_var(--gold)] transition-all hover:shadow-[0_18px_36px_-12px_var(--gold)] active:scale-[0.99]"
            >
              Entrar no painel
            </button>
          </form>
        )}

        <p className="mt-6 text-center text-[11px] text-muted-foreground">
          Sessão expira em {Math.round(sessionTtlMs() / 3600000)} horas · acesso monitorado
        </p>
      </div>
    </main>
  );
}
