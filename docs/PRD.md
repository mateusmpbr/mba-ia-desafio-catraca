# PRD — Catraca (MVP)

> Fonte: brief da fundadora em [INSTRUCTIONS.md](../INSTRUCTIONS.md), regras R01–R13.
> Este PRD divide o produto em features, declara o que cada uma **provê** e **consome**,
> organiza as features em waves e fixa os critérios de aceite — inclusive os que
> atravessam features (cross-feature, `CF-*`) e os de integração da wave paralela (`XI-*`).

## 1. Visão

A Catraca vende ingressos para eventos pequenos. Organizadores criam e operam eventos;
participantes compram pela vitrine; parceiros compram pela API. Um gateway de pagamento
(simulado no modo padrão) responde de forma assíncrona. A lotação é sagrada (R07), o
cancelamento é irreversível e se propaga para os ingressos (R11), e o painel conta o
estado real dos ingressos de todos os canais (R12).

## 2. Personas

| Persona | Como entra | O que faz |
|---|---|---|
| Visitante | sem login | vê a vitrine |
| Participante | cadastro próprio (nome, e-mail, senha) | entra, sai, compra, vê "Meus ingressos" |
| Organizador | conta da seed | cria, edita, publica, cancela, faz check-in e vê o painel dos **próprios** eventos |
| Parceiro | `X-Api-Key` | lista eventos, compra, consulta ingresso |

## 3. Glossário de domínio (contrato comum a todas as features)

- **Status do evento**: `draft` (rascunho) → `published` (publicado) → `cancelled` (cancelado, terminal).
- **Status do ingresso**: `pending`, `confirmed`, `declined`, `cancelled`, `refunded`.
  Rótulos na interface: pendente, confirmado, recusado, cancelado, estornado.
- **checkedIn**: booleano à parte do status.
- **Vagas ocupadas** = pendentes + confirmados. **Vagas disponíveis** = lotação − ocupadas; em evento cancelado, 0 (R05).
- **Preço**: guardado em centavos (`price_cents`); cada ingresso guarda o `price_cents` vigente na compra (R03, R12).

## 4. Features

| ID | Nome | Wave | Consome | Regras |
|---|---|---|---|---|
| F01 | Fundação, harness e contas | 1 | — | R13 (papéis) |
| F02 | Eventos do organizador | 2 | F01 | R01, R02, R03, R04, R13 |
| F03 | Vitrine, compra e gateway | 3 | F01, F02 | R02, R05, R06, R07, R08, R09 |
| F04 | API de parceiros | 4 | F02, F03 | R02, R05, R06, R07 |
| F05 | Check-in | 4 | F02, F03 | R10 |
| F06 | Cancelamento de evento | 4 | F02, F03 | R05, R11 |
| F07 | Painel do evento | 4 | F02, F03 | R03, R05, R12 |

### F01 — Fundação, harness e contas

Servidor HTTP, banco, migrações, seed idempotente, sessões, cadastro/login/logout de
participante, papéis, layout HTML e harness (subir, derrubar, gates, `AGENTS.md`).

**Provê**
- `P-F01.1` App e registro de features: `src/features/index.js` lista módulos `{ name, register(router, deps), managementSections? }`.
- `P-F01.2` Banco SQLite com migrações em `src/db/migrations/*.sql` e helper `transaction(db, fn)` (`BEGIN IMMEDIATE`, síncrono).
- `P-F01.3` Sessão: `req.user` (`{ id, name, email, role }` ou `null`) e guardas `requireRole('organizer' | 'participant')`.
- `P-F01.4` Seed: organizador A, organizador B e participante, idempotente.
- `P-F01.5` Layout/HTML: `layout()`, `html` com escape automático, helpers de formatação (`formatBRL`, `formatDateTime`).

**Consome**: nada.

