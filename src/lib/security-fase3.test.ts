/// <reference types="bun-types" />
/**
 * Regressões da Fase 3 (auditoria A6/A7/B3/B7/M6): validação estrita
 * de vaultId/envelope, allowlist de host push, rate-limit, sessão
 * admin v2 (jti/epoch/legado) e concorrência limitada do envio.
 */
import { createHmac } from 'crypto';
import { describe, expect, test } from 'bun:test';
import {
  createRateLimiter,
  clientIpFromHeaders,
  readBodyTextCapped,
} from './rate-limit';
import {
  isValidVaultId,
  validateSyncEnvelope,
  VAULT_ALPHABET,
} from './sync/validation';
import { generateVaultId } from './sync/crypto';
import {
  isAllowedPushHost,
  isCallablePushEndpoint,
  validatePushSubscription,
} from './push-validation';
import { mapWithConcurrency } from './concurrency';
import {
  makeSessionValue,
  parseSessionValue,
  pruneRevoked,
  sessionTtlMs,
  verifySessionValue,
} from './admin-session';

const IV = Buffer.alloc(12, 7).toString('base64');
const BLOB = Buffer.alloc(64, 9).toString('base64');
const VAULT = 'DR-ABCD-EFGH-JKMN';

describe('vaultId (A6/B7)', () => {
  test('aceita o formato gerado, rejeita o resto', () => {
    expect(isValidVaultId(VAULT)).toBe(true);
    expect(isValidVaultId(' dr-abcd-efgh-jkmn ')).toBe(true); // normaliza
    for (const bad of [
      'DR-ABCD-EFGH-JKM', // curto
      'DR-ABCD-EFGH-JKMNP', // longo
      'DR-ABCO-EFGH-JKMN', // O ambíguo fora do alfabeto
      'DR-ABC1-EFGH-JKMN', // 1 fora
      'DR-ABC0-EFGH-JKMN', // 0 fora
      'XX-ABCD-EFGH-JKMN',
      'DRABCDEFGHJKMN',
      '',
      'DR-ABCD-EFGH-JKMN; DROP',
    ]) {
      expect(isValidVaultId(bad)).toBe(false);
    }
  });

  test('generateVaultId mantém formato/alfabeto (rejection sampling)', () => {
    expect(VAULT_ALPHABET).toHaveLength(31);
    for (let i = 0; i < 500; i++) {
      const id = generateVaultId();
      expect(isValidVaultId(id)).toBe(true);
      for (const ch of id.replace(/^DR-/, '').replace(/-/g, '')) {
        expect(VAULT_ALPHABET).toContain(ch);
      }
    }
  });
});

describe('envelope de sync (A6)', () => {
  test('aceita envelope do cliente atual', () => {
    const r = validateSyncEnvelope({ vaultId: VAULT, iv: IV, blob: BLOB });
    expect(r.ok).toBe(true);
  });

  test('rejeita vaultId inválido, campo extra e tipos errados', () => {
    expect(validateSyncEnvelope({ vaultId: 'x', iv: IV, blob: BLOB }).ok).toBe(false);
    expect(
      validateSyncEnvelope({ vaultId: VAULT, iv: IV, blob: BLOB, extra: 1 }).ok,
    ).toBe(false);
    expect(validateSyncEnvelope({ vaultId: VAULT, iv: IV }).ok).toBe(false);
    expect(validateSyncEnvelope(null).ok).toBe(false);
    expect(validateSyncEnvelope([VAULT, IV, BLOB]).ok).toBe(false);
  });

  test('rejeita iv fora de 12 bytes e blob não-base64/curto', () => {
    const ivErrado = Buffer.alloc(16, 1).toString('base64');
    expect(validateSyncEnvelope({ vaultId: VAULT, iv: ivErrado, blob: BLOB }).ok).toBe(false);
    expect(
      validateSyncEnvelope({ vaultId: VAULT, iv: IV, blob: 'não é base64!!' }).ok,
    ).toBe(false);
    expect(
      validateSyncEnvelope({ vaultId: VAULT, iv: IV, blob: Buffer.alloc(8).toString('base64') }).ok,
    ).toBe(false);
    // base64url não é o formato do envelope (cliente usa base64 padrão)
    expect(
      validateSyncEnvelope({ vaultId: VAULT, iv: IV, blob: '-AAA'.repeat(16) }).ok,
    ).toBe(false);
  });

  test('blob acima de 5 MB → 413', () => {
    const grande = 'A'.repeat(5 * 1024 * 1024 + 4);
    const r = validateSyncEnvelope({ vaultId: VAULT, iv: IV, blob: grande });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.status).toBe(413);
  });
});

