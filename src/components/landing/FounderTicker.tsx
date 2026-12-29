'use client';

/**
 * FounderTicker — faixa de atenção na landing page.
 *
 * Faixa full-width com linhas vermelhas (topo/baixo) exibindo os nomes
 * REAIS do Mural dos Fundadores em rolagem contínua (marquee CSS, sem
 * JS de animação). Pausa no hover e respeita prefers-reduced-motion.
 *
 * Dados honestos: Fundador Ouro (criador) + apoiadores reais vindos de
 * GET /api/founders — nenhum nome ou contagem inventado, nenhum selo
 * "ao vivo". Sem apoiadores reais, a faixa convida a primeira pessoa
 * fundadora. Enquanto carrega (ou se a API falhar), mostra só o criador.
 */

import { useEffect, useState } from 'react';
import { ArrowRight, Crown, Star } from 'lucide-react';
import type { FounderEntry } from '@/lib/cakto';
import { wallDisplayEntries } from '@/lib/founder-showcase';

interface FoundersResponse {
  founders?: FounderEntry[];
}

export function FounderTicker() {
  const [real, setReal] = useState<FounderEntry[]>([]);

  useEffect(() => {
    let alive = true;
    fetch('/api/founders')
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((d: FoundersResponse) => {
        if (alive) setReal(Array.isArray(d.founders) ? d.founders : []);
      })
      .catch(() => {
        if (alive) setReal([]);
      });
    return () => { alive = false; };
  }, []);

  const entries = wallDisplayEntries(real, Date.now());
  const realCount = entries.length - 1;
  // Com poucos fundadores o letreiro fica ESTÁTICO: repetir o mesmo nome
  // várias vezes para encher o marquee passa impressão inflada. A rolagem
  // contínua só entra quando há nomes suficientes para um loop honesto.
  const isStatic = entries.length < 4;
  const repeats = isStatic ? 1 : Math.max(1, Math.ceil(8 / entries.length));
  const loop = Array.from({ length: repeats }, () => entries).flat();

  return (
    <section
      aria-label="Fundadores que sustentam o projeto — lista em destaque"
      className="founder-ticker relative border-y-2 border-red-600/70 bg-gradient-to-r from-red-950/50 via-background to-red-950/50"
    >
      <h2 className="sr-only">Fundadores apoiando o Diário da Riqueza</h2>

      <div className="flex items-stretch">
        {/* Rótulo (sem selo "ao vivo": a lista é do mural, não tempo real) */}
        <div className="z-10 flex shrink-0 items-center gap-2.5 border-r border-red-600/40 bg-background/95 px-3 py-3 sm:px-4">
          <Crown className="h-4 w-4 shrink-0 text-gold" aria-hidden="true" />
          <div className="leading-tight">
            <p className="whitespace-nowrap text-[11px] font-bold uppercase tracking-widest text-red-400">
              Fundadores
            </p>
            <p className="whitespace-nowrap text-[11px] font-semibold text-gold">
              {realCount === 0
                ? 'mural aberto'
                : realCount === 1
                  ? '1 apoiador real'
                  : `${realCount} apoiadores reais`}
            </p>
          </div>
        </div>

        {/* Trilho do marquee (conteúdo duplicado para loop sem emenda) */}
        <div className="relative min-w-0 flex-1 overflow-hidden">
          <div className={`${isStatic ? '' : 'founder-ticker-track '}flex w-max items-center py-2`}>
            {(isStatic ? [0] : [0, 1]).map((dup) => (
              <ul
                key={dup}
                aria-hidden={dup === 1}
                className="flex items-center"
              >
                {loop.map((entry, i) => (
                  <li
                    key={`${dup}-${i}`}
                    className="flex items-center gap-2 whitespace-nowrap px-4 text-sm"
                  >
                    {entry.tier === 'ouro' ? (
                      <Crown className="h-4 w-4 shrink-0 text-gold" aria-hidden="true" />
                    ) : (
                      <Star className="h-3 w-3 shrink-0 text-gold/40" aria-hidden="true" />
                    )}
                    <span
                      className={
                        entry.tier === 'ouro'
                          ? 'font-display text-base font-black text-gold'
                          : 'font-medium text-foreground/85'
                      }
                    >
                      {entry.name}
                    </span>
                    {entry.tier === 'ouro' ? (
                      <span className="rounded-full border border-gold/50 bg-gold/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-gold">
                        Fundador Ouro
                      </span>
                    ) : null}
                  </li>
                ))}
                <li className="flex items-center gap-2 whitespace-nowrap px-4 text-sm font-medium text-foreground/85">
                  <Star className="h-3 w-3 shrink-0 text-gold/40" aria-hidden="true" />
                  {realCount === 0
                    ? 'Seja a primeira pessoa apoiadora fundadora'
                    : 'Seja a próxima pessoa apoiadora fundadora'}
                </li>
              </ul>
            ))}
          </div>
          {/* Bordas de esmaecimento */}
          <div
            className="pointer-events-none absolute inset-y-0 left-0 w-10 bg-gradient-to-r from-background to-transparent"
            aria-hidden="true"
          />
          <div
            className="pointer-events-none absolute inset-y-0 right-0 w-10 bg-gradient-to-l from-background to-transparent"
            aria-hidden="true"
          />
        </div>

        {/* CTA */}
        <a
          href="#fundadores"
          className="z-10 hidden shrink-0 items-center gap-1.5 border-l border-red-600/40 bg-background/95 px-4 text-xs font-bold uppercase tracking-wider text-gold transition-colors hover:bg-gold/10 md:flex"
          aria-label="Ver o Mural dos Fundadores e virar apoiador"
        >
          Seja fundador
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </a>
      </div>
    </section>
  );
}
