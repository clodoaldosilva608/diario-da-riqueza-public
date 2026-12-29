/// <reference types="bun-types" />
/**
 * Regressões da Fase 2 (auditoria A3 + M9):
 * - notícias persistem via remote-store (KV simulado aqui) e a
 *   listagem nunca sobrescreve o estado conhecido com o seed
 *   data/announcements.json (`[]`);
 * - o cliente KV fala o formato documentado do Upstash REST: POST na
 *   URL base com comando JSON ["SET", chave, valor] no corpo — valor
 *   nunca duplicado no path da URL.
 *
 * O fetch é substituído por um Upstash em memória; nenhum serviço
 * real é chamado. KV/Blob reais seguem sem teste neste ambiente.
 */
import { afterAll, beforeAll, describe, expect, mock, test } from 'bun:test';

mock.module('server-only', () => ({}));

type StoreModule = typeof import('./announcements-store');
let store: StoreModule;

const kvData = new Map<string, string>();
const requests: Array<{ url: string; body: unknown; authorization: string | null }> = [];
let fetchShouldFail = false;

const originalFetch = globalThis.fetch;
const originalEnv = { ...process.env };

beforeAll(async () => {
  process.env.KV_REST_API_URL = 'https://kv.example.test';
  process.env.KV_REST_API_TOKEN = 'token-de-teste';
  delete process.env.BLOB_READ_WRITE_TOKEN;

  globalThis.fetch = (async (input: unknown, init?: RequestInit) => {
    if (fetchShouldFail) throw new Error('KV indisponível (simulado)');
    const url = String(input);
    const body = JSON.parse(String(init?.body ?? 'null')) as unknown;
    const headers = new Headers(init?.headers);
    requests.push({ url, body, authorization: headers.get('authorization') });
    const [command, key, value] = body as [string, string, string?];
    if (command === 'SET') {
      kvData.set(key, value ?? '');
      return Response.json({ result: 'OK' });
    }
    if (command === 'GET') {
      return Response.json({ result: kvData.get(key) ?? null });
    }
    if (command === 'DEL') {
      kvData.delete(key);
      return Response.json({ result: 1 });
    }
    return Response.json({ error: 'comando desconhecido' }, { status: 400 });
  }) as typeof fetch;

  store = await import('./announcements-store');
});

afterAll(() => {
  globalThis.fetch = originalFetch;
  process.env = originalEnv;
});

describe('announcements-store (A3) + kv (M9)', () => {
  test('persiste no remoto e o seed nunca apaga o aviso criado', async () => {
    expect(store.persistenceMode()).toBe('kv');

    // Remoto vazio: estado inicial é o seed do repo (hoje [])
    expect(await store.listAnnouncements()).toEqual([]);

    const announcement = {
      id: 'aviso-1',
      title: 'Novidade',
      message: 'Texto do aviso',
      active: true,
      createdAt: '2026-12-29T00:00:00.000Z',
      updatedAt: '2026-12-29T00:00:00.000Z',
    };
    await store.saveAnnouncements([announcement]);
    expect(store.persistenceMode()).toBe('kv');
    expect(kvData.has('dr:announcements:list')).toBe(true);

    // Listagem seguinte lê o remoto — não o seed []
    const listed = await store.listAnnouncements();
    expect(listed.map((a) => a.id)).toEqual(['aviso-1']);

    // Mesmo com o KV fora do ar, o estado conhecido vence o seed
    fetchShouldFail = true;
    try {
      const duringOutage = await store.listAnnouncements();
      expect(duringOutage.map((a) => a.id)).toEqual(['aviso-1']);
    } finally {
      fetchShouldFail = false;
    }

    // Formato Upstash: POST na base, comando JSON, valor fora da URL
    expect(requests.length).toBeGreaterThan(0);
    for (const req of requests) {
      expect(req.url).toBe('https://kv.example.test');
      expect(req.url).not.toContain('Novidade');
      expect(Array.isArray(req.body)).toBe(true);
      expect(req.authorization).toBe('Bearer token-de-teste');
    }
    const setRequest = requests.find(
      (r) => Array.isArray(r.body) && r.body[0] === 'SET',
    );
    expect(setRequest?.body).toEqual([
      'SET',
      'dr:announcements:list',
      expect.stringContaining('aviso-1'),
    ]);
  });

  test('mídia sem Blob usa arquivo local e some ao excluir', async () => {
    const buf = Buffer.from('conteudo-de-teste');
    const key = await store.saveMedia(buf, 'png');
    try {
      expect(key).toMatch(/^[a-f0-9-]{36}\.png$/i);
      const got = await store.getMedia(key);
      expect(got?.ext).toBe('png');
      expect(got?.buf.equals(buf)).toBe(true);
    } finally {
      await store.deleteMedia(key);
    }
    expect(await store.getMedia(key)).toBeNull();
    expect(await store.getMedia('../etc/passwd')).toBeNull();
  });
});
