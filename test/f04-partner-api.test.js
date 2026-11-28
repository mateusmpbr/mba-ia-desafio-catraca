import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import {
  startApp, SEED, PARTNER_KEY, createEventVia, publishedEvent, createManualGateway, ticketStatus, waitFor,
} from './helpers.js';
import { isValidApiKey } from '../src/features/partner-api/index.js';

// Helpers locais da API de parceiros (sem tocar em test/helpers.js).
async function api(app, method, path, { key = PARTNER_KEY, body, raw, contentType = 'application/json' } = {}) {
  const headers = {};
  if (key !== null) headers['x-api-key'] = key;
  let payload;
  if (raw !== undefined) payload = raw;
  else if (body !== undefined) payload = JSON.stringify(body);
  if (payload !== undefined && contentType) headers['content-type'] = contentType;
  const res = await fetch(app.base + path, { method, headers, body: payload });
  const text = await res.text();
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    json = undefined;
  }
  return { status: res.status, json, text, type: res.headers.get('content-type') };
}

const buy = (app, eventId, cardNumber = '4000000000000001', buyerEmail = 'parceiro@example.com', opts = {}) =>
  api(app, 'POST', `/api/partner/events/${eventId}/purchases`, { body: { buyerEmail, cardNumber }, ...opts });

const listEvents = async (app) => {
  const r = await api(app, 'GET', '/api/partner/events');
  assert.equal(r.status, 200);
  return r.json;
};
const findListed = async (app, id) => (await listEvents(app)).find((e) => e.id === id);

const UNAUTHORIZED = { error: 'unauthorized' };

describe('F04 — autenticação por X-Api-Key (AC-F04.1)', () => {
  let app;
  before(async () => {
    app = await startApp();
  });
  after(() => app.close());

  const routes = [
    ['GET', '/api/partner/events'],
    ['POST', '/api/partner/events/x/purchases'],
    ['GET', '/api/partner/tickets/x'],
    ['GET', '/api/partner/nao-existe'],
    ['POST', '/api/partner/tickets/x'],
    ['GET', '/api/partner'],
  ];

  test('sem chave → 401 unauthorized em todas as rotas, inclusive inexistentes (C-F04.1)', async () => {
    for (const [method, path] of routes) {
      const r = await api(app, method, path, { key: null, body: method === 'POST' ? { buyerEmail: 'a@b.co', cardNumber: '4000000000000001' } : undefined });
      assert.equal(r.status, 401, `${method} ${path}`);
      assert.deepEqual(r.json, UNAUTHORIZED);
      assert.match(r.type, /^application\/json; charset=utf-8/);
    }
  });

  test('chave errada (incl. vazia, prefixo e maiúsculas) → 401 unauthorized (C-F04.2)', async () => {
    for (const key of ['errada', '', PARTNER_KEY.slice(0, -1), PARTNER_KEY.toUpperCase(), `${PARTNER_KEY}x`]) {
      for (const [method, path] of routes) {
        const r = await api(app, method, path, { key, body: method === 'POST' ? { buyerEmail: 'a@b.co', cardNumber: '4000000000000001' } : undefined });
        assert.equal(r.status, 401, `${key} ${method} ${path}`);
        assert.deepEqual(r.json, UNAUTHORIZED);
      }
    }
  });

  test('401 vem antes de 422: corpo inválido sem chave ainda é 401', async () => {
    const r = await api(app, 'POST', '/api/partner/events/x/purchases', { key: null, raw: '{malformado' });
    assert.equal(r.status, 401);
    assert.deepEqual(r.json, UNAUTHORIZED);
  });

  test('com chave válida, rota inexistente sob /api/partner → 404 not_found genérico', async () => {
    const r = await api(app, 'GET', '/api/partner/nao-existe');
    assert.equal(r.status, 404);
    assert.deepEqual(r.json, { error: 'not_found' });
  });

  test('isValidApiKey compara com segurança', () => {
    assert.equal(isValidApiKey('abc', 'abc'), true);
    assert.equal(isValidApiKey('abd', 'abc'), false);
    assert.equal(isValidApiKey('ab', 'abc'), false);
    assert.equal(isValidApiKey(undefined, 'abc'), false);
    assert.equal(isValidApiKey('', ''), false);
  });
});

