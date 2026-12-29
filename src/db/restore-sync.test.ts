/// <reference types="bun-types" />
/**
 * Regressões da Fase 2 (auditoria A1/A2) com Dexie REAL sobre
 * fake-indexeddb (devDependency leve, só para teste):
 * - restoreDump substitui o estado (inclusive tabelas v4) sem misturar
 *   registros antigos, preserva backups locais/handle e rejeita dump
 *   malformado antes de limpar qualquer coisa;
 * - applyMergedDump aplica o merge inteiro, inclusive o perfil
 *   (db.profile faltava na transação) e tabelas por uid (índice v5).
 */
import { beforeAll, beforeEach, describe, expect, test } from 'bun:test';

type DbModule = typeof import('./index');
type ApplyModule = typeof import('../lib/sync/apply');

let dbMod: DbModule;
let applyMod: ApplyModule;

beforeAll(async () => {
  await import('fake-indexeddb/auto');
  dbMod = await import('./index');
  applyMod = await import('../lib/sync/apply');
});

beforeEach(async () => {
  await dbMod.db.delete();
  await dbMod.db.open();
});

const NOW = '2026-12-29T00:00:00.000Z';

function profile(name: string, updatedAt = NOW) {
  return {
    id: 'profile' as const,
    name,
    journalName: 'Diário',
    yearGoal: 10000,
    targetDate: '2027-12-31',
    createdAt: NOW,
    updatedAt,
  };
}

function dream(uid: string, title: string) {
  return { uid, title, achieved: false, createdAt: NOW, updatedAt: NOW };
}

function entry(date: string, practice: string) {
  return {
    uid: `uid-${date}`,
    date,
    exerciseDone: false,
    income: 0,
    expense: 0,
    practice,
    xpEarned: 0,
    createdAt: NOW,
    updatedAt: NOW,
  };
}

