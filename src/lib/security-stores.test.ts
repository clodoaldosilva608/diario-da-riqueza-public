/// <reference types="bun-types" />
/**
 * Regressões da Fase 3 nos stores (KV simulado via fetch, como o
 * teste de notícias): teto de cofres também no modo remoto sem
 * barrar cofre existente (A6), teto push sem expulsar reais e
 * unsubscribe com prova (A7). KV/Blob reais seguem sem teste aqui.
 */
import { afterAll, beforeAll, describe, expect, mock, test } from 'bun:test';

mock.module('server-only', () => ({}));

const kvData = new Map<string, string>();
const originalFetch = globalThis.fetch;
const originalEnv = { ...process.env };

type SyncStore = typeof import('./sync-store');
type PushStore = typeof import('./push-store');
let syncStore: SyncStore;
let pushStore: PushStore;

const IV = Buffer.alloc(12, 7).toString('base64');
const BLOB = Buffer.alloc(64, 9).toString('base64');
const P256DH = Buffer.alloc(65, 4).toString('base64url');
const AUTH = Buffer.alloc(16, 5).toString('base64url');

/** vaultId válido e único a partir de um contador (base 31). */
function vaultIdOf(n: number): string {
  const alphabet = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
  let code = '';
  let x = n;
  for (let i = 0; i < 12; i++) {
    code = alphabet[x % 31] + code;
    x = Math.floor(x / 31);
  }
  return `DR-${code.slice(0, 4)}-${code.slice(4, 8)}-${code.slice(8, 12)}`;
}

beforeAll(async () => {
  process.env.KV_REST_API_URL = 'https://kv.example.test';
  process.env.KV_REST_API_TOKEN = 'token-de-teste';
  delete process.env.BLOB_READ_WRITE_TOKEN;

  globalThis.fetch = (async (_input: unknown, init?: RequestInit) => {
    const [command, key, value] = JSON.parse(String(init?.body ?? 'null')) as [
      string,
      string,
      string?,
    ];
    let result: unknown = null;
    if (command === 'SET') {
      kvData.set(key, value ?? '');
      result = 'OK';
    } else if (command === 'GET') {
      result = kvData.get(key) ?? null;
    } else if (command === 'DEL') {
      kvData.delete(key);
      result = 1;
    }
    return new Response(JSON.stringify({ result }), { status: 200 });
  }) as typeof fetch;

  syncStore = await import('./sync-store');
  pushStore = await import('./push-store');
});

afterAll(() => {
  globalThis.fetch = originalFetch;
  process.env = originalEnv;
});

describe('sync-store: teto no modo remoto (A6)', () => {
  test('cofre novo cria índice; atualização não duplica', async () => {
    kvData.clear();
    const id = vaultIdOf(1);
    expect(await syncStore.putVault(id, IV, BLOB)).toBe('ok');
    expect(await syncStore.putVault(id, IV, BLOB)).toBe('ok');
    const index = JSON.parse(kvData.get('dr:sync:vault-index') ?? '[]') as string[];
    expect(index).toEqual([id]);
    expect((await syncStore.getVault(id))?.blob).toBe(BLOB);
  });

  test('índice cheio barra cofre NOVO, existente sempre atualiza', async () => {
    kvData.clear();
    const existingId = vaultIdOf(999_999);
    // 2.000 ids no índice (sem o cofre existente: pré-índice) e o
    // cofre existente gravado de verdade no KV.
    kvData.set(
      'dr:sync:vault-index',
      JSON.stringify(Array.from({ length: 2000 }, (_, i) => vaultIdOf(i))),
    );
    kvData.set(
      `dr:sync:vault:${existingId}`,
      JSON.stringify({
        vaultId: existingId,
        iv: IV,
        blob: BLOB,
        updatedAt: new Date().toISOString(),
      }),
    );
    const novoId = vaultIdOf(888_888);
    expect(await syncStore.putVault(novoId, IV, BLOB)).toBe('full');
    expect(kvData.has(`dr:sync:vault:${novoId}`)).toBe(false);
    expect(await syncStore.putVault(existingId, IV, BLOB)).toBe('ok');
  });

  test('envelope inválido não grava nada', async () => {
    kvData.clear();
    expect(await syncStore.putVault('invalido', IV, BLOB)).toBe('invalid');
    expect(await syncStore.putVault(vaultIdOf(2), 'iv-curto', BLOB)).toBe('invalid');
    expect(kvData.size).toBe(0);
  });
});

describe('push-store: teto sem expulsar + prova (A7)', () => {
  const subOf = (n: number) => ({
    endpoint: `https://fcm.googleapis.com/fcm/send/${n}`,
    keys: { p256dh: P256DH, auth: AUTH },
  });

  test('inscrição com host arbitrário é recusada na entrada', async () => {
    kvData.clear();
    const r = await pushStore.upsertSubscription({
      endpoint: 'https://evil.example.com/push',
      keys: { p256dh: P256DH, auth: AUTH },
    });
    expect(r.status).toBe('invalid');
    expect(await pushStore.countSubscriptions()).toBe(0);
  });

  test('no teto, novo é recusado e existente atualiza sem expulsar', async () => {
    kvData.clear();
    const seeded = Array.from({ length: 5000 }, (_, i) => ({
      ...subOf(i),
      createdAt: '2026-01-01T00:00:00.000Z',
    }));
    kvData.set('dr:push:subscriptions', JSON.stringify(seeded));

    const novo = await pushStore.upsertSubscription(subOf(999_999));
    expect(novo.status).toBe('full');

    const existente = await pushStore.upsertSubscription(subOf(0));
    expect(existente.status).toBe('ok');
    const list = await pushStore.listSubscriptions();
    expect(list).toHaveLength(5000);
    // createdAt original preservado na atualização
    expect(list.find((s) => s.endpoint.endsWith('/0'))?.createdAt).toBe(
      '2026-01-01T00:00:00.000Z',
    );
  });

  test('unsubscribe exige a chave auth registrada', async () => {
    kvData.clear();
    // Lista vazia explícita no KV (sem ela o store cai p/ memória da
    // instância, que guarda a lista do teste anterior).
    kvData.set('dr:push:subscriptions', '[]');
    await pushStore.upsertSubscription(subOf(42));
    const endpoint = subOf(42).endpoint;
    expect(await pushStore.removeSubscriptionWithProof(endpoint, undefined)).toBe(
      'forbidden',
    );
    expect(
      await pushStore.removeSubscriptionWithProof(
        endpoint,
        Buffer.alloc(16, 6).toString('base64url'),
      ),
    ).toBe('forbidden');
    expect(await pushStore.countSubscriptions()).toBe(1);
    expect(await pushStore.removeSubscriptionWithProof(endpoint, AUTH)).toBe('removed');
    expect(await pushStore.countSubscriptions()).toBe(0);
    expect(await pushStore.removeSubscriptionWithProof(endpoint, AUTH)).toBe(
      'not-found',
    );
  });
});
