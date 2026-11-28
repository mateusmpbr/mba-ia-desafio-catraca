// F03 — vagas (R05). Ocupadas = pendentes + confirmados; disponíveis = lotação − ocupadas; cancelado = 0.

export function occupiedSeats(db, eventId) {
  return db.prepare("SELECT COUNT(*) AS n FROM tickets WHERE event_id = ? AND status IN ('pending', 'confirmed')").get(eventId).n;
}

export function seatSummary(db, event) {
  const occupied = occupiedSeats(db, event.id);
  const available = event.status === 'cancelled' ? 0 : Math.max(0, event.capacity - occupied);
  return { capacity: event.capacity, occupied, available };
}
