import type { XPEvent } from '@/types';

/**
 * XP concedido pela criação de um registro do diário (saveEntry):
 * +50 registro_dia, +40 pratica, bônus streak — todos com a data do
 * registro. Ao excluir o registro, esses eventos saem junto (senão o
 * XP fica órfão e o total nunca volta). Eventos de outras ações no
 * mesmo dia (estudo/meta/desafio) e XP de exemplo × real não se misturam.
 */
const ENTRY_XP_TYPES = new Set(['registro_dia', 'pratica', 'streak']);

export function xpEventIdsForEntry(
  events: XPEvent[],
  date: string,
  exemplo: boolean,
): number[] {
  return events
    .filter(
      (e) =>
        e.id !== undefined &&
        e.date === date &&
        ENTRY_XP_TYPES.has(e.type) &&
        Boolean(e.exemplo) === exemplo,
    )
    .map((e) => e.id as number);
}
