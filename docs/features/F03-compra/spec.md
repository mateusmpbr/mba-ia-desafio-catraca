# Spec F03 — Vitrine, compra e gateway

PRD: [F03](../../PRD.md#f03--vitrine-compra-e-gateway). Wave 3. Consome `P-F01.2`, `P-F01.3`, `P-F02.1`, `P-F02.3`.

## Decisões técnicas

### Módulo

`src/features/tickets/`: `repo.js`, `seats.js`, `purchase.js`, `gateway.js` (simulado), `payments.js`
(orquestra gateway → ingresso), `labels.js`, `views.js`, `index.js`. A vitrine `GET /` é de F02; F03 fornece `deps.showcase.renderItem`
(vagas + formulário de compra ou `Ingressos esgotados`) e usa `renderShowcase` para responder às tentativas.

`setup(deps)` publica os serviços para as outras features:

```js
deps.showcase = { renderItem(event, user) }                                 // gancho P-F02.5
deps.seats    = { occupiedSeats(db, eventId), seatSummary(db, event) }     // P-F03.2
deps.tickets  = { getTicket, getTicketByCode, listTicketsByUser, countTicketsByStatus,
                  applyGatewayResult, cancelEventTickets }                    // P-F03.3, P-F03.4
deps.purchase = (input) => purchaseTicket(deps, input)                        // P-F03.1
deps.gateway  = deps.gateway ?? createSimulatedGateway({ delayScale })        // injetável em testes
deps.payments = createPaymentProcessor({ db, gateway })                       // start(): recupera pendentes
```

### Modelo de dados (migração `003_tickets.sql`)

```sql
tickets(id TEXT PK, event_id TEXT NOT NULL REFERENCES events(id), user_id TEXT NULL REFERENCES users(id),
        buyer_email TEXT NOT NULL, channel TEXT NOT NULL CHECK (channel IN ('web','partner')),
        code TEXT NOT NULL UNIQUE, status TEXT NOT NULL CHECK (status IN ('pending','confirmed','declined','cancelled','refunded')),
        price_cents INTEGER NOT NULL, card_last4 TEXT NOT NULL,
        checked_in INTEGER NOT NULL DEFAULT 0, checked_in_at TEXT,
        created_at TEXT NOT NULL, updated_at TEXT NOT NULL, gateway_responded_at TEXT)
INDEX tickets(event_id, status); INDEX tickets(user_id)
```

Gatilhos de defesa em profundidade (R07, R03): o banco aborta qualquer `INSERT` de ingresso ocupante
(`pending`/`confirmed`) quando as ocupadas já atingiram a lotação, qualquer `UPDATE` de status que torne
ocupante um ingresso que não era, e qualquer `UPDATE` de `events.capacity` abaixo das ocupadas.

### Compra (R06, R07) — `purchaseTicket(deps, { eventId, buyerEmail, cardNumber, userId, channel })`

Ordem de verificação, igual ao contrato da API:
1. `buyerEmail` válido e `cardNumber` string com exatamente 16 dígitos → senão `invalid_request`.
2. Dentro de `transaction()` (**`BEGIN IMMEDIATE`, síncrona**): evento existe e `status = 'published'`
   → senão `event_not_available`.
3. Ocupadas (`COUNT(*) WHERE status IN ('pending','confirmed')`) `>= capacity` → `sold_out`.
4. `INSERT` do ingresso `pending` com `price_cents` = preço vigente do evento e `code` único (8 caracteres
   de `A-Z2-9` sem ambíguos; até 5 tentativas em colisão).
5. `COMMIT`, e **só depois** `deps.payments.submit(ticket, cardNumber)`, que não é aguardado: a resposta HTTP
   sai imediatamente com o ingresso `pending`.

**Por que a lotação vale sob concorrência**: os passos 2–4 são código síncrono numa transação
`BEGIN IMMEDIATE`. O Node executa JavaScript num único thread e `node:sqlite` é síncrono, então nenhuma outra
compra roda entre a contagem e o `INSERT`; `IMMEDIATE` pega o lock de escrita do arquivo antes da leitura,
o que serializa até outro processo usando o mesmo banco; e o gatilho `tickets_capacity_guard` recusa no
próprio banco qualquer ingresso que estoure a lotação (se disparar, a compra responde `sold_out`).

### Gateway simulado (R08) — `gateway.js`

`authorize({ ticketId, amountCents, cardNumber })` → `Promise<{ approved: boolean }>`, decidida pelo final:

| Final | Resultado | Atraso |
|---|---|---|
| `0001` | aprovado | 2–5 s |
| `0002` | recusado | 2–5 s |
| `0003` | aprovado | 30–40 s |
| `0004` | recusado | 30–40 s |
| outro | recusado | 2–5 s |

Atraso uniforme no intervalo × `GATEWAY_DELAY_SCALE` (padrão `1`; os testes usam `0.001`). `stop()` limpa os timers.

### Resposta do gateway — `applyGatewayResult(db, ticketId, approved)`

`UPDATE tickets SET status = ?, gateway_responded_at = ? WHERE id = ? AND status = 'pending'` — a cláusula
`status = 'pending'` é a guarda: resposta que chega depois de o ingresso ter sido cancelado/estornado
(F06) não muda nada (R11). Recusa libera a vaga porque `declined` não é ocupante (R05).

### Recuperação

`payments.start()` (chamado no boot) reenvia ao gateway simulado todo ingresso ainda `pending`, usando os
4 últimos dígitos guardados — evita ingresso pendente para sempre após `down`/`up`. O número completo do
cartão nunca é persistido.

### `cancelEventTickets(db, eventId)` (para F06)

Dentro da transação do chamador: `confirmed → refunded`, `pending → cancelled`. Retorna `{ refunded, cancelled }`.

### Interface

- `GET /` (vitrine, todos): eventos `published` ordenados por data, com nome, data, local, preço e
  `Vagas disponíveis: N`. Participante logado vê o formulário `cardNumber` + botão "Comprar"; com 0 vagas,
  vê `Ingressos esgotados` no lugar do formulário. Visitante vê "Entre para comprar".
- `POST /events/:id/purchase` (participante): ok → `303 /my-tickets?msg=purchased`;
  `sold_out` → `409` vitrine com `Ingressos esgotados` (`#purchase-error`); `invalid_request` → `422`
  `O número do cartão deve ter 16 dígitos.`; `event_not_available` → `404` `Evento indisponível para compra.`.
  Visitante → 303 login; organizador → 403.
- `GET /my-tickets` (participante): tabela com evento, data, status (rótulo), código e check-in.

Rótulos: `pending` pendente, `confirmed` confirmado, `declined` recusado, `cancelled` cancelado, `refunded` estornado.
