/**
 * Diário da Riqueza — Banco de dados local (Dexie / IndexedDB)
 *
 * Arquitetura local-first: TODOS os dados vivem no navegador do usuário.
 * Nenhum dado sai do dispositivo. Backups e exportações vão para a pasta
 * escolhida pelo usuário via File System Access API.
 */

import Dexie, { type Table } from 'dexie';
import type {
  Profile,
  Dream,
  Goal,
  BudgetEntry,
  Study,
  DiaryEntry,
  Attachment,
  XPEvent,
  AchievementRecord,
  LocalBackup,
  EntryTemplate,
  DeletedLogEntry,
  DreamDeposit,
  ImportBatch,
  ChallengeCompletion,
} from '@/types';

/** Handle da pasta raiz persistido no IndexedDB (structured-cloneable no Chromium) */
export interface StoredHandle {
  key: string; // 'root'
  handle: unknown; // FileSystemDirectoryHandle
  name: string;
  savedAt: string;
}

/**
 * Flag localStorage de "dados de exemplo já semeados alguma vez" (seed.ts).
 * - seedExampleData grava '1' → auto-seed do boot não repete;
 * - clearExampleData mantém '1' → exemplos apagados não voltam sozinhos;
 * - wipeAllData remove → re-onboarding semeia novamente.
 */
export const SEED_EXAMPLES_FLAG = 'dr_seeded_examples';

/**
 * Chaves de localStorage com dado do usuário neste dispositivo.
 * wipeAllData remove TODAS (a UI promete "todos os dados apagados
 * deste dispositivo"): cofre de sync (vaultId + senha lembrada),
 * inscrição push, id do aparelho, último sync do vault, avisos
 * dispensados, banner de exemplos e a store persistida (zustand).
 */
export const WIPE_LOCAL_STORAGE_KEYS = [
  SEED_EXAMPLES_FLAG,
  'dr_sync_vault',
  'dr_pro_entitlement',
  'dr_pro_autosync',
  'dr_push_subscription',
  'dr_device_id',
  'dr_vault_last_sync',
  'dr_announcements_dismissed_v1',
  'dr_exemplo_banner_ok',
  'diario-da-riqueza',
] as const;

export class DiarioRiquezaDB extends Dexie {
  profile!: Table<Profile, string>;
  dreams!: Table<Dream, number>;
  goals!: Table<Goal, number>;
  budget!: Table<BudgetEntry, number>;
  studies!: Table<Study, number>;
  entries!: Table<DiaryEntry, number>;
  attachments!: Table<Attachment, number>;
  xpEvents!: Table<XPEvent, number>;
  achievements!: Table<AchievementRecord, string>;
  backups!: Table<LocalBackup, number>;
  templates!: Table<EntryTemplate, number>;
  handles!: Table<StoredHandle, string>;
  /** Tombstones de deleção — sync multi-dispositivo sem ressurreição */
  deletedLog!: Table<DeletedLogEntry, string>;
  /** Depósitos nos cofrinhos dos sonhos (piggy banks) */
  dreamDeposits!: Table<DreamDeposit, number>;
  /** Lotes de importação de extratos OFX/CSV */
  importBatches!: Table<ImportBatch, number>;
  /** Resgates de desafios (XP único por desafio/semana) */
  challengeCompletions!: Table<ChallengeCompletion, string>;

  constructor() {
    super('diario_da_riqueza');
    // v2: createdAt indexado em studies/templates (necessário para orderBy)
    // v3: + deleted_log (tombstones do sync Obsidian)
    // v4: + dreamDeposits (cofrinhos), importBatches (extratos),
    //      challengeCompletions (desafios da semana)
    // v5: + índice `uid` nas tabelas sincronizáveis. Sem ele,
    //      applyMergedDump (src/lib/sync/apply.ts) quebrava em
    //      where('uid') com SchemaError ("KeyPath uid ... is not
    //      indexed") — o Dexie exige índice para where(). Índice
    //      NÃO-único de propósito: registros antigos podem não ter
    //      uid (ensureUids preenche) e duplicidade legada não pode
    //      impedir o upgrade do banco do usuário.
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
    this.version(5).stores({
      profile: 'id',
      dreams: '++id, uid, achieved, createdAt',
      goals: '++id, uid, category, status, createdAt, deadline',
      budget: '++id, uid, type, category, date, frequency',
      studies: '++id, uid, area, status, progress, createdAt',
      entries: '++id, uid, &date, year, createdAt',
      attachments: '++id, entryDate',
      xpEvents: '++id, type, date, createdAt',
      achievements: 'key, unlockedAt',
      backups: '++id, createdAt',
      templates: '++id, uid, name, createdAt',
      handles: 'key',
      deletedLog: 'key, deletedAt',
      dreamDeposits: '++id, dreamId, date',
      importBatches: '++id, importedAt',
      challengeCompletions: 'key, completedAt',
    });
  }
}

