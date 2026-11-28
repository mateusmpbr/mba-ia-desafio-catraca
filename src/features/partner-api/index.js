// F04 — API de parceiros (/api/partner/*), contrato fixo do brief (R02, R05, R06, R07).
// Consome P-F02.1 (repo de eventos), P-F03.1 (deps.purchase), P-F03.2 (deps.seats) e P-F03.3 (deps.tickets).
import { timingSafeEqual } from 'node:crypto';
import { isValidEmail, toIsoOffset } from '../../lib/format.js';
import { repo as eventsRepo } from '../events/index.js';

const PREFIX = '/api/partner';

const ERRORS = {
  unauthorized: 401,
  invalid_request: 422,
  event_not_available: 404,
  sold_out: 409,
  ticket_not_found: 404,
};

const fail = (res, error) => res.json(ERRORS[error], { error });

/** Compara a chave recebida com a configurada em tempo constante; tamanhos diferentes → inválida. */
export function isValidApiKey(received, expected) {
  if (typeof received !== 'string' || typeof expected !== 'string' || !expected) return false;
  const a = Buffer.from(received, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Validação do corpo da compra, feita antes de qualquer consulta ao evento (422 antes de 404). */
export function isValidPurchaseBody(req) {
  if (req.bodyError) return false;
  const body = req.body;
  if (!body || typeof body !== 'object' || Array.isArray(body)) return false;
  const { buyerEmail, cardNumber } = body;
  return isValidEmail(buyerEmail) && typeof cardNumber === 'string' && /^\d{16}$/.test(cardNumber);
}

export function serializeEvent(event, seats) {
  return {
    id: String(event.id),
    name: event.name,
    startsAt: toIsoOffset(event.startsAt),
    priceCents: event.priceCents,
    availableSeats: seats.available,
  };
}

export function serializeTicket(ticket) {
  return {
    ticketId: ticket.id,
    code: ticket.code,
    eventId: ticket.eventId,
    status: ticket.status,
    checkedIn: Boolean(ticket.checkedIn),
  };
}

export default {
  name: 'partner-api',
  register(router, deps) {
    // Middleware de chave: cobre todo /api/partner* (inclusive rotas inexistentes), antes de qualquer outra verificação.
    router.use((req, res, next) => {
      if (!req.path.startsWith(PREFIX)) return next();
      if (!isValidApiKey(req.headers['x-api-key'], deps.config.partnerApiKey)) return fail(res, 'unauthorized');
      return next();
    });

    router.get(`${PREFIX}/events`, (req, res) => {
      const events = eventsRepo
        .listPublishedEvents(deps.db)
        .filter((e) => e.status === 'published')
        .map((e) => serializeEvent(e, deps.seats.seatSummary(deps.db, e)));
      return res.json(200, events);
    });

    router.post(`${PREFIX}/events/:id/purchases`, (req, res) => {
      if (!isValidPurchaseBody(req)) return fail(res, 'invalid_request');
      const result = deps.purchase({
        eventId: req.params.id,
        buyerEmail: req.body.buyerEmail,
        cardNumber: req.body.cardNumber,
        userId: null,
        channel: 'partner',
      });
      if (!result.ok) return fail(res, result.error);
      return res.json(202, { ticketId: result.ticket.id, code: result.ticket.code, status: 'pending' });
    });

    router.get(`${PREFIX}/tickets/:id`, (req, res) => {
      const ticket = deps.tickets.getTicket(deps.db, req.params.id);
      if (!ticket) return fail(res, 'ticket_not_found');
      return res.json(200, serializeTicket(ticket));
    });
  },
};
