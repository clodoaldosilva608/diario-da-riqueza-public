'use client';

/**
 * AdminShell — casca profissional do painel /admin.
 *
 * Menu hambúrguer com gaveta lateral sofisticada (overlay com blur,
 * animação suave, fecha ao navegar/Esc/clique fora, foco gerenciado e
 * scroll do fundo travado) em qualquer tamanho de tela: nada de faixa
 * de navegação rolável na horizontal. Header fixo enxuto com o título
 * da seção atual; conteúdo centralizado com largura máxima elegante e
 * zero scroll horizontal da página.
 */

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  BarChart3, CreditCard, Crown, ExternalLink, Megaphone, Newspaper,
  Package, Settings, Users, Wallet, Webhook, X,
} from 'lucide-react';

const GROUPS = [
  {
    label: 'Visão geral',
    items: [
      { href: '/admin', label: 'Dashboard', icon: BarChart3 },
      { href: '/admin/noticias', label: 'Notícias', icon: Newspaper },
    ],
  },
  {
    label: 'Financeiro',
    items: [
      { href: '/admin/vendas', label: 'Vendas', icon: CreditCard },
      { href: '/admin/assinaturas', label: 'Assinaturas', icon: Wallet },
      { href: '/admin/fundadores', label: 'Fundadores', icon: Crown },
      { href: '/admin/clientes', label: 'Clientes', icon: Users },
      { href: '/admin/produtos', label: 'Produtos', icon: Package },
    ],
  },
  {
    label: 'Operação',
    items: [
      { href: '/admin/webhooks', label: 'Webhooks', icon: Webhook },
      { href: '/admin/divulgacao', label: 'Divulgação', icon: Megaphone },
      { href: '/admin/configuracoes', label: 'Configurações', icon: Settings },
    ],
  },
] as const;

type NavItem = (typeof GROUPS)[number]['items'][number];
const ALL: NavItem[] = GROUPS.flatMap((g) => [...g.items]);

function isActive(pathname: string, href: string): boolean {
  return href === '/admin' ? pathname === '/admin' : pathname.startsWith(href);
}

function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <span className="flex min-w-0 items-center gap-2.5">
      <span
        aria-hidden="true"
        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-gold-light to-gold font-display text-sm font-black text-black shadow-[0_6px_18px_-6px_var(--gold)]"
      >
        DR
      </span>
      <span className="min-w-0 leading-tight">
        <span className="block truncate font-display text-base font-black tracking-tight">
          Painel <span className="gold-gradient-text">DR</span>
        </span>
        {!compact ? (
          <span className="block truncate text-[11px] text-muted-foreground">
            Diário da Riqueza · operação
          </span>
        ) : null}
      </span>
    </span>
  );
}