export const db = new DiarioRiquezaDB();

/* ============================== HELPERS DE DATA ============================== */

export function todayISO(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate(),
  ).padStart(2, '0')}`;
}

export function isoYear(iso: string): number {
  return parseInt(iso.slice(0, 4), 10);
}

/* ============================== CURRÍCULO INICIAL ============================== */

/** Biblioteca de estudos semeada no onboarding — Finanças e Negócios */
export const SEED_STUDIES: Array<Pick<Study, 'area' | 'topic' | 'description'>> = [
  // ---- Finanças ----
  { area: 'financas', topic: 'Reserva de Emergência', description: 'Por que 6 meses de despesas mudam sua vida' },
  { area: 'financas', topic: 'Juros Compostos', description: 'A força mais poderosa do universo aplicada ao dinheiro' },
  { area: 'financas', topic: 'CDI', description: 'A taxa base dos investimentos de renda fixa no Brasil' },
  { area: 'financas', topic: 'CDB', description: 'Certificados de Depósito Bancário, garantia FGC e liquidez' },
  { area: 'financas', topic: 'Tesouro Direto', description: 'Selic, IPCA+ e Prefixados: quando usar cada um' },
  { area: 'financas', topic: 'Ações', description: 'Como analisar empresas e comprar pedaços de negócios' },
  { area: 'financas', topic: 'FIIs', description: 'Fundos de Imóveis Comerciais: renda mensal e dividendos' },
  { area: 'financas', topic: 'Diversificação', description: 'Alocação de ativos e proteção contra volatilidade' },
  { area: 'financas', topic: 'Impostos e IR', description: 'Tributação de investimentos e como ser eficiente' },
  { area: 'financas', topic: 'Independência Financeira', description: 'Regra dos 4% e a matemática da liberdade' },
  // ---- Negócios ----
  { area: 'negocios', topic: 'Vendas: Fundamentos', description: 'Espiral de vendas e a arte de servir o cliente' },
  { area: 'negocios', topic: 'Marketing Digital', description: 'Canais, funis e presença online que gera demanda' },
  { area: 'negocios', topic: 'Produto e Oferta', description: 'Como criar ofertas irresistíveis' },
  { area: 'negocios', topic: 'Precificação', description: 'Margem, valor percebido e psicologia do preço' },
  { area: 'negocios', topic: 'Copywriting', description: 'Textos que vendem: gatilhos e estrutura' },
  { area: 'negocios', topic: 'Tráfego Pago', description: 'Meta Ads e Google Ads: investimento com retorno' },
  { area: 'negocios', topic: 'Funil de Vendas', description: 'Da atenção à recompra: desenho do funil' },
  { area: 'negocios', topic: 'Atendimento e Pós-venda', description: 'Retenção é o novo crescimento' },
  { area: 'negocios', topic: 'Branding Pessoal', description: 'Autoridade e reputação como ativos' },
  { area: 'negocios', topic: 'Escala e Processos', description: 'Sistemas, delegação e crescimento sustentável' },
];

/* ============================== SYNC HELPERS ==============================
 *
 * Identidade estável entre dispositivos: o `id` do Dexie é auto-incremento
 * e difere em cada aparelho. O `uid` (UUID gerado na criação) é quem conecta
 * registros entre dispositivos, arquivos do vault e tombstones.
 */

export const SYNC_TABLES = ['entries', 'goals', 'budget', 'studies', 'dreams', 'templates'] as const;
export type SyncTable = (typeof SYNC_TABLES)[number];

/** UUID com fallback para navegadores sem crypto.randomUUID */
export function newUid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

/** Garante que todo registro sincronizável tenha uid + updatedAt (idempotente) */
export async function ensureUids(): Promise<void> {
  const now = new Date().toISOString();
  const jobs: Array<Promise<unknown>> = [];
  const patch = <T extends { uid?: string; updatedAt?: string; createdAt: string }>(
    table: Table<T, number>,
    rows: T[],
  ) => {
    const missing = rows.filter((r) => !r.uid);
    if (missing.length === 0) return;
    const fixed = missing.map((r) => ({
      ...r,
      uid: newUid(),
      updatedAt: r.updatedAt ?? r.createdAt ?? now,
    }));
    jobs.push(table.bulkPut(fixed));
  };
  const [entries, goals, budget, studies, dreams, templates] = await Promise.all([
    db.entries.toArray(), db.goals.toArray(), db.budget.toArray(),
    db.studies.toArray(), db.dreams.toArray(), db.templates.toArray(),
  ]);
  patch(db.entries, entries);
  patch(db.goals, goals);
  patch(db.budget, budget);
  patch(db.studies, studies);
  patch(db.dreams, dreams);
  patch(db.templates, templates);
  await Promise.all(jobs);
}

/** Registra tombstone (chamado nas deleções p/ merge entre dispositivos) */
export async function logDeletion(table: SyncTable, uid: string | undefined): Promise<void> {
  if (!uid) return; // registro nunca sincronizado — ninguém precisa saber
  await db.deletedLog.put({
    key: `${table}:${uid}`,
    table,
    uid,
    deletedAt: new Date().toISOString(),
  });
}

/* ============================== SEED / RESET ============================== */

const DEFAULT_TEMPLATE: Omit<EntryTemplate, 'id'> = {
  name: 'Dia produtivo padrão',
  wakeTime: '05:30',
  exercise: 'Treino na academia',
  exerciseDone: true,
  meals: 'Alimentação limpa, sem açúcar',
  studyTopic: 'Finanças',
  productiveActions: '1. Prospecção de clientes\n2. 30min de estudo aplicado',
  mood: 'bom',
  energy: 8,
  createdAt: new Date().toISOString(),
};

/** Cria o perfil + seeds após o onboarding */
export async function initializeDatabase(data: {
  name: string;
  journalName: string;
  yearGoal: number;
  targetDate: string;
}): Promise<void> {
  const now = new Date().toISOString();
  await db.transaction(
    'rw',
    [db.profile, db.studies, db.templates],
    async () => {
      await db.profile.put({
        id: 'profile',
        name: data.name,
        journalName: data.journalName,
        yearGoal: data.yearGoal,
        targetDate: data.targetDate,
        createdAt: now,
        updatedAt: now,
      });
      // Só semeia se as tabelas estiverem vazias (idempotente)
      const studyCount = await db.studies.count();
      if (studyCount === 0) {
        await db.studies.bulkAdd(
          SEED_STUDIES.map((s) => ({
            ...s,
            status: 'nao_iniciado' as const,
            progress: 0,
            createdAt: now,
          })),
        );
      }
      const templateCount = await db.templates.count();
      if (templateCount === 0) {
        await db.templates.add(DEFAULT_TEMPLATE);
      }
    },
  );
}

/** Limpa TODOS os dados (zona de perigo das configurações) */
export async function wipeAllData(): Promise<void> {
  await db.transaction(
    'rw',
    [
      db.profile,
      db.dreams,
      db.goals,
      db.budget,
      db.studies,
      db.entries,
      db.attachments,
      db.xpEvents,
      db.achievements,
      db.backups,
      db.templates,
      db.handles,
      db.deletedLog,
      db.dreamDeposits,
      db.importBatches,
      db.challengeCompletions,
    ],
    async () => {
      await Promise.all([
        db.profile.clear(),
        db.dreams.clear(),
        db.goals.clear(),
        db.budget.clear(),
        db.studies.clear(),
        db.entries.clear(),
        db.attachments.clear(),
        db.xpEvents.clear(),
        db.achievements.clear(),
        db.backups.clear(),
        db.templates.clear(),
        db.handles.clear(),
        db.deletedLog.clear(),
        db.dreamDeposits.clear(),
        db.importBatches.clear(),
        db.challengeCompletions.clear(),
      ]);
    },
  );
  // Limpa todo o localStorage do app (cofre/senha lembrada, push,
  // aparelho, avisos, banner, store) — inclusive a flag de exemplos,
  // para o re-onboarding semear dados de exemplo de novo.
  if (typeof localStorage !== 'undefined') {
    for (const key of WIPE_LOCAL_STORAGE_KEYS) localStorage.removeItem(key);
  }
}

/** Dump completo de todas as tabelas — usado por backup JSON e restauração */
export interface FullDump {
  version: number;
  exportedAt: string;
  profile: Profile[];
  dreams: Dream[];
  goals: Goal[];
  budget: BudgetEntry[];
  studies: Study[];
  entries: DiaryEntry[];
  attachments: Attachment[];
  xpEvents: XPEvent[];
  achievements: AchievementRecord[];
  /**
   * Legado: dumps antigos embutiam a tabela de backups (cada backup
   * carregava os anteriores, inflando backup/sync). dumpAll NÃO inclui
   * mais; a restauração ignora o campo quando presente.
   */
  backups?: LocalBackup[];
  templates: EntryTemplate[];
  /** Tombstones — sincronizados com o vault e backups completos */
  deletedLog?: DeletedLogEntry[];
  /** v4 — presentes em backups novos; restauração tolera ausência */
  dreamDeposits?: DreamDeposit[];
  importBatches?: ImportBatch[];
  challengeCompletions?: ChallengeCompletion[];
}

export async function dumpAll(): Promise<FullDump> {
  const [
    profile,
    dreams,
    goals,
    budget,
    studies,
    entries,
    attachments,
    xpEvents,
    achievements,
    templates,
    deletedLog,
    dreamDeposits,
    importBatches,
    challengeCompletions,
  ] = await Promise.all([
    db.profile.toArray(),
    db.dreams.toArray(),
    db.goals.toArray(),
    db.budget.toArray(),
    db.studies.toArray(),
    db.entries.toArray(),
    db.attachments.toArray(),
    db.xpEvents.toArray(),
    db.achievements.toArray(),
    db.templates.toArray(),
    db.deletedLog.toArray(),
    db.dreamDeposits.toArray(),
    db.importBatches.toArray(),
    db.challengeCompletions.toArray(),
  ]);
  return {
    version: 1,
    exportedAt: new Date().toISOString(),
    profile,
    dreams,
    goals,
    budget,
    studies,
    entries,
    attachments,
    xpEvents,
    achievements,
    templates,
    deletedLog,
    dreamDeposits,
    importBatches,
    challengeCompletions,
  };
}

/**
 * Tabelas que a restauração SUBSTITUI por completo (limpa + bulkPut).
 *
 * Decisões deliberadas (Fase 2 da auditoria, achado A2):
 * - `attachments` ENTRA: anexo pertence à entrada do backup; manter os
 *   antigos misturaria estado (anexo órfão ou grudado numa entrada
 *   restaurada de outra época, pois o vínculo é por entryDate).
 * - `backups` NÃO entra: é o histórico local de snapshots (rede de
 *   segurança do usuário, inclusive o caminho de volta se ele restaurar
 *   o arquivo errado), não estado do app. Os backups locais atuais são
 *   PRESERVADOS e `dump.backups` é ignorado na restauração.
 * - `handles` NÃO entra: é o handle da pasta deste dispositivo
 *   (FileSystemDirectoryHandle), não viaja em backup.
 * - Tabela AUSENTE no dump (backup antigo, ex.: sem as tabelas v4) é
 *   tolerada e termina VAZIA: restaurar substitui o estado, não mescla
 *   com o que havia antes.
 */
export const RESTORABLE_TABLES = [
  'profile',
  'dreams',
  'goals',
  'budget',
  'studies',
  'entries',
  'attachments',
  'xpEvents',
  'achievements',
  'templates',
  'deletedLog',
  'dreamDeposits',
  'importBatches',
  'challengeCompletions',
] as const;
export type RestorableTable = (typeof RESTORABLE_TABLES)[number];

/** Tabelas cuja PK é string obrigatória (key/id) num dump válido. */
const STRING_PK_TABLES: Partial<Record<RestorableTable, string>> = {
  profile: 'id',
  achievements: 'key',
  deletedLog: 'key',
  challengeCompletions: 'key',
};

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/**
 * Valida o formato de um dump ANTES de qualquer gravação.
 *
 * Forte o bastante para rejeitar dump malformado sem tocar no banco
 * (a transação de restore nem começa), sem quebrar backups antigos v1:
 * - precisa ser um objeto com `version === 1`;
 * - `exportedAt`, se presente, precisa ser string (ausente é tolerado);
 * - cada tabela conhecida PRESENTE precisa ser array de objetos;
 *   tabela ausente é tolerada (backup antigo) e chaves desconhecidas
 *   são ignoradas (compatibilidade futura);
 * - PK string obrigatória nas tabelas de chave string; `id` numérico,
 *   quando presente, precisa ser inteiro positivo;
 * - PK duplicada dentro da mesma tabela e `date` duplicada em entries
 *   (índice único) são rejeitadas aqui, não no meio da transação.
 *
 * Não valida campo a campo de cada entidade: o conteúdo de cada linha
 * continua sendo responsabilidade de quem gerou o backup (dumpAll).
 */
export function validateFullDump(input: unknown): FullDump {
  const invalid = (detail: string): Error =>
    new Error(`Formato de backup inválido ou incompatível: ${detail}`);

  if (!isPlainObject(input)) throw invalid('o backup não é um objeto JSON.');
  if (input.version !== 1) {
    throw invalid(`versão ${JSON.stringify(input.version)} não suportada (esperado 1).`);
  }
  if (input.exportedAt !== undefined && typeof input.exportedAt !== 'string') {
    throw invalid('exportedAt não é uma string.');
  }

  for (const table of RESTORABLE_TABLES) {
    const rows = input[table];
    if (rows === undefined) continue; // backup antigo sem a tabela
    if (!Array.isArray(rows)) throw invalid(`tabela "${table}" não é uma lista.`);

    const stringPk = STRING_PK_TABLES[table];
    const seenPks = new Set<string | number>();
    const seenEntryDates = new Set<string>();
    for (const row of rows) {
      if (!isPlainObject(row)) {
        throw invalid(`tabela "${table}" contém item que não é um objeto.`);
      }
      if (stringPk) {
        const pk = row[stringPk];
        if (typeof pk !== 'string' || pk.length === 0) {
          throw invalid(`tabela "${table}" contém registro sem "${stringPk}" válido.`);
        }
        if (seenPks.has(pk)) throw invalid(`tabela "${table}" tem chave duplicada.`);
        seenPks.add(pk);
      } else if (row.id !== undefined) {
        if (typeof row.id !== 'number' || !Number.isInteger(row.id) || row.id <= 0) {
          throw invalid(`tabela "${table}" contém id inválido.`);
        }
        if (seenPks.has(row.id)) throw invalid(`tabela "${table}" tem id duplicado.`);
        seenPks.add(row.id);
      }
      if (table === 'entries' && row.date !== undefined) {
        if (typeof row.date !== 'string' || row.date.length === 0) {
          throw invalid('tabela "entries" contém registro sem data válida.');
        }
        if (seenEntryDates.has(row.date)) {
          throw invalid('tabela "entries" tem duas entradas no mesmo dia.');
        }
        seenEntryDates.add(row.date);
      }
    }
  }

  return input as unknown as FullDump;
}

/**
 * Restaura um dump completo SUBSTITUINDO o estado atual: limpa todas as
 * tabelas restauráveis e grava as do backup, numa única transação que
 * inclui TODAS as tabelas acessadas (inclusive as v4 dreamDeposits /
 * importBatches / challengeCompletions — fora da transação, o Dexie
 * lançava erro e nada era restaurado). Dump inválido é rejeitado por
 * validateFullDump antes de qualquer limpeza. Backups locais e handle
 * da pasta são preservados (ver RESTORABLE_TABLES). Tolerante a backups
 * antigos (sem uid/tabelas novas) — ensureUids() roda no fim.
 */
export async function restoreDump(dump: unknown): Promise<void> {
  const valid = validateFullDump(dump);
  const tables = {
    profile: db.profile,
    dreams: db.dreams,
    goals: db.goals,
    budget: db.budget,
    studies: db.studies,
    entries: db.entries,
    attachments: db.attachments,
    xpEvents: db.xpEvents,
    achievements: db.achievements,
    templates: db.templates,
    deletedLog: db.deletedLog,
    dreamDeposits: db.dreamDeposits,
    importBatches: db.importBatches,
    challengeCompletions: db.challengeCompletions,
  } as const;

  await db.transaction(
    'rw',
    RESTORABLE_TABLES.map((name) => tables[name]),
    async () => {
      // Substituição de verdade: nada do estado antigo sobrevive nas
      // tabelas restauráveis (tabela ausente no dump termina vazia).
      for (const name of RESTORABLE_TABLES) {
        await tables[name].clear();
      }
      for (const name of RESTORABLE_TABLES) {
        const rows = valid[name];
        if (rows && rows.length > 0) {
          await (tables[name] as Table<unknown, string | number>).bulkPut(rows);
        }
      }
    },
  );
  await ensureUids();
}
