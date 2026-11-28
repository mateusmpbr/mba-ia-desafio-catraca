// F03 — Vitrine (widget de compra), compra pelo participante, gateway simulado e "Meus ingressos" (R05–R09).
import { requireRole } from '../../auth/sessions.js';
import { html, layout } from '../../views/html.js';
import { formatDateTime } from '../../lib/format.js';
import { renderShowcase } from '../events/index.js';
import * as repo from './repo.js';
import { occupiedSeats, seatSummary } from './seats.js';
import { purchaseTicket } from './purchase.js';
import { createSimulatedGateway } from './gateway.js';
import { createPaymentProcessor } from './payments.js';

export const TICKET_STATUS_LABELS = {
  pending: 'pendente',
  confirmed: 'confirmado',
  declined: 'recusado',
  cancelled: 'cancelado',
  refunded: 'estornado',
};
export const SOLD_OUT_MESSAGE = 'Ingressos esgotados';

const PURCHASE_ERRORS = {
  invalid_request: { status: 422, message: 'O número do cartão deve ter 16 dígitos.' },
  event_not_available: { status: 404, message: 'Evento indisponível para compra.' },
  sold_out: { status: 409, message: SOLD_OUT_MESSAGE },
};

function renderPurchaseWidget(deps) {
  return (event, user) => {
    const { available } = seatSummary(deps.db, event);
    const seats = html`<p>Vagas disponíveis: <strong class="available-seats">${available}</strong></p>`;
    if (available <= 0) return html`${seats}<p class="soldout">${SOLD_OUT_MESSAGE}</p>`;
    if (!user) return html`${seats}<p><a href="/login?next=%2F">Entre para comprar</a></p>`;
    if (user.role !== 'participant') return seats;
    return html`${seats}
      <form method="post" action="/events/${event.id}/purchase" class="purchase">
        <label>Número do cartão (16 dígitos)
          <input name="cardNumber" inputmode="numeric" pattern="[0-9]{16}" maxlength="16" required placeholder="4000000000000001"></label>
        <button type="submit">Comprar</button>
      </form>`;
  };
}

function myTicketsPage(user, tickets, notice) {
  const rows = tickets.map(
    (t) => html`<tr data-ticket-id="${t.id}">
      <td>${t.eventName}</td>
      <td>${formatDateTime(t.eventStartsAt)}</td>
      <td class="ticket-status" data-status="${t.status}">${TICKET_STATUS_LABELS[t.status]}</td>
      <td class="ticket-code"><code>${t.code}</code></td>
      <td>${t.checkedIn ? 'sim' : 'não'}</td>
    </tr>`,
  );
  return layout({
    title: 'Meus ingressos',
    user,
    body: html`<h1>Meus ingressos</h1>
      ${notice ? html`<p class="notice" id="notice">Compra registrada: o ingresso fica pendente até a resposta do pagamento. Recarregue a página para ver o status.</p>` : ''}
      ${tickets.length
        ? html`<table id="my-tickets"><thead><tr><th>Evento</th><th>Data</th><th>Status</th><th>Código</th><th>Check-in</th></tr></thead><tbody>${rows}</tbody></table>`
        : html`<p>Você ainda não comprou ingressos.</p>`}`,
  });
}

export default {
  name: 'tickets',
  setup(deps) {
    deps.seats = { occupiedSeats, seatSummary };
    deps.tickets = {
      getTicket: repo.getTicket,
      getTicketByCode: repo.getTicketByCode,
      listTicketsByUser: repo.listTicketsByUser,
      countTicketsByStatus: repo.countTicketsByStatus,
      applyGatewayResult: repo.applyGatewayResult,
      cancelEventTickets: repo.cancelEventTickets,
    };
    deps.gateway ??= createSimulatedGateway({ delayScale: deps.config.gatewayDelayScale });
    deps.payments = createPaymentProcessor({ db: deps.db, gateway: deps.gateway });
    deps.purchase = (input) => purchaseTicket(deps, input);
    deps.showcase = { renderItem: renderPurchaseWidget(deps) };
  },
  register(router, deps) {
    const participant = requireRole('participant');

    router.post('/events/:id/purchase', (req, res, next) => {
      // Visitante volta à vitrine após o login.
      if (!req.user) return res.redirect('/login?next=%2F');
      return next();
    }, participant, (req, res) => {
      const result = deps.purchase({
        eventId: req.params.id,
        buyerEmail: req.user.email,
        cardNumber: String(req.body.cardNumber ?? '').trim(),
        userId: req.user.id,
        channel: 'web',
      });
      if (result.ok) return res.redirect('/my-tickets?msg=purchased');
      const { status, message } = PURCHASE_ERRORS[result.error];
      return renderShowcase(req, res, deps, { status, error: message });
    });

    router.get('/my-tickets', participant, (req, res) =>
      res.html(200, myTicketsPage(req.user, repo.listTicketsByUser(deps.db, req.user.id), req.query.msg === 'purchased')),
    );
  },
  start(deps) {
    const n = deps.payments.start();
    if (n) console.log(`gateway: ${n} ingresso(s) pendente(s) reenviado(s)`);
  },
  stop(deps) {
    deps.payments.stop();
  },
};