describe('F04 — listagem, compra e consulta (gateway simulado rápido)', () => {
  let app;
  before(async () => {
    app = await startApp();
  });
  after(() => app.close());

  test('listagem: só publicados, campos exatos e tipos (C-F04.3, C-F04.4, CF-05)', async () => {
    const { id, org } = await publishedEvent(app, { name: 'API Publicado', capacity: '2', price: '100,00' });
    const draft = await createEventVia(org, { name: 'API Rascunho' });
    const list = await listEvents(app);
    assert.ok(Array.isArray(list));
    assert.equal(list.find((e) => e.id === draft), undefined);
    assert.ok(!list.some((e) => e.name === 'API Rascunho'));
    const item = list.find((e) => e.id === id);
    assert.ok(item, 'evento publicado deve aparecer');
    assert.deepEqual(Object.keys(item).sort(), ['availableSeats', 'id', 'name', 'priceCents', 'startsAt']);
    assert.equal(typeof item.id, 'string');
    assert.equal(item.name, 'API Publicado');
    assert.match(item.startsAt, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}-03:00$/);
    assert.ok(!Number.isNaN(new Date(item.startsAt).getTime()));
    assert.equal(item.priceCents, 10000);
    assert.equal(item.availableSeats, 2);
    // ordenado por startsAt
    const times = list.map((e) => new Date(e.startsAt).getTime());
    assert.deepEqual(times, [...times].sort((a, b) => a - b));
  });

  test('compra 202 {ticketId, code, status:"pending"} e reduz availableSeats (C-F04.5)', async () => {
    const { id } = await publishedEvent(app, { name: 'API Compra', capacity: '2' });
    const r = await buy(app, id, '4000000000000003', 't2@example.com');
    assert.equal(r.status, 202);
    assert.deepEqual(Object.keys(r.json).sort(), ['code', 'status', 'ticketId']);
    assert.equal(r.json.status, 'pending');
    assert.match(r.json.code, /^[A-Z0-9]{8}$/);
    assert.match(r.json.ticketId, /^tkt_/);
    assert.equal((await findListed(app, id)).availableSeats, 1);
    const row = app.db.prepare('SELECT channel, user_id, buyer_email FROM tickets WHERE id = ?').get(r.json.ticketId);
    assert.deepEqual({ ...row }, { channel: 'partner', user_id: null, buyer_email: 't2@example.com' });
  });

  test('422 invalid_request para corpos inválidos, sem criar ingresso (C-F04.6)', async () => {
    const { id } = await publishedEvent(app, { name: 'API Invalido' });
    const path = `/api/partner/events/${id}/purchases`;
    const cases = [
      { body: { buyerEmail: 'a@example.com', cardNumber: '123' } },
      { body: { cardNumber: '4000000000000001' } },
      { body: { buyerEmail: 'a@example.com' } },
      { body: { buyerEmail: 'x', cardNumber: '4000000000000001' } },
      { body: { buyerEmail: 'a@example.com', cardNumber: 4000000000000001 } },
      { body: { buyerEmail: 'a@example.com', cardNumber: '40000000000000011' } },
      { body: { buyerEmail: 'a@example.com', cardNumber: '400000000000000a' } },
      { body: { buyerEmail: ['a@example.com'], cardNumber: '4000000000000001' } },
      { body: [] },
      { raw: '{"buyerEmail": "a@example.com", "cardNumber":' },
      { raw: 'null' },
      { raw: '' },
      { raw: 'buyerEmail=a@example.com&cardNumber=4000000000000001', contentType: 'text/plain' },
    ];
    for (const c of cases) {
      const r = await api(app, 'POST', path, c);
      assert.equal(r.status, 422, JSON.stringify(c));
      assert.deepEqual(r.json, { error: 'invalid_request' });
    }
    assert.equal(app.db.prepare('SELECT COUNT(*) n FROM tickets WHERE event_id = ?').get(id).n, 0);
  });

  test('ordem: 422 antes de 404 para evento inexistente (C-F04.7)', async () => {
    const r = await buy(app, 'evt_naoexiste', '123');
    assert.equal(r.status, 422);
    assert.deepEqual(r.json, { error: 'invalid_request' });
    const r2 = await api(app, 'POST', '/api/partner/events/evt_naoexiste/purchases', { raw: '{oops' });
    assert.equal(r2.status, 422);
  });

  test('404 event_not_available para inexistente e rascunho (C-F04.8)', async () => {
    const { org } = await publishedEvent(app, { name: 'API Base 404' });
    const draft = await createEventVia(org, { name: 'API Rascunho 404' });
    for (const eventId of ['evt_naoexiste', draft]) {
      const r = await buy(app, eventId);
      assert.equal(r.status, 404, eventId);
      assert.deepEqual(r.json, { error: 'event_not_available' });
    }
  });

  test('404 event_not_available para evento cancelado (status direto no banco; fluxo real em F06/XI-03)', async () => {
    const { id } = await publishedEvent(app, { name: 'API Cancelado' });
    app.db.prepare("UPDATE events SET status = 'cancelled', cancelled_at = ? WHERE id = ?").run(new Date().toISOString(), id);
    const r = await buy(app, id);
    assert.equal(r.status, 404);
    assert.deepEqual(r.json, { error: 'event_not_available' });
    assert.equal(await findListed(app, id), undefined);
  });

  test('409 sold_out sem vaga; ordem 404 antes de 409 não se aplica a publicado (C-F04.9)', async () => {
    const { id } = await publishedEvent(app, { name: 'API Lotado', capacity: '1' });
    assert.equal((await buy(app, id, '4000000000000001')).status, 202);
    const r = await buy(app, id);
    assert.equal(r.status, 409);
    assert.deepEqual(r.json, { error: 'sold_out' });
    // corpo inválido em evento lotado continua 422
    assert.equal((await buy(app, id, '1')).status, 422);
    assert.equal((await findListed(app, id)).availableSeats, 0);
  });

  test('consulta de ingresso da API e da vitrine (C-F04.10, AC-F04.4)', async () => {
    const { id } = await publishedEvent(app, { name: 'API Consulta', capacity: '3' });
    const p = await buy(app, id, '4000000000000001', 'consulta@example.com');
    assert.equal(p.status, 202);
    const r = await api(app, 'GET', `/api/partner/tickets/${p.json.ticketId}`);
    assert.equal(r.status, 200);
    assert.deepEqual(Object.keys(r.json).sort(), ['checkedIn', 'code', 'eventId', 'status', 'ticketId']);
    assert.equal(r.json.ticketId, p.json.ticketId);
    assert.equal(r.json.code, p.json.code);
    assert.equal(r.json.eventId, id);
    assert.equal(r.json.checkedIn, false);
    assert.ok(['pending', 'confirmed'].includes(r.json.status));
    await waitFor(() => ticketStatus(app, p.json.ticketId) === 'confirmed');
    assert.equal((await api(app, 'GET', `/api/partner/tickets/${p.json.ticketId}`)).json.status, 'confirmed');

    // ingresso comprado pela vitrine
    const web = app.client();
    await web.login(SEED.participant);
    const w = await web.post(`/events/${id}/purchase`, { cardNumber: '4000000000000001' });
    assert.equal(w.status, 303);
    const webTicket = app.db
      .prepare("SELECT id, code FROM tickets WHERE event_id = ? AND channel = 'web' ORDER BY rowid DESC LIMIT 1")
      .get(id);
    const rw = await api(app, 'GET', `/api/partner/tickets/${webTicket.id}`);
    assert.equal(rw.status, 200);
    assert.equal(rw.json.ticketId, webTicket.id);
    assert.equal(rw.json.code, webTicket.code);
    assert.equal(rw.json.eventId, id);
    assert.equal(rw.json.checkedIn, false);
    assert.equal(typeof rw.json.status, 'string');
  });

  test('checkedIn reflete o banco como booleano', async () => {
    const { id } = await publishedEvent(app, { name: 'API CheckedIn' });
    const p = await buy(app, id);
    await waitFor(() => ticketStatus(app, p.json.ticketId) === 'confirmed');
    app.db.prepare('UPDATE tickets SET checked_in = 1, checked_in_at = ? WHERE id = ?').run(new Date().toISOString(), p.json.ticketId);
    const r = await api(app, 'GET', `/api/partner/tickets/${p.json.ticketId}`);
    assert.equal(r.json.checkedIn, true);
  });

  test('ticket_not_found (C-F04.11)', async () => {
    const r = await api(app, 'GET', '/api/partner/tickets/tkt_inexistente');
    assert.equal(r.status, 404);
    assert.deepEqual(r.json, { error: 'ticket_not_found' });
  });

  test('rajada de 30 compras HTTP simultâneas em lotação 5 → 5×202 e 25×409, duas rodadas (C-F04.12, AC-F04.5)', async () => {
    for (let round = 0; round < 2; round++) {
      const { id } = await publishedEvent(app, { name: `API Rajada ${round}`, capacity: '5', price: '10' });
      const responses = await Promise.all(
        Array.from({ length: 30 }, (_, i) => buy(app, id, '4000000000000001', `rajada${round}-${i}@example.com`)),
      );
      const counts = responses.reduce((acc, r) => ({ ...acc, [r.status]: (acc[r.status] ?? 0) + 1 }), {});
      assert.deepEqual(counts, { 202: 5, 409: 25 }, `rodada ${round}`);
      for (const r of responses.filter((x) => x.status === 409)) assert.deepEqual(r.json, { error: 'sold_out' });
      const codes = new Set(responses.filter((r) => r.status === 202).map((r) => r.json.code));
      assert.equal(codes.size, 5);
      assert.equal(app.db.prepare('SELECT COUNT(*) n FROM tickets WHERE event_id = ?').get(id).n, 5);
      assert.equal((await findListed(app, id)).availableSeats, 0);
    }
  });

  test('compra pela API esgota a vitrine (C-F04.14, CF-06)', async () => {
    const { id } = await publishedEvent(app, { name: 'API Esgota Vitrine', capacity: '1' });
    const participant = app.client();
    await participant.login(SEED.participant);
    const before = await participant.get('/');
    assert.doesNotMatch(before.text, new RegExp(`id="event-${id}"[\\s\\S]*?<p class="soldout">`));
    const r = await buy(app, id, '4000000000000001');
    assert.equal(r.status, 202);
    const home = await participant.get('/');
    assert.match(home.text, new RegExp(`id="event-${id}"[\\s\\S]*?<p class="soldout">Ingressos esgotados</p>`));
    const attempt = await participant.post(`/events/${id}/purchase`, { cardNumber: '4000000000000001' });
    assert.equal(attempt.status, 409);
    assert.match(attempt.text, /Ingressos esgotados/);
  });
});

