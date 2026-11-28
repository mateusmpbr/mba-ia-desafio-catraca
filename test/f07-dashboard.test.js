import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import {
  startApp, SEED, localDateTime, createEventVia, publishedEvent,
  createManualGateway, ticketStatus, buyDirect, waitFor,
} from './helpers.js';
import { dashboardFor } from '../src/features/dashboard/index.js';
import { getEvent } from '../src/features/events/repo.js';

/** Lê os seis números do painel do HTML da página de gestão. */
function metrics(text) {
  const out = {};
  for (const m of text.matchAll(/<dd data-metric="([a-z]+)">([^<]*)<\/dd>/g)) out[m[1]] = m[2];
  return out;
}

async function panel(org, eventId) {
  const r = await org.get(`/org/events/${eventId}`);
  assert.equal(r.status, 200);
  return metrics(r.text);
}

async function newParticipant(app) {
  const c = app.client();
  const email = `p${Date.now()}${Math.random().toString(36).slice(2, 6)}@example.com`;
  const r = await c.post('/signup', { name: 'Participante F07', email, password: 'segredo1' });
  assert.equal(r.status, 303);
  return c;
}

const setTicket = (app, id, fields) => {
  const sets = Object.keys(fields).map((k) => `${k} = ?`).join(', ');
  app.db.prepare(`UPDATE tickets SET ${sets} WHERE id = ?`).run(...Object.values(fields), id);
};
const ticketsOf = (app, eventId) => app.db.prepare('SELECT id, status, price_cents FROM tickets WHERE event_id = ? ORDER BY rowid').all(eventId);

describe('F07 painel com gateway simulado rápido', () => {
  let app;
  before(async () => {
    app = await startApp();
  });
  after(() => app.close());

  test('evento novo: seis números zerados e vagas = lotação, com rótulos e marcação (C-F07.1, AC-F07.1, CF-11)', async () => {
    const org = app.client();
    await org.login(SEED.orgA);
    const id = await createEventVia(org, { name: 'Painel Novo', capacity: '7' });
    const r = await org.get(`/org/events/${id}`);
    assert.match(r.text, /<section class="card" id="section-dashboard"><h2>Painel<\/h2>/);
    assert.match(r.text, /<dl id="dashboard">/);
    for (const label of ['Confirmados', 'Pendentes', 'Check-ins', 'Vagas disponíveis', 'Receita', 'Estornados']) {
      assert.match(r.text, new RegExp(`<dt>${label}</dt><dd data-metric="`));
    }
    assert.deepEqual(metrics(r.text), {
      confirmed: '0', pending: '0', checkins: '0', available: '7', revenue: 'R$ 0,00', refunded: '0',
    });
  });

  test('passo 9: 2×R$100 (web + API), preço 150 e lotação 3, +1 API → Receita R$ 350,00 (C-F07.2, AC-F07.2, CF-12, XI-01)', async () => {
    const { id, org } = await publishedEvent(app, { name: 'E1 Painel', capacity: '2', price: '100,00' });
    const c1 = await newParticipant(app);
    assert.equal((await c1.post(`/events/${id}/purchase`, { cardNumber: '4000000000000001' })).status, 303);
    assert.ok(buyDirect(app, id, '4000000000000001', 't3@example.com').ok);
    await waitFor(() => ticketsOf(app, id).every((t) => t.status === 'confirmed'));
    const edit = await org.post(`/org/events/${id}`, {
      name: 'E1 Painel', startsAt: localDateTime(30), venue: 'Bar do Teste', capacity: '3', price: '150,00',
    });
    assert.equal(edit.status, 303);
    assert.ok(buyDirect(app, id, '4000000000000001', 't4@example.com').ok);
    await waitFor(() => ticketsOf(app, id).length === 3 && ticketsOf(app, id).every((t) => t.status === 'confirmed'));
    assert.deepEqual(ticketsOf(app, id).map((t) => t.price_cents), [10000, 10000, 15000]);
    assert.deepEqual(await panel(org, id), {
      confirmed: '3', pending: '0', checkins: '0', available: '0', revenue: 'R$ 350,00', refunded: '0',
    });

    // C-F07.3: check-in (forçado no banco, F05 não existe nesta branch) conta e o confirmado continua contado.
    setTicket(app, ticketsOf(app, id)[0].id, { checked_in: 1, checked_in_at: new Date().toISOString() });
    const after = await panel(org, id);
    assert.equal(after.checkins, '1');
    assert.equal(after.confirmed, '3');
    assert.equal(after.revenue, 'R$ 350,00');
  });

  test('evento cancelado: vagas 0, estornados não somam receita (C-F07.5, AC-F07.3, XI-05)', async () => {
    const { id, org } = await publishedEvent(app, { name: 'E3 Painel', capacity: '3', price: '80,00' });
    const t6 = buyDirect(app, id, '4000000000000001', 't6@example.com');
    await waitFor(() => ticketStatus(app, t6.ticket.id) === 'confirmed');
    const t5 = buyDirect(app, id, '4000000000000001', 't5@example.com');
    // Simula o cancelamento de F06 direto no banco: confirmado → estornado, pendente → cancelado.
    app.db.prepare("UPDATE events SET status = 'cancelled' WHERE id = ?").run(id);
    setTicket(app, t6.ticket.id, { status: 'refunded' });
    setTicket(app, t5.ticket.id, { status: 'cancelled' });
    assert.deepEqual(await panel(org, id), {
      confirmed: '0', pending: '0', checkins: '0', available: '0', revenue: 'R$ 0,00', refunded: '1',
    });
  });

  test('rajada de 30 compras pela API em lotação 5: Confirmados 5 e Vagas 0 (C-F07.6, XI-01)', async () => {
    const { id, org } = await publishedEvent(app, { name: 'E4 Painel', capacity: '5', price: '10,00' });
    const results = await Promise.all(
      Array.from({ length: 30 }, (_, i) => Promise.resolve().then(() => buyDirect(app, id, '4000000000000001', `e4-${i}@example.com`))),
    );
    assert.equal(results.filter((r) => r.ok).length, 5);
    const start = Date.now();
    await waitFor(async () => (await panel(org, id)).confirmed === '5', { timeout: 10_000 });
    assert.ok(Date.now() - start < 10_000);
    const m = await panel(org, id);
    assert.equal(m.available, '0');
    assert.equal(m.pending, '0');
    assert.equal(m.revenue, 'R$ 50,00');
  });

  test('evento alheio: 404 sem números nem nome (C-F07.7, CF-11, R13)', async () => {
    const { id } = await publishedEvent(app, { name: 'Segredo do A' });
    const b = app.client();
    await b.login(SEED.orgB);
    const r = await b.get(`/org/events/${id}`);
    assert.equal(r.status, 404);
    assert.doesNotMatch(r.text, /data-metric/);
    assert.doesNotMatch(r.text, /Segredo do A/);
    // participante também não vê
    const p = app.client();
    await p.login(SEED.participant);
    const rp = await p.get(`/org/events/${id}`);
    assert.notEqual(rp.status, 200);
    assert.doesNotMatch(rp.text, /data-metric/);
  });
});

