import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import {
  startApp, SEED, createEventVia, publishedEvent, createManualGateway, ticketStatus, buyDirect, waitFor,
} from './helpers.js';
import { seatSummary } from '../src/features/tickets/seats.js';
import { getEvent } from '../src/features/events/repo.js';
import { cancelEvent, NOT_CANCELLABLE_MESSAGE } from '../src/features/cancellation/index.js';

const MSG = 'Só eventos publicados podem ser cancelados.';
const snapshot = (app, id) => app.db.prepare('SELECT * FROM events WHERE id = ?').get(id);
const ticketsOf = (app, id) => app.db.prepare('SELECT id, status, updated_at FROM tickets WHERE event_id = ? ORDER BY id').all(id);

async function loggedIn(app, who) {
  const c = app.client();
  await c.login(who);
  return c;
}

describe('F06 — cancelamento com gateway controlado', () => {
  let app;
  let gateway;
  before(async () => {
    gateway = createManualGateway();
    app = await startApp({ extras: { gateway } });
  });
  after(() => app.close());

  test('seção de cancelamento na gestão de evento publicado (C-F06.1)', async () => {
    const { id, org } = await publishedEvent(app, { name: 'Show Seção' });
    const page = await org.get(`/org/events/${id}`);
    assert.equal(page.status, 200);
    assert.match(page.text, /id="section-cancel"/);
    assert.match(page.text, new RegExp(`action="/org/events/${id}/cancel"`));
    assert.match(page.text, /<button[^>]*>Cancelar evento<\/button>/);
    assert.match(page.text, /irreversível/);
  });

  test('cancelar publicado: confirmados → refunded, pendentes → cancelled; resposta tardia não muda (C-F06.2–4, AC-F06.1–3, CF-10)', async () => {
    const { id, org } = await publishedEvent(app, { name: 'Show Cancela', capacity: '5' });
    // T5: fica pendente (resposta tardia controlada); T6: confirma; T7: recusado (não deve mudar)
    const t5 = buyDirect(app, id, '4000000000000003', 't5@example.com').ticket;
    const t6 = buyDirect(app, id, '4000000000000001', 't6@example.com').ticket;
    const t7 = buyDirect(app, id, '4000000000000002', 't7@example.com').ticket;
    gateway.resolve(t6.id, true);
    gateway.resolve(t7.id, false);
    await waitFor(() => ticketStatus(app, t6.id) === 'confirmed' && ticketStatus(app, t7.id) === 'declined');
    assert.equal(ticketStatus(app, t5.id), 'pending');

    const t0 = Date.now();
    const r = await org.post(`/org/events/${id}/cancel`, {});
    assert.equal(r.status, 303);
    assert.equal(r.location, `/org/events/${id}?msg=cancelled`);
    // propagação síncrona: já no retorno da requisição (bem dentro de 10 s)
    assert.equal(ticketStatus(app, t6.id), 'refunded');
    assert.equal(ticketStatus(app, t5.id), 'cancelled');
    assert.equal(ticketStatus(app, t7.id), 'declined');
    assert.ok(Date.now() - t0 < 10_000);
    const ev = getEvent(app.db, id);
    assert.equal(ev.status, 'cancelled');
    assert.ok(ev.cancelledAt);

    const page = await org.get(r.location);
    assert.match(page.text, /<p id="cancelled-notice">Evento cancelado<\/p>/);
    assert.match(page.text, /id="event-status">Cancelado/);
    assert.doesNotMatch(page.text, /<button[^>]*>Cancelar evento<\/button>/);

    // resposta tardia do gateway (aprovação de T5) chega depois do cancelamento
    gateway.resolve(t5.id, true);
    await app.deps.payments.drain();
    assert.equal(ticketStatus(app, t5.id), 'cancelled');
    // e uma recusa tardia também não muda nada
    assert.equal(app.deps.tickets.applyGatewayResult(app.db, t6.id, false), false);
    assert.equal(ticketStatus(app, t6.id), 'refunded');
    // consulta de ingresso (serviço que a API de parceiros usa)
    assert.equal(app.deps.tickets.getTicket(app.db, t6.id).status, 'refunded');
    assert.equal(app.deps.tickets.getTicket(app.db, t5.id).status, 'cancelled');
  });

  test('evento cancelado some da vitrine, não vende e tem vagas 0 (C-F06.5, C-F06.7, C-F06.10, AC-F06.4, CF-09, XI-03)', async () => {
    const { id, org } = await publishedEvent(app, { name: 'Show Some Vitrine', capacity: '3' });
    const t = buyDirect(app, id).ticket;
    gateway.resolve(t.id, true);
    await waitFor(() => ticketStatus(app, t.id) === 'confirmed');
    assert.match((await app.client().get('/')).text, /Show Some Vitrine/);

    assert.equal((await org.post(`/org/events/${id}/cancel`, {})).status, 303);
    assert.doesNotMatch((await app.client().get('/')).text, /Show Some Vitrine/);
    const ev = getEvent(app.db, id);
    assert.equal(seatSummary(app.db, ev).available, 0);
    assert.equal(app.deps.seats.seatSummary(app.db, ev).available, 0);
    // compra pelo canal de parceiros e pela vitrine
    const callsBefore = gateway.calls.length;
    assert.deepEqual(buyDirect(app, id), { ok: false, error: 'event_not_available' });
    const p = await loggedIn(app, SEED.participant);
    const web = await p.post(`/events/${id}/purchase`, { cardNumber: '4000000000000001' });
    assert.equal(web.status, 404);
    assert.equal(gateway.calls.length, callsBefore);
    assert.equal(ticketsOf(app, id).length, 1);
  });

  test('cancelado não edita nem republica (C-F06.6, CF-09)', async () => {
    const { id, org } = await publishedEvent(app, { name: 'Show Trava' });
    await org.post(`/org/events/${id}/cancel`, {});
    const before = snapshot(app, id);
    const page = await org.get(`/org/events/${id}`);
    assert.doesNotMatch(page.text, new RegExp(`<form method="post" action="/org/events/${id}">`));
    assert.doesNotMatch(page.text, /Salvar alterações/);
    assert.doesNotMatch(page.text, /\/publish/);
    const edit = await org.post(`/org/events/${id}`, { name: 'Novo nome', startsAt: '2099-01-01T20:00', venue: 'X', capacity: '9', price: '10,00' });
    assert.equal(edit.status, 409);
    const pub = await org.post(`/org/events/${id}/publish`, {});
    assert.equal(pub.status, 409);
    assert.deepEqual(snapshot(app, id), before);
  });

  test('irreversível e só publicado: cancelar de novo e cancelar rascunho → 409 (C-F06.8, AC-F06.1)', async () => {
    const { id, org } = await publishedEvent(app, { name: 'Show Duas Vezes' });
    assert.equal((await org.post(`/org/events/${id}/cancel`, {})).status, 303);
    const cancelledAt = getEvent(app.db, id).cancelledAt;
    const again = await org.post(`/org/events/${id}/cancel`, {});
    assert.equal(again.status, 409);
    assert.match(again.text, new RegExp(MSG));
    assert.equal(getEvent(app.db, id).cancelledAt, cancelledAt);

    const draft = await createEventVia(org, { name: 'Rascunho Não Cancela' });
    const dpage = await org.get(`/org/events/${draft}`);
    assert.match(dpage.text, new RegExp(MSG));
    assert.doesNotMatch(dpage.text, /<button[^>]*>Cancelar evento<\/button>/);
    const before = snapshot(app, draft);
    const r = await org.post(`/org/events/${draft}/cancel`, {});
    assert.equal(r.status, 409);
    assert.match(r.text, /id="form-error">Só eventos publicados podem ser cancelados\./);
    assert.deepEqual(snapshot(app, draft), before);
    assert.equal(NOT_CANCELLABLE_MESSAGE, MSG);
  });

  test('acesso: outro organizador → 404 sem dados; participante → 403; visitante → login (C-F06.9, R13)', async () => {
    const { id } = await publishedEvent(app, { name: 'Show Segredo de A' });
    const t = buyDirect(app, id, '4000000000000001', 'segredo@example.com').ticket;
    gateway.resolve(t.id, true);
    await waitFor(() => ticketStatus(app, t.id) === 'confirmed');
    const before = snapshot(app, id);

    const b = await loggedIn(app, SEED.orgB);
    const rb = await b.post(`/org/events/${id}/cancel`, {});
    assert.equal(rb.status, 404);
    assert.doesNotMatch(rb.text, /Show Segredo de A/);
    assert.doesNotMatch(rb.text, /segredo@example\.com/);
    // mesma resposta de evento inexistente
    const missing = await b.post('/org/events/evt_inexistente/cancel', {});
    assert.equal(missing.status, 404);
    assert.equal(missing.text, rb.text);

    const p = await loggedIn(app, SEED.participant);
    assert.equal((await p.post(`/org/events/${id}/cancel`, {})).status, 403);
    const v = await app.client().post(`/org/events/${id}/cancel`, {});
    assert.equal(v.status, 303);
    assert.match(v.location, /^\/login/);

    assert.deepEqual(snapshot(app, id), before);
    assert.equal(ticketStatus(app, t.id), 'confirmed');
  });

  test('cancelEvent é atômico: falha na propagação desfaz o cancelamento do evento', async () => {
    const { id } = await publishedEvent(app, { name: 'Show Atômico' });
    const t = buyDirect(app, id).ticket;
    const broken = { ...app.deps, tickets: { cancelEventTickets: () => { throw new Error('falha simulada'); } } };
    assert.throws(() => cancelEvent(broken, id), /falha simulada/);
    assert.equal(getEvent(app.db, id).status, 'published');
    assert.equal(ticketStatus(app, t.id), 'pending');
    assert.deepEqual(cancelEvent(app.deps, id), { ok: true, refunded: 0, cancelled: 1 });
    assert.deepEqual(cancelEvent(app.deps, id), { ok: false, error: 'not_cancellable' });
    gateway.resolve(t.id, true);
    await app.deps.payments.drain();
    assert.equal(ticketStatus(app, t.id), 'cancelled');
  });
});