const P256DH = Buffer.alloc(65, 4).toString('base64url');
const AUTH = Buffer.alloc(16, 5).toString('base64url');
const sub = (endpoint: string, keys = { p256dh: P256DH, auth: AUTH }) => ({
  endpoint,
  keys,
});

describe('push: allowlist de host (A7)', () => {
  test('aceita serviços de push conhecidos', () => {
    for (const host of [
      'fcm.googleapis.com',
      'android.googleapis.com',
      'updates.push.services.mozilla.com',
      'web.push.apple.com',
      'db5p.notify.windows.com',
      'wns2-par02p.notify.windows.com',
    ]) {
      expect(isAllowedPushHost(host)).toBe(true);
    }
  });

  test('rejeita host arbitrário, IP, localhost e sósia', () => {
    for (const host of [
      'evil.example.com',
      '127.0.0.1',
      'localhost',
      'fcm.googleapis.com.evil.com',
      'evilfcm.googleapis.com',
      'notify.windows.com.evil.com',
      'push.services.mozilla.com',
      '169.254.169.254',
    ]) {
      expect(isAllowedPushHost(host)).toBe(false);
    }
  });

  test('valida inscrição completa e rejeita variações perigosas', () => {
    expect(
      validatePushSubscription(sub('https://fcm.googleapis.com/fcm/send/abc')).ok,
    ).toBe(true);
    expect(
      validatePushSubscription(
        sub('https://updates.push.services.mozilla.com/wpush/v2/abc'),
      ).ok,
    ).toBe(true);
    for (const endpoint of [
      'http://fcm.googleapis.com/fcm/send/abc', // sem TLS
      'https://evil.example.com/push',
      'https://127.0.0.1/push',
      'https://user:pass@fcm.googleapis.com/fcm/send/abc',
      'https://fcm.googleapis.com:8443/fcm/send/abc',
      'não é url',
    ]) {
      expect(validatePushSubscription(sub(endpoint)).ok).toBe(false);
    }
  });

  test('rejeita chaves com tamanho/formato implausível', () => {
    const ep = 'https://fcm.googleapis.com/fcm/send/abc';
    expect(
      validatePushSubscription(sub(ep, { p256dh: 'AAAA', auth: AUTH })).ok,
    ).toBe(false);
    expect(
      validatePushSubscription(sub(ep, { p256dh: P256DH, auth: 'AA' })).ok,
    ).toBe(false);
    expect(
      validatePushSubscription(sub(ep, { p256dh: '!!!', auth: AUTH })).ok,
    ).toBe(false);
    expect(validatePushSubscription({ endpoint: ep }).ok).toBe(false);
    expect(validatePushSubscription(null).ok).toBe(false);
  });

  test('endpoint legado arbitrário não é chamável no envio', () => {
    expect(isCallablePushEndpoint('https://fcm.googleapis.com/fcm/send/x')).toBe(true);
    expect(isCallablePushEndpoint('https://evil.example.com/x')).toBe(false);
    expect(isCallablePushEndpoint('http://fcm.googleapis.com/x')).toBe(false);
  });
});

describe('rate-limit por IP', () => {
  test('bloqueia após o limite e libera na janela seguinte', () => {
    const limiter = createRateLimiter({ limit: 2, windowMs: 60_000 });
    expect(limiter.check('1.2.3.4', 0).allowed).toBe(true);
    expect(limiter.check('1.2.3.4', 1_000).allowed).toBe(true);
    const blocked = limiter.check('1.2.3.4', 2_000);
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSec).toBe(58);
    expect(limiter.check('5.6.7.8', 2_000).allowed).toBe(true); // outro IP
    expect(limiter.check('1.2.3.4', 60_000).allowed).toBe(true); // janela nova
  });

  test('clientIp prefere x-real-ip e saneia valor forjado', () => {
    const h = (map: Record<string, string>) => ({
      get: (name: string) => map[name] ?? null,
    });
    expect(clientIpFromHeaders(h({ 'x-real-ip': '203.0.113.9' }))).toBe('203.0.113.9');
    expect(
      clientIpFromHeaders(h({ 'x-forwarded-for': '198.51.100.2, 10.0.0.1' })),
    ).toBe('198.51.100.2');
    expect(clientIpFromHeaders(h({ 'x-real-ip': 'lixo com espaços' }))).toBe(
      'desconhecido',
    );
    expect(clientIpFromHeaders(h({}))).toBe('desconhecido');
  });

  test('readBodyTextCapped corta corpo acima do teto', async () => {
    const ok = new Request('http://x.test/', { method: 'POST', body: 'abc' });
    expect(await readBodyTextCapped(ok, 10)).toBe('abc');
    const grande = new Request('http://x.test/', {
      method: 'POST',
      body: 'a'.repeat(100),
    });
    expect(await readBodyTextCapped(grande, 10)).toBeNull();
  });
});

