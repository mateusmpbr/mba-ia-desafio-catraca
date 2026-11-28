# Plano F04 — API de parceiros

1. `src/features/partner-api/index.js`: middleware de chave, serialização, três rotas.
2. Registrar o módulo em `src/features/index.js` (uma linha de import + uma entrada na lista).
3. `test/f04-partner-api.test.js`: 401 nas três rotas (sem chave e chave errada), listagem (rascunho fora,
   campos e tipos, `availableSeats`), compra 202, ordem de erros 422 → 404 → 409, consulta de ingresso
   web e parceiro, `ticket_not_found`, rajada 30×lotação 5 em duas rodadas, recusa libera vaga na listagem,
   compra pela API esgota a vitrine (CF-06).
4. Gates verdes; atualizar `docs/state.json` (status da F04).
