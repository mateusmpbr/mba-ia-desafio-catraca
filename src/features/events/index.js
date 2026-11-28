// F02 — Eventos do organizador: área /org, criação, edição, publicação e página de gestão (R01–R04, R13).
import { requireRole } from '../../auth/sessions.js';
import { html } from '../../views/html.js';
import * as repo from './repo.js';
import { createEvent, updateEvent, publishEvent, DomainError } from './service.js';
import { eventListPage, managementPage, newEventPage, notFoundPage, showcasePage } from './views.js';

export { repo };

/**
 * Middleware para rotas /org/events/:id/* (P-F02.2): carrega req.event só se for do organizador logado.
 * Evento inexistente e evento alheio recebem a mesma resposta 404, sem nenhum dado (R13).
 * Use sempre depois de requireRole('organizer').
 */
export function loadOwnedEventOr404(deps) {
  return (req, res, next) => {
    const event = repo.getOwnedEvent(deps.db, req.params.id, req.user.id);
    if (!event) return res.html(404, notFoundPage(req.user));
    req.event = event;
    return next();
  };
}

/** Renderiza a página de gestão com as seções de todas as features (P-F02.2). */
export function renderManagementPage(req, res, deps, { status = 200, flash = {}, error, values, notice } = {}) {
  const event = repo.getEvent(deps.db, req.event?.id ?? req.params.id);
  const ctx = { db: deps.db, deps, event, user: req.user, flash, query: req.query };
  const sectionsHtml = deps.managementSections
    .map((s) => html`<section class="card" id="section-${s.id}">${s.render(ctx)}</section>`.toString())
    .join('\n');
  return res.html(
    status,
    managementPage({ user: req.user, event, sectionsHtml, notice: notice ?? req.query.msg, error, values }),
  );
}

/** Renderiza a vitrine (P-F02.5). `error` aparece no topo (ex.: "Ingressos esgotados" após tentativa). */
export function renderShowcase(req, res, deps, { status = 200, error } = {}) {
  const events = repo.listPublishedEvents(deps.db);
  return res.html(status, showcasePage({ user: req.user, events, renderItem: deps.showcase.renderItem, error }));
}

export default {
  name: 'events',
  setup(deps) {
    // Gancho da vitrine (P-F02.5): F03 fornece o widget de compra por evento.
    deps.showcase ??= { renderItem: () => '' };
    // Gancho de lotação (P-F02.4): F03 substitui por occupiedSeats real.
    deps.seats ??= { occupiedSeats: () => 0, seatSummary: (db, e) => ({ capacity: e.capacity, occupied: 0, available: e.status === 'cancelled' ? 0 : e.capacity }) };
  },
  register(router, deps) {
    const { db } = deps;
    const organizer = requireRole('organizer');
    const owned = loadOwnedEventOr404(deps);

    router.get('/', (req, res) => renderShowcase(req, res, deps));

    router.get('/org', organizer, (req, res) => res.html(200, eventListPage(req.user, repo.listOrganizerEvents(db, req.user.id))));

    router.get('/org/events/new', organizer, (req, res) => res.html(200, newEventPage(req.user)));

    router.post('/org/events', organizer, (req, res) => {
      try {
        const event = createEvent(db, req.user.id, req.body);
        return res.redirect(`/org/events/${event.id}?msg=created`);
      } catch (err) {
        if (!(err instanceof DomainError)) throw err;
        return res.html(err.status, newEventPage(req.user, { error: err.message, values: req.body }));
      }
    });

    router.get('/org/events/:id', organizer, owned, (req, res) => renderManagementPage(req, res, deps));

    router.post('/org/events/:id', organizer, owned, (req, res) => {
      try {
        updateEvent(deps, req.event.id, req.body);
        return res.redirect(`/org/events/${req.event.id}?msg=updated`);
      } catch (err) {
        if (!(err instanceof DomainError)) throw err;
        return renderManagementPage(req, res, deps, { status: err.status, error: err.message, values: req.body, notice: null });
      }
    });

    router.post('/org/events/:id/publish', organizer, owned, (req, res) => {
      try {
        publishEvent(db, req.event.id);
        return res.redirect(`/org/events/${req.event.id}?msg=published`);
      } catch (err) {
        if (!(err instanceof DomainError)) throw err;
        return renderManagementPage(req, res, deps, { status: err.status, error: err.message, notice: null });
      }
    });
  },
};
