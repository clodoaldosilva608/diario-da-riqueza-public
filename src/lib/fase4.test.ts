/**
 * Testes da Fase 4 (lançamento): redirect de host, percentuais somando
 * 100 (maior resto) e reversão de XP ao excluir registro.
 * bun test src/lib/fase4.test.ts
 */
import { describe, expect, test } from 'bun:test';

import { shouldRedirectToCanonical } from './host-redirect';
import { roundedPercents } from './panel';
import { xpEventIdsForEntry } from '@/db/xp-revert';
import type { XPEvent } from '@/types';

describe('shouldRedirectToCanonical', () => {
  test('host legado redireciona (com/sem porta, caixa alta)', () => {
    expect(shouldRedirectToCanonical('diario-da-riqueza.vercel.app', '/')).toBe(true);
    expect(shouldRedirectToCanonical('diario-da-riqueza.vercel.app:443', '/landing')).toBe(true);
    expect(shouldRedirectToCanonical('DIARIO-DA-RIQUEZA.VERCEL.APP', '/privacidade')).toBe(true);
  });
  test('canônico, localhost e preview NÃO redirecionam', () => {
    expect(shouldRedirectToCanonical('diariodariqueza.vercel.app', '/')).toBe(false);
    expect(shouldRedirectToCanonical('localhost:3000', '/')).toBe(false);
    expect(shouldRedirectToCanonical('127.0.0.1:3000', '/')).toBe(false);
    expect(shouldRedirectToCanonical('diario-git-feat-x.vercel.app', '/')).toBe(false);
    expect(shouldRedirectToCanonical('meudominio.com.br', '/')).toBe(false);
    expect(shouldRedirectToCanonical(null, '/')).toBe(false);
  });
  test('/api/* nunca redireciona, nem no host legado', () => {
    expect(shouldRedirectToCanonical('diario-da-riqueza.vercel.app', '/api')).toBe(false);
    expect(shouldRedirectToCanonical('diario-da-riqueza.vercel.app', '/api/cakto/webhook')).toBe(false);
  });
});

describe('roundedPercents (maior resto)', () => {
  test('soma exatamente 100 onde o round ingênuo somava 101', () => {
    // 1/3+1/3+1/3 -> round daria 33+33+33=99; terços desiguais clássicos:
    expect(roundedPercents([1, 1, 1]).reduce((a, b) => a + b, 0)).toBe(100);
    const parts = roundedPercents([335, 335, 330]);
    expect(parts.reduce((a, b) => a + b, 0)).toBe(100);
    expect(parts).toEqual([34, 33, 33]); // maior resto primeiro, empate pela ordem
  });
  test('casos simples e degenerados', () => {
    expect(roundedPercents([50, 50])).toEqual([50, 50]);
    expect(roundedPercents([100])).toEqual([100]);
    expect(roundedPercents([])).toEqual([]);
    expect(roundedPercents([0, 0])).toEqual([0, 0]);
    expect(roundedPercents([9700 - 2970, 2970]).reduce((a, b) => a + b, 0)).toBe(100);
  });
});

describe('xpEventIdsForEntry (reversão ao excluir registro)', () => {
  const ev = (p: Partial<XPEvent>): XPEvent => ({
    id: 1, type: 'registro_dia', amount: 50, date: '2026-12-28',
    createdAt: '2026-12-28T12:00:00.000Z', ...p,
  });
  test('remove registro/prática/streak do dia, preserva resto', () => {
    const events = [
      ev({ id: 1 }),
      ev({ id: 2, type: 'pratica', amount: 40 }),
      ev({ id: 3, type: 'streak', amount: 10 }),
      ev({ id: 4, type: 'estudo', amount: 30 }), // outra ação no mesmo dia
      ev({ id: 5, date: '2026-12-27' }), // outro dia
      ev({ id: 6, exemplo: true }), // demo não é do registro real
    ];
    expect(xpEventIdsForEntry(events, '2026-12-28', false)).toEqual([1, 2, 3]);
  });
  test('registro de exemplo só reverte XP de exemplo', () => {
    const events = [ev({ id: 1 }), ev({ id: 6, exemplo: true })];
    expect(xpEventIdsForEntry(events, '2026-12-28', true)).toEqual([6]);
  });
});
