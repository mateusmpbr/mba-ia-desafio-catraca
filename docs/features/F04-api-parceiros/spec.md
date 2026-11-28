# Spec F04 — API de parceiros

PRD: [F04](../../PRD.md#f04--api-de-parceiros). Wave 4 (paralela). Consome `P-F02.1`, `P-F03.1`, `P-F03.2`, `P-F03.3`.

## Decisões técnicas

- Módulo `src/features/partner-api/index.js`; registrado em `src/features/index.js`. Toca só a própria pasta,
  `test/f04-*.test.js` e uma linha do registro.
- **Autenticação**: middleware `router.use` aplicado a todo `req.path` que começa com `/api/partner`
  (inclusive rotas inexistentes), **antes** de qualquer outra verificação. Compara `X-Api-Key` com
  `config.partnerApiKey` usando `crypto.timingSafeEqual` (tamanhos diferentes → inválida).
  Falha → `401 {"error":"unauthorized"}`.
- **Serialização**: IDs são strings (`evt_…`, `tkt_…`). `startsAt` em ISO 8601 com offset
  `-03:00` (`toIsoOffset`). `priceCents` inteiro. `availableSeats` = `deps.seats.seatSummary(...).available`.
- Respostas sempre `application/json; charset=utf-8`.

## Rotas (contrato fixo do brief)

### `GET /api/partner/events` → `200`

Array de eventos `published` (não cancelados), ordenados por `startsAt`:
`{ id, name, startsAt, priceCents, availableSeats }`. Usa `repo.listPublishedEvents` (F02) + `seats` (F03).

### `POST /api/partner/events/{eventId}/purchases` → `202`

Corpo JSON `{ buyerEmail, cardNumber }`. Ordem dos erros (depois da chave):

1. Corpo inválido — JSON malformado, não-objeto, campo faltando, `buyerEmail` mal formado, `cardNumber`
   que não é string de 16 dígitos → `422 {"error":"invalid_request"}`.
2. Evento inexistente, `draft` ou `cancelled` → `404 {"error":"event_not_available"}`.
3. Sem vaga → `409 {"error":"sold_out"}`.

A validação 1 é feita **antes** de consultar o evento. A compra delega a `deps.purchase({ eventId,
buyerEmail, cardNumber, userId: null, channel: 'partner' })` (F03), que já aplica a mesma ordem e a garantia
de lotação. Sucesso → `202 { ticketId, code, status: "pending" }`.

### `GET /api/partner/tickets/{ticketId}` → `200`

`{ ticketId, code, eventId, status, checkedIn }` (`checkedIn` booleano) para ingresso de qualquer canal.
Inexistente → `404 {"error":"ticket_not_found"}`.

### Outras rotas sob `/api/partner`

Com chave válida → `404 {"error":"not_found"}` (handler genérico da app). Sem chave → `401`.
