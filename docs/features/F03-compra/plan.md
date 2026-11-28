# Plano F03 — Vitrine, compra e gateway

1. Migração `003_tickets.sql` com tabela, índices e gatilhos de lotação.
2. `repo.js`, `labels.js`, `seats.js` (`occupiedSeats`, `seatSummary`).
3. `gateway.js` (simulado, atraso escalável, `stop()`).
4. `payments.js` (`submit`, `start` com recuperação de pendentes, `stop`) e `applyGatewayResult`.
5. `purchase.js` com a ordem de verificação e a transação `BEGIN IMMEDIATE`.
6. `cancelEventTickets` em `repo.js`.
7. `views.js` + `index.js`: vitrine, compra, "Meus ingressos"; `setup(deps)` publica os serviços; remover `/` da casca.
8. Testes `test/f03-purchase.test.js`: compra web, cartão inválido, pendente ocupa, aprovação/recusa, esgotado, 30 concorrentes × 2 rodadas, gatilho do banco, guarda pending, `cancelEventTickets`, recuperação, "Meus ingressos", lotação abaixo das ocupadas com ingressos reais (CF-04), preço novo só nas compras posteriores.
9. Gates verdes; verificar no Docker com atraso real (cartões `0001`/`0002`).
