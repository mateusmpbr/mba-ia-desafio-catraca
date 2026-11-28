// F07 — Painel do evento: números reais dos ingressos de todos os canais, na página de gestão (R03, R05, R12).
import { html } from '../../views/html.js';
import { formatBRL } from '../../lib/format.js';

const METRICS = [
  ['confirmed', 'Confirmados'],
  ['pending', 'Pendentes'],
  ['checkins', 'Check-ins'],
  ['available', 'Vagas disponíveis'],
  ['revenue', 'Receita'],
  ['refunded', 'Estornados'],
];

/**
 * Números do painel de um evento. Receita soma o price_cents gravado em cada ingresso confirmado
 * (preço vigente na compra, R03); estornados não somam. Vagas disponíveis seguem R05 (deps.seats).
 */
export function dashboardFor(deps, event) {
  const row = deps.db
    .prepare(
      `SELECT
         COALESCE(SUM(status = 'confirmed'), 0)                                AS confirmed,
         COALESCE(SUM(status = 'pending'), 0)                                  AS pending,
         COALESCE(SUM(status = 'confirmed' AND checked_in = 1), 0)             AS checkins,
         COALESCE(SUM(CASE WHEN status = 'confirmed' THEN price_cents END), 0) AS revenue_cents,
         COALESCE(SUM(status = 'refunded'), 0)                                 AS refunded
       FROM tickets WHERE event_id = ?`,
    )
    .get(event.id);
  return {
    confirmed: Number(row.confirmed),
    pending: Number(row.pending),
    checkins: Number(row.checkins),
    available: deps.seats.seatSummary(deps.db, event).available,
    revenueCents: Number(row.revenue_cents),
    refunded: Number(row.refunded),
  };
}

function renderDashboard({ deps, event }) {
  const d = dashboardFor(deps, event);
  const values = { ...d, revenue: formatBRL(d.revenueCents) };
  return html`<h2>Painel</h2>
    <dl id="dashboard">
      ${METRICS.map(([key, label]) => html`<dt>${label}</dt><dd data-metric="${key}">${values[key]}</dd>`)}
    </dl>`;
}

export default {
  name: 'dashboard',
  register() {},
  managementSections: [{ id: 'dashboard', order: 10, render: renderDashboard }],
};
