# Catraca

MVP de venda de ingressos para eventos pequenos (shows em bar, workshops, meetups), construído em
modo agente a partir do brief em [INSTRUCTIONS.md](INSTRUCTIONS.md): PRD → spec/plano/contrato por
feature → implementação por agentes em waves (uma delas em paralelo, integrada por PRs) → avaliação
independente de cada feature contra o contrato.

## Como rodar

**Pré-requisitos:** Linux, macOS ou WSL, com Docker (Compose v2), Git e Node.js LTS (≥ 22.13, usado só pelos gates;
sem ele os gates rodam em container). A porta 3000 precisa estar livre.

| Ação | Comando |
|---|---|
| Subir tudo (build, migrações e seed, espera o healthcheck) | `./scripts/up.sh` |
| Derrubar tudo (container e rede; o banco fica no volume) | `./scripts/down.sh` (`./scripts/down.sh --volumes` apaga também o banco) |
| Gates (sintaxe, artefatos, rastreabilidade e testes automatizados) | `./scripts/gates.sh` |
| Fluxo do avaliador automatizado (passos 2–16, com atrasos reais, cerca de 2 min) | `./scripts/up.sh && ./scripts/evaluator-flow.sh` |

O modo padrão usa o **gateway simulado** e não exige nenhuma chave de pagamento. A seed roda a cada
subida e é idempotente.

## Endereços

| | URL |
|---|---|
| Produto (`$WEB`) | http://localhost:3000 |
| API de parceiros (`$API`) | http://localhost:3000 (rotas em `/api/partner/...`) |

Páginas: vitrine `/`, cadastro `/signup`, login `/login`, "Meus ingressos" `/my-tickets`, área do
organizador `/org` e página de gestão de cada evento `/org/events/{id}` (edição, publicação, check-in, painel e cancelamento).

## Credenciais

| Conta | E-mail | Senha |
|---|---|---|
| Organizador A | `org.a@catraca.dev` | `catraca123` |
| Organizador B | `org.b@catraca.dev` | `catraca123` |
| Participante da seed | `participante@catraca.dev` | `catraca123` |
| Chave de parceiro (`X-Api-Key`, `$KEY`) | `catraca-partner-dev-key` | — |

```bash
WEB=http://localhost:3000; API=http://localhost:3000; KEY=catraca-partner-dev-key
curl -s -H "X-Api-Key: $KEY" "$API/api/partner/events"
```

## Mapa dos artefatos

| Artefato | Onde |
|---|---|
| Porta de entrada dos agentes (comandos, regras, mapa) | [AGENTS.md](AGENTS.md) (o [CLAUDE.md](CLAUDE.md) aponta para ele) |
| PRD: features, provê/consome, grafo, waves, critérios (inclusive cross-feature), rastreabilidade R01–R13, fora de escopo | [docs/PRD.md](docs/PRD.md) |
| Estado do projeto (status e relatório mais recente por feature) | [docs/state.json](docs/state.json) |
| F01 Fundação, harness e contas | [docs/features/F01-fundacao/](docs/features/F01-fundacao/): [spec](docs/features/F01-fundacao/spec.md), [plano](docs/features/F01-fundacao/plan.md), [contrato](docs/features/F01-fundacao/contract.md), [relatórios](docs/features/F01-fundacao/reports/) |
| F02 Eventos do organizador | [docs/features/F02-eventos/](docs/features/F02-eventos/): [spec](docs/features/F02-eventos/spec.md), [plano](docs/features/F02-eventos/plan.md), [contrato](docs/features/F02-eventos/contract.md), [relatórios](docs/features/F02-eventos/reports/) |
| F03 Vitrine, compra e gateway | [docs/features/F03-compra/](docs/features/F03-compra/): [spec](docs/features/F03-compra/spec.md), [plano](docs/features/F03-compra/plan.md), [contrato](docs/features/F03-compra/contract.md), [relatórios](docs/features/F03-compra/reports/) |
| F04 API de parceiros | [docs/features/F04-api-parceiros/](docs/features/F04-api-parceiros/): [spec](docs/features/F04-api-parceiros/spec.md), [plano](docs/features/F04-api-parceiros/plan.md), [contrato](docs/features/F04-api-parceiros/contract.md), [relatórios](docs/features/F04-api-parceiros/reports/) |
| F05 Check-in | [docs/features/F05-checkin/](docs/features/F05-checkin/): [spec](docs/features/F05-checkin/spec.md), [plano](docs/features/F05-checkin/plan.md), [contrato](docs/features/F05-checkin/contract.md), [relatórios](docs/features/F05-checkin/reports/) |
| F06 Cancelamento de evento | [docs/features/F06-cancelamento/](docs/features/F06-cancelamento/): [spec](docs/features/F06-cancelamento/spec.md), [plano](docs/features/F06-cancelamento/plan.md), [contrato](docs/features/F06-cancelamento/contract.md), [relatórios](docs/features/F06-cancelamento/reports/) |
| F07 Painel do evento | [docs/features/F07-painel/](docs/features/F07-painel/): [spec](docs/features/F07-painel/spec.md), [plano](docs/features/F07-painel/plan.md), [contrato](docs/features/F07-painel/contract.md), [relatórios](docs/features/F07-painel/reports/) |
| Código | `src/` (uma pasta por feature em `src/features/`), migrações em `src/db/migrations/` |
| Testes automatizados | `test/f0X-*.test.js` |
| Harness | `scripts/` (`up.sh`, `down.sh`, `gates.sh`, `check.js`, `evaluator-flow.sh`), `Dockerfile`, `compose.yaml` |

