import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowLeft,
  BellRing,
  Database,
  FileText,
  HandCoins,
  Mail,
  MonitorSmartphone,
  RefreshCcw,
  ShieldCheck,
  Users,
} from "lucide-react";

export const metadata: Metadata = {
  title: "Política de Privacidade — Diário da Riqueza",
  description:
    "Como o Diário da Riqueza trata seus dados: local-first no seu dispositivo, sincronização cifrada opcional, notificações push opcionais, apoios via Cakto/Pix e mural de fundadores só com apoiadores reais.",
  alternates: { canonical: "/privacidade" },
};

const SECTIONS: {
  id: string;
  icon: typeof Database;
  title: string;
  paragraphs: string[];
  list?: string[];
}[] = [
  {
    id: "dados-locais",
    icon: Database,
    title: "1. Seus dados ficam no seu dispositivo",
    paragraphs: [
      "O Diário da Riqueza foi construído com uma arquitetura local-first: os registros que você cria — entradas do diário, sonhos, metas, orçamento, estudos, anexos e progresso — são gravados no armazenamento do seu próprio navegador (IndexedDB). O aplicativo não pede cadastro e não envia o conteúdo que você escreve em texto claro para nenhum servidor.",
      "Isso significa que ninguém — nem mesmo os criadores do projeto — consegue ler suas anotações ou ver seus valores financeiros. As únicas exceções são os recursos opcionais descritos abaixo (sincronização cifrada e notificações push), que só funcionam se você ativá-los, e os dados de apoio processados pela Cakto. Se você trocar de dispositivo ou limpar os dados do navegador sem backup, os registros locais não nos acompanham — por isso recomendamos os backups e exportações do próprio app.",
    ],
    list: [
      "O aplicativo não coleta e-mail, telefone ou CPF e não exige conta;",
      "Não usamos cookies de publicidade nem rastreadores de terceiros;",
      "Não vendemos nem alugamos dados pessoais.",
    ],
  },
  {
    id: "preferencias",
    icon: MonitorSmartphone,
    title: "2. Preferências locais (localStorage)",
    paragraphs: [
      "Para que a experiência seja agradável, o app guarda no seu dispositivo algumas preferências de uso: tema escolhido (escuro ou claro), ano em foco, configurações de lembretes e o estado do onboarding. Essas informações permanecem no seu navegador.",
      "Você pode apagar tudo isso a qualquer momento: nas Configurações do app existem opções de backup, exportação e limpeza de dados. Ao limpar os dados do site no seu navegador, todo o conteúdo e as preferências locais são removidos de forma definitiva.",
    ],
  },
  {
    id: "sincronizacao",
    icon: RefreshCcw,
    title: "3. Sincronização cifrada (opcional)",
    paragraphs: [
      "Se você ativar a sincronização entre dispositivos, o app cifra uma cópia dos seus dados no seu próprio aparelho, com uma senha que você define, e envia apenas esse pacote cifrado (blob) para o servidor, identificado por um código de cofre. A senha nunca sai do seu dispositivo e não é conhecida pelo servidor: sem ela, o pacote não pode ser lido — nem por nós.",
      "O servidor guarda somente o pacote cifrado e a data da última atualização, em armazenamento contratado para esse fim (KV/Blob). Quem tiver o código do cofre consegue baixar o pacote cifrado, então guarde o código e a senha com o mesmo cuidado de uma senha de banco. Se você não ativar a sincronização, nada disso acontece.",
    ],
  },
  {
    id: "push",
    icon: BellRing,
    title: "4. Notificações push (opcional)",
    paragraphs: [
      "Se você ativar os lembretes por notificação, o navegador gera uma inscrição de push (um endereço técnico do serviço de notificações do seu navegador e chaves públicas efêmeras). Essa inscrição fica guardada no servidor para que possamos enviar os lembretes que você pediu. Ela não contém seu nome, e-mail nem o conteúdo dos seus registros.",
      "Você pode desativar as notificações a qualquer momento nas configurações do app ou do navegador; ao desativar, a inscrição é removida do servidor.",
    ],
  },
  {
    id: "pagamentos",
    icon: HandCoins,
    title: "5. Apoios e pagamentos (Cakto e Pix)",
    paragraphs: [
      "O núcleo do Diário da Riqueza é gratuito. Quem quiser pode assinar o plano PRO opcional (sincronização automática e backup versionado; preços em /planos) ou fortalecer o projeto com um apoio pontual (R$ 5, R$ 15 ou R$ 50) ou assinar o plano Apoiador Fundador (R$ 9,90/mês). No checkout da Cakto soma uma taxa de R$ 0,99 por cobrança, então os totais são R$ 5,99, R$ 15,99, R$ 50,99 e R$ 10,89/mês, respectivamente. Também existe o Pix direto para o criador, com valor livre e sem essa taxa.",
      "O processamento dos pagamentos pela Cakto é feito pela própria Cakto: os dados de pagamento (cartão, Pix ou boleto) são fornecidos diretamente a ela, sob as políticas dela. Nós não vemos nem armazenamos número de cartão ou dados bancários completos de quem apoia.",
      "Da Cakto, o painel administrativo do projeto acessa os dados das operações de apoio — incluindo nome e e-mail de quem apoiou, produto, valor e status da assinatura — exclusivamente para reconhecer o apoio, manter o mural de fundadores, prestar suporte e acompanhar a saúde do projeto. Eventos automáticos de pagamento (webhooks) são registrados no servidor apenas como um resumo sem dados pessoais (tipo do evento, status, valor e identificadores resumidos).",
      "No Pix direto, a chave Pix é do próprio criador e é exposta de propósito na tela de apoio (botão de copiar e QR Code com o nome do recebedor) para você conferir antes de pagar. Ao pagar via Pix, o seu banco mostra ao recebedor os dados que o Pix normalmente compartilha entre pagador e recebedor.",
    ],
  },
  {
    id: "mural",
    icon: Users,
    title: "6. Mural dos Fundadores",
    paragraphs: [
      "O mural público da página inicial mostra o criador do projeto (Fundador Ouro) e somente apoiadores reais do plano Fundador, com assinatura ativa ou em atraso dentro da carência de 7 dias. Nenhum nome ou contagem do mural é inventado: quando não há apoiadores reais, o mural diz isso abertamente.",
      "Por respeito à privacidade, o mural exibe apenas o nome em formato abreviado (por exemplo, \u201cMaria S.\u201d), o mês de entrada e o tempo de recorrência — nunca e-mail, documento, valores pagos ou dados de contato. Assinatura cancelada ou pausada sai do mural; assinatura em atraso sai após a carência de 7 dias.",
      "Se você é apoiador e prefere não aparecer no mural, ou deseja alterar a forma como seu nome é exibido, basta nos avisar pelo canal de contato abaixo que ajustamos ou removemos seu nome em até 7 dias.",
    ],
  },
  {
    id: "lgpd",
    icon: ShieldCheck,
    title: "7. Seus direitos (LGPD)",
    paragraphs: [
      "A Lei Geral de Proteção de Dados (Lei nº 13.709/2018) garante ao titular uma série de direitos: confirmação de tratamento, acesso, correção, anonimização, portabilidade e eliminação dos dados. Como o conteúdo que você cria fica no seu dispositivo (e, se você ativar a sincronização, sai apenas cifrado), na prática você já exerce o controle total sobre ele: pode acessar, exportar, corrigir e apagar tudo diretamente no app.",
      "Os dados fora do seu dispositivo são apenas: o pacote cifrado de sincronização e a inscrição de push, se você ativar esses recursos; e os dados de apoio tratados pela Cakto e acessados no painel administrativo (nome, e-mail, produto, valor e status), além do nome abreviado do mural, quando aplicável. Para exercer qualquer direito sobre esses dados — acesso, correção ou exclusão —, fale conosco pelo canal de contato e responderemos em até 15 dias.",
    ],
  },
  {
    id: "contato",
    icon: Mail,
    title: "8. Contato",
    paragraphs: [
      "Dúvidas sobre esta política, pedidos relacionados ao mural de fundadores ou qualquer assunto de privacidade podem ser enviados para clodoaldo608@gmail.com. Este documento pode ser atualizado para refletir melhorias no projeto; a data da última revisão está indicada abaixo e mudanças relevantes serão comunicadas nesta mesma página.",
    ],
  },
];