**Critérios de aceite**
- `AC-F01.1` Em clone limpo, `./scripts/up.sh` deixa o produto em `http://localhost:3000` com a seed carregada, sem outro passo.
- `AC-F01.2` `./scripts/down.sh` encerra tudo: a porta 3000 não responde e nenhum container do projeto roda; subir de novo funciona e a seed roda sem erro.
- `AC-F01.3` `./scripts/gates.sh` roda verificação estática, checagem de artefatos e testes automatizados, e sai com código 0.
- `AC-F01.4` Participante cria conta (nome, e-mail, senha), entra e sai; e-mail duplicado ou senha curta é rejeitado.
- `AC-F01.5` As contas da seed (organizador A, organizador B, participante) entram com as credenciais do README; rodar a seed duas vezes não dá erro nem duplica contas.
- `AC-F01.6` Participante e visitante não acessam rotas protegidas por `requireRole('organizer')` (R13): visitante é levado ao login, participante recebe 403.
- `AC-F01.7` O modo padrão não exige chave de pagamento: o produto sobe sem nenhuma variável de ambiente de gateway.

### F02 — Eventos do organizador

Área do organizador (`/org`), criação, edição, publicação, página de gestão por evento
com URL própria e o registro de seções da página de gestão, que as features da wave 4 usam.

**Provê**
- `P-F02.1` Repositório de eventos: `getEvent(id)`, `getOwnedEvent(id, organizerId)`, `listPublishedEvents()`, `listOrganizerEvents(organizerId)`.
- `P-F02.2` Página de gestão `GET /org/events/:id` (R04), que compõe as `managementSections` de todos os módulos registrados, e helper `loadOwnedEventOr404` para rotas `POST /org/events/:id/*`.
- `P-F02.3` Regra de edição: evento `cancelled` não é editável nem publicável; preço e lotação vigentes ficam no evento.
- `P-F02.4` Gancho de lotação: `occupiedSeats(db, eventId)` é consultado na edição (fornecido por F03 via `deps.seats`; antes de F03, zero).
- `P-F02.5` Vitrine `GET /` com os eventos à venda (`listPublishedEvents`) e o gancho `deps.showcase.renderItem(event, user)` para o widget de compra (fornecido por F03), mais `renderShowcase(req, res, deps, { status, error })`.

**Consome**: `P-F01.1`, `P-F01.2`, `P-F01.3`, `P-F01.5`.

**Critérios de aceite**
- `AC-F02.1` Organizador cria evento com nome, data/hora, local, lotação (inteiro ≥ 1) e preço (> 0); o evento nasce `draft` (R01, R02).
- `AC-F02.2` Data de início no passado (ou agora) é rejeitada na criação e na edição; lotação < 1, não inteira, ou preço ≤ 0 são rejeitados (R01).
- `AC-F02.3` Rascunho não aparece na vitrine; depois de publicado, aparece (R02).
- `AC-F02.4` Cada evento tem página de gestão com URL própria `/org/events/{id}` com edição, publicação e as seções das demais features (R04).
- `AC-F02.5` Organizador só vê os próprios eventos na lista; ao abrir a URL de gestão de evento alheio, recebe 404 sem nenhum dado do evento; o mesmo vale para os `POST` de gestão (R13).
- `AC-F02.6` Evento cancelado não pode ser editado nem republicado (R11, regra de edição).

### F03 — Vitrine, compra e gateway

Vitrine pública, compra pelo participante, cálculo de vagas, gateway simulado
assíncrono, transições de ingresso e "Meus ingressos".

**Provê**
- `P-F03.1` `purchaseTicket(deps, { eventId, buyerEmail, cardNumber, userId, channel })` → `{ ok: true, ticket }` ou `{ ok: false, error: 'invalid_request' | 'event_not_available' | 'sold_out' }`, nesta ordem de verificação, com a lotação garantida sob concorrência (R07).
- `P-F03.2` `seatSummary(db, eventId)` → `{ capacity, occupied, available }` conforme R05 (0 se cancelado) e `occupiedSeats(db, eventId)`.
- `P-F03.3` Repositório de ingressos: `getTicket(id)`, `getTicketByCode(code)`, `listTicketsByUser(userId)`, `countTicketsByStatus(eventId)`.
- `P-F03.4` Transições guardadas: `applyGatewayResult(db, ticketId, approved)` só altera ingresso `pending` (R08, R11); `cancelEventTickets(db, eventId)` muda `confirmed→refunded` e `pending→cancelled` (para F06).
- `P-F03.5` Gateway simulado assíncrono (`src/features/tickets/gateway.js`), com atraso escalável por `GATEWAY_DELAY_SCALE` (padrão 1) e recuperação de pendentes no boot.

