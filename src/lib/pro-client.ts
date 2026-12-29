'use client';

/**
 * pro-client — estado PRO neste aparelho.
 * Entitlement assinado pelo servidor fica em localStorage; revalidação
 * periódica (no máximo 1x/dia) alcança revogação/expiração. Offline,
 * vale a validade do token — recurso PRO pausa, dado nunca apaga.
 */

import { getDeviceId } from '@/obsidian/crypto';
import { proActive, proStatusOf, type ProEntitlement, type ProStatus } from './pro';

const STORAGE_KEY = 'dr_pro_entitlement';
const EVENT = 'dr-pro-changed';

export function loadEntitlement(): ProEntitlement | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as ProEntitlement) : null;
  } catch {
    return null;
  }
}

function saveEntitlement(ent: ProEntitlement | null): void {
  try {
    if (ent) localStorage.setItem(STORAGE_KEY, JSON.stringify(ent));
    else localStorage.removeItem(STORAGE_KEY);
  } catch {
    /* storage cheio/indisponível: estado volta a free, sem quebrar o app */
  }
  window.dispatchEvent(new Event(EVENT));
}

export function onProChanged(cb: () => void): () => void {
  window.addEventListener(EVENT, cb);
  return () => window.removeEventListener(EVENT, cb);
}

export function currentProStatus(): ProStatus {
  return proStatusOf(loadEntitlement());
}

export function isProActive(): boolean {
  return proActive(loadEntitlement());
}

/** Token + aparelho para chamadas PRO ao servidor (versões do cofre) */
export function proAuthHeaders(): Record<string, string> {
  const ent = loadEntitlement();
  if (!ent || !proActive(ent)) return {};
  return { 'x-pro-token': ent.token, 'x-device-id': getDeviceId() };
}

interface ActivationResponse {
  ok: boolean;
  error?: string;
  source?: ProEntitlement['source'];
  token?: string;
  expiresAt?: string | null;
}

async function postActivation(
  path: string,
  body: Record<string, string>,
): Promise<ProEntitlement> {
  const res = await fetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...body, deviceId: getDeviceId() }),
  });
  const json = (await res.json()) as ActivationResponse;
  if (!json.ok || !json.token || !json.source) {
    throw new Error(json.error ?? 'Não foi possível concluir. Tente de novo.');
  }
  const ent: ProEntitlement = {
    source: json.source,
    token: json.token,
    expiresAt: json.expiresAt ?? null,
    validatedAt: new Date().toISOString(),
  };
  saveEntitlement(ent);
  return ent;
}

/** Começa o teste gratuito de 14 dias (sem cartão) */
export function startTrial(): Promise<ProEntitlement> {
  return postActivation('/api/pro/trial', {});
}

/** Ativa/recupera com e-mail da compra + código do pedido */
export function activateWithPurchase(
  email: string,
  orderId: string,
): Promise<ProEntitlement> {
  return postActivation('/api/pro/activate', { email, orderId });
}

export function clearEntitlement(): void {
  saveEntitlement(null);
}

/**
 * Revalida no servidor se a última validação tem mais de 1 dia.
 * Falha de rede mantém o cache (offline não pune); resposta negativa
 * do servidor limpa o entitlement (revogado/vencido).
 */
export async function revalidateProIfStale(): Promise<void> {
  const ent = loadEntitlement();
  if (!ent) return;
  const validatedMs = Date.parse(ent.validatedAt);
  if (Number.isFinite(validatedMs) && Date.now() - validatedMs < 24 * 60 * 60 * 1000) {
    return;
  }
  try {
    const res = await fetch('/api/pro/validate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: ent.token, deviceId: getDeviceId() }),
    });
    if (!res.ok) return; // erro transitório: mantém cache
    const json = (await res.json()) as ActivationResponse & { active?: boolean };
    if (json.ok && json.active && json.token && json.source) {
      saveEntitlement({
        source: json.source,
        token: json.token,
        expiresAt: json.expiresAt ?? null,
        validatedAt: new Date().toISOString(),
      });
    } else if (json.ok && json.active === false) {
      saveEntitlement(null);
    }
  } catch {
    /* offline: mantém cache até a validade */
  }
}