describe('restoreDump (A2)', () => {
  test('substitui todas as tabelas restauráveis, inclusive as v4', async () => {
    const { db, restoreDump } = dbMod;
    // Estado antigo que NÃO pode sobreviver à restauração
    await db.profile.put(profile('Antigo'));
    const oldDreamId = await db.dreams.add(dream('uid-antigo', 'Sonho antigo'));
    await db.entries.add(entry('2026-01-01', 'prática antiga'));
    await db.attachments.add({
      entryDate: '2026-01-01', name: 'velho.png', mime: 'image/png',
      dataUrl: 'data:,velho', createdAt: NOW,
    });
    await db.dreamDeposits.add({
      dreamId: oldDreamId, amount: 10, date: '2026-01-01', createdAt: NOW,
    });
    await db.importBatches.add({
      fileName: 'velho.ofx', format: 'ofx', imported: 1, skipped: 0, importedAt: NOW,
    });
    await db.challengeCompletions.put({
      key: 'desafio-velho:2026-W01', challengeId: 'desafio-velho',
      periodKey: '2026-W01', completedAt: NOW, xpAwarded: 10,
    });
    await db.achievements.put({ key: 'velha', unlockedAt: NOW, seen: true });
    // Rede de segurança local: deve ser PRESERVADA
    await db.backups.add({ createdAt: NOW, label: 'local', data: '{}' });
    await db.handles.put({ key: 'root', handle: {}, name: 'pasta', savedAt: NOW });

    await restoreDump({
      version: 1,
      exportedAt: NOW,
      profile: [profile('Restaurado')],
      dreams: [{ id: 7, ...dream('uid-novo', 'Sonho restaurado') }],
      goals: [],
      budget: [],
      studies: [],
      entries: [{ id: 3, ...entry('2026-02-02', 'prática restaurada') }],
      attachments: [{
        id: 5, entryDate: '2026-02-02', name: 'novo.png', mime: 'image/png',
        dataUrl: 'data:,novo', createdAt: NOW,
      }],
      xpEvents: [],
      achievements: [{ key: 'nova', unlockedAt: NOW, seen: false }],
      // dump.backups é ignorado de propósito (histórico local preservado)
      backups: [{ id: 99, createdAt: NOW, label: 'do-dump', data: '{}' }],
      templates: [],
      deletedLog: [{
        key: 'dreams:uid-apagado', table: 'dreams',
        uid: 'uid-apagado', deletedAt: NOW,
      }],
      dreamDeposits: [{
        id: 11, dreamId: 7, dreamUid: 'uid-novo', amount: 50,
        date: '2026-02-02', createdAt: NOW,
      }],
      importBatches: [{
        id: 12, fileName: 'novo.csv', format: 'csv',
        imported: 2, skipped: 0, importedAt: NOW,
      }],
      challengeCompletions: [{
        key: 'desafio-novo:2026-W05', challengeId: 'desafio-novo',
        periodKey: '2026-W05', completedAt: NOW, xpAwarded: 20,
      }],
    });

    expect((await db.profile.get('profile'))?.name).toBe('Restaurado');
    expect((await db.dreams.toArray()).map((d) => d.title)).toEqual(['Sonho restaurado']);
    expect((await db.entries.toArray()).map((e) => e.date)).toEqual(['2026-02-02']);
    expect((await db.attachments.toArray()).map((a) => a.name)).toEqual(['novo.png']);
    expect((await db.dreamDeposits.toArray()).map((d) => d.amount)).toEqual([50]);
    expect((await db.importBatches.toArray()).map((b) => b.fileName)).toEqual(['novo.csv']);
    expect((await db.challengeCompletions.toArray()).map((c) => c.challengeId))
      .toEqual(['desafio-novo']);
    expect((await db.achievements.toArray()).map((a) => a.key)).toEqual(['nova']);
    expect((await db.deletedLog.toArray()).map((t) => t.key)).toEqual(['dreams:uid-apagado']);
    // Preservados: backup local e handle da pasta deste dispositivo
    expect((await db.backups.toArray()).map((b) => b.label)).toEqual(['local']);
    expect((await db.handles.get('root'))?.name).toBe('pasta');
  });

  test('backup antigo sem tabelas v4 restaura e elas terminam vazias', async () => {
    const { db, restoreDump } = dbMod;
    await db.dreamDeposits.add({ dreamId: 1, amount: 10, date: '2026-01-01', createdAt: NOW });
    await db.importBatches.add({
      fileName: 'velho.ofx', format: 'ofx', imported: 1, skipped: 0, importedAt: NOW,
    });
    await db.entries.add(entry('2026-01-01', 'antiga'));

    // Dump mínimo estilo antigo: só algumas tabelas, sem uid nos sonhos
    await restoreDump({
      version: 1,
      profile: [profile('Do backup antigo')],
      dreams: [{ title: 'Sonho antigo', achieved: false, createdAt: NOW }],
    });

    expect((await db.profile.get('profile'))?.name).toBe('Do backup antigo');
    const dreams = await db.dreams.toArray();
    expect(dreams).toHaveLength(1);
    expect(dreams[0]?.uid).toBeTruthy(); // ensureUids preencheu
    expect(await db.dreamDeposits.count()).toBe(0);
    expect(await db.importBatches.count()).toBe(0);
    expect(await db.challengeCompletions.count()).toBe(0);
    expect(await db.entries.count()).toBe(0);
  });

  test('dump malformado é rejeitado antes de limpar qualquer tabela', async () => {
    const { db, restoreDump, validateFullDump } = dbMod;
    await db.profile.put(profile('Intacto'));
    await db.dreams.add(dream('uid-sentinela', 'Sentinela'));

    const malformed: unknown[] = [
      null,
      'não é objeto',
      { version: 2, dreams: [] },
      { dreams: [] }, // sem version
      { version: 1, exportedAt: 123 },
      { version: 1, dreams: 'não é lista' },
      { version: 1, dreams: [42] },
      { version: 1, dreams: [{ id: '7', title: 'id string' }] },
      { version: 1, dreams: [{ id: 1 }, { id: 1 }] }, // id duplicado
      { version: 1, achievements: [{ unlockedAt: NOW, seen: true }] }, // sem key
      { version: 1, profile: [{ name: 'sem id' }] },
      {
        version: 1,
        entries: [{ date: '2026-01-01' }, { date: '2026-01-01' }],
      },
    ];
    for (const bad of malformed) {
      await expect(restoreDump(bad)).rejects.toThrow(/inválid/i);
    }

    // Nada foi limpo/gravado pelas tentativas inválidas
    expect((await db.profile.get('profile'))?.name).toBe('Intacto');
    expect((await db.dreams.toArray()).map((d) => d.title)).toEqual(['Sentinela']);

    // Validação pura: backup antigo mínimo e chave desconhecida passam
    expect(validateFullDump({ version: 1 }).version).toBe(1);
    expect(
      validateFullDump({ version: 1, tabelaDoFuturo: [{ x: 1 }] }).version,
    ).toBe(1);
  });
});