**Consome**: `P-F01.2`, `P-F01.3`, `P-F02.1`, `P-F02.3`, `P-F02.4`, `P-F02.5`.

**Critérios de aceite**
- `AC-F03.1` A vitrine lista só eventos `published` com nome, data, local, preço e vagas disponíveis (R02, R05).
- `AC-F03.2` Participante compra um ingresso informando um cartão de 16 dígitos; cartão fora disso é rejeitado sem criar ingresso (R06).
- `AC-F03.3` A compra nasce `pending`, ocupa vaga e a resposta não espera o gateway (R05, R06).
- `AC-F03.4` Final `0001` confirma em 2–5 s; `0002` e outros finais recusam em 2–5 s; `0003`/`0004` aprovam/recusam em 30–40 s; a recusa libera a vaga (R08).
- `AC-F03.5` Sem vaga, a vitrine exibe `Ingressos esgotados` no lugar do formulário e como resposta à tentativa (R07).
- `AC-F03.6` 30 compras simultâneas num evento de lotação 5 geram exatamente 5 ingressos; ocupadas nunca passam da lotação, garantido também por gatilho no banco (R07).
- `AC-F03.7` Cada ingresso tem código único; "Meus ingressos" mostra evento, status (rótulo) e código de cada ingresso do participante (R09).
- `AC-F03.8` Resposta do gateway só altera ingresso pendente (R08, base de R11).

### F04 — API de parceiros

Rotas `/api/partner/*` com o contrato fixo do brief.

**Provê**: `GET /api/partner/events`, `POST /api/partner/events/{id}/purchases`, `GET /api/partner/tickets/{id}`.

**Consome**: `P-F02.1`, `P-F03.1`, `P-F03.2`, `P-F03.3`.

**Critérios de aceite**
- `AC-F04.1` Sem `X-Api-Key` ou com chave inválida, as três rotas respondem `401 {"error":"unauthorized"}`.
- `AC-F04.2` `GET /events` lista só publicados e não cancelados com `id`, `name`, `startsAt` (ISO 8601 com offset), `priceCents` e `availableSeats` (R02, R05).
- `AC-F04.3` `POST /purchases` responde `202 {ticketId, code, status:"pending"}`; erros na ordem `422 invalid_request` → `404 event_not_available` → `409 sold_out` (R06, R07).
- `AC-F04.4` `GET /tickets/{id}` responde `200 {ticketId, code, eventId, status, checkedIn}` para ingresso de qualquer canal; inexistente → `404 ticket_not_found`.
- `AC-F04.5` Rajada de 30 compras simultâneas em evento de lotação 5 → exatamente 5 `202` e 25 `409`, repetível em eventos novos (R07).

### F05 — Check-in

Seção de check-in na página de gestão.

**Provê**: seção `checkin` em `managementSections` e `POST /org/events/:id/checkin`.

**Consome**: `P-F02.2`, `P-F03.3`.

**Critérios de aceite**
- `AC-F05.1` Código inexistente ou de outro evento → `Ingresso inválido para este evento` (R10.1).
- `AC-F05.2` Evento cancelado → `Evento cancelado` (R10.2).
- `AC-F05.3` Ingresso não confirmado → `Ingresso não confirmado` (R10.3).
- `AC-F05.4` Ingresso já usado → `Ingresso já utilizado` (R10.4).
- `AC-F05.5` Caso contrário → `Entrada liberada` e o ingresso passa a `checkedIn` (R10.5).
- `AC-F05.6` A ordem das condições é a da lista de R10 e o check-in só opera eventos do próprio organizador (R13).

### F06 — Cancelamento de evento

Ação de cancelar na página de gestão e propagação para os ingressos.

**Provê**: seção `cancel` em `managementSections` e `POST /org/events/:id/cancel`.

