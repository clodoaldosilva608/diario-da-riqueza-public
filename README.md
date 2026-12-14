![Diário da Riqueza](https://clodoaldo.vercel.app/assets/apps/app-diario-da-riqueza.jpg)

# Diário da Riqueza

**Transforme seus objetivos em prática diária.** Metas, orçamento, estudos e
hábitos em um só lugar — gratuito, funciona offline e os dados do seu diário
ficam no seu dispositivo.

[![Licença: MIT](https://img.shields.io/badge/licença-MIT-green.svg)](LICENSE)
[![Status: lançado](https://img.shields.io/badge/status-lançado-blue.svg)](https://diariodariqueza.vercel.app/)
[![CI](https://github.com/clodoaldosilva608/diario-da-riqueza-public/actions/workflows/ci.yml/badge.svg)](https://github.com/clodoaldosilva608/diario-da-riqueza-public/actions/workflows/ci.yml)

- **App no ar:** https://diariodariqueza.vercel.app/
- **Portfólio do criador:** https://clodoaldo.vercel.app/
- **Licença:** [MIT](LICENSE) — contribuições com DCO (sign-off), ver [CONTRIBUTING.md](CONTRIBUTING.md)

## O que o app faz

Aplicação **local-first** de evolução pessoal e financeira: meta financeira
clara, orçamento, estudos de finanças e negócios, registro diário com prática
obrigatória e gamificação (XP, níveis e conquistas).

- **Diário diário** — acordar, exercício, alimentação, estudo do dia, ações
  produtivas, receita/despesa, pensamentos e o campo obrigatório "o que
  coloquei em prática hoje"; humor e energia (1–10), anexos, templates,
  calendário mensal, heatmap anual e busca global (Ctrl/Cmd + K).
- **Sonhos e metas** — lista de sonhos e metas categorizadas (saúde,
  financeira, relacionamento, espiritual, carreira, estilo de vida) com
  progresso, valor-alvo e prazo.
- **Orçamento** — lançamentos únicos ou mensais recorrentes, gráficos de
  fluxo de caixa e categorias, projeção até a meta e taxa de poupança.
- **Biblioteca de estudos** — temas pré-semeados de finanças (CDB, CDI,
  Tesouro Direto, ações, FIIs, juros compostos…) e negócios (vendas,
  marketing, produto, precificação…), com progresso e campo "o que aprendi".
- **Gamificação** — XP por registrar o dia, praticar, estudar e concluir
  metas; níveis de Iniciante a Milionário; conquistas e sequência (streak).
- **Exportação e impressão** — PDF, Word (.docx), Excel (.xlsx), Markdown e
  JSON (backup total), por dia, mês, ano ou diário completo; impressão no
  formato do app ou como diário físico.
- **Offline e PWA** — instalável, com service worker; os dados do diário
  vivem no IndexedDB do dispositivo, com backup automático diário e opção de
  conectar uma pasta local (File System Access API, em navegadores
  compatíveis) para backups, exportações e anexos.
- **Extras** — múltiplos diários por ano, modo foco, lembrete diário local,
  tema escuro premium e tema claro, estatísticas avançadas, integração com
  Obsidian e sincronização opcional entre dispositivos.

### Recursos de servidor (opcionais)

O núcleo do diário não precisa de servidor nem de conta. Alguns recursos da
versão publicada usam rotas de servidor e só funcionam com as variáveis de
ambiente correspondentes configuradas (ver `.env.example`): painel
administrativo do operador (`/admin`), portal de notícias/avisos, apoio
voluntário via Pix e checkout Cakto com Mural dos Fundadores, notificações
push (Web Push/VAPID) e sincronização opcional. Sem essas variáveis, esses
recursos ficam desligados de forma segura (fail-closed) e o diário continua
funcionando localmente.

### O que o app não faz

Não é banco, corretora nem consultoria financeira: não movimenta dinheiro,
não recomenda investimentos e não substitui orientação profissional. O apoio
voluntário ao projeto (Pix/Cakto) é opcional e não desbloqueia
funcionalidades — o acesso à ferramenta é gratuito.

## Stack

| Camada | Tecnologia |
| --- | --- |
| Framework | Next.js 16 (App Router) + React 19 + TypeScript |
| Estilo | Tailwind CSS 4 + shadcn/ui (Radix) + Framer Motion |
| Estado | Zustand |
| Banco local | Dexie.js (IndexedDB) + dexie-react-hooks |
| PWA | Manifest + service worker próprio (`public/sw.js`) |
| Exportação | jsPDF, docx, xlsx (SheetJS) |
| Gráficos | Recharts |
| Validação | Zod |
| Ícones | Lucide React |
| Gerenciador | Bun (`bun.lock` versionado) |

## Como rodar localmente

Pré-requisitos: [Bun](https://bun.sh/) (recomendado, pelo lockfile) ou
Node.js 20+ com npm.

```bash
# 1. Instalar dependências
bun install

# 2. (Opcional) variáveis de ambiente — só para os recursos de servidor
cp .env.example .env.local   # preencha apenas o que for usar; nunca commite valores reais

# 3. Desenvolvimento
bun run dev                  # http://localhost:3000

# 4. Qualidade e produção
bun run lint
bun test
bun run build
bun run start
```

Sem nenhuma variável de ambiente, o app sobe e o diário funciona 100%
local. As variáveis abaixo ligam apenas os recursos opcionais de servidor:

| Variável | Para quê |
| --- | --- |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `ADMIN_SESSION_SECRET` | Login do painel `/admin` (operador único) |
| `CAKTO_CLIENT_ID`, `CAKTO_CLIENT_SECRET`, `CAKTO_WEBHOOK_TOKEN` | Apoio via Cakto e Mural dos Fundadores |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | Notificações push |
| `CRON_SECRET` | Rota agendada de push (`vercel.json`) |
| `KV_REST_API_URL`, `KV_REST_API_TOKEN` | Armazenamento KV (sincronização/push) |
| `BLOB_READ_WRITE_TOKEN` | Armazenamento de mídia (Vercel Blob) |
| `DATABASE_URL` | Prisma (legado do template; o núcleo usa IndexedDB) |

## Estrutura

```
src/
├── app/          # Rotas (app, landing, privacidade, termos, admin, api)
├── components/   # Dashboard, diário, metas, orçamento, biblioteca, apoio…
├── db/           # Schema Dexie, ações (XP/conquistas) e seed de estudos
├── export/       # PDF / DOCX / XLSX / MD / JSON
├── filesystem/   # Pasta local (File System Access API) e backups
├── gamification/ # XP, níveis, conquistas e desafios
├── hooks/        # Dados, lembretes, tema
├── lib/          # Contato/Pix, Cakto, admin, push, sync, formatação…
├── obsidian/     # Integração com vault do Obsidian
├── stores/       # Zustand
└── types/        # Tipos centrais
public/           # Service worker, robots.txt, logo
marketing/        # Artes de divulgação em SVG (fonte editável)
scripts/          # Testes manuais executáveis com Bun (cakto, contato…)
data/             # Seed do portal de notícias (announcements.json)
```

## Assets binários

Este espelho público nasceu de um snapshot de texto: ícones PNG do PWA
(`public/icons/`), artes PNG de divulgação (`public/marketing/`), imagem
Open Graph (`src/app/opengraph-image.png`) e o banner não estão versionados
aqui ainda — o QR Code Pix foi convertido para SVG
(`src/components/support/pix-qr.svg`). O app compila e o núcleo funciona sem
eles; contribuições que restaurem esses assets (a partir das fontes SVG em
`marketing/images/` e `public/logo.svg`) são bem-vindas.

## Como contribuir

Leia [CONTRIBUTING.md](CONTRIBUTING.md): como rodar, padrão de branch/commit,
DCO sign-off obrigatório e como abrir issue/PR. Bugs e sugestões:
[issues do repositório](https://github.com/clodoaldosilva608/diario-da-riqueza-public/issues).
Vulnerabilidade de segurança: **não** abra issue pública — siga
[SECURITY.md](SECURITY.md).

## Licença e marca

Código sob licença [MIT](LICENSE), © 2026 Clodoaldo Silva. A licença cobre o
código; o nome "Diário da Riqueza", o banner e a identidade visual são a
marca do projeto — forks devem usar nome e identidade próprios para não se
passarem pelo app oficial.

## Contato e suporte

- Issues: https://github.com/clodoaldosilva608/diario-da-riqueza-public/issues
- E-mail (o mesmo publicado na política de privacidade do app):
  clodoaldo608@gmail.com
- Site do criador: https://clodoaldo.vercel.app/