export function AdminShell({
  children,
  logout,
}: {
  children: React.ReactNode;
  logout: React.ReactNode;
}) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const burgerRef = useRef<HTMLButtonElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const drawerRef = useRef<HTMLElement>(null);

  const current = ALL.find((i) => isActive(pathname, i.href));

  const close = useCallback((restoreFocus = true) => {
    setOpen(false);
    if (restoreFocus) burgerRef.current?.focus();
  }, []);

  // Esc fecha; Tab fica preso dentro da gaveta; fundo não rola.
  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    closeRef.current?.focus();

    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.preventDefault();
        close();
        return;
      }
      if (e.key !== 'Tab' || !drawerRef.current) return;
      const focusables = drawerRef.current.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled])',
      );
      if (focusables.length === 0) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    }
    document.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      document.removeEventListener('keydown', onKey);
    };
  }, [open, close]);

  return (
    <div className="min-h-dvh overflow-x-clip bg-muted/20">
      {/* ================= HEADER ================= */}
      <header className="sticky top-0 z-40 border-b border-border/70 bg-background/85 backdrop-blur-xl">
        <div className="mx-auto flex h-16 w-full max-w-6xl items-center gap-2 px-3 sm:gap-3 sm:px-6">
          <button
            ref={burgerRef}
            type="button"
            onClick={() => setOpen(true)}
            aria-expanded={open}
            aria-controls="admin-drawer"
            aria-label="Abrir menu do painel"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-border bg-card shadow-sm transition-all hover:border-gold/50 hover:shadow focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold active:scale-95"
          >
            <span aria-hidden="true" className="flex flex-col items-start gap-[5px]">
              <span className="h-[2px] w-5 rounded-full bg-foreground" />
              <span className="h-[2px] w-3.5 rounded-full bg-gold" />
              <span className="h-[2px] w-5 rounded-full bg-foreground" />
            </span>
          </button>

          <Link href="/admin" aria-label="Painel DR — Dashboard" className="min-w-0">
            <Brand compact />
          </Link>

          <span aria-hidden="true" className="mx-1 hidden h-6 w-px bg-border sm:block" />
          <p className="min-w-0 flex-1 truncate text-sm font-semibold text-muted-foreground">
            {current?.label ?? 'Painel'}
          </p>

          <a
            href="/"
            target="_blank"
            rel="noopener noreferrer"
            className="flex h-11 shrink-0 items-center gap-1.5 rounded-2xl border border-border bg-card px-3 text-sm font-medium text-muted-foreground shadow-sm transition-colors hover:border-gold/50 hover:text-foreground"
          >
            <ExternalLink className="h-4 w-4" aria-hidden="true" />
            <span className="hidden sm:inline">Ver o site</span>
          </a>
          <div className="hidden shrink-0 sm:block">{logout}</div>
        </div>
      </header>

      {/* ================= OVERLAY + GAVETA ================= */}
      <div
        aria-hidden="true"
        onClick={() => close()}
        className={`fixed inset-0 z-50 bg-black/55 backdrop-blur-sm transition-opacity duration-300 ${
          open ? 'opacity-100' : 'pointer-events-none opacity-0'
        }`}
      />
      <aside
        ref={drawerRef}
        id="admin-drawer"
        role="dialog"
        aria-modal="true"
        aria-label="Menu do painel"
        aria-hidden={!open}
        className={`fixed inset-y-0 left-0 z-50 flex w-[min(20rem,88vw)] flex-col border-r border-border bg-card shadow-[24px_0_60px_-24px_rgba(0,0,0,0.55)] transition-[transform,visibility] duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] ${
          open ? 'visible translate-x-0' : 'invisible -translate-x-full'
        }`}
      >
        <div className="flex items-center justify-between gap-2 border-b border-border/70 px-5 py-4">
          <Brand />
          <button
            ref={closeRef}
            type="button"
            onClick={() => close()}
            aria-label="Fechar menu"
            tabIndex={open ? 0 : -1}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-border text-muted-foreground transition-colors hover:border-gold/50 hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <nav
          aria-label="Navegação do painel"
          className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 py-4"
        >
          {GROUPS.map((group) => (
            <div key={group.label} className="mb-5 last:mb-0">
              <p className="px-3 pb-2 text-[11px] font-bold uppercase tracking-[0.14em] text-muted-foreground/80">
                {group.label}
              </p>
              <ul className="space-y-1">
                {group.items.map(({ href, label, icon: Icon }) => {
                  const active = isActive(pathname, href);
                  return (
                    <li key={href}>
                      <Link
                        href={href}
                        onClick={() => setOpen(false)}
                        aria-current={active ? 'page' : undefined}
                        tabIndex={open ? 0 : -1}
                        className={`group flex items-center gap-3 rounded-2xl px-3 py-2.5 text-sm font-medium transition-all focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold ${
                          active
                            ? 'bg-gradient-to-r from-gold/20 via-gold/10 to-transparent text-foreground shadow-[inset_0_0_0_1px_var(--gold)]'
                            : 'text-muted-foreground hover:bg-muted hover:text-foreground'
                        }`}
                      >
                        <span
                          aria-hidden="true"
                          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl transition-colors ${
                            active
                              ? 'bg-gradient-to-br from-gold-light to-gold text-black'
                              : 'bg-muted text-muted-foreground group-hover:text-gold'
                          }`}
                        >
                          <Icon className="h-[18px] w-[18px]" />
                        </span>
                        <span className="min-w-0 flex-1 truncate">{label}</span>
                        {active ? (
                          <span aria-hidden="true" className="h-2 w-2 shrink-0 rounded-full bg-gold" />
                        ) : null}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </nav>

        <div className="space-y-1 border-t border-border/70 px-3 py-4">
          <a
            href="/"
            target="_blank"
            rel="noopener noreferrer"
            tabIndex={open ? 0 : -1}
            className="flex items-center gap-3 rounded-2xl px-3 py-2.5 text-sm font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            <ExternalLink className="h-4 w-4 shrink-0" aria-hidden="true" />
            Ver o site
          </a>
          {logout}
        </div>
      </aside>

      {/* ================= CONTEÚDO ================= */}
      <main className="mx-auto w-full max-w-6xl min-w-0 px-4 py-6 sm:px-6 sm:py-8">
        {children}
      </main>

      <footer className="border-t border-border/70 px-4 py-6 text-center text-xs text-muted-foreground">
        Painel administrativo do Diário da Riqueza · dados via API Cakto · confidencial
      </footer>
    </div>
  );
}
