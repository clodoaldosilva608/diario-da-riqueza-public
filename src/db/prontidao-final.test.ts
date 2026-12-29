/// <reference types="bun-types" />
/**
 * Prontidão final (29/12/2026) — regressões com Dexie REAL sobre
 * fake-indexeddb:
 * - wipe apaga TODAS as tabelas (inclusive handles) e todo o
 *   localStorage do app (cofre/senha lembrada, push, aparelho, store);
 * - dump NÃO embute a tabela de backups (sem aninhamento) e o
 *   roundtrip dump→JSON→restore preserva o estado;
 * - XP: meta/estudo de exemplo não concede XP real, reabrir→concluir
 *   não refarma (real), bônus de streak ignora entradas de exemplo;
 * - dashboard do vault Obsidian soma só dados reais;
 * - upgrade Dexie v4→v5 com fixture v4 real (sem uid / uid duplicado).
 */
import { beforeAll, beforeEach, describe, expect, test } from 'bun:test';

type DbModule = typeof import('./index');
type ActionsModule = typeof import('./actions');
type VaultModule = typeof import('../obsidian/vault');

let dbMod: DbModule;
let actions: ActionsModule;
let vault: VaultModule;

const storage = new Map<string, string>();

beforeAll(async () => {
  await import('fake-indexeddb/auto');
  // localStorage mínimo p/ wipeAllData (ambiente bun não tem DOM)
  (globalThis as Record<string, unknown>).localStorage = {
    getItem: (k: string) => storage.get(k) ?? null,
    setItem: (k: string, v: string) => void storage.set(k, v),
    removeItem: (k: string) => void storage.delete(k),
  };
  dbMod = await import('./index');
  actions = await import('./actions');
  vault = await import('../obsidian/vault');
});

beforeEach(async () => {
  storage.clear();
  await dbMod.db.delete();
  await dbMod.db.open();
});

const NOW = '2026-12-29T00:00:00.000Z';

function entry(date: string, exemplo = false) {
  return {
    uid: `uid-${date}`,
    date,
    exerciseDone: false,
    income: 0,
    expense: 0,
    practice: 'prática',
    xpEarned: 0,
    createdAt: NOW,
    updatedAt: NOW,
    ...(exemplo ? { exemplo: true } : {}),
  };
}

describe('wipeAllData completo', () => {
  test('limpa handles e todo o localStorage do app', async () => {
    const { db } = dbMod;
    await db.profile.put({
      id: 'profile', name: 'A', journalName: 'D', yearGoal: 1,
      targetDate: '2027-01-01', createdAt: NOW, updatedAt: NOW,
    });
    await db.handles.put({ key: 'root', handle: {}, name: 'pasta', savedAt: NOW });
    await db.backups.add({ createdAt: NOW, label: 'b', data: '{}' });
    for (const key of dbMod.WIPE_LOCAL_STORAGE_KEYS) storage.set(key, 'x');
    storage.set('chave-de-outro-app', 'fica');

    await dbMod.wipeAllData();

    expect(await db.profile.count()).toBe(0);
    expect(await db.handles.count()).toBe(0);
    expect(await db.backups.count()).toBe(0);
    for (const key of dbMod.WIPE_LOCAL_STORAGE_KEYS) {
      expect(storage.has(key)).toBe(false);
    }
    // Não apaga o que não é do app
    expect(storage.get('chave-de-outro-app')).toBe('fica');
  });
});

describe('backup sem aninhamento', () => {
  test('dump exclui backups e roundtrip dump→JSON→restore preserva', async () => {
    const { db } = dbMod;
    await db.profile.put({
      id: 'profile', name: 'Maria', journalName: 'Diário', yearGoal: 50000,
      targetDate: '2027-12-31', createdAt: NOW, updatedAt: NOW,
    });
    await db.entries.add(entry('2026-12-28'));
    await db.backups.add({
      createdAt: NOW, label: 'antigo',
      data: JSON.stringify({ version: 1, backups: [{ data: 'aninhado' }] }),
    });

    const dump = await dbMod.dumpAll();
    expect(dump.backups).toBeUndefined();
    const json = JSON.stringify(dump);
    expect(json).not.toContain('aninhado');

    // Apaga o estado e restaura do JSON
    await db.entries.clear();
    await db.profile.clear();
    await dbMod.restoreDump(JSON.parse(json));

    expect((await db.profile.get('profile'))?.name).toBe('Maria');
    expect(await db.entries.count()).toBe(1);
    // Histórico local de backups preservado na restauração
    expect(await db.backups.count()).toBe(1);
  });
});

