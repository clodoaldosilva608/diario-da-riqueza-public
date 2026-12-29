import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowLeft, Check, Crown, HeartHandshake, ShieldCheck } from 'lucide-react';
import {
  CAKTO_FEE_BRL, CAKTO_FOUNDER_CHECKOUT_URL, CAKTO_FOUNDER_PRICE,
  PRO_PLANS, caktoCheckoutTotal, caktoFeeNote, formatPriceBRL,
} from '@/lib/cakto';

export const metadata: Metadata = {
  title: 'Planos — Diário da Riqueza',
  description:
    'Grátis com o núcleo completo, teste PRO de 14 dias sem cartão e planos PRO com sincronização automática e backup versionado. Preços com a taxa da Cakto discriminada.',
  alternates: { canonical: '/planos' },
};

const FREE_FEATURES = [
  'Lançamentos, metas, orçamento, estudos, hábitos e diário — sem limite diário',
  'Painel Financeiro, estatísticas e gamificação',
  'Exportação e backup manual dos seus dados, sempre liberados',
  'Sincronização cifrada manual entre aparelhos (código de cofre + senha)',
  'Funciona offline, sem conta e sem cadastro',
];

const PRO_FEATURES = [
  'Tudo do plano grátis',
  'Sincronização automática contínua entre aparelhos (a cada 5 minutos e ao abrir o app)',
  'Backup automático cifrado com as últimas 5 versões restauráveis',
  'Ativação em até 3 aparelhos, sem conta e sem senha nova',
  'Seus dados nunca são apagados se o plano vencer — só os recursos PRO pausam',
];

