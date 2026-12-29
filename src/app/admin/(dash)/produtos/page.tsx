/**
 * /admin/produtos — catálogo do Diário da Riqueza na Cakto (leitura + link).
 *
 * ESCOPO: somente produtos deste projeto (os demais produtos da conta —
 * outros apps do criador — ficam de fora; ver listDrProducts).
 *
 * Edição de produtos no v1 é propositalmente SOMENTE LEITURA: preço/nome
 * afetam vendas em produção e o painel do criador da Cakto continua sendo
 * a fonte segura para alterações estruturais. Aqui o operador confere
 * status, preços e links públicos de checkout.
 */

import { listDrProducts } from '@/lib/cakto-server';
import { BRL, CaktoError, PageHeader, StatusBadge, Td } from '../ui';
import { requireAdmin } from '@/lib/admin-auth';

export const dynamic = 'force-dynamic';

export default async function AdminProductsPage() {
  await requireAdmin(); // defesa em profundidade (layout também exige)
  let data: Awaited<ReturnType<typeof listDrProducts>> | null = null;
  let error: unknown = null;
  try {
    data = await listDrProducts();
  } catch (e) {
    error = e;
  }

  return (
    <div className="space-y-6">
      <PageHeader title="Produtos" description="Catálogo do Diário da Riqueza na Cakto — os outros produtos da conta (Destrava, ResíduoZero, PsicoRisk e afins) não aparecem aqui. Alterações estruturais continuam no painel da Cakto — aqui é leitura e conferência." />

      {error ? (
        <CaktoError error={error} />
      ) : (
        <>
        <p className="text-xs text-muted-foreground">
          Origem: API da Cakto com as credenciais de produção, filtrada pela
          lista oficial de IDs do projeto (apoios + planos PRO) — produto de
          outra conta não entra, mesmo com nome parecido.
          {data?.fetchedAt && (
            <> Consulta em {new Date(data.fetchedAt).toLocaleString('pt-BR')}.</>
          )}
        </p>
        {data && data.missingIds.length > 0 && (
          <div className="rounded-2xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm">
            <p className="font-semibold">Atenção: {data.missingIds.length} produto(s) oficial(is) não voltaram da API.</p>
            <p className="mt-1 text-xs text-muted-foreground">
              Isso acontece quando as credenciais Cakto de produção apontam
              para outra conta/workspace. Gere credenciais novas na conta
              certa e troque as variáveis na Vercel. IDs ausentes:{' '}
              <span className="font-mono">{data.missingIds.join(', ')}</span>
            </p>
          </div>
        )}
        <div className="max-w-full overflow-hidden rounded-3xl border border-border bg-card shadow-sm">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border bg-muted/40 text-left">
                {['Produto', 'ID', 'Tipo', 'Preço', 'Status', 'Métodos', 'Página de vendas'].map((h) => (
                  <th key={h} className="px-3 py-3 sm:px-4 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {!data || data.data.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-muted-foreground">
                    Nenhum produto oficial do projeto voltou da API — confira as
                    credenciais Cakto de produção (podem ser de outra conta).
                  </td>
                </tr>
              ) : (
                data.data.map((p, i) => (
                  <tr key={p.id ?? i} className="hover:bg-muted/30">
                    <Td>
                      <p className="font-semibold">{p.name}</p>
                      <p className="mt-0.5 max-w-md truncate text-xs text-muted-foreground">
                        {p.description ?? ''}
                      </p>
                    </Td>
                    <Td className="max-w-40 truncate font-mono text-[11px] text-muted-foreground" >
                      {p.id}
                    </Td>
                    <Td className="text-xs">
                      {p.type === 'subscription' ? 'assinatura' : 'único'}
                    </Td>
                    <Td className="font-semibold">{BRL(p.price)}</Td>
                    <Td><StatusBadge status={p.status} /></Td>
                    <Td className="text-xs text-muted-foreground">
                      {(p.paymentMethods ?? []).join(', ') || '—'}
                    </Td>
                    <Td className="max-w-48 truncate text-xs">
                      {p.salesPage ? (
                        <a
                          href={p.salesPage}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-gold underline-offset-2 hover:underline"
                        >
                          {p.salesPage}
                        </a>
                      ) : '—'}
                    </Td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        </>
      )}
    </div>
  );
}
