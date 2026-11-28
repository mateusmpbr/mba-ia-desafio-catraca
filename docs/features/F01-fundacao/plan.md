# Plano F01 — Fundação, harness e contas

1. `package.json` (ESM, `engines.node >= 22.13`, scripts `start`, `test`, `check`), `.gitignore`, `.dockerignore`.
2. `src/config.js` com os valores padrão e leitura de env.
3. `src/db/index.js`: abrir banco, pragmas, aplicar migrações, `transaction()`. Migração `001_users_sessions.sql`.
4. `src/http/router.js`: roteamento, parse de corpo/cookies, helpers de resposta, tratamento de erro 500.
5. `src/views/html.js` (escape, `raw`, `layout`) e `src/lib/format.js` (`formatBRL`, `formatDateTime`, `parseDateTimeLocal`, `toIsoOffset`).
6. `src/auth/`: senhas (scrypt), sessões, middleware `loadUser`, `requireRole`.
7. `src/features/accounts/`: rotas de signup/login/logout e casca `/org`.
8. `src/features/index.js` e `src/app.js` (`createApp({ db, config })` → handler).
9. `src/db/seed.js` idempotente; `src/server.js` (migra, seed, sobe HTTP, encerra limpo em SIGTERM).
10. `Dockerfile`, `compose.yaml` (porta 3000, volume `catraca-data`, healthcheck).
11. `scripts/up.sh`, `scripts/down.sh`, `scripts/gates.sh`, `scripts/check.js`.
12. Testes `test/f01-*.test.js`: seed idempotente, signup/login/logout, papéis, healthz.
13. `AGENTS.md`, `CLAUDE.md`, README inicial, `docs/state.json`.
14. Rodar gates; subir, derrubar e subir de novo com Docker.
