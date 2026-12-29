/**
 * Executa `fn` sobre os itens com no máximo `limit` em voo por vez,
 * preservando a ordem dos resultados. Usado no envio push em lote
 * (auditoria M6: sequencial estourava os 60s do cron com milhares de
 * inscritos; paralelo sem teto derrubaria os serviços de push).
 */
export async function mapWithConcurrency<T, R>(
  items: readonly T[],
  limit: number,
  fn: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  const workers = Array.from(
    { length: Math.max(1, Math.min(limit, items.length)) },
    async () => {
      for (;;) {
        const index = next++;
        if (index >= items.length) return;
        results[index] = await fn(items[index], index);
      }
    },
  );
  await Promise.all(workers);
  return results;
}
