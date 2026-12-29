/**
 * Rate limit por janela fixa, em memória POR INSTÂNCIA (serverless).
 *
 * Limite honesto do desenho: cada instância quente tem seu próprio
 * contador — um atacante distribuído entre instâncias consegue mais
 * que o teto nominal. Ainda assim contém flood/abuso de uma origem só
 * (o caso real de abuso de armazenamento) sem depender de backend
 * externo nem trancar usuário legítimo quando o storage cai. Para
 * teto global de verdade seria preciso contador no KV/Blob a cada
 * requisição (custo + ponto de falha) — fora do escopo desta fase.
 *
 * Módulo puro (sem server-only) para ser testável isolado.
 */

export interface RateLimitResult {
  allowed: boolean;
  /** Segundos até a janela virar (para o header Retry-After). */
  retryAfterSec: number;
  remaining: number;
}

export interface RateLimiter {
  check(key: string, now?: number): RateLimitResult;
}

export function createRateLimiter(opts: {
  limit: number;
  windowMs: number;
  /** Teto de chaves guardadas (varredura oportunista acima disso). */
  maxKeys?: number;
}): RateLimiter {
  const { limit, windowMs } = opts;
  const maxKeys = opts.maxKeys ?? 10_000;
  const buckets = new Map<string, { count: number; windowStart: number }>();

  return {
    check(key: string, now: number = Date.now()): RateLimitResult {
      if (buckets.size > maxKeys) {
        for (const [k, v] of buckets) {
          if (now - v.windowStart >= windowMs) buckets.delete(k);
        }
      }
      let bucket = buckets.get(key);
      if (!bucket || now - bucket.windowStart >= windowMs) {
        bucket = { count: 0, windowStart: now };
        buckets.set(key, bucket);
      }
      bucket.count += 1;
      const retryAfterSec = Math.max(
        1,
        Math.ceil((bucket.windowStart + windowMs - now) / 1000),
      );
      return {
        allowed: bucket.count <= limit,
        retryAfterSec,
        remaining: Math.max(0, limit - bucket.count),
      };
    },
  };
}

/**
 * IP do chamador atrás do proxy da Vercel: `x-real-ip` é posto pela
 * plataforma; `x-forwarded-for` (primeiro salto) é o fallback. Em
 * self-host sem proxy confiável esses headers são forjáveis — o rate
 * limit vira apenas contenção, nunca autenticação (documentado).
 * Valor saneado (comprimento/caracteres) porque vira chave de Map.
 */
export function clientIpFromHeaders(headers: {
  get(name: string): string | null;
}): string {
  const raw =
    headers.get('x-real-ip') ??
    headers.get('x-forwarded-for')?.split(',')[0] ??
    '';
  const ip = raw.trim().slice(0, 64);
  return /^[0-9a-fA-F.:]+$/.test(ip) ? ip : 'desconhecido';
}

/**
 * Lê o corpo como texto com teto de bytes — sem confiar só no
 * Content-Length (pode faltar/mentir). Devolve null se estourar o
 * teto; o chamador responde 413. Corpo vazio devolve ''.
 */
export async function readBodyTextCapped(
  req: Request,
  maxBytes: number,
): Promise<string | null> {
  const declared = Number(req.headers.get('content-length') ?? '');
  if (Number.isFinite(declared) && declared > maxBytes) return null;
  if (!req.body) return '';
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel().catch(() => undefined);
      return null;
    }
    chunks.push(value);
  }
  const buf = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    buf.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(buf);
}
