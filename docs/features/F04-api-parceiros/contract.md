# Contrato F04 — API de parceiros

## Pré-requisitos de ambiente

- Produto no ar com `./scripts/up.sh`; `API=http://localhost:3000`; `KEY=catraca-partner-dev-key`.
- Sessões curl e criação/publicação de eventos como nos contratos de F02 e F03.

## Itens verificáveis

| ID | Verificação | Como | Esperado |
|---|---|---|---|
| C-F04.1 | 401 sem chave | as três rotas sem `X-Api-Key` (`GET /events`, `POST /events/x/purchases`, `GET /tickets/x`) | `401 {"error":"unauthorized"}` em todas |
| C-F04.2 | 401 com chave errada | as três rotas com `X-Api-Key: errada` | `401 {"error":"unauthorized"}` em todas |
| C-F04.3 | Listagem só com publicados (R02) | criar rascunho e publicado; `curl -s -H "X-Api-Key: $KEY" $API/api/partner/events` | rascunho ausente; publicado presente |
| C-F04.4 | Campos da listagem (R05) | inspecionar item do evento publicado (lotação 2, R$ 100,00) | exatamente `id` (string), `name`, `startsAt` (ISO com offset), `priceCents: 10000`, `availableSeats: 2` |
| C-F04.5 | Compra 202 (R06) | `POST /api/partner/events/$E/purchases` com `{"buyerEmail":"t2@example.com","cardNumber":"4000000000000004"}` | `202` com `ticketId`, `code` (8 caracteres) e `status: "pending"`; listagem com `availableSeats` reduzido |
| C-F04.6 | 422 invalid_request | `cardNumber:"123"`; sem `buyerEmail`; `buyerEmail:"x"`; JSON malformado | `422 {"error":"invalid_request"}` |
| C-F04.7 | Ordem 422 antes de 404 | corpo inválido para evento inexistente | `422` |
| C-F04.8 | 404 event_not_available | evento inexistente; rascunho; (cancelado — ver XI-03) | `404 {"error":"event_not_available"}` |
| C-F04.9 | 409 sold_out (R07) | evento sem vaga | `409 {"error":"sold_out"}` |
| C-F04.10 | Consulta de ingresso | `GET /api/partner/tickets/$T` para ingresso da API e para ingresso da vitrine | `200 {ticketId, code, eventId, status, checkedIn:false}` |
| C-F04.11 | ticket_not_found | `GET /api/partner/tickets/tkt_inexistente` | `404 {"error":"ticket_not_found"}` |
| C-F04.12 | Rajada concorrente (R07) | passo 15 do fluxo do avaliador em 2 eventos novos (lotação 5): `seq 30 \| xargs -P 30 …` | exatamente `5 202` e `25 409` nas duas rodadas |
| C-F04.13 | Recusa libera vaga na listagem (CF-06) | compra `4000000000000002`; listagem logo após e após ~6 s; `GET /tickets/$T` | vaga ocupada e depois liberada; ingresso `declined` |
| C-F04.14 | Compra pela API esgota a vitrine (CF-06) | evento lotação 1: compra pela API `0001`; `GET /` como participante | vitrine mostra `Ingressos esgotados` para o evento |
| C-F04.15 | Testes automatizados | `node --test test/f04-*.test.js` | todos `pass` |

## Mapeamento critério → itens

| Critério do PRD | Itens |
|---|---|
| AC-F04.1 | C-F04.1, C-F04.2 |
| AC-F04.2 | C-F04.3, C-F04.4 |
| AC-F04.3 | C-F04.5, C-F04.6, C-F04.7, C-F04.8, C-F04.9 |
| AC-F04.4 | C-F04.10, C-F04.11 |
| AC-F04.5 | C-F04.12 |
| CF-05 (F02→F04) | C-F04.3, C-F04.4 |
| CF-06 (F03→F04) | C-F04.13, C-F04.14 |
| XI-01 (F04, F07) | coberto no contrato de F07 (C-F07.6) |
| XI-02 (F04, F05) | coberto no contrato de F05 (C-F05.9) |
| XI-03 (F04, F06) | coberto no contrato de F06 (C-F06.7) |
| (regressão) | C-F04.15 |