describe('sessão admin v2 (B3)', () => {
  const env: NodeJS.ProcessEnv = {
    NODE_ENV: 'test',
    ADMIN_SESSION_SECRET: 'segredo-de-teste',
  };
  const NOW = 1_800_000_000_000;

  test('emite e verifica; adulteração e expiração falham', () => {
    const value = makeSessionValue(NOW, env);
    expect(value.startsWith('v2.')).toBe(true);
    const parsed = parseSessionValue(value, NOW + 1000, env);
    expect(parsed?.jti).toMatch(/^[0-9a-f]{32}$/);
    expect(verifySessionValue(value, NOW + 1000, env)).toBe(true);
    expect(verifySessionValue(value, NOW + 9 * 3600_000, env)).toBe(false);
    const adulterado = value.slice(0, -1) + (value.endsWith('0') ? '1' : '0');
    expect(verifySessionValue(adulterado, NOW + 1000, env)).toBe(false);
    expect(verifySessionValue(undefined, NOW, env)).toBe(false);
    expect(verifySessionValue('lixo', NOW, env)).toBe(false);
  });

  test('cada login tem jti próprio (revogação individual)', () => {
    const a = parseSessionValue(makeSessionValue(NOW, env), NOW, env);
    const b = parseSessionValue(makeSessionValue(NOW, env), NOW, env);
    expect(a?.jti).not.toBe(b?.jti);
  });

  test('legado aceito até expirar; epoch revoga legado e v2 antigo', () => {
    const exp = String(NOW + 3600_000);
    const mac = createHmac('sha256', 'segredo-de-teste').update(exp).digest('hex');
    const legado = `${exp}.${mac}`;
    expect(parseSessionValue(legado, NOW, env)?.jti).toBeNull();
    const comEpoch = { ...env, ADMIN_SESSION_EPOCH: '2026-12-29' };
    expect(verifySessionValue(legado, NOW, comEpoch)).toBe(false);
    const v2Antigo = makeSessionValue(NOW, env);
    expect(verifySessionValue(v2Antigo, NOW, comEpoch)).toBe(false);
    expect(verifySessionValue(makeSessionValue(NOW, comEpoch), NOW, comEpoch)).toBe(true);
  });

  test('TTL padrão 8h, configurável entre 1h e 8h', () => {
    expect(sessionTtlMs(env)).toBe(8 * 3600_000);
    expect(sessionTtlMs({ ...env, ADMIN_SESSION_TTL_HOURS: '2' })).toBe(2 * 3600_000);
    expect(sessionTtlMs({ ...env, ADMIN_SESSION_TTL_HOURS: '99' })).toBe(8 * 3600_000);
    expect(sessionTtlMs({ ...env, ADMIN_SESSION_TTL_HOURS: 'abc' })).toBe(8 * 3600_000);
  });

  test('pruneRevoked descarta expiradas/malformadas e limita tamanho', () => {
    const jti = 'a'.repeat(32);
    const list = pruneRevoked(
      [
        { jti, expiresAt: NOW + 1000 },
        { jti: 'b'.repeat(32), expiresAt: NOW - 1 },
        { jti: 'invalido', expiresAt: NOW + 1000 },
      ],
      NOW,
    );
    expect(list).toEqual([{ jti, expiresAt: NOW + 1000 }]);
  });
});

describe('concorrência limitada (M6)', () => {
  test('respeita o teto e preserva a ordem', async () => {
    let inFlight = 0;
    let maxInFlight = 0;
    const results = await mapWithConcurrency(
      Array.from({ length: 50 }, (_, i) => i),
      5,
      async (i) => {
        inFlight++;
        maxInFlight = Math.max(maxInFlight, inFlight);
        await new Promise((r) => setTimeout(r, 2));
        inFlight--;
        return i * 2;
      },
    );
    expect(maxInFlight).toBeLessThanOrEqual(5);
    expect(results).toEqual(Array.from({ length: 50 }, (_, i) => i * 2));
    expect(await mapWithConcurrency([], 5, async (x) => x)).toEqual([]);
  });
});
