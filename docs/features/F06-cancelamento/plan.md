# Plano F06 — Cancelamento de evento

1. `src/features/cancellation/index.js`: `cancelEvent(deps, eventId)`, seção, rota.
2. Registrar o módulo em `src/features/index.js`.
3. `test/f06-cancellation.test.js`: cancelar publicado → confirmados `refunded`, pendentes `cancelled`;
   resposta tardia do gateway (gateway controlável injetado) não muda; rascunho e cancelado → 409;
   evento alheio → 404; some da vitrine; compra → `event_not_available`; vagas 0; edição e republicação → 409.
4. Gates verdes; atualizar `docs/state.json`.
