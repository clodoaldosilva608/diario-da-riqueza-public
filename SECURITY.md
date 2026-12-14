# Política de segurança — Diário da Riqueza

## Como reportar uma vulnerabilidade

**Não abra issue pública** com detalhes de vulnerabilidade.

Envie um e-mail para **clodoaldo608@gmail.com** (o mesmo canal publicado na
política de privacidade do app) com:

- descrição do problema e impacto estimado;
- passos para reproduzir (sem dados pessoais reais);
- versão/ambiente afetado (app no ar, build local, navegador).

Você receberá confirmação de recebimento assim que o mantenedor ler a
mensagem. Por ser um projeto mantido por uma pessoa, não há prazo garantido
de correção, mas falhas que exponham dados de usuários ou credenciais têm
prioridade máxima. Pedimos divulgação responsável: aguarde a correção (ou um
acordo com o mantenedor) antes de publicar detalhes.

## Escopo

- App publicado em https://diariodariqueza.vercel.app/ e o código deste
  repositório.
- Painel `/admin`, rotas `/api/*`, webhook de pagamento, sincronização e
  notificações push.
- Vazamento de segredos, bypass de autenticação, XSS, injeção e exposição de
  dados do diário de terceiros são especialmente relevantes.

Fora de escopo: ataques de negação de serviço volumétricos, engenharia
social contra o mantenedor e problemas em serviços de terceiros (Vercel,
Cakto etc.) — reporte esses diretamente ao fornecedor.

## Boas práticas do projeto

- Segredos só em variáveis de ambiente de servidor (ver `.env.example`);
  nenhum segredo é prefixado com `NEXT_PUBLIC_` nem commitado.
- O núcleo do diário é local-first: os dados ficam no IndexedDB do
  dispositivo do usuário.
- Recursos de servidor são fail-closed: sem as variáveis configuradas,
  ficam desligados.
