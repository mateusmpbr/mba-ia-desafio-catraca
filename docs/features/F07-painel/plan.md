# Plano F07 — Painel do evento

1. `src/features/dashboard/index.js`: `dashboardFor`, seção `dashboard`.
2. Registrar o módulo em `src/features/index.js`.
3. `test/f07-dashboard.test.js`: contagens por status (pendente, confirmado, recusado, check-in forçado no banco,
   estornado forçado no banco), receita com preço vigente em cada compra (100 → 150), vagas disponíveis
   (R05; cancelado = 0 forçando status), compras de canal `partner` contam, evento alheio → 404 sem números.
4. Gates verdes; atualizar `docs/state.json`.