export default function PlanosPage() {
  return (
    <main className="mx-auto w-full max-w-5xl px-4 py-10 sm:px-6">
      <Link
        href="/"
        className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="h-4 w-4" /> Voltar ao Diário da Riqueza
      </Link>

      <header className="mt-8 text-center">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-gold">
          Planos
        </p>
        <h1 className="mt-2 font-display text-3xl font-bold sm:text-4xl">
          Grátis de verdade. PRO para quem quer conveniência.
        </h1>
        <p className="mx-auto mt-3 max-w-2xl text-sm leading-relaxed text-muted-foreground">
          O núcleo do Diário da Riqueza é gratuito e continua útil para sempre.
          O PRO adiciona sincronização automática e backup versionado — e você
          pode testar por <strong className="text-foreground">14 dias grátis,
          sem cartão</strong>, em Configurações → Plano, dentro do app. Sem
          cobrança automática ao fim do teste.
        </p>
      </header>

      <section className="mt-10 grid gap-4 md:grid-cols-2" aria-label="Grátis e PRO">
        <div className="rounded-3xl border border-border bg-card p-6 shadow-sm">
          <h2 className="font-display text-xl font-bold">Grátis</h2>
          <p className="mt-1 text-3xl font-bold">
            R$ 0 <span className="text-sm font-normal text-muted-foreground">para sempre</span>
          </p>
          <ul className="mt-4 space-y-2 text-sm">
            {FREE_FEATURES.map((f) => (
              <li key={f} className="flex gap-2">
                <Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-wealth" />
                <span>{f}</span>
              </li>
            ))}
          </ul>
          <Link
            href="/"
            className="mt-6 block rounded-xl border border-border px-4 py-2.5 text-center text-sm font-semibold hover:bg-muted/50"
          >
            Usar grátis agora
          </Link>
        </div>

        <div className="rounded-3xl border border-gold/50 bg-card p-6 shadow-sm">
          <h2 className="flex items-center gap-2 font-display text-xl font-bold">
            <Crown className="h-5 w-5 text-gold" /> PRO
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Conveniência nova, sem tirar nada do grátis:
          </p>
          <ul className="mt-4 space-y-2 text-sm">
            {PRO_FEATURES.map((f) => (
              <li key={f} className="flex gap-2">
                <Check className="mt-0.5 h-4 w-4 shrink-0 text-gold" />
                <span>{f}</span>
              </li>
            ))}
          </ul>
          <p className="mt-4 flex items-start gap-2 text-xs text-muted-foreground">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-gold" />
            Ativação com o e-mail da compra + código do pedido, em
            Configurações → Plano. Reembolso em até 7 dias conforme o Código
            de Defesa do Consumidor, direto pela Cakto.
          </p>
        </div>
      </section>

      <section className="mt-6 grid gap-4 md:grid-cols-3" aria-label="Preços do PRO">
        {PRO_PLANS.map((plan) => (
          <div
            key={plan.id}
            className={`rounded-3xl border bg-card p-6 shadow-sm ${
              plan.hero ? 'border-gold/70 ring-1 ring-gold/40' : 'border-border'
            }`}
          >
            {plan.hero && (
              <p className="mb-2 inline-block rounded-full bg-gold/15 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider text-gold">
                Melhor custo por mês
              </p>
            )}
            <h3 className="font-display text-lg font-bold">{plan.name}</h3>
            <p className="mt-2 text-3xl font-bold">
              {formatPriceBRL(caktoCheckoutTotal(plan.price))}
              <span className="ml-1 text-sm font-normal text-muted-foreground">
                {plan.periodLabel}
              </span>
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              {caktoFeeNote(plan.price)} (taxa Cakto de {formatPriceBRL(CAKTO_FEE_BRL)} inclusa no total)
            </p>
            {plan.id === 'pro_anual' && (
              <p className="mt-1 text-xs text-muted-foreground">
                Equivale a R$ 9,99/mês — metade do mensal.
              </p>
            )}
            {plan.id === 'mestre' && (
              <p className="mt-1 text-xs text-muted-foreground">
                Coorte fundadora limitada: quando fechar, o vitalício sai da
                oferta. Quem comprou, mantém para sempre.
              </p>
            )}
            <a
              href={plan.checkoutUrl}
              target="_blank"
              rel="noopener noreferrer"
              className={`mt-5 block rounded-xl px-4 py-2.5 text-center text-sm font-semibold ${
                plan.hero
                  ? 'bg-gold text-black hover:bg-gold-light'
                  : 'border border-gold/50 text-gold hover:bg-gold/10'
              }`}
            >
              Assinar por {formatPriceBRL(caktoCheckoutTotal(plan.price))}
            </a>
          </div>
        ))}
      </section>

      <section
        className="mt-6 rounded-3xl border border-border bg-card p-6 shadow-sm"
        aria-label="Apoiar o projeto"
      >
        <h2 className="flex items-center gap-2 font-display text-lg font-bold">
          <HeartHandshake className="h-5 w-5 text-gold" /> Apoiar o projeto é outra coisa
        </h2>
        <p className="mt-2 max-w-3xl text-sm leading-relaxed text-muted-foreground">
          O Apoiador Fundador ({formatPriceBRL(caktoCheckoutTotal(CAKTO_FOUNDER_PRICE))}/mês
          no checkout, com a taxa de {formatPriceBRL(CAKTO_FEE_BRL)}) é apoio
          voluntário com nome no Mural dos Fundadores — não libera recursos PRO,
          e o PRO não exige ser Fundador. São caminhos separados: um sustenta o
          projeto, o outro adiciona conveniência.
        </p>
        <a
          href={CAKTO_FOUNDER_CHECKOUT_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-4 inline-block rounded-xl border border-border px-4 py-2.5 text-sm font-semibold hover:bg-muted/50"
        >
          Ser Apoiador Fundador — {formatPriceBRL(caktoCheckoutTotal(CAKTO_FOUNDER_PRICE))}/mês
        </a>
      </section>

      <footer className="mt-10 text-center text-xs text-muted-foreground">
        <p>
          Pagamentos processados pela Cakto. Cancelamento a qualquer momento
          pela plataforma; o acesso PRO vale até o fim do período já pago.
          Dúvidas de ativação: use o e-mail de contato no rodapé da página
          inicial.
        </p>
        <p className="mt-2">
          <Link href="/termos" className="underline-offset-2 hover:underline">Termos de Uso</Link>
          {' · '}
          <Link href="/privacidade" className="underline-offset-2 hover:underline">Privacidade</Link>
        </p>
      </footer>
    </main>
  );
}
