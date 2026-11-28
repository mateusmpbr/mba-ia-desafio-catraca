# Plano F05 — Check-in

1. `src/features/checkin/index.js`: constantes de mensagem, `checkIn(db, deps, event, code)`, seção, rota.
2. Registrar o módulo em `src/features/index.js`.
3. `test/f05-checkin.test.js`: as cinco mensagens, ordem das condições (ex.: código de outro evento cancelado →
   inválido; pendente em evento cancelado → `Evento cancelado`), normalização do código, evento alheio → 404,
   participante → 403, ingresso da vitrine e da API (via `deps.purchase` com `channel: 'partner'`).
4. Gates verdes; atualizar `docs/state.json`.
