// F03 — acesso a dados de ingressos e transições guardadas (P-F03.3, P-F03.4).

const COLUMNS =
  'id, event_id, user_id, buyer_email, channel, code, status, price_cents, card_last4, checked_in, checked_in_at, created_at, updated_at, gateway_responded_at';

export const OCCUPYING_STATUSES = ['pending', 'confirmed'];

export function mapTicket(row) {
  if (!row) return null;
  return {
    id: row.id,
    eventId: row.event_id,
    userId: row.user_id,
    buyerEmail: row.buyer_email,
    channel: row.channel,
    code: row.code,
    status: row.status,
    priceCents: row.price_cents,
    cardLast4: row.card_last4,
    checkedIn: row.checked_in === 1,
    checkedInAt: row.checked_in_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    gatewayRespondedAt: row.gateway_responded_at,
  };
}

export function getTicket(db, id) {
  return mapTicket(db.prepare(`SELECT ${COLUMNS} FROM tickets WHERE id = ?`).get(id));
}

export function getTicketByCode(db, code) {
  return mapTicket(db.prepare(`SELECT ${COLUMNS} FROM tickets WHERE code = ?`).get(code));
}

export function listTicketsByUser(db, userId) {
  return db
    .prepare(
      `SELECT t.id, t.event_id, t.user_id, t.buyer_email, t.channel, t.code, t.status, t.price_cents, t.card_last4,
              t.checked_in, t.checked_in_at, t.created_at, t.updated_at, t.gateway_responded_at,
              e.name AS event_name, e.starts_at AS event_starts_at
         FROM tickets t JOIN events e ON e.id = t.event_id
        WHERE t.user_id = ? ORDER BY t.created_at DESC, t.id`,
    )
    .all(userId)
    .map((row) => ({ ...mapTicket(row), eventName: row.event_name, eventStartsAt: row.event_starts_at }));
}

export function listPendingTickets(db) {
  return db.prepare(`SELECT ${COLUMNS} FROM tickets WHERE status = 'pending' ORDER BY created_at`).all().map(mapTicket);
}

/** Contagem por status de um evento: { pending, confirmed, declined, cancelled, refunded, checkedIn }. */
export function countTicketsByStatus(db, eventId) {
  const out = { pending: 0, confirmed: 0, declined: 0, cancelled: 0, refunded: 0, checkedIn: 0 };
  for (const r of db.prepare('SELECT status, COUNT(*) AS n FROM tickets WHERE event_id = ? GROUP BY status').all(eventId)) {
    out[r.status] = r.n;
  }
  out.checkedIn = db
    .prepare("SELECT COUNT(*) AS n FROM tickets WHERE event_id = ? AND status = 'confirmed' AND checked_in = 1")
    .get(eventId).n;
  return out;
}

export function insertTicket(db, t) {
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO tickets (id, event_id, user_id, buyer_email, channel, code, status, price_cents, card_last4, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?, ?)`,
  ).run(t.id, t.eventId, t.userId ?? null, t.buyerEmail, t.channel, t.code, t.priceCents, t.cardLast4, now, now);
  return getTicket(db, t.id);
}

/**
 * Aplica a resposta do gateway (R08). Só altera ingresso ainda `pending`: resposta que chega depois de um
 * cancelamento/estorno (R11) não muda nada. Retorna true se alterou.
 */
export function applyGatewayResult(db, ticketId, approved) {
  const now = new Date().toISOString();
  const r = db
    .prepare(
      `UPDATE tickets SET status = ?, gateway_responded_at = ?, updated_at = ? WHERE id = ? AND status = 'pending'`,
    )
    .run(approved ? 'confirmed' : 'declined', now, now, ticketId);
  return r.changes === 1;
}

/** Para F06 (R11): confirmados → estornados, pendentes → cancelados. Chamar dentro da transação do cancelamento. */
export function cancelEventTickets(db, eventId) {
  const now = new Date().toISOString();
  const refunded = db
    .prepare(`UPDATE tickets SET status = 'refunded', updated_at = ? WHERE event_id = ? AND status = 'confirmed'`)
    .run(now, eventId).changes;
  const cancelled = db
    .prepare(`UPDATE tickets SET status = 'cancelled', updated_at = ? WHERE event_id = ? AND status = 'pending'`)
    .run(now, eventId).changes;
  return { refunded, cancelled };
}