describe('applyMergedDump (A1)', () => {
  test('aplica perfil, tabelas por uid, entries, XP, conquistas e depósitos', async () => {
    const { db } = dbMod;
    const { applyMergedDump } = applyMod;

    await db.profile.put(profile('Local', '2026-01-01T00:00:00.000Z'));
    const localDreamId = await db.dreams.add(dream('uid-d1', 'Sonho local'));
    await db.entries.add(entry('2026-01-01', 'prática local'));
    await db.xpEvents.add({
      type: 'registro_dia', amount: 50, date: '2026-01-01',
      description: 'dia', createdAt: NOW,
    });
    await db.dreamDeposits.add({
      dreamId: localDreamId, dreamUid: 'uid-d1', amount: 10,
      date: '2026-01-01', createdAt: '2026-01-01T10:00:00.000Z',
    });

    const stats = await applyMergedDump({
      version: 1,
      exportedAt: NOW,
      profile: [profile('Da nuvem', '2026-06-01T00:00:00.000Z')],
      dreams: [
        dream('uid-d1', 'Sonho atualizado'),
        dream('uid-d2', 'Sonho novo da nuvem'),
      ],
      goals: [{
        uid: 'uid-g1', category: 'financeira', title: 'Meta',
        currentValue: 0, status: 'ativa', createdAt: NOW, updatedAt: NOW,
      }],
      budget: [{
        uid: 'uid-b1', type: 'receita', category: 'salario',
        description: 'Salário', value: 1000, date: '2026-01-05',
        frequency: 'mensal', createdAt: NOW, updatedAt: NOW,
      }],
      studies: [{
        uid: 'uid-s1', area: 'financas', topic: 'CDI',
        status: 'nao_iniciado', progress: 0, createdAt: NOW, updatedAt: NOW,
      }],
      templates: [{
        uid: 'uid-t1', name: 'Modelo', exerciseDone: false,
        createdAt: NOW, updatedAt: NOW,
      }],
      entries: [
        entry('2026-01-01', 'prática atualizada'),
        entry('2026-01-02', 'dia novo'),
      ],
      xpEvents: [
        // duplicado (mesmo fingerprint) + novo
        {
          type: 'registro_dia', amount: 50, date: '2026-01-01',
          description: 'dia', createdAt: NOW,
        },
        {
          type: 'estudo', amount: 30, date: '2026-01-02',
          description: 'CDI', createdAt: NOW,
        },
      ],
      achievements: [{ key: 'primeiro-dia', unlockedAt: NOW, seen: false }],
      deletedLog: [{
        key: 'goals:uid-apagada', table: 'goals',
        uid: 'uid-apagada', deletedAt: NOW,
      }],
      dreamDeposits: [
        // duplicado do depósito local + novo no sonho que veio da nuvem
        {
          dreamId: 999, dreamUid: 'uid-d1', amount: 10,
          date: '2026-01-01', createdAt: '2026-01-01T10:00:00.000Z',
        },
        {
          dreamId: 998, dreamUid: 'uid-d2', amount: 25,
          date: '2026-01-02', createdAt: '2026-01-02T10:00:00.000Z',
        },
      ],
    });

    // Perfil: o caso que quebrava sem db.profile na transação
    expect((await db.profile.get('profile'))?.name).toBe('Da nuvem');
    const dreams = await db.dreams.toArray();
    expect(dreams.map((d) => d.title).sort())
      .toEqual(['Sonho atualizado', 'Sonho novo da nuvem']);
    // id local do sonho existente é preservado
    expect(dreams.find((d) => d.uid === 'uid-d1')?.id).toBe(localDreamId);
    expect(await db.goals.count()).toBe(1);
    expect(await db.budget.count()).toBe(1);
    expect(await db.studies.count()).toBe(1);
    expect(await db.templates.count()).toBe(1);
    const entries = await db.entries.orderBy('date').toArray();
    expect(entries.map((e) => e.practice))
      .toEqual(['prática atualizada', 'dia novo']);
    expect(await db.xpEvents.count()).toBe(2); // sem duplicar XP
    expect(await db.achievements.count()).toBe(1);
    expect(await db.deletedLog.count()).toBe(1);
    const deposits = await db.dreamDeposits.toArray();
    expect(deposits).toHaveLength(2);
    const newDream = dreams.find((d) => d.uid === 'uid-d2');
    expect(deposits.find((d) => d.amount === 25)?.dreamId).toBe(newDream?.id);
    expect(stats.added).toBeGreaterThan(0);
    expect(stats.updated).toBeGreaterThan(0);
    expect(stats.droppedDeposits).toBe(0);

    // Perfil mais velho não sobrescreve o local
    const stats2 = await applyMergedDump({
      version: 1,
      exportedAt: NOW,
      profile: [profile('Velho', '2025-01-01T00:00:00.000Z')],
    });
    expect((await db.profile.get('profile'))?.name).toBe('Da nuvem');
    expect(stats2.keptLocal).toBe(1);
  });
});
