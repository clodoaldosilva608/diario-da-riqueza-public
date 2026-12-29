/**
 * founder-showcase — regras PURAS do Mural dos Fundadores público.
 *
 * O mural exibido na landing tem apenas duas camadas, nesta ordem:
 * 1. FUNDADOR OURO — o próprio criador/operador do projeto em evidência
 *    permanente (solicitação explícita do operador): card especial com
 *    coroa, sempre em primeiro lugar.
 * 2. REAIS — fundadores vindos da Cakto via /api/founders (assinaturas
 *    ativas ou em atraso dentro da carência), com a regra
 *    anti-inadimplência aplicada no servidor.
 *
 * Nenhum nome, contagem, mês ou recorrência é inventado: sem apoiadores
 * reais, o mural mostra só o criador e um estado vazio honesto.
 * Nomes repetidos aparecem uma única vez.
 *
 * Seguro para importar em client e server (zero dependências, zero IO).
 */

import type { FounderEntry } from '@/lib/cakto';

/* ============================== FUNDADOR OURO ============================== */

/**
 * Nome público do Fundador Ouro (formato de privacidade do mural).
 * É o operador/criador do Diário da Riqueza — exibido em destaque,
 * sempre como primeiro nome do mural e do ticker.
 */
export const FOUNDER_OURO_NAME = 'Clodoaldo S.';

/** Meses de histórico do Fundador Ouro (entra junto com o projeto) */
export const FOUNDER_OURO_MONTHS_BACK = 10;

/* ============================== MESES (pt-BR) ============================== */

const MONTHS_PT = [
  'jan', 'fev', 'mar', 'abr', 'mai', 'jun',
  'jul', 'ago', 'set', 'out', 'nov', 'dez',
] as const;

/**
 * Rótulo do mês "backOffset" meses antes de `now` ("out/2026" para 0).
 * Usa dia 1 do mês para evitar rolagem de fim de mês (31 mar − 1 mês).
 */
export function monthLabelOffset(now: number, backOffset: number): string {
  const d = new Date(now);
  const target = new Date(d.getFullYear(), d.getMonth() - backOffset, 1);
  return `${MONTHS_PT[target.getMonth()]}/${target.getFullYear()}`;
}

/* ============================== MONTAGEM DO MURAL ============================== */

/** Camada de um nome no mural */
export type FounderTier = 'ouro' | 'real';

/** Entrada de exibição do mural (superset de FounderEntry) */
export interface WallDisplayEntry {
  name: string;
  /** mês/ano de entrada ("mar/2026") */
  since: string;
  /** nº da recorrência (1 = primeira mensalidade) */
  period: number;
  /** true só para assinaturas reais em atraso dentro da carência */
  pending: boolean;
  tier: FounderTier;
}

/**
 * Monta a lista de exibição do mural: Fundador Ouro (criador) →
 * fundadores reais da Cakto (sem duplicar nomes já presentes).
 * Sem apoiadores reais, retorna apenas o criador — a UI mostra o
 * estado vazio honesto a partir disso.
 */
export function wallDisplayEntries(
  real: readonly FounderEntry[],
  now: number,
): WallDisplayEntry[] {
  const entries: WallDisplayEntry[] = [
    {
      name: FOUNDER_OURO_NAME,
      since: monthLabelOffset(now, FOUNDER_OURO_MONTHS_BACK),
      period: FOUNDER_OURO_MONTHS_BACK + 1,
      pending: false,
      tier: 'ouro',
    },
  ];

  const seen = new Set<string>([FOUNDER_OURO_NAME]);

  for (const f of real) {
    const name = typeof f?.name === 'string' ? f.name.trim() : '';
    if (!name || seen.has(name)) continue;
    seen.add(name);
    entries.push({ ...f, name, tier: 'real' });
  }

  return entries;
}

/** Total de nomes exibidos no mural (criador + fundadores reais exclusivos) */
export function wallDisplayCount(real: readonly FounderEntry[], now: number): number {
  return wallDisplayEntries(real, now).length;
}
