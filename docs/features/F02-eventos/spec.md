# Spec F02 — Eventos do organizador

PRD: [F02](../../PRD.md#f02--eventos-do-organizador). Wave 2. Consome `P-F01.1`, `P-F01.2`, `P-F01.3`, `P-F01.5`.

## Decisões técnicas

- Módulo `src/features/events/` com `repo.js` (acesso a dados), `service.js` (validação e regras),
  `views.js` (HTML) e `index.js` (rotas e registro). Assume as rotas `/` (vitrine) e `/org` da casca de F01,
  que é removida.
- **Vitrine (R02)**: `GET /` lista `listPublishedEvents` (só `published`) com nome, data, local e preço; cada
  item chama o gancho `deps.showcase.renderItem(event, user)` (padrão vazio; F03 fornece o widget de compra
  e as vagas). `renderShowcase(req, res, deps, { status, error })` permite a F03 re-renderizar a vitrine com
  um erro no topo (`#purchase-error`).
- **Status**: `draft` → `published` → `cancelled`. F02 implementa `draft → published`; a transição para
  `cancelled` é de F06, mas a regra "cancelado não edita nem republica" fica aqui (`assertEditable`).
- **Validação (R01)**: `name` e `venue` não vazios (≤ 200); `startsAt` lido de `datetime-local`
  como UTC−03:00 e precisa ser **estritamente futuro** (`> agora`) na criação e na edição;
  `capacity` inteiro ≥ 1 (regex `^\d+$`); `price` em reais (`100`, `100,00`, `100.00`) convertido para
  `price_cents` > 0.
- **Lotação (R03)**: na edição, `capacity >= deps.seats.occupiedSeats(db, eventId)`. F02 declara o
  gancho com padrão `() => 0`; F03 o fornece em `setup(deps)`. A checagem e o `UPDATE` rodam dentro de
  `transaction()` (síncrona), então nenhuma compra intercala entre ler as ocupadas e gravar a lotação.
  Erro: `A lotação não pode ser menor que as vagas ocupadas (N).`
- **Preço (R03)**: o preço vigente fica em `events.price_cents`; F03 copia o preço para o ingresso na compra.
- **Acesso (R13)**: todas as rotas `/org*` usam `requireRole('organizer')`. `loadOwnedEventOr404(deps)`
  é um middleware que carrega `req.event` com `WHERE id = ? AND organizer_id = ?`; se não houver,
  responde **404** com página genérica "Evento não encontrado" — mesma resposta para id inexistente e
  evento alheio, sem nenhum dado.
- **Página de gestão (R04)**: `GET /org/events/:id`. Mostra dados do evento, status, formulário de
  edição (se editável), botão Publicar (se `draft`) e, em seguida, as `deps.managementSections`
  (ordenadas por `order`), cada uma `render({ db, deps, event, user, flash })` → HTML.
  As ações `POST /org/events/:id/<acao>` redirecionam (303) de volta para a página de gestão com
  `?msg=<chave>` ou renderizam a página com status 422/409 e a mensagem.
- **IDs**: `evt_` + 12 caracteres base36.

## Modelo de dados (migração `002_events.sql`)

```sql
events(id TEXT PK, organizer_id TEXT NOT NULL REFERENCES users(id), name TEXT NOT NULL,
       venue TEXT NOT NULL, starts_at TEXT NOT NULL /* ISO UTC */, capacity INTEGER NOT NULL CHECK (capacity >= 1),
       price_cents INTEGER NOT NULL CHECK (price_cents > 0),
       status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','published','cancelled')),
       created_at TEXT NOT NULL, updated_at TEXT NOT NULL, published_at TEXT, cancelled_at TEXT)
```

## Rotas

| Método | Rota | Efeito |
|---|---|---|
| GET | `/` | vitrine (todos) |
| GET | `/org` | lista os eventos do organizador logado (nome, data, status, link de gestão) |
| GET | `/org/events/new` | formulário de criação |
| POST | `/org/events` | cria (`draft`) → 303 `/org/events/{id}`; inválido → 422 com erro |
| GET | `/org/events/:id` | página de gestão |
| POST | `/org/events/:id` | edita → 303 `?msg=updated`; inválido → 422; cancelado → 409 |
| POST | `/org/events/:id/publish` | `draft → published` → 303 `?msg=published`; outro status → 409 |

Campos do formulário: `name`, `startsAt` (`YYYY-MM-DDTHH:MM`), `venue`, `capacity`, `price`.

## Provê para outras features

- `repo.getEvent(db, id)`, `repo.getOwnedEvent(db, id, organizerId)`, `repo.listPublishedEvents(db)`,
  `repo.listOrganizerEvents(db, organizerId)`; objetos com `{ id, organizerId, name, venue, startsAt, capacity, priceCents, status, ... }`.
- `loadOwnedEventOr404(deps)` para rotas de ação de outras features; `renderManagementPage(req, res, deps, { status, flash })`.
- `deps.managementSections` renderizadas na página de gestão.
- `deps.seats.occupiedSeats` como gancho (padrão zero).
- `deps.showcase.renderItem` como gancho e `renderShowcase` (P-F02.5).