describe('XP de exemplo e farm', () => {
  test('meta de exemplo não concede XP; real concede 1x (sem farm)', async () => {
    const { db } = dbMod;
    const exId = await db.goals.add({
      category: 'financeira', title: 'Meta exemplo', currentValue: 0,
      status: 'ativa', createdAt: NOW, exemplo: true,
    });
    const r1 = await actions.updateGoal(exId, { status: 'concluida' });
    expect(r1.xpGained).toBe(0);
    expect(await db.xpEvents.count()).toBe(0);

    const realId = await db.goals.add({
      category: 'financeira', title: 'Meta real', currentValue: 0,
      status: 'ativa', createdAt: NOW,
    });
    expect((await actions.updateGoal(realId, { status: 'concluida' })).xpGained).toBe(25);
    await actions.updateGoal(realId, { status: 'ativa' });
    expect((await actions.updateGoal(realId, { status: 'concluida' })).xpGained).toBe(0);
    const metaXp = (await db.xpEvents.toArray()).filter((e) => e.type === 'meta');
    expect(metaXp).toHaveLength(1);
  });

  test('estudo de exemplo não concede XP; real concede 1x (sem farm)', async () => {
    const { db } = dbMod;
    const exId = await db.studies.add({
      area: 'financas', topic: 'Tema exemplo', status: 'estudando',
      progress: 50, createdAt: NOW, exemplo: true,
    });
    expect((await actions.updateStudy(exId, { status: 'concluido' })).xpGained).toBe(0);
    expect(await db.xpEvents.count()).toBe(0);

    const realId = await db.studies.add({
      area: 'financas', topic: 'Tema real', status: 'estudando',
      progress: 50, createdAt: NOW,
    });
    expect((await actions.updateStudy(realId, { progress: 100 })).xpGained).toBe(30);
    await actions.updateStudy(realId, { status: 'estudando', progress: 50 });
    expect((await actions.updateStudy(realId, { status: 'concluido' })).xpGained).toBe(0);
    const studyXp = (await db.xpEvents.toArray()).filter((e) => e.type === 'estudo');
    expect(studyXp).toHaveLength(1);
  });

  test('bônus de streak ignora entradas de exemplo', async () => {
    const { db } = dbMod;
    // 6 dias de exemplo imediatamente anteriores a hoje: se contassem,
    // o registro de hoje fecharia streak 7 e ganharia bônus +10.
    for (let i = 6; i >= 1; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      await db.entries.add(entry(iso, true));
    }
    const today = dbMod.todayISO();
    const result = await actions.saveEntry({
      date: today, exerciseDone: false, income: 0, expense: 0, practice: 'fiz',
    });
    expect(result.xpGained).toBe(90); // 50 registro + 40 prática, sem bônus
    expect((await db.xpEvents.toArray()).some((e) => e.type === 'streak')).toBe(false);
  });
});

describe('vault Obsidian sem exemplo', () => {
  test('dashboard soma XP/streak só de dados reais', () => {
    const today = dbMod.todayISO();
    const files = vault.buildVaultFiles({
      profile: undefined,
      entries: [entry(today), entry('2026-12-01', true)],
      budget: [],
      goals: [],
      dreams: [],
      studies: [],
      xpEvents: [
        { type: 'registro_dia', amount: 50, date: today, createdAt: NOW },
        { type: 'registro_dia', amount: 999, date: today, createdAt: NOW, exemplo: true },
      ],
      achievements: [],
      templates: [],
      deletedLog: [],
      deviceId: 'teste',
      geradoEm: NOW,
    });
    const dashboard = files.find((f) => f.content.includes('XP total'));
    expect(dashboard).toBeDefined();
    expect(dashboard!.content).toContain('**XP total:** 50');
    expect(dashboard!.content).toContain('**Entradas no diário:** 1');
  });
});

describe('upgrade Dexie v4→v5', () => {
  test('fixture v4 real: preserva dados e where(uid) funciona', async () => {
    const Dexie = (await import('dexie')).default;
    await dbMod.db.delete();

    // Banco v4 de verdade: só version(4), schema idêntico ao histórico
    class V4 extends Dexie {
      goals!: import('dexie').Table<Record<string, unknown>, number>;
      entries!: import('dexie').Table<Record<string, unknown>, number>;
      constructor() {
        super('diario_da_riqueza');
        this.version(4).stores({
          profile: 'id',
          dreams: '++id, achieved, createdAt',
          goals: '++id, category, status, createdAt, deadline',
          budget: '++id, type, category, date, frequency',
          studies: '++id, area, status, progress, createdAt',
          entries: '++id, &date, year, createdAt',
          attachments: '++id, entryDate',
          xpEvents: '++id, type, date, createdAt',
          achievements: 'key, unlockedAt',
          backups: '++id, createdAt',
          templates: '++id, name, createdAt',
          handles: 'key',
          deletedLog: 'key, deletedAt',
          dreamDeposits: '++id, dreamId, date',
          importBatches: '++id, importedAt',
          challengeCompletions: 'key, completedAt',
        });
      }
    }
    const v4 = new V4();
    await v4.open();
    await v4.goals.bulkAdd([
      { category: 'financeira', title: 'Sem uid', currentValue: 0, status: 'ativa', createdAt: NOW },
      { uid: 'dup', category: 'saude', title: 'Dup A', currentValue: 0, status: 'ativa', createdAt: NOW },
      { uid: 'dup', category: 'saude', title: 'Dup B', currentValue: 0, status: 'ativa', createdAt: NOW },
    ]);
    await v4.entries.add({ date: '2026-12-20', exerciseDone: false, income: 0, expense: 0, practice: 'x', xpEarned: 0, createdAt: NOW, updatedAt: NOW });
    v4.close();

    // Abre com o DB atual (v5): upgrade não pode perder nada
    await dbMod.db.open();
    expect(dbMod.db.verno).toBe(5);
    expect(await dbMod.db.goals.count()).toBe(3);
    expect(await dbMod.db.entries.count()).toBe(1);
    // Índice uid (não-único) aceita duplicado legado e where funciona
    const dups = await dbMod.db.goals.where('uid').equals('dup').toArray();
    expect(dups.map((g) => g.title).sort()).toEqual(['Dup A', 'Dup B']);
    // ensureUids preenche quem não tinha
    await dbMod.ensureUids();
    const semUid = await dbMod.db.goals.filter((g) => !g.uid).count();
    expect(semUid).toBe(0);
  });
});