const UPDATED = "outubro de 2026";

export default function PrivacidadePage() {
  return (
    <main className="min-h-dvh">
      <div className="mx-auto w-full max-w-3xl px-4 py-12 sm:px-6 sm:py-16">
        <Link
          href="/"
          className="inline-flex items-center gap-2 text-sm text-muted-foreground transition-colors hover:text-gold"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Voltar para o início
        </Link>

        <header className="mt-8">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-gold">
            <FileText className="h-4 w-4" aria-hidden="true" />
            Transparência
          </div>
          <h1 className="mt-3 font-display text-4xl font-bold sm:text-5xl">
            Política de <span className="gold-gradient-text">Privacidade</span>
          </h1>
          <p className="mt-4 text-lg leading-relaxed text-muted-foreground">
            A regra é simples: <strong className="text-foreground">seus dados são seus</strong>. O
            Diário da Riqueza funciona localmente no seu dispositivo; o servidor
            só guarda o que você ativar (sincronização cifrada e notificações)
            e os dados de apoio da Cakto. Esta página explica, sem juridiquês,
            exatamente como isso funciona — incluindo o que acontece quando
            você decide apoiar o projeto.
          </p>
          <p className="mt-3 text-sm text-muted-foreground">
            Última atualização: {UPDATED}.
          </p>
        </header>

        <div className="mt-10 space-y-8">
          {SECTIONS.map((s) => (
            <section
              key={s.id}
              id={s.id}
              aria-labelledby={`${s.id}-titulo`}
              className="scroll-mt-20 rounded-3xl border border-border bg-card p-6 sm:p-8"
            >
              <div className="flex items-center gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-gold/40 bg-gold/10">
                  <s.icon className="h-5 w-5 text-gold" aria-hidden="true" />
                </span>
                <h2 id={`${s.id}-titulo`} className="font-display text-xl font-bold sm:text-2xl">
                  {s.title}
                </h2>
              </div>
              <div className="mt-4 space-y-4">
                {s.paragraphs.map((p, i) => (
                  <p key={i} className="text-sm leading-relaxed text-muted-foreground sm:text-base">
                    {p}
                  </p>
                ))}
                {s.list ? (
                  <ul className="space-y-2 pl-1">
                    {s.list.map((item) => (
                      <li
                        key={item}
                        className="flex items-start gap-2 text-sm leading-relaxed text-muted-foreground sm:text-base"
                      >
                        <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-gold" aria-hidden="true" />
                        {item}
                      </li>
                    ))}
                  </ul>
                ) : null}
              </div>
            </section>
          ))}
        </div>

        <footer className="mt-10 border-t border-border/60 pt-6 text-sm text-muted-foreground">
          <p>
            Leia também os{" "}
            <Link href="/termos" className="text-gold underline-offset-4 hover:underline">
              Termos de Uso
            </Link>
            . Dúvidas rápidas? A seção{" "}
            <Link href="/#privacidade" className="text-gold underline-offset-4 hover:underline">
              Privacidade
            </Link>{" "}
            da página inicial resume estes pontos.
          </p>
        </footer>
      </div>
    </main>
  );
}
