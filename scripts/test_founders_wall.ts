/**
 * test_founders_wall.ts — testes do mural de fundadores e das métricas
 * do painel (puros, sem rede):
 * - founder-showcase: mural só com criador + apoiadores reais (nenhum
 *   nome/contagem fictício), Fundador Ouro em primeiro lugar, estado
 *   vazio honesto e merge com assinaturas reais sem duplicar;
 * - metrics do dashboard: série de receita mensal (zero-fill),
 *   ticket médio e MRR estimado.
 *
 * Executar: bun scripts/test_founders_wall.ts
 */

let passed = 0;
let failed = 0;
const failures: string[] = [];

function check(name: string, cond: boolean) {
  if (cond) {
    passed += 1;
  } else {
    failed += 1;
    failures.push(name);
    console.error(`  ✗ ${name}`);
  }
}

import type { FounderEntry } from '../src/lib/cakto';
import {
  FOUNDER_OURO_MONTHS_BACK, FOUNDER_OURO_NAME, monthLabelOffset,
  wallDisplayCount, wallDisplayEntries,
} from '../src/lib/founder-showcase';
import {
  averageTicket, monthlyRevenueSeries, mrrEstimate,
} from '../src/app/admin/(dash)/metrics';

/* ============================== MURAL: SÓ REAIS ============================== */

console.log('== founder-showcase: sem nomes fictícios ==');
// agora fixo: 2/out/2026 (data do desenvolvimento)
const now = new Date(2026, 9, 2).getTime();
check('mês corrente', monthLabelOffset(now, 0) === 'out/2026');
check('mês anterior', monthLabelOffset(now, 1) === 'set/2026');
check('10 meses atrás', monthLabelOffset(now, 10) === 'dez/2025');
check('11 meses atrás', monthLabelOffset(now, 11) === 'nov/2025');

/* ============================== MURAL: MONTAGEM ============================== */

console.log('== wallDisplayEntries (montagem do mural) ==');
const empty: FounderEntry[] = [];
const wall0 = wallDisplayEntries(empty, now);
check('sem reais, mural só tem o criador (estado vazio honesto)', wall0.length === 1);
check('Fundador Ouro é o primeiro e único sem reais',
  wall0[0]!.name === FOUNDER_OURO_NAME && wall0[0]!.tier === 'ouro');
check('Ouro com 11 meses de história (dez/2025)', wall0[0]!.since === 'dez/2025' && wall0[0]!.period === FOUNDER_OURO_MONTHS_BACK + 1);
check('Ouro nunca pendente', wall0[0]!.pending === false);
check('nenhuma camada fictícia/comunidade', wall0.every((e) => e.tier === 'ouro'));

const real: FounderEntry[] = [
  { name: FOUNDER_OURO_NAME, since: 'out/2026', period: 1, pending: false }, // colide com o criador
  { name: 'Helena V.', since: 'set/2026', period: 2, pending: false },
  { name: 'Fulano P.', since: 'out/2026', period: 1, pending: true },
  { name: 'Helena V.', since: 'set/2026', period: 2, pending: false },        // duplicado real
  { name: '', since: 'out/2026', period: 1, pending: false },                 // nome vazio: fora
  { name: '   ', since: 'out/2026', period: 1, pending: false },              // só espaços: fora
];
const wall1 = wallDisplayEntries(real, now);
check('real que colide com o criador não duplica',
  wall1.filter((e) => e.name === FOUNDER_OURO_NAME).length === 1);
check('reais entram após o criador com tier "real"',
  wall1[1]!.name === 'Helena V.' && wall1[1]!.tier === 'real'
  && wall1[2]!.name === 'Fulano P.' && wall1[2]!.tier === 'real');
check('total = criador + 2 reais exclusivos', wall1.length === 3);
check('pendente real preserva o selo', wall1.some((e) => e.name === 'Fulano P.' && e.pending && e.tier === 'real'));
check('nome vazio/espaços é ignorado', !wall1.some((e) => e.name.trim() === ''));
check('sem duplicatas no mural montado', new Set(wall1.map((e) => e.name)).size === wall1.length);
check('wallDisplayCount confere', wallDisplayCount(real, now) === 3 && wallDisplayCount(empty, now) === 1);

/* ============================== MÉTRICAS DO DASHBOARD ============================== */

console.log('== metrics: série mensal, ticket médio, MRR ==');
const series0 = monthlyRevenueSeries([], now, 6);
check('6 buckets mesmo sem vendas', series0.length === 6);
check('rótulos dos últimos 6 meses', series0.map((b) => b.label).join(',') === 'mai/26,jun/26,jul/26,ago/26,set/26,out/26');
check('buckets zerados quando sem vendas', series0.every((b) => b.value === 0 && b.count === 0));

const iso = (y: number, m: number, d: number) => new Date(y, m, d, 12).toISOString();
const orders = [
  { status: 'approved', amount: 15, createdAt: iso(2026, 8, 15) }, // set/2026
  { status: 'approved', amount: 5, createdAt: iso(2026, 8, 20) },  // set/2026
  { status: 'pending', amount: 50, createdAt: iso(2026, 8, 3) },   // ignorado (não aprovado)
  { status: 'approved', amount: 9.9, createdAt: iso(2026, 9, 1) }, // out/2026
  { status: 'approved', amount: 99, createdAt: iso(2026, 3, 10) }, // fora da janela (abr/2026)
  { status: 'refused', amount: 7, createdAt: 'data inválida' },    // ignorado
];
const series1 = monthlyRevenueSeries(orders, now, 6);
check('soma por mês correta', series1.find((b) => b.label === 'set/26')?.value === 20);
check('contagem por mês correta', series1.find((b) => b.label === 'set/26')?.count === 2);
check('outubro recebe a recorrência', series1.find((b) => b.label === 'out/26')?.value === 9.9);
check('pedido fora da janela é ignorado', series1.every((b) => b.value !== 99));
check('meses sem vendas permanecem zerados', series1.find((b) => b.label === 'mai/26')?.value === 0);

check('ticket médio é sem janela: (15+5+9.9+99)/4', Math.abs(averageTicket(orders as never) - (15 + 5 + 9.9 + 99) / 4) < 1e-9);
check('ticket médio vazio = 0', averageTicket([]) === 0);
check('ticket médio ignora não aprovados', Math.abs(averageTicket([
  { status: 'approved', amount: 10 },
  { status: 'pending', amount: 90 },
] as never) - 10) < 1e-9);
check('MRR 0 com 0 assinaturas', mrrEstimate(0) === 0);
check('MRR 3 × 9,90', Math.abs(mrrEstimate(3) - 29.7) < 1e-9);
check('MRR não negativo', mrrEstimate(-2) === 0);

/* ============================== RESULTADO ============================== */

console.log('==========================================');
console.log(`RESULTADO: ${passed} passaram, ${failed} falharam`);
console.log('==========================================');
if (failed > 0) {
  console.error('Falhas:', failures.join(' | '));
  process.exit(1);
}
