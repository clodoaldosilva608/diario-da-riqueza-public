import { describe, expect, test } from 'bun:test';
import {
  PRO_PLANS, caktoCheckoutTotal, isDrProductId, proPlanByProductId,
} from './cakto';
import {
  daysLeftUntil, extendedExpiry, proActive, proEventAction, proStatusOf,
  type ProEntitlement,
} from './pro';

const NOW = Date.parse('2026-12-29T12:00:00.000Z');
const DAY = 24 * 60 * 60 * 1000;

function ent(partial: Partial<ProEntitlement>): ProEntitlement {
  return {
    source: 'trial',
    token: 'token',
    expiresAt: new Date(NOW + 14 * DAY).toISOString(),
    validatedAt: new Date(NOW).toISOString(),
    ...partial,
  };
}

describe('planos PRO (catálogo aprovado)', () => {
  test('preços e totais com taxa de R$ 0,99', () => {
    const byId = Object.fromEntries(PRO_PLANS.map((p) => [p.id, p]));
    expect(caktoCheckoutTotal(byId.pro_mensal!.price)).toBe(20.89);
    expect(caktoCheckoutTotal(byId.pro_anual!.price)).toBe(120.89);
    expect(caktoCheckoutTotal(byId.mestre!.price)).toBe(299.99);
    expect(byId.pro_anual!.hero).toBe(true);
    expect(byId.mestre!.validityDays).toBeNull();
  });

  test('allowlist estrita inclui apoios + planos, e só eles', () => {
    for (const plan of PRO_PLANS) {
      expect(isDrProductId(plan.productId)).toBe(true);
      expect(proPlanByProductId(plan.productId)?.id).toBe(plan.id);
    }
    expect(isDrProductId('fcbe8c19-83c6-43a0-bff8-46e19bfacadd')).toBe(true);
    // Produto homônimo de outra conta (ID desconhecido) fica fora.
    expect(isDrProductId('00000000-0000-0000-0000-000000000000')).toBe(false);
    expect(proPlanByProductId('fcbe8c19-83c6-43a0-bff8-46e19bfacadd')).toBeNull();
  });
});

describe('trial e estado PRO', () => {
  test('sem entitlement = grátis', () => {
    expect(proStatusOf(null, NOW)).toEqual({ kind: 'free' });
    expect(proActive(null, NOW)).toBe(false);
  });

  test('trial ativo conta os dias restantes', () => {
    const status = proStatusOf(ent({}), NOW);
    expect(status.kind).toBe('trial');
    if (status.kind === 'trial') expect(status.daysLeft).toBe(14);
    expect(proActive(ent({}), NOW)).toBe(true);
  });

  test('trial vencido não libera PRO (e não apaga nada)', () => {
    const expired = ent({ expiresAt: new Date(NOW - DAY).toISOString() });
    expect(proStatusOf(expired, NOW).kind).toBe('expired');
    expect(proActive(expired, NOW)).toBe(false);
  });

  test('vitalício válido; sem validação recente, fail-closed', () => {
    const mestre = ent({ source: 'mestre', expiresAt: null });
    expect(proStatusOf(mestre, NOW).kind).toBe('pro');
    const stale = ent({
      source: 'mestre', expiresAt: null,
      validatedAt: new Date(NOW - 31 * DAY).toISOString(),
    });
    expect(proStatusOf(stale, NOW).kind).toBe('expired');
  });

  test('daysLeftUntil arredonda para cima com piso zero', () => {
    expect(daysLeftUntil(NOW + DAY / 2, NOW)).toBe(1);
    expect(daysLeftUntil(NOW - DAY, NOW)).toBe(0);
  });
});

describe('validade e eventos', () => {
  test('renovação soma a partir da validade atual (não perde dias)', () => {
    const mensal = PRO_PLANS[0]!;
    const current = new Date(NOW + 10 * DAY).toISOString();
    const next = extendedExpiry(mensal, current, NOW);
    expect(Date.parse(next!)).toBe(NOW + (10 + 31) * DAY);
  });

  test('compra nova soma a partir de agora; vitalício é null', () => {
    const anual = PRO_PLANS[1]!;
    expect(Date.parse(extendedExpiry(anual, null, NOW)!)).toBe(NOW + 366 * DAY);
    expect(extendedExpiry(PRO_PLANS[2]!, null, NOW)).toBeNull();
  });

  test('eventos concedem e revogam', () => {
    expect(proEventAction('purchase_approved')).toBe('grant');
    expect(proEventAction('subscription_renewed')).toBe('grant');
    expect(proEventAction('refund')).toBe('revoke');
    expect(proEventAction('chargeback')).toBe('revoke');
    expect(proEventAction('subscription_canceled')).toBe('revoke');
    expect(proEventAction('subscription_late')).toBeNull();
  });
});
