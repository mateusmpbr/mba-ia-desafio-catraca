# Spec F06 — Cancelamento de evento

PRD: [F06](../../PRD.md#f06--cancelamento-de-evento). Wave 4 (paralela). Consome `P-F02.1`, `P-F02.2`, `P-F02.3`, `P-F03.4`.

## Decisões técnicas

- Módulo `src/features/cancellation/index.js`; registrado em `src/features/index.js`. Toca só a própria pasta,
  `test/f06-*.test.js` e o registro.
- **Seção** em `managementSections`: `{ id: 'cancel', order: 90 }`.
  - Evento `published`: título `Cancelar evento`, aviso de irreversibilidade e formulário
    `POST /org/events/{id}/cancel` com botão `Cancelar evento`.
  - Evento `cancelled`: `<p id="cancelled-notice">Evento cancelado</p>` com a data do cancelamento.
  - Evento `draft`: texto "Só eventos publicados podem ser cancelados."
- **Rota** `POST /org/events/:id/cancel`: `requireRole('organizer')` + `loadOwnedEventOr404(deps)`.
  Dentro de **uma** `transaction()` (síncrona):
  1. relê o evento; se `status !== 'published'` → `409` com a página de gestão e a mensagem
     `Só eventos publicados podem ser cancelados.`;
  2. `UPDATE events SET status = 'cancelled', cancelled_at = ?, updated_at = ? WHERE id = ? AND status = 'published'`;
  3. `deps.tickets.cancelEventTickets(db, eventId)` (F03): `confirmed → refunded`, `pending → cancelled`.
  Depois → `303 /org/events/{id}?msg=cancelled`.
- **Prazo de 10 s (R11)**: a propagação é síncrona, na mesma transação do cancelamento — o prazo é cumprido
  com folga e não há janela em que o evento esteja cancelado com ingressos ocupantes.
- **Resposta tardia do gateway**: ignorada pela guarda `status = 'pending'` de `applyGatewayResult` (F03).
  Como a transação do cancelamento é síncrona e `BEGIN IMMEDIATE`, um callback do gateway nunca intercala
  entre o `UPDATE` do evento e o dos ingressos.
- **Efeitos que já vêm das outras features**: vitrine e API listam só `published` (F02/F03/F04); compra
  exige `published` (F03 → `event_not_available`); vagas disponíveis = 0 em cancelado (F03);
  edição/publicação bloqueadas (F02, `assertEditable`).
- Irreversível: não existe rota para "descancelar"; `publish` de cancelado → 409 (F02).