describe('F06 — cancelamento com gateway simulado (atrasos escalados)', () => {
  let app;
  before(async () => {
    // × 0.01: 0003 responde em 300–400 ms, 0001 em ≤ 50 ms — folga para cancelar entre as duas respostas.
    app = await startApp({ env: { GATEWAY_DELAY_SCALE: '0.01' } });
  });
  after(() => app.close());

  test('cartão 0003 pendente no cancelamento continua cancelled após a resposta tardia (CF-10)', async () => {
    const { id, org } = await publishedEvent(app, { name: 'Show Simulado', capacity: '5' });
    const t5 = buyDirect(app, id, '4000000000000003', 't5@example.com').ticket;
    const t6 = buyDirect(app, id, '4000000000000001', 't6@example.com').ticket;
    await waitFor(() => ticketStatus(app, t6.id) === 'confirmed');
    assert.equal(ticketStatus(app, t5.id), 'pending');
    assert.equal((await org.post(`/org/events/${id}/cancel`, {})).status, 303);
    assert.equal(ticketStatus(app, t6.id), 'refunded');
    assert.equal(ticketStatus(app, t5.id), 'cancelled');
    await app.deps.payments.drain();
    const row = app.db.prepare('SELECT status, gateway_responded_at FROM tickets WHERE id = ?').get(t5.id);
    assert.equal(row.status, 'cancelled');
    assert.equal(row.gateway_responded_at, null);
  });
});
