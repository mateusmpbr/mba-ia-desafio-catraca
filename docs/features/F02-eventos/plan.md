# Plano F02 — Eventos do organizador

1. Migração `src/db/migrations/002_events.sql`.
2. `src/features/events/repo.js`: insert, update, publish, get, getOwned, listPublished, listByOrganizer; mapeamento snake → camel.
3. `src/features/events/service.js`: `validateEventInput(body, now)`, `createEvent`, `updateEvent` (transação + checagem de ocupadas + `assertEditable`), `publishEvent`.
4. `src/features/events/views.js`: lista, formulário (criar/editar), página de gestão com as seções.
5. `src/features/events/index.js`: `setup(deps)` declara `deps.seats` padrão; rotas; exporta `loadOwnedEventOr404` e `renderManagementPage`.
6. Remover `/org` do módulo `shell`; registrar `events` em `src/features/index.js`.
7. Testes `test/f02-events.test.js`: criação, validações R01, rascunho fora da vitrine (via repo), publicação, edição, lotação (com gancho simulado), acesso R13, cancelado não edita (estado forçado no banco).
8. Gates verdes; atualizar `docs/state.json`.