**Consome**: `P-F02.1`, `P-F02.2`, `P-F02.3`, `P-F03.4`.

**Critérios de aceite**
- `AC-F06.1` Só evento `published` pode ser cancelado; o cancelamento é irreversível (R11).
- `AC-F06.2` Ao cancelar, confirmados viram `refunded` e pendentes viram `cancelled` imediatamente (bem dentro de 10 s) (R11).
- `AC-F06.3` Resposta do gateway que chega depois não muda o status (R11).
- `AC-F06.4` Evento cancelado sai da vitrine, não vende e tem vagas disponíveis 0 (R05, R11).

### F07 — Painel do evento

Seção de painel na página de gestão.

**Provê**: seção `dashboard` em `managementSections` e `dashboardFor(db, eventId)`.

**Consome**: `P-F02.2`, `P-F03.2`, `P-F03.3`.

**Critérios de aceite**
- `AC-F07.1` O painel mostra Confirmados (inclui check-in), Pendentes, Check-ins, Vagas disponíveis, Receita e Estornados (R12).
- `AC-F07.2` Receita soma o preço vigente na compra de cada ingresso confirmado, não o preço atual (R03, R12).
- `AC-F07.3` Estornos não entram na receita; Vagas disponíveis segue R05 (R05, R12).

## 5. Grafo de dependências

```mermaid
graph LR
  F01[F01 Fundação] --> F02[F02 Eventos]
  F01 --> F03[F03 Compra e gateway]
  F02 --> F03
  F02 --> F04[F04 API parceiros]
  F03 --> F04
  F02 --> F05[F05 Check-in]
  F03 --> F05
  F02 --> F06[F06 Cancelamento]
  F03 --> F06
  F02 --> F07[F07 Painel]
  F03 --> F07
```

Arestas (provedor → consumidor): `F01→F02`, `F01→F03`, `F02→F03`, `F02→F04`, `F03→F04`,
`F02→F05`, `F03→F05`, `F02→F06`, `F03→F06`, `F02→F07`, `F03→F07`.

## 6. Waves

| Wave | Features | Execução |
|---|---|---|
| W1 | F01 | sequencial |
| W2 | F02 | sequencial |
| W3 | F03 | sequencial |
| W4 | F04, F05, F06, F07 | **paralela**: uma branch/worktree por feature, integradas à `main` por PRs |

A W4 é paralelizável porque nenhuma das quatro consome a outra: todas consomem só
F02 e F03. Cada uma toca apenas a própria pasta `src/features/<feature>/`, os próprios
testes e uma linha em `src/features/index.js` (ponto de conflito esperado e trivial).

## 7. Critérios cross-feature (um ou mais por aresta)

| ID | Aresta | Critério | Regras |
|---|---|---|---|
| CF-01 | F01→F02 | Organizador da seed entra e acessa `/org`; participante da seed recebe 403 e visitante vai ao login ao abrir `/org` ou a página de gestão de um evento. | R13 |
| CF-02 | F01→F03 | Participante cadastrado pela interface compra na vitrine e o ingresso aparece só nos "Meus ingressos" dele; visitante não compra (vai ao login). | R06, R09 |
| CF-03 | F02→F03 | Evento criado e publicado por F02 aparece na vitrine com as vagas de R05; rascunho não aparece nem aceita compra. | R02, R05 |
| CF-04 | F02→F03 | Com ingressos ocupando vagas (F03), reduzir a lotação abaixo das ocupadas é rejeitado em F02 e aumentar é aceito; o preço novo vale só para compras posteriores. | R03, R05 |
| CF-05 | F02→F04 | `GET /api/partner/events` não lista rascunho e lista o evento publicado com `priceCents` igual ao preço definido em F02. | R02, R01 |
| CF-06 | F03→F04 | Compra pela API ocupa vaga para a vitrine (vitrine mostra `Ingressos esgotados` quando a API ocupa a última vaga) e a recusa do gateway libera a vaga na listagem. | R05, R07, R08 |
| CF-07 | F02→F05 | O check-in na página de gestão de outro organizador não é acessível (404); código de ingresso de outro evento é `Ingresso inválido para este evento`. | R10, R13 |
| CF-08 | F03→F05 | Ingresso confirmado comprado na vitrine ou pela API dá `Entrada liberada`; pendente/recusado dá `Ingresso não confirmado`. | R08, R10 |
| CF-09 | F02→F06 | Evento cancelado na página de gestão (F06) não pode mais ser editado nem republicado (F02) e some da vitrine. | R02, R11 |
| CF-10 | F03→F06 | Ao cancelar, ingressos confirmados viram `refunded` e pendentes `cancelled` em até 10 s, e a resposta tardia do gateway (cartão `0003`) não os altera. | R08, R11 |
| CF-11 | F02→F07 | O painel aparece na página de gestão de cada evento e não expõe números de evento alheio. | R04, R12, R13 |
| CF-12 | F03→F07 | Os números do painel batem com o estado dos ingressos: receita usa o preço de cada compra, pendente conta como pendente e ocupa vaga, recusado não conta. | R03, R05, R12 |

