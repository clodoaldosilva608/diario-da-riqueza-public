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

Segurança desses recursos: a sincronização guarda só o envelope cifrado
(AES-GCM, senha nunca sai do dispositivo) identificado pelo código do cofre
`DR-XXXX-XXXX-XXXX` — trate o código como senha: quem o tiver baixa o blob
cifrado (sem a senha não lê nada) e pode sobrescrevê-lo; há validação
estrita, rate-limit por IP e teto global de cofres. Inscrições push só são
aceitas de serviços de push conhecidos (FCM/Mozilla/Apple/WNS), com teto que
recusa novos sem expulsar inscritos, e o cancelamento exige a chave da
própria inscrição. A sessão do `/admin` expira em até 8h, é revogada no
logout e pode ser invalidada em massa trocando `ADMIN_SESSION_EPOCH`.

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
bun run typecheck
bun test
bun scripts/test_cakto.ts   # + test_contact/test_founders_wall/test_obsidian
bun run build
bun run start
```

Sem nenhuma variável de ambiente, o app sobe e o diário funciona 100%
local. As variáveis abaixo ligam apenas os recursos opcionais de servidor:

| Variável | Para quê |
| --- | --- |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `ADMIN_SESSION_SECRET` | Login do painel `/admin` (operador único) |
| `ADMIN_SESSION_TTL_HOURS`, `ADMIN_SESSION_EPOCH` | (Opcionais) TTL da sessão admin 1–8h; trocar o epoch revoga todas as sessões |
| `CAKTO_CLIENT_ID`, `CAKTO_CLIENT_SECRET`, `CAKTO_WEBHOOK_TOKEN` | Apoio via Cakto e Mural dos Fundadores |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | Notificações push |
| `CRON_SECRET` | Rota agendada de push (`vercel.json`) |
| `KV_REST_API_URL`, `KV_REST_API_TOKEN` | Armazenamento KV (sincronização/push) |
| `BLOB_READ_WRITE_TOKEN` | Armazenamento de mídia (Vercel Blob) |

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
public/           # Service worker, robots.txt, logo, icons/ e marketing/ (PNG)
marketing/        # Artes de divulgação em SVG (fonte editável)
scripts/          # Testes executáveis com Bun + generate-assets.ts
data/             # Seed do portal de notícias (announcements.json)
```

## Assets binários

Versionados e regeneráveis a partir das fontes SVG (`public/logo.svg` e
`marketing/images/*.svg`) com um comando:

```bash
bun run assets:generate   # scripts/generate-assets.ts (sharp + jszip)
```

Gera os ícones do PWA (`public/icons/icon-192.png`, `icon-512.png`,
`icon-maskable-512.png`, `apple-touch-icon.png`), `src/app/icon.png`, a
imagem Open Graph `src/app/opengraph-image.png` (1200×630), as 20 artes
`public/marketing/<slug>.png` (1080×1080) e o kit
`public/marketing/kit-divulgacao-diario-da-riqueza.zip` (PNGs +
`legendas.md`). O QR Code Pix é SVG (`src/components/support/pix-qr.svg`).
Ao trocar logo ou artes-fonte, rode o comando e commite os binários.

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