### Waves e a wave paralela

| Wave | Features | Como foi entregue |
|---|---|---|
| W1 | F01 | sequencial, na `main` |
| W2 | F02 | sequencial, na `main` |
| W3 | F03 | sequencial, na `main` |
| **W4** | **F04, F05, F06, F07** | **em paralelo**: quatro agentes, cada um no próprio git worktree e na própria branch, ao mesmo tempo, integrados por PR |

PRs da wave paralela (todas mergeadas):

- [#1 feat(F04): API de parceiros](https://github.com/mateusmpbr/mba-ia-desafio-catraca/pull/1)
- [#2 feat(F05): Check-in](https://github.com/mateusmpbr/mba-ia-desafio-catraca/pull/2)
- [#3 feat(F06): Cancelamento de evento](https://github.com/mateusmpbr/mba-ia-desafio-catraca/pull/3)
- [#4 feat(F07): Painel do evento](https://github.com/mateusmpbr/mba-ia-desafio-catraca/pull/4)

Nas quatro PRs, o primeiro commit (`chore(F0X): inicia implementação`, entre 02:33:18 e 02:33:29 UTC)
é anterior ao último commit de implementação de todas as outras (`chore(F0X): pronta para avaliação`,
entre 02:34:57 e 02:36:14 UTC; horários de 2026-11-28). O conflito de merge esperado, a linha
de registro em `src/features/index.js`, foi resolvido em cada branch antes do merge, com os gates verdes.

## Decisões

### Stack: Node.js 24 sem dependências, SQLite embutido, HTML renderizado no servidor

- **Node 24 + `node:http` + `node:sqlite` + `node:test`, zero pacotes npm.** A máquina do avaliador tem
  Node LTS e Docker. Sem dependências não há `npm install`, build nativo nem risco de supply chain, e a
  imagem Docker é só `node:24-alpine` com o código. O roteador mínimo (`src/http/router.js`) e o
  escape de HTML (`src/views/html.js`) somam menos de 300 linhas.
- **SQLite** em arquivo, num volume Docker: transações reais, `CHECK` e gatilhos, sem um segundo container.
  Para um produto de eventos pequenos, um processo com um banco embutido é suficiente e simplifica
  a garantia de lotação.
- **HTML renderizado no servidor** com formulários: sem build de front-end, e cada tela e regra pode ser
  verificada por `curl` (o que avaliadores e agentes fazem). O brief não avalia design.
- **Features como módulos plugáveis** (`src/features/index.js`): cada uma publica serviços em `deps`
  (o que *provê*) e consome os das outras. A página de gestão (F02) renderiza as `managementSections`
  das features da W4. Por isso as quatro puderam ser feitas em paralelo, cada uma na própria pasta.

### Como R07 (lotação) foi garantida sob concorrência

1. **Transação `BEGIN IMMEDIATE` síncrona** (`src/features/tickets/purchase.js`): a leitura do evento, a
   contagem das vagas ocupadas (pendentes + confirmados) e o `INSERT` do ingresso acontecem numa única transação
   que obtém o lock de escrita **antes** de ler. Como `node:sqlite` é síncrono e o Node executa JavaScript
   num único thread, nenhuma outra compra pode rodar entre a contagem e o `INSERT`. O helper
   `transaction()` recusa funções assíncronas, para que ninguém coloque um `await` lá dentro. O `IMMEDIATE`
   também serializa outro processo que use o mesmo arquivo.
2. **Gatilhos no banco** (`src/db/migrations/003_tickets.sql`), como defesa em profundidade:
   `tickets_capacity_guard_insert` e `tickets_capacity_guard_update` abortam qualquer escrita que faça as
   ocupadas passarem da lotação, e `events_capacity_not_below_occupied` impede reduzir a lotação abaixo
   das ocupadas (R03). Mesmo um bug futuro no código não consegue vender além da lotação.
3. **Edição de lotação** (F02) e **cancelamento** (F06) usam a mesma transação, então não há corrida
   entre reduzir a lotação e uma compra, nem entre cancelar e uma compra.

**Como foi provado:** os testes `test/f03-purchase.test.js` e `test/f04-partner-api.test.js` disparam 30
compras HTTP simultâneas contra lotação 5, em rodadas com eventos novos, e exigem exatamente 5 sucessos e 25
`sold_out`. Um teste força um `INSERT` direto além da lotação e espera o gatilho abortar. O
`scripts/evaluator-flow.sh` roda a rajada exata do passo 15 (`xargs -P 30`) contra o container em dois
eventos novos, e os avaliadores independentes repetiram a rajada várias vezes, pela vitrine e pela API.

### Resposta assíncrona do gateway

- A compra grava o ingresso `pending` e faz o `COMMIT`. **Só depois** chama
  `payments.submit()`, que dispara `gateway.authorize()` sem aguardar o resultado. Por isso a resposta HTTP
  (303 na vitrine, 202 na API) sai em milissegundos.
- O **gateway simulado** (`src/features/tickets/gateway.js`) decide pelo final do cartão e responde depois
  de um atraso uniforme no intervalo do brief (2–5 s ou 30–40 s). Esse atraso é multiplicado por
  `GATEWAY_DELAY_SCALE`, que vale 1 no modo padrão e 0.001 nos testes.
- Quando o gateway responde, `applyGatewayResult` executa
  `UPDATE ... SET status = confirmed|declined WHERE id = ? AND status = 'pending'`. A cláusula
  `status = 'pending'` é a guarda de R11: se o evento foi cancelado no meio do caminho, o ingresso já está
  `cancelled`/`refunded` e a resposta tardia não muda nada. A recusa libera a vaga porque `declined` não ocupa vaga.
- **Recuperação:** ao subir, a aplicação reenvia ao gateway simulado os ingressos que ficaram `pending`
  (por exemplo, quando o container cai no meio de uma compra lenta). Só os 4 últimos dígitos do cartão são guardados.
- **Cancelamento (R11):** evento → `cancelled`, confirmados → `refunded` e pendentes → `cancelled`
  acontecem na mesma transação do clique, bem dentro dos 10 s.

### Como a avaliação foi isolada do implementador

- **Quem implementa não avalia** (regra 4 do [AGENTS.md](AGENTS.md)). F01–F03 foram implementadas pelo agente
  orquestrador (Claude Code, sessão principal) e F04–F07 por quatro subagentes implementadores, um por worktree.
- Cada feature foi avaliada por um **subagente novo, de contexto vazio** (Claude Code, subagente
  `general-purpose`, modelo `claude-opus-5-5`). Esse subagente recebeu apenas o commit e o caminho do
  contrato, nunca o raciocínio ou o código do implementador. Ele clonou o repositório numa pasta própria,
  fez checkout do commit avaliado, subiu a própria instância (na W4, com `HOST_PORT` e projeto compose
  próprios, para que os quatro avaliadores rodassem ao mesmo tempo sem interferir uns nos outros) e
  exercitou cada item do contrato com `curl`, Docker e os testes.
- Cada avaliação gera um **relatório novo** em `docs/features/F0X-*/reports/`, com data, commit avaliado,
  ferramenta, modelo e veredito com evidência por item. O relatório é commitado sem edição, e um relatório
  commitado nunca é alterado: reprovação gera correção e um relatório novo.
  `git log --format="%h %ad" --date=iso -- <relatório>` mostra um único commit por arquivo.
- O [docs/state.json](docs/state.json) aponta para o relatório mais recente de cada feature, e o
  `scripts/check.js` (gates) falha se algum caminho não existir.

## Fora de escopo

Ver a seção 10 do [PRD](docs/PRD.md#10-fora-de-escopo): deploy, gateway real, e-mail, mobile, cadastro de
organizador, mais de um ingresso por compra, atualização em tempo real e fuso configurável (o produto usa
UTC−03:00).
