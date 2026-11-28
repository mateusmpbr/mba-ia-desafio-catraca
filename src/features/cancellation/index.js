// F06 — Cancelamento de evento (R11): irreversível, só de evento publicado, propagado aos ingressos
// na mesma transação síncrona (confirmados → estornados, pendentes → cancelados).
import { requireRole } from '../../auth/sessions.js';
import { transaction } from '../../db/index.js';
import { html } from '../../views/html.js';
import { formatDateTime } from '../../lib/format.js';
import { loadOwnedEventOr404, renderManagementPage, repo as eventsRepo } from '../events/index.js';

export const NOT_CANCELLABLE_MESSAGE = 'Só eventos publicados podem ser cancelados.';

/**
 * Cancela o evento e propaga para os ingressos numa única transação BEGIN IMMEDIATE síncrona: não existe
 * instante em que o evento esteja cancelado com ingressos ocupantes, e nenhum callback do gateway intercala.
 * @returns {{ ok: true, refunded: number, cancelled: number } | { ok: false, error: 'not_cancellable' }}
 */
export function cancelEvent(deps, eventId) {
  const { db } = deps;
  return transaction(db, () => {
    const event = eventsRepo.getEvent(db, eventId);
    if (!event || event.status !== 'published') return { ok: false, error: 'not_cancellable' };
    const now = new Date().toISOString();
    const r = db
      .prepare(`UPDATE events SET status = 'cancelled', cancelled_at = ?, updated_at = ? WHERE id = ? AND status = 'published'`)
      .run(now, now, eventId);
    if (r.changes !== 1) return { ok: false, error: 'not_cancellable' };
    const { refunded, cancelled } = deps.tickets.cancelEventTickets(db, eventId);
    return { ok: true, refunded, cancelled };
  });
}

function renderSection({ event }) {
  if (event.status === 'cancelled') {
    return html`<h2>Cancelamento</h2>
      <p id="cancelled-notice">Evento cancelado</p>
      ${event.cancelledAt ? html`<p>Cancelado em <span id="cancelled-at">${formatDateTime(event.cancelledAt)}</span>.</p>` : ''}`;
  }
  if (event.status === 'published') {
    return html`<h2>Cancelar evento</h2>
      <p class="warning">Atenção: o cancelamento é irreversível. Ingressos confirmados serão estornados e pendentes,
        cancelados; o evento sai da vitrine e não vende mais.</p>
      <form method="post" action="/org/events/${event.id}/cancel" id="cancel-form"
        onsubmit="return confirm('Cancelar este evento? Esta ação não pode ser desfeita.')">
        <button type="submit" class="danger">Cancelar evento</button>
      </form>`;
  }
  return html`<h2>Cancelamento</h2><p>${NOT_CANCELLABLE_MESSAGE}</p>`;
}

export default {
  name: 'cancellation',
  managementSections: [{ id: 'cancel', order: 90, render: renderSection }],
  register(router, deps) {
    router.post('/org/events/:id/cancel', requireRole('organizer'), loadOwnedEventOr404(deps), (req, res) => {
      const result = cancelEvent(deps, req.event.id);
      if (!result.ok) {
        return renderManagementPage(req, res, deps, { status: 409, error: NOT_CANCELLABLE_MESSAGE, notice: null });
      }
      return res.redirect(`/org/events/${req.event.id}?msg=cancelled`);
    });
  },
};
