import { NextResponse } from 'next/server';
import {
  getVault, getVaultVersion, listVaultVersions, putVault, syncPersistenceMode,
} from '@/lib/sync-store';
import { validateProToken } from '@/lib/pro-server';
import {
  isValidVaultId,
  normalizeVaultId,
  validateSyncEnvelope,
  MAX_BLOB_CHARS,
} from '@/lib/sync/validation';
import {
  clientIpFromHeaders,
  createRateLimiter,
  readBodyTextCapped,
} from '@/lib/rate-limit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * /api/sync — envelope cifrado E2E por código de cofre.
 *
 * Segurança (auditoria A6, Fase 3): validação estrita de vaultId e do
 * envelope, teto de corpo, rate-limit por IP (janela em memória por
 * instância — ver src/lib/rate-limit.ts) e teto global de cofres
 * também no modo remoto (src/lib/sync-store.ts). O vaultId continua
 * sendo a capacidade de acesso ao envelope (quem tem o código baixa/
 * sobrescreve o blob cifrado; a senha protege a leitura) — risco
 * residual e motivo de não exigir prova de posse estão documentados
 * em src/lib/sync/validation.ts.
 */

const WINDOW_MS = 10 * 60 * 1000;
const getLimiter = createRateLimiter({ limit: 120, windowMs: WINDOW_MS });
const putLimiter = createRateLimiter({ limit: 30, windowMs: WINDOW_MS });
/** Blob de 5 MB + overhead de JSON/vaultId/iv. */
const MAX_BODY_BYTES = MAX_BLOB_CHARS + 64 * 1024;

function json(body: unknown, status = 200, extraHeaders?: HeadersInit) {
  return NextResponse.json(body, {
    status,
    headers: { 'Cache-Control': 'no-store', ...extraHeaders },
  });
}

function rateLimited(retryAfterSec: number) {
  return json(
    { ok: false, found: false, error: 'Muitas requisições. Aguarde e tente de novo.' },
    429,
    { 'Retry-After': String(retryAfterSec) },
  );
}

/**
 * GET /api/sync?vaultId=DR-XXXX-XXXX-XXXX
 * → { found, updatedAt?, iv?, blob? } — envelope cifrado (E2E).
 * vaultId fora do formato gerado → 400 (antes: found:false silencioso).
 */
export async function GET(req: Request) {
  const limit = getLimiter.check(clientIpFromHeaders(req.headers));
  if (!limit.allowed) return rateLimited(limit.retryAfterSec);
  const { searchParams } = new URL(req.url);
  const vaultId = normalizeVaultId(searchParams.get('vaultId') ?? '');
  if (!isValidVaultId(vaultId)) {
    return json({ found: false, error: 'Código de cofre inválido.' }, 400);
  }
  // Backup versionado é recurso PRO: listar/restaurar versões exige
  // token PRO válido deste aparelho (trial incluso). O sync manual
  // gratuito (GET/PUT do cofre atual) não muda.
  const wantsVersions = searchParams.get('versions') === '1';
  const versionAt = searchParams.get('version');
  if (wantsVersions || versionAt) {
    const token = req.headers.get('x-pro-token') ?? '';
    const deviceId = req.headers.get('x-device-id') ?? '';
    const activation = token && deviceId
      ? await validateProToken(token, deviceId)
      : null;
    if (!activation) {
      return json(
        { found: false, error: 'Backup versionado é um recurso PRO. Ative o PRO ou o teste gratuito para usar.' },
        403,
      );
    }
    if (wantsVersions) {
      return json({ found: true, versions: await listVaultVersions(vaultId) });
    }
    const version = await getVaultVersion(vaultId, versionAt ?? '');
    if (!version) return json({ found: false });
    return json({
      found: true, updatedAt: version.updatedAt, iv: version.iv, blob: version.blob,
    });
  }
  try {
    const vault = await getVault(vaultId);
    if (!vault) return json({ found: false });
    return json({
      found: true,
      updatedAt: vault.updatedAt,
      iv: vault.iv,
      blob: vault.blob,
      persistence: syncPersistenceMode(),
    });
  } catch {
    return json({ found: false });
  }
}

/**
 * PUT /api/sync — sobe o envelope cifrado do cofre.
 * Corpo: { vaultId, iv, blob } (base64 do AES-GCM; a senha nunca trafega).
 */
export async function PUT(req: Request) {
  const limit = putLimiter.check(clientIpFromHeaders(req.headers));
  if (!limit.allowed) return rateLimited(limit.retryAfterSec);
  try {
    const text = await readBodyTextCapped(req, MAX_BODY_BYTES);
    if (text === null) {
      return json({ ok: false, error: 'Blob maior que 5 MB.' }, 413);
    }
    let body: unknown;
    try {
      body = JSON.parse(text);
    } catch {
      return json({ ok: false, error: 'Corpo inválido.' }, 400);
    }
    const validated = validateSyncEnvelope(body);
    if (!validated.ok) {
      return json({ ok: false, error: validated.error }, validated.status);
    }
    const { vaultId, iv, blob } = validated.value;
    const result = await putVault(vaultId, iv, blob);
    if (result === 'full') {
      return json(
        { ok: false, error: 'Limite de cofres do servidor atingido.' },
        503,
      );
    }
    if (result !== 'ok') {
      return json({ ok: false, error: 'Envelope inválido.' }, 400);
    }
    return json({
      ok: true,
      updatedAt: new Date().toISOString(),
      persistence: syncPersistenceMode(),
    });
  } catch {
    return json({ ok: false, error: 'Corpo inválido.' }, 400);
  }
}
