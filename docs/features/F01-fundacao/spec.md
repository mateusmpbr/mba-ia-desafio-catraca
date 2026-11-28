# Spec F01 — Fundação, harness e contas

PRD: [F01](../../PRD.md#f01--fundação-harness-e-contas). Wave 1. Consome: nada.

## Decisões técnicas

- **Runtime**: Node.js 24 (LTS), ESM, **sem dependências npm**. HTTP com `node:http`, banco com
  `node:sqlite` (`DatabaseSync`), hash de senha com `crypto.scrypt`, testes com `node:test`.
  Motivo: a máquina do avaliador tem Node LTS e Docker; zero dependências elimina `npm install`,
  supply chain e builds nativos, e a imagem Docker fica trivial.
- **Banco**: SQLite em arquivo (`DATABASE_PATH`, padrão `./data/catraca.db`; no container `/data/catraca.db`
  num volume nomeado). Pragmas: `journal_mode=WAL`, `foreign_keys=ON`, `busy_timeout=5000`.
- **Migrações**: arquivos `src/db/migrations/NNN_nome.sql` aplicados em ordem; tabela `schema_migrations(name)`.
  Cada feature acrescenta as próprias migrações; numeração por wave para evitar colisão.
- **Transações**: `transaction(db, fn)` roda `BEGIN IMMEDIATE` … `COMMIT`/`ROLLBACK`. `fn` é síncrona —
  se devolver uma Promise, lança erro. Como `node:sqlite` é síncrono e o Node tem um único thread de
  execução, nenhuma outra requisição intercala dentro da transação.
- **Roteador**: `src/http/router.js` — `router.get/post(path, ...handlers)` com parâmetros `:id`;
  `req.params`, `req.query`, `req.body` (form urlencoded ou JSON, limite 64 KB; JSON inválido vira
  `req.bodyError = 'invalid_json'`), `req.cookies`. Respostas: `res.html(status, body)`,
  `res.json(status, obj)`, `res.redirect(location)`.
- **Sessões**: tabela `sessions(token, user_id, created_at)`; cookie `sid` (HttpOnly, SameSite=Lax, Path=/),
  token de 32 bytes aleatórios. Middleware preenche `req.user` com `{ id, name, email, role }` ou `null`.
- **Papéis**: `users.role ∈ {'organizer','participant'}`. `requireRole(role)`:
  visitante → `303` para `/login?next=<path>`; papel errado → `403` com página "Acesso restrito" sem dados.
- **Contas**: cadastro só cria `participant`. Senha ≥ 6 caracteres; e-mail validado e normalizado (minúsculas);
  e-mail duplicado → 422 "E-mail já cadastrado".
- **Seed** (`src/db/seed.js`, roda no boot do servidor e por `node src/db/seed.js`): upsert por e-mail de
  organizador A, organizador B e participante (atualiza nome, papel e hash da senha) — idempotente.
- **Registro de features**: `src/features/index.js` exporta a lista de módulos. Cada módulo:
  `{ name, register(router, deps), managementSections?: [{ id, order, render(ctx) }] }`.
  `deps = { db, config, gateway?, ... }` é montado em `src/app.js`.
- **HTML**: `html` tagged template com escape automático; `raw()` para trechos confiáveis;
  `layout({ title, user, body })` com navegação por papel.
- **Formatação**: `formatBRL(cents)` → `R$ 1.234,56`; datas exibidas e lidas em America/Sao_Paulo (UTC−03:00).
- **Configuração** (`src/config.js`): `PORT` (3000), `DATABASE_PATH`, `PARTNER_API_KEY`
  (padrão `catraca-partner-dev-key`), `GATEWAY_DELAY_SCALE` (1). Nenhuma chave de pagamento.
- **Harness**:
  - `scripts/up.sh` → `docker compose up -d --build --wait` (healthcheck em `/healthz`).
  - `scripts/down.sh` → `docker compose down --remove-orphans` (volume preservado; `--volumes` apaga).
  - `scripts/gates.sh` → `node scripts/check.js` (sintaxe de todo `.js`, artefatos do projeto e
    rastreabilidade R01–R13 no PRD) + `node --test`. Usa o Node local se ≥ 22.13; senão roda num
    container `node:24-alpine`.
  - `AGENTS.md` na raiz; `CLAUDE.md` aponta para ele.

## Modelo de dados (migração `001_users_sessions.sql`)

```sql
users(id TEXT PK, name TEXT NOT NULL, email TEXT UNIQUE NOT NULL, password_hash TEXT NOT NULL,
      role TEXT NOT NULL CHECK (role IN ('organizer','participant')), created_at TEXT NOT NULL)
sessions(token TEXT PK, user_id TEXT NOT NULL REFERENCES users(id), created_at TEXT NOT NULL)
```

## Rotas

| Método | Rota | Quem | Efeito |
|---|---|---|---|
| GET | `/healthz` | todos | `200 {"ok":true}` |
| GET/POST | `/signup` | visitante | cria participante e já entra |
| GET/POST | `/login` | visitante | entra; organizador vai a `/org`, participante a `/` (ou `next`) |
| POST | `/logout` | logado | apaga a sessão |
| GET | `/org` | organizador | casca da área do organizador (F02 preenche) |

## Fora desta feature

Eventos, ingressos, API de parceiros.