## 8. Critérios de integração da wave 4 (verificados na `main` após os merges)

| ID | Features | Critério | Regras |
|---|---|---|---|
| XI-01 | F04, F07 | Compras pela API entram no painel (Confirmados, Pendentes, Receita, Vagas disponíveis). | R12 |
| XI-02 | F04, F05 | Código de ingresso comprado pela API funciona no check-in e `checkedIn` passa a `true` na API. | R10 |
| XI-03 | F04, F06 | Evento cancelado some de `GET /api/partner/events`, a compra responde `404 event_not_available` e os ingressos aparecem `refunded`/`cancelled` na consulta. | R11 |
| XI-04 | F05, F06 | Em evento cancelado, código válido do evento dá `Evento cancelado`. | R10, R11 |
| XI-05 | F06, F07 | Painel de evento cancelado: Confirmados 0, Pendentes 0, Vagas disponíveis 0, Receita R$ 0,00, Estornados = confirmados anteriores. | R05, R11, R12 |

## 9. Rastreabilidade das regras

| Regra | Critérios |
|---|---|
| R01 | AC-F02.1, AC-F02.2, CF-05 |
| R02 | AC-F02.3, AC-F03.1, AC-F04.2, CF-03, CF-05, CF-09 |
| R03 | AC-F07.2, CF-04, CF-12 |
| R04 | AC-F02.4, CF-11 |
| R05 | AC-F03.1, AC-F03.3, AC-F04.2, AC-F06.4, AC-F07.3, CF-03, CF-04, CF-06, CF-12, XI-05 |
| R06 | AC-F03.2, AC-F03.3, AC-F04.3, CF-02 |
| R07 | AC-F03.5, AC-F03.6, AC-F04.3, AC-F04.5, CF-06 |
| R08 | AC-F03.4, AC-F03.8, CF-06, CF-08, CF-10 |
| R09 | AC-F03.7, CF-02 |
| R10 | AC-F05.1–AC-F05.6, CF-07, CF-08, XI-02, XI-04 |
| R11 | AC-F02.6, AC-F06.1–AC-F06.4, CF-09, CF-10, XI-03, XI-04, XI-05 |
| R12 | AC-F07.1–AC-F07.3, CF-11, CF-12, XI-01, XI-05 |
| R13 | AC-F01.6, AC-F02.5, AC-F05.6, CF-01, CF-07, CF-11 |

## 10. Fora de escopo

- Deploy e qualquer ambiente além do local.
- Gateway real, e-mail e notificações; armazenamento do número completo do cartão (só os 4 últimos dígitos são guardados).
- App mobile e qualidade visual.
- Cadastro de organizador pelo produto (contas vêm da seed).
- Mais de um ingresso por compra, mapa de assentos, cancelamento ou transferência de ingresso pelo participante.
- Atualização em tempo real (recarregar a página basta).
- Fuso horário configurável: o produto usa America/Sao_Paulo (UTC−03:00) para entrada e exibição.
- Recuperação de senha, edição de perfil, CSRF token (mitigado por cookie `SameSite=Lax`), rate limiting.
- Despublicar evento, excluir evento, cancelar rascunho.