describe('F07 painel com gateway controlado', () => {
  let app, gateway;
  before(async () => {
    gateway = createManualGateway();
    app = await startApp({ extras: { gateway } });
  });
  after(() => app.close());

  test('pendente conta e ocupa; recusado não conta nem muda receita (C-F07.4, AC-F07.3, CF-12)', async () => {
    const { id, org } = await publishedEvent(app, { name: 'Painel Pendente', capacity: '4', price: '100,00' });
    const ok = buyDirect(app, id, '4000000000000001', 'ok@example.com');
    await waitFor(() => gateway.pendingIds().includes(ok.ticket.id));
    gateway.resolve(ok.ticket.id, true);
    await waitFor(() => ticketStatus(app, ok.ticket.id) === 'confirmed');
    const before = await panel(org, id);
    assert.deepEqual(before, { confirmed: '1', pending: '0', checkins: '0', available: '3', revenue: 'R$ 100,00', refunded: '0' });

    const bad = buyDirect(app, id, '4000000000000004', 'bad@example.com');
    const pendingNow = await panel(org, id);
    assert.equal(pendingNow.pending, '1');
    assert.equal(pendingNow.available, '2');
    assert.equal(pendingNow.revenue, 'R$ 100,00');

    await waitFor(() => gateway.pendingIds().includes(bad.ticket.id));
    gateway.resolve(bad.ticket.id, false);
    await waitFor(() => ticketStatus(app, bad.ticket.id) === 'declined');
    assert.deepEqual(await panel(org, id), before);
  });

  test('dashboardFor conta por status e ignora outros eventos e check-in de não confirmado', async () => {
    const { id, org } = await publishedEvent(app, { name: 'Agregado', capacity: '10', price: '20,00' });
    const other = await publishedEvent(app, { name: 'Outro', capacity: '10', price: '999,00' }, org);
    const ids = Array.from({ length: 6 }, (_, i) => buyDirect(app, id, '4000000000000001', `ag${i}@example.com`).ticket.id);
    buyDirect(app, other.id, '4000000000000001', 'outro@example.com');
    setTicket(app, ids[0], { status: 'confirmed', price_cents: 2000 });
    setTicket(app, ids[1], { status: 'confirmed', price_cents: 3000, checked_in: 1 });
    setTicket(app, ids[2], { status: 'declined' });
    setTicket(app, ids[3], { status: 'refunded', price_cents: 5000 });
    setTicket(app, ids[4], { status: 'cancelled', checked_in: 1 });
    // ids[5] fica pendente
    const d = dashboardFor(app.deps, getEvent(app.db, id));
    assert.deepEqual(d, { confirmed: 2, pending: 1, checkins: 1, available: 7, revenueCents: 5000, refunded: 1 });
  });
});