describe('F04 — recusa do gateway libera a vaga na listagem (C-F04.13, CF-06)', () => {
  let app, gateway;
  before(async () => {
    gateway = createManualGateway();
    app = await startApp({ extras: { gateway } });
  });
  after(() => app.close());

  test('vaga ocupada enquanto pendente e liberada após recusa; ingresso declined', async () => {
    const { id } = await publishedEvent(app, { name: 'API Recusa', capacity: '1' });
    const r = await buy(app, id, '4000000000000002');
    assert.equal(r.status, 202);
    const t = r.json.ticketId;
    assert.equal((await findListed(app, id)).availableSeats, 0);
    assert.equal((await api(app, 'GET', `/api/partner/tickets/${t}`)).json.status, 'pending');
    assert.equal((await buy(app, id)).status, 409);
    await waitFor(() => gateway.pendingIds().includes(t));
    gateway.resolve(t, false);
    await waitFor(() => ticketStatus(app, t) === 'declined');
    assert.equal((await findListed(app, id)).availableSeats, 1);
    const q = await api(app, 'GET', `/api/partner/tickets/${t}`);
    assert.equal(q.json.status, 'declined');
    assert.equal(q.json.checkedIn, false);
  });
});

describe('F04 — recusa com gateway simulado (cartão 0002)', () => {
  let app;
  before(async () => {
    app = await startApp();
  });
  after(() => app.close());

  test('0002 recusa e libera a vaga na listagem', async () => {
    const { id } = await publishedEvent(app, { name: 'API Recusa Simulada', capacity: '1' });
    const r = await buy(app, id, '4000000000000002');
    assert.equal(r.status, 202);
    await waitFor(() => ticketStatus(app, r.json.ticketId) === 'declined');
    assert.equal((await findListed(app, id)).availableSeats, 1);
    assert.equal((await api(app, 'GET', `/api/partner/tickets/${r.json.ticketId}`)).json.status, 'declined');
  });
});
