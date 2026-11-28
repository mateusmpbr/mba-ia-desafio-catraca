// F05 — Check-in: seção na página de gestão e POST /org/events/:id/checkin (R10, R13).
import { requireRole } from '../../auth/sessions.js';
import { transaction } from '../../db/index.js';
import { html } from '../../views/html.js';
import { loadOwnedEventOr404, renderManagementPage, repo as eventsRepo } from '../events/index.js';

/** Mensagens exatas de R10 (contrato), na ordem de precedência. */
export const CHECKIN_MESSAGES = Object.freeze({
  invalid: 'Ingresso inválido para este evento',
  cancelled: 'Evento cancelado',
  notConfirmed: 'Ingresso não confirmado',
  alreadyUsed: 'Ingresso já utilizado',
  ok: 'Entrada liberada',
});

export function normalizeCode(code) {
  return String(code ?? '').trim().toUpperCase();
}

/**
 * Aplica R10 para `code` no evento `eventId`. A primeira condição verdadeira vence.
 * Roda numa transação síncrona, com evento e ingresso relidos do banco. Retorna { ok, message }.
 */
export function checkIn(db, deps, eventId, code) {
  const normalized = normalizeCode(code);
  return transaction(db, () => {
    const event = eventsRepo.getEvent(db, eventId);
    const ticket = normalized ? deps.tickets.getTicketByCode(db, normalized) : null;
    if (!event || !ticket || ticket.eventId !== event.id) return { ok: false, message: CHECKIN_MESSAGES.invalid };
    if (event.status === 'cancelled') return { ok: false, message: CHECKIN_MESSAGES.cancelled };
    if (ticket.status !== 'confirmed') return { ok: false, message: CHECKIN_MESSAGES.notConfirmed };
    if (ticket.checkedIn) return { ok: false, message: CHECKIN_MESSAGES.alreadyUsed };
    const now = new Date().toISOString();
    const r = db
      .prepare(
        `UPDATE tickets SET checked_in = 1, checked_in_at = ?, updated_at = ?
          WHERE id = ? AND checked_in = 0 AND status = 'confirmed'`,
      )
      .run(now, now, ticket.id);
    if (r.changes !== 1) return { ok: false, message: CHECKIN_MESSAGES.alreadyUsed };
    return { ok: true, message: CHECKIN_MESSAGES.ok };
  });
}

function renderSection(ctx) {
  const result = ctx.flash?.checkin;
  return html`<h2>Check-in</h2>
    <form method="post" action="/org/events/${ctx.event.id}/checkin" class="checkin">
      <label>Código do ingresso
        <input name="code" autocomplete="off" autocapitalize="characters" maxlength="32" required></label>
      <button type="submit">Validar entrada</button>
    </form>
    ${result ? html`<p class="message" id="checkin-result">${result}</p>` : ''}`;
}

export default {
  name: 'checkin',
  managementSections: [{ id: 'checkin', order: 20, render: renderSection }],
  register(router, deps) {
    router.post('/org/events/:id/checkin', requireRole('organizer'), loadOwnedEventOr404(deps), (req, res) => {
      const { message } = checkIn(deps.db, deps, req.event.id, req.body.code);
      return renderManagementPage(req, res, deps, { flash: { checkin: message } });
    });
  },
};
