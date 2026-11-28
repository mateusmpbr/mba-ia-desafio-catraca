// F02 — acesso a dados de eventos (P-F02.1).

const COLUMNS =
  'id, organizer_id, name, venue, starts_at, capacity, price_cents, status, created_at, updated_at, published_at, cancelled_at';

export function mapEvent(row) {
  if (!row) return null;
  return {
    id: row.id,
    organizerId: row.organizer_id,
    name: row.name,
    venue: row.venue,
    startsAt: row.starts_at,
    capacity: row.capacity,
    priceCents: row.price_cents,
    status: row.status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    publishedAt: row.published_at,
    cancelledAt: row.cancelled_at,
  };
}

export function getEvent(db, id) {
  return mapEvent(db.prepare(`SELECT ${COLUMNS} FROM events WHERE id = ?`).get(id));
}

export function getOwnedEvent(db, id, organizerId) {
  return mapEvent(db.prepare(`SELECT ${COLUMNS} FROM events WHERE id = ? AND organizer_id = ?`).get(id, organizerId));
}

/** Eventos à venda (R02): publicados e não cancelados. */
export function listPublishedEvents(db) {
  return db
    .prepare(`SELECT ${COLUMNS} FROM events WHERE status = 'published' ORDER BY starts_at, created_at`)
    .all()
    .map(mapEvent);
}

export function listOrganizerEvents(db, organizerId) {
  return db
    .prepare(`SELECT ${COLUMNS} FROM events WHERE organizer_id = ? ORDER BY starts_at, created_at`)
    .all(organizerId)
    .map(mapEvent);
}

export function insertEvent(db, e) {
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO events (id, organizer_id, name, venue, starts_at, capacity, price_cents, status, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'draft', ?, ?)`,
  ).run(e.id, e.organizerId, e.name, e.venue, e.startsAt, e.capacity, e.priceCents, now, now);
  return getEvent(db, e.id);
}

export function updateEventFields(db, id, e) {
  db.prepare(
    `UPDATE events SET name = ?, venue = ?, starts_at = ?, capacity = ?, price_cents = ?, updated_at = ? WHERE id = ?`,
  ).run(e.name, e.venue, e.startsAt, e.capacity, e.priceCents, new Date().toISOString(), id);
  return getEvent(db, id);
}

export function markPublished(db, id) {
  const now = new Date().toISOString();
  db.prepare(`UPDATE events SET status = 'published', published_at = ?, updated_at = ? WHERE id = ? AND status = 'draft'`).run(
    now,
    now,
    id,
  );
  return getEvent(db, id);
}
