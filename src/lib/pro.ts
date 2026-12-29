/**
 * pro — regras PURAS do plano PRO (trial, validade, estado exibido).
 * Sem IO: testável em src/lib/pro.test.ts. Servidor em pro-server.ts,
 * cliente em pro-client.ts.
 *
 * Modelo aprovado por Clodoaldo em 29/12/2026:
 * - Trial PRO de 14 dias, sem cartão, uma vez por aparelho;
 * - Depois do trial, o grátis segue limitado mas útil (núcleo completo:
 *   lançar, metas, orçamento, diário, exportação manual sempre liberada);
 * - PRO pago vende conveniência nova: sync automático contínuo entre
 *   aparelhos + backup automático cifrado com versões restauráveis;
 * - Dados do usuário NUNCA são apagados por falta de pagamento.
 */

import type { ProPlan, ProPlanId } from './cakto';

export const PRO_TRIAL_DAYS = 14;
export const PRO_MAX_DEVICES = 3;
/** Cache offline do entitlement: recursos PRO locais valem até aqui */
export const PRO_OFFLINE_GRACE_MS = 7 * 24 * 60 * 60 * 1000;

export type ProSource = 'trial' | ProPlanId;

export interface ProEntitlement {
  source: ProSource;
  /** token assinado pelo servidor (opaco para o cliente) */
  token: string;
  /** fim da validade (ISO) ou null = vitalício (Mestre) */
  expiresAt: string | null;
  /** última validação bem-sucedida no servidor (ISO) */
  validatedAt: string;
}

export type ProStatus =
  | { kind: 'free' }
  | { kind: 'trial'; daysLeft: number; expiresAt: string }
  | { kind: 'pro'; plan: ProPlanId; expiresAt: string | null; daysLeft: number | null }
  | { kind: 'expired'; source: ProSource };

const DAY_MS = 24 * 60 * 60 * 1000;

/** Dias restantes (arredonda para cima; mínimo 0) até `expiresAtMs` */
export function daysLeftUntil(expiresAtMs: number, nowMs: number): number {
  return Math.max(0, Math.ceil((expiresAtMs - nowMs) / DAY_MS));
}

/**
 * Estado PRO a partir do entitlement cacheado. Fail-closed: token sem
 * validade legível ou vencido (além da graça offline desde a última
 * validação) não libera recurso PRO — mas nunca apaga dado nenhum.
 */
export function proStatusOf(
  ent: ProEntitlement | null,
  nowMs: number = Date.now(),
): ProStatus {
  if (!ent || !ent.token) return { kind: 'free' };
  if (ent.expiresAt === null) {
    // Vitalício: exige validação razoavelmente recente (revogação por
    // reembolso/chargeback precisa alcançar o aparelho).
    const validatedMs = Date.parse(ent.validatedAt);
    if (!Number.isFinite(validatedMs) || nowMs - validatedMs > 30 * DAY_MS) {
      return { kind: 'expired', source: ent.source };
    }
    return ent.source === 'trial'
      ? { kind: 'expired', source: 'trial' }
      : { kind: 'pro', plan: ent.source, expiresAt: null, daysLeft: null };
  }
  const expiresMs = Date.parse(ent.expiresAt);
  if (!Number.isFinite(expiresMs)) return { kind: 'expired', source: ent.source };
  if (nowMs >= expiresMs) return { kind: 'expired', source: ent.source };
  const daysLeft = daysLeftUntil(expiresMs, nowMs);
  return ent.source === 'trial'
    ? { kind: 'trial', daysLeft, expiresAt: ent.expiresAt }
    : { kind: 'pro', plan: ent.source, expiresAt: ent.expiresAt, daysLeft };
}

/** Recursos PRO liberados agora? (trial ativo ou plano pago válido) */
export function proActive(ent: ProEntitlement | null, nowMs: number = Date.now()): boolean {
  const s = proStatusOf(ent, nowMs);
  return s.kind === 'trial' || s.kind === 'pro';
}

/**
 * Nova validade ao aprovar compra/renovação: soma o período do plano a
 * partir do maior entre agora e a validade atual (renovar cedo não
 * perde dias). Vitalício = null.
 */
export function extendedExpiry(
  plan: ProPlan,
  currentExpiresAt: string | null,
  nowMs: number,
): string | null {
  if (plan.validityDays === null) return null;
  const currentMs = currentExpiresAt ? Date.parse(currentExpiresAt) : NaN;
  const base = Number.isFinite(currentMs) && currentMs > nowMs ? currentMs : nowMs;
  return new Date(base + plan.validityDays * DAY_MS).toISOString();
}

/** Eventos Cakto que concedem/renovam o PRO */
export const PRO_GRANT_EVENTS = [
  'purchase_approved',
  'subscription_created',
  'subscription_renewed',
  'subscription_resumed',
  'subscription_late_recovered',
] as const;

/** Eventos Cakto que revogam o PRO (dados do usuário intactos) */
export const PRO_REVOKE_EVENTS = [
  'refund',
  'chargeback',
  'subscription_canceled',
  'subscription_paused',
] as const;

export function proEventAction(event: string): 'grant' | 'revoke' | null {
  if ((PRO_GRANT_EVENTS as readonly string[]).includes(event)) return 'grant';
  if ((PRO_REVOKE_EVENTS as readonly string[]).includes(event)) return 'revoke';
  return null;
}
