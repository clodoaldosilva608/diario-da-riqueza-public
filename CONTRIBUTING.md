# Como contribuir — Diário da Riqueza

Obrigado pelo interesse! Este projeto é gratuito, local-first e mantido por
Clodoaldo Silva. Contribuições de código, documentação, testes e acessibilidade
são bem-vindas.

## Antes de começar

- Procure uma issue existente ou abra uma nova antes de mudanças grandes,
  para alinhar o escopo e evitar trabalho duplicado.
- Issues marcadas como `good first issue` são o melhor ponto de partida.
- Vulnerabilidade de segurança **não** vai em issue pública: siga
  [SECURITY.md](SECURITY.md).

## Rodando localmente

Pré-requisitos: [Bun](https://bun.sh/) (recomendado) ou Node.js 20+.

```bash
bun install
cp .env.example .env.local   # opcional; só recursos de servidor precisam
bun run dev                  # http://localhost:3000
```

Verificações que a CI roda (rode antes de abrir o PR):

```bash
bun run lint
bun test
bun run build
```

Testes manuais adicionais (scripts executáveis com Bun):

```bash
bun scripts/test_cakto.ts
bun scripts/test_contact.ts
bun scripts/test_founders_wall.ts
bun scripts/test_obsidian.ts
```

## Padrão de branch, commit e PR

- Branch a partir de `main`, com nome curto e descritivo:
  `feat/nome-curto`, `fix/nome-curto`, `docs/nome-curto`, `test/nome-curto`.
- Commits pequenos e focados, mensagem no imperativo, em português ou inglês:
  `fix: corrige projeção do orçamento em meses sem lançamento`.
- PR pequeno e revisável: descreva o que mudou, por quê, como testou e
  inclua captura de tela quando a mudança for visual.
- Não inclua segredos, `.env` com valores reais, dados pessoais, bancos
  locais, screenshots de produção nem arquivos gerados (`node_modules`,
  `.next`, `dist`). O `.gitignore` já cobre os casos comuns — confira o
  `git status` antes de commitar.
- Mudanças de comportamento precisam de teste novo ou atualizado quando
  houver cobertura na área (`src/**/*.test.ts`, rodados com `bun test`).

## Licença e DCO (obrigatório)

O projeto usa licença **MIT** (ver [LICENSE](LICENSE)). Para contribuir, você
precisa atestar a origem do código com o **Developer Certificate of Origin
(DCO)**: adicione o sign-off em cada commit:

```bash
git commit -s -m "feat: sua mensagem"
```

Isso adiciona a linha `Signed-off-by: Seu Nome <seu@email>` ao commit,
declarando que você tem o direito de enviar aquele código sob a licença MIT
do projeto (texto completo do DCO em https://developercertificate.org/).
PRs sem sign-off serão pedidos para ajuste antes do merge — o template de PR
traz o checkbox de confirmação.

Ao contribuir, você concorda que sua contribuição será licenciada sob a MIT,
nas mesmas condições do restante do projeto.

## Reportando bug

Use o template de issue de bug e inclua: o que você fez, o que esperava, o
que aconteceu, navegador/dispositivo e, se possível, passos para reproduzir
sem expor dados pessoais do seu diário (nunca anexe backup real).

## Sugerindo funcionalidade

Use o template de funcionalidade: problema que ela resolve, proposta e
alternativas consideradas. Lembre que o núcleo é local-first e gratuito —
propostas que exigem servidor, conta obrigatória ou coleta de dados precisam
justificar muito bem o benefício.

## Tempo de resposta

Projeto mantido por uma pessoa: issues e PRs são revisados conforme a
disponibilidade, sem prazo garantido. PRs pequenos, com CI verde e DCO,
andam mais rápido.
