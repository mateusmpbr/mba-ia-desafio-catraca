# AGENTS.md — porta de entrada dos agentes

Catraca: venda de ingressos para eventos pequenos. Leia este arquivo inteiro antes de mexer no código.

## Comandos

| Ação | Comando | Observação |
|---|---|---|
| Subir tudo | `./scripts/up.sh` | Docker Compose: build, migrações e seed; espera o healthcheck. `WEB`/`API` = `http://localhost:3000` |
| Derrubar tudo | `./scripts/down.sh` | encerra o container e a rede; `--volumes` apaga também o banco |
| Gates | `./scripts/gates.sh` | `scripts/check.js` (sintaxe, PRD, artefatos, estado) + `node --test`. Precisa passar antes de qualquer commit/PR |
| Testes de uma feature | `node --test test/f0X-*.test.js` | banco em memória, gateway com atraso × 0.001 |
| Rodar sem Docker | `npm start` | Node ≥ 22.13; banco em `./data/catraca.db` |
| Seed manual | `npm run seed` (ou `docker compose exec app node src/db/seed.js`) | idempotente |

Credenciais da seed (senha `catraca123`): `org.a@catraca.dev` (organizador A), `org.b@catraca.dev`
(organizador B), `participante@catraca.dev` (participante). Chave de parceiro: `catraca-partner-dev-key`.

## Mapa dos artefatos

| Artefato | Onde |
|---|---|
| Brief e regras R01–R13 | [INSTRUCTIONS.md](INSTRUCTIONS.md) |
| PRD (features, provê/consome, grafo, waves, critérios, fora de escopo) | [docs/PRD.md](docs/PRD.md) |
| Spec, plano e contrato de cada feature | `docs/features/F0X-*/{spec,plan,contract}.md` |
| Relatórios de avaliação (imutáveis) | `docs/features/F0X-*/reports/*.md` |
| Estado do projeto | [docs/state.json](docs/state.json) |
| Código | `src/` (features em `src/features/<nome>/`), migrações em `src/db/migrations/` |
| Testes | `test/f0X-*.test.js`, utilitários em `test/helpers.js` |
| Harness | `scripts/`, `Dockerfile`, `compose.yaml` |

## Arquitetura em uma tela

- Node 24, ESM, **zero dependências npm**: `node:http` (roteador em `src/http/router.js`), `node:sqlite`, `node:test`.
- `src/app.js` monta a app a partir de `src/features/index.js`. Cada feature é um módulo
  `{ name, setup?(deps), register(router, deps), managementSections?, start?(deps), stop?(deps) }`.
  `setup` publica serviços em `deps` para as outras features (ex.: F03 publica `deps.seats`, `deps.tickets`, `deps.purchase`).
- A página de gestão (`/org/events/:id`, F02) renderiza as `managementSections` de todos os módulos.
- Escritas que dependem de leitura (compra, edição de lotação, check-in, cancelamento) rodam dentro de
  `transaction(db, fn)` — `BEGIN IMMEDIATE`, `fn` **síncrona** (nunca `await` dentro).

## Regras do projeto

1. **Spec antes de código.** Implemente o que a spec e o contrato da feature dizem; se precisar mudar o
   comportamento, mude a spec/contrato no mesmo commit e diga por quê.
2. **Fique na sua feature.** Na wave paralela, toque só `src/features/<sua>/`, `test/f0X-*.test.js`, a
   pasta de docs da sua feature, uma linha em `src/features/index.js` e a sua entrada em `docs/state.json`.
   Precisa de algo de outra feature? Consuma o que ela **provê** (PRD); não edite o código dela.
3. **Regra de ouro do handoff**: o que você provê tem que chegar e funcionar em quem consome. Escreva teste
   que atravesse a fronteira (critérios `CF-*` / `XI-*` do PRD).
4. **Quem implementa não avalia.** A avaliação é feita por um agente de contexto limpo, contra o
   `contract.md`, e gera um relatório **novo** em `reports/`. Relatório commitado nunca é editado — reprovou,
   corrige e gera outro relatório.
5. **Gates verdes** (`./scripts/gates.sh`) antes de cada commit e de cada PR.
6. **Estado sempre real.** Ao mudar o status de uma feature, atualize `docs/state.json`
   (`pending → in_progress → in_review → changes_requested → done`) e `latestReport`.
7. Mensagens exatas do brief (`Ingressos esgotados`, mensagens de check-in, códigos de erro da API) são
   contrato: não traduza, não reformule.
8. Modo padrão sempre com gateway simulado; nenhuma chave real. `GATEWAY_DELAY_SCALE` só em teste.
9. Commits pequenos, mensagem `tipo(F0X): descrição`.

## Avaliação de uma feature (para o agente avaliador)

1. Leia `AGENTS.md`, o PRD e o `contract.md` da feature. Não leia relatórios anteriores antes de concluir os seus.
2. Suba o ambiente conforme os pré-requisitos do contrato; exercite **cada** item.
3. Escreva `docs/features/F0X-*/reports/<AAAA-MM-DD>-<HHMM>-avaliacao.md` com: data/hora, commit avaliado
   (`git rev-parse HEAD`), ferramenta e modelo, ambiente, e uma tabela item → veredito (`APROVADO`/`REPROVADO`)
   → evidência (comando + saída/HTTP relevante). Termine com o veredito geral.
4. Não altere código. Não edite relatórios existentes.
