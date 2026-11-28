# Spec F07 — Painel do evento

PRD: [F07](../../PRD.md#f07--painel-do-evento). Wave 4 (paralela). Consome `P-F02.2`, `P-F03.2`, `P-F03.3`.

## Decisões técnicas

- Módulo `src/features/dashboard/index.js`; registrado em `src/features/index.js`. Toca só a própria pasta,
  `test/f07-*.test.js` e o registro.
- **`dashboardFor(deps, event)`** — uma consulta agregada sobre `tickets` do evento (todos os canais):

  ```sql
  SELECT
    COALESCE(SUM(status = 'confirmed'), 0)                                AS confirmed,
    COALESCE(SUM(status = 'pending'), 0)                                  AS pending,
    COALESCE(SUM(status = 'confirmed' AND checked_in = 1), 0)             AS checkins,
    COALESCE(SUM(CASE WHEN status = 'confirmed' THEN price_cents END), 0) AS revenue_cents,
    COALESCE(SUM(status = 'refunded'), 0)                                 AS refunded
  FROM tickets WHERE event_id = ?
  ```

  `available` = `deps.seats.seatSummary(db, event).available` (R05: 0 em cancelado).
  Receita usa `tickets.price_cents`, gravado na compra com o preço vigente (R03). Estornados não somam receita.
- **Seção** em `managementSections`: `{ id: 'dashboard', order: 10 }` — título `Painel` e
  `<dl id="dashboard">` com pares `<dt>` / `<dd data-metric="…">`:

  | Rótulo | `data-metric` | Valor |
  |---|---|---|
  | Confirmados | `confirmed` | inteiro |
  | Pendentes | `pending` | inteiro |
  | Check-ins | `checkins` | inteiro |
  | Vagas disponíveis | `available` | inteiro |
  | Receita | `revenue` | `R$ 350,00` (`formatBRL`) |
  | Estornados | `refunded` | inteiro |

- Acesso: a seção só é renderizada dentro da página de gestão, que já exige dono (F02) — evento alheio dá 404
  sem números (R13).
