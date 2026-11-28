# Spec F05 — Check-in

PRD: [F05](../../PRD.md#f05--check-in). Wave 4 (paralela). Consome `P-F02.2`, `P-F03.3`.

## Decisões técnicas

- Módulo `src/features/checkin/index.js`; registrado em `src/features/index.js`. Toca só a própria pasta,
  `test/f05-*.test.js` e o registro.
- **Seção** em `managementSections`: `{ id: 'checkin', order: 20, render(ctx) }` com título `Check-in`,
  formulário `POST /org/events/{id}/checkin` com campo `code` e, se houver, o resultado em
  `<p class="message" id="checkin-result">{mensagem}</p>` (vindo de `ctx.flash.checkin`).
  O campo continua disponível em evento cancelado — então vale a lista de R10.
- **Rota** `POST /org/events/:id/checkin`: `requireRole('organizer')` + `loadOwnedEventOr404(deps)` (F02) —
  evento alheio → 404 sem dados (R13). Responde `200` com a página de gestão renderizada por
  `renderManagementPage(req, res, deps, { flash: { checkin: mensagem } })`.
- **Algoritmo (R10)**, dentro de `transaction()` (síncrona), com o evento relido do banco; `code` normalizado
  com `trim().toUpperCase()`; a **primeira** condição verdadeira vence:
  1. ingresso não existe (`deps.tickets.getTicketByCode`) **ou** `ticket.eventId !== event.id` → `Ingresso inválido para este evento`
  2. `event.status === 'cancelled'` → `Evento cancelado`
  3. `ticket.status !== 'confirmed'` → `Ingresso não confirmado`
  4. `ticket.checkedIn` → `Ingresso já utilizado`
  5. senão: `UPDATE tickets SET checked_in = 1, checked_in_at = ?, updated_at = ? WHERE id = ? AND checked_in = 0 AND status = 'confirmed'` → `Entrada liberada`
- As mensagens são constantes exportadas (`CHECKIN_MESSAGES`) e usadas também nos testes.
- `checked_in` já existe na tabela `tickets` (F03); F05 não cria migração.
