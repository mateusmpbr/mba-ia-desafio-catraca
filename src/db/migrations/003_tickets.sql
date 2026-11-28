CREATE TABLE tickets (
  id TEXT PRIMARY KEY,
  event_id TEXT NOT NULL REFERENCES events(id),
  user_id TEXT REFERENCES users(id),
  buyer_email TEXT NOT NULL,
  channel TEXT NOT NULL CHECK (channel IN ('web', 'partner')),
  code TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL CHECK (status IN ('pending', 'confirmed', 'declined', 'cancelled', 'refunded')),
  price_cents INTEGER NOT NULL CHECK (price_cents > 0),
  card_last4 TEXT NOT NULL,
  checked_in INTEGER NOT NULL DEFAULT 0 CHECK (checked_in IN (0, 1)),
  checked_in_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  gateway_responded_at TEXT
);
CREATE INDEX tickets_event_status ON tickets(event_id, status);
CREATE INDEX tickets_user ON tickets(user_id);

-- Defesa em profundidade para R07: o banco recusa qualquer ingresso ocupante além da lotação.
CREATE TRIGGER tickets_capacity_guard_insert
BEFORE INSERT ON tickets
WHEN NEW.status IN ('pending', 'confirmed')
BEGIN
  SELECT RAISE(ABORT, 'sold_out')
  WHERE (SELECT COUNT(*) FROM tickets WHERE event_id = NEW.event_id AND status IN ('pending', 'confirmed'))
        >= (SELECT capacity FROM events WHERE id = NEW.event_id);
END;

CREATE TRIGGER tickets_capacity_guard_update
BEFORE UPDATE OF status ON tickets
WHEN NEW.status IN ('pending', 'confirmed') AND OLD.status NOT IN ('pending', 'confirmed')
BEGIN
  SELECT RAISE(ABORT, 'sold_out')
  WHERE (SELECT COUNT(*) FROM tickets WHERE event_id = NEW.event_id AND status IN ('pending', 'confirmed'))
        >= (SELECT capacity FROM events WHERE id = NEW.event_id);
END;

-- R03: a lotação nunca fica menor que as vagas ocupadas.
CREATE TRIGGER events_capacity_not_below_occupied
BEFORE UPDATE OF capacity ON events
WHEN NEW.capacity < OLD.capacity
BEGIN
  SELECT RAISE(ABORT, 'capacity_below_occupied')
  WHERE (SELECT COUNT(*) FROM tickets WHERE event_id = NEW.id AND status IN ('pending', 'confirmed')) > NEW.capacity;
END;
