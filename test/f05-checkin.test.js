import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startApp, SEED, publishedEvent, createManualGateway, ticketStatus, buyDirect, waitFor } from './helpers.js';
import { CHECKIN_MESSAGES, checkIn } from '../src/features/checkin/index.js';

const M = CHECKIN_MESSAGES;

/** Resultado do check-in na página (ou null). */
const resultOf = (text) => text.match(/<p class="message" id="checkin-result">([^<]*)<\/p>/)?.[1] ?? null;

async function postCheckin(client, eventId, code) {
  const r = await client.post(`/org/events/${eventId}/checkin`, { code });
  return { ...r, result: resultOf(r.text) };
}

async function newParticipant(app) {
  const c = app.client();
  const email = `p${Date.now()}${Math.random().toString(36).slice(2, 6)}@example.com`;
  const r = await c.post('/signup', { name: 'Participante F05', email, password: 'segredo1' });
  assert.equal(r.status, 303);
  return c;
}

const ticketRow = (app, id) => app.db.prepare('SELECT status, checked_in, checked_in_at FROM tickets WHERE id = ?').get(id);
const cancelEvent = (app, id) => app.db.prepare("UPDATE events SET status = 'cancelled' WHERE id = ?").run(id);

describe('F05 com gateway controlado', () => {
  let app, gateway, orgA, orgB;
  before(async () => {
    gateway = createManualGateway();
    app = await startApp({ extras: { gateway } });
    orgA = app.client();
    await orgA.login(SEED.orgA);
    orgB = app.client();
    await orgB.login(SEED.orgB);
  });
  after(() => app.close());

  async function confirmedTicket(eventId) {
    const t = buyDirect(app, eventId).ticket;
    gateway.resolve(t.id, true);
    await waitFor(() => ticketStatus(app, t.id) === 'confirmed');
    return t;
  }

  test('mensagens de R10 são exatamente as do brief', () => {
    assert.deepEqual(Object.values(M), [
      'Ingresso inválido para este evento',
      'Evento cancelado',
      'Ingresso não confirmado',
      'Ingresso já utilizado',
      'Entrada liberada',
    ]);
  });

  test('seção Check-in na página de gestão, com campo code e sem resultado no GET (C-F05.1)', async () => {
    const { id } = await publishedEvent(app, { name: 'Seção Check-in' }, orgA);
    const r = await orgA.get(`/org/events/${id}`);
    assert.equal(r.status, 200);
    assert.match(r.text, /id="section-checkin"[\s\S]*?<h2>Check-in<\/h2>/);
    assert.match(r.text, new RegExp(`<form method="post" action="/org/events/${id}/checkin"`));
    assert.match(r.text, /<input name="code"/);
    assert.equal(resultOf(r.text), null);
  });

  test('confirmado → Entrada liberada e checkedIn; de novo → Ingresso já utilizado (C-F05.2, C-F05.3, C-F05.9, XI-02)', async () => {
    const { id } = await publishedEvent(app, { name: 'Liberada' }, orgA);
    const t = await confirmedTicket(id); // comprado "pela API" (canal partner)
    const first = await postCheckin(orgA, id, t.code);
    assert.equal(first.status, 200);
    assert.equal(first.result, M.ok);
    assert.match(first.text, /id="section-checkin"/);
    const row = ticketRow(app, t.id);
    assert.equal(row.checked_in, 1);
    assert.ok(row.checked_in_at);
    assert.equal(row.status, 'confirmed');
    assert.equal(app.deps.tickets.getTicket(app.db, t.id).checkedIn, true); // o que a API de parceiros expõe
    const again = await postCheckin(orgA, id, t.code);
    assert.equal(again.status, 200);
    assert.equal(again.result, M.alreadyUsed);
    assert.equal(ticketRow(app, t.id).checked_in_at, row.checked_in_at);
  });

  test('código é normalizado (espaços e minúsculas)', async () => {
    const { id } = await publishedEvent(app, { name: 'Normaliza' }, orgA);
    const t = await confirmedTicket(id);
    assert.equal((await postCheckin(orgA, id, `  ${t.code.toLowerCase()}  `)).result, M.ok);
  });

  test('pendente e recusado → Ingresso não confirmado, sem marcar check-in (C-F05.4, CF-08)', async () => {
    const { id } = await publishedEvent(app, { name: 'Não Confirmado', capacity: '3' }, orgA);
    const pending = buyDirect(app, id, '4000000000000004').ticket;
    const declined = buyDirect(app, id, '4000000000000002').ticket;
    gateway.resolve(declined.id, false);
    await waitFor(() => ticketStatus(app, declined.id) === 'declined');
    assert.equal(ticketStatus(app, pending.id), 'pending');
    assert.equal((await postCheckin(orgA, id, pending.code)).result, M.notConfirmed);
    assert.equal((await postCheckin(orgA, id, declined.code)).result, M.notConfirmed);
    assert.equal(ticketRow(app, pending.id).checked_in, 0);
    assert.equal(ticketRow(app, declined.id).checked_in, 0);
    // confirmado depois → libera
    gateway.resolve(pending.id, true);
    await waitFor(() => ticketStatus(app, pending.id) === 'confirmed');
    assert.equal((await postCheckin(orgA, id, pending.code)).result, M.ok);
  });

  test('estornado/cancelado (status não confirmado) → Ingresso não confirmado', async () => {
    const { id } = await publishedEvent(app, { name: 'Estornado', capacity: '2' }, orgA);
    const t = await confirmedTicket(id);
    app.db.prepare("UPDATE tickets SET status = 'refunded' WHERE id = ?").run(t.id);
    assert.equal((await postCheckin(orgA, id, t.code)).result, M.notConfirmed);
  });

  test('código inexistente, vazio ou de outro evento → Ingresso inválido para este evento (C-F05.5, C-F05.6, CF-07)', async () => {
    const { id } = await publishedEvent(app, { name: 'Inválido' }, orgA);
    const { id: otherA } = await publishedEvent(app, { name: 'Outro de A' }, orgA);
    const { id: ofB } = await publishedEvent(app, { name: 'Evento de B' }, orgB);
    const tOtherA = await confirmedTicket(otherA);
    const tB = await confirmedTicket(ofB);
    assert.equal((await postCheckin(orgA, id, 'ZZZZZZZZ')).result, M.invalid);
    assert.equal((await postCheckin(orgA, id, '')).result, M.invalid);
    assert.equal((await postCheckin(orgA, id, tOtherA.code)).result, M.invalid);
    const viaB = await postCheckin(orgA, id, tB.code);
    assert.equal(viaB.result, M.invalid);
    assert.doesNotMatch(viaB.text, /Evento de B/);
    assert.equal(ticketRow(app, tB.id).checked_in, 0);
    assert.equal(ticketRow(app, tOtherA.id).checked_in, 0);
  });

  test('evento cancelado → Evento cancelado; ordem das condições de R10 (C-F05.7, XI-04)', async () => {
    const { id } = await publishedEvent(app, { name: 'Cancelado', capacity: '3' }, orgA);
    const { id: other } = await publishedEvent(app, { name: 'Outro' }, orgA);
    const confirmed = await confirmedTicket(id);
    const used = await confirmedTicket(id);
    assert.equal((await postCheckin(orgA, id, used.code)).result, M.ok);
    const pending = buyDirect(app, id, '4000000000000004').ticket;
    const tOther = await confirmedTicket(other);
    cancelEvent(app, id);
    const page = await orgA.get(`/org/events/${id}`);
    assert.match(page.text, /<input name="code"/); // o campo continua disponível
    // R10.2 vence R10.3, R10.4 e R10.5
    assert.equal((await postCheckin(orgA, id, confirmed.code)).result, M.cancelled);
    assert.equal((await postCheckin(orgA, id, pending.code)).result, M.cancelled);
    assert.equal((await postCheckin(orgA, id, used.code)).result, M.cancelled);
    // R10.1 vence R10.2
    assert.equal((await postCheckin(orgA, id, tOther.code)).result, M.invalid);
    assert.equal((await postCheckin(orgA, id, 'ZZZZZZZZ')).result, M.invalid);
    assert.equal(ticketRow(app, confirmed.id).checked_in, 0);
    // ingresso de evento cancelado usado na página de outro evento → inválido
    assert.equal((await postCheckin(orgA, other, confirmed.code)).result, M.invalid);
    // R10.3 vence R10.4 (ingresso usado e depois não confirmado)
    const { id: e3 } = await publishedEvent(app, { name: 'Ordem 3-4' }, orgA);
    const t3 = await confirmedTicket(e3);
    assert.equal((await postCheckin(orgA, e3, t3.code)).result, M.ok);
    app.db.prepare("UPDATE tickets SET status = 'refunded' WHERE id = ?").run(t3.id);
    assert.equal((await postCheckin(orgA, e3, t3.code)).result, M.notConfirmed);
  });

  test('acesso: organizador B → 404 sem dados; participante → 403; visitante → login. Ingresso não muda (C-F05.8, CF-07, R13)', async () => {
    const { id } = await publishedEvent(app, { name: 'Segredo do A' }, orgA);
    const t = await confirmedTicket(id);
    const b = await postCheckin(orgB, id, t.code);
    assert.equal(b.status, 404);
    assert.doesNotMatch(b.text, /Segredo do A/);
    assert.equal(b.result, null);
    const p = app.client();
    await p.login(SEED.participant);
    const rp = await postCheckin(p, id, t.code);
    assert.equal(rp.status, 403);
    assert.equal(rp.result, null);
    const v = await postCheckin(app.client(), id, t.code);
    assert.equal(v.status, 303);
    assert.match(v.location, /^\/login/);
    assert.equal((await postCheckin(orgA, 'evt_naoexiste', t.code)).status, 404);
    assert.equal(ticketRow(app, t.id).checked_in, 0);
    assert.equal((await postCheckin(orgA, id, t.code)).result, M.ok);
  });

  test('check-ins simultâneos do mesmo código: exatamente um Entrada liberada', async () => {
    const { id } = await publishedEvent(app, { name: 'Concorrente' }, orgA);
    const t = await confirmedTicket(id);
    const results = await Promise.all(Array.from({ length: 10 }, () => postCheckin(orgA, id, t.code)));
    assert.equal(results.filter((r) => r.result === M.ok).length, 1);
    assert.equal(results.filter((r) => r.result === M.alreadyUsed).length, 9);
  });

  test('checkIn() direto segue a mesma ordem', async () => {
    const { id } = await publishedEvent(app, { name: 'Direto' }, orgA);
    const t = await confirmedTicket(id);
    assert.deepEqual(checkIn(app.db, app.deps, id, 'nada'), { ok: false, message: M.invalid });
    assert.deepEqual(checkIn(app.db, app.deps, id, t.code), { ok: true, message: M.ok });
    assert.deepEqual(checkIn(app.db, app.deps, id, t.code), { ok: false, message: M.alreadyUsed });
  });
});

describe('F05 com gateway simulado (fim a fim)', () => {
  let app;
  before(async () => {
    app = await startApp();
  });
  after(() => app.close());

  test('ingresso confirmado comprado na vitrine → Entrada liberada (C-F05.10, CF-08)', async () => {
    const { id, org } = await publishedEvent(app, { name: 'Vitrine Check-in' });
    const p = await newParticipant(app);
    const r = await p.post(`/events/${id}/purchase`, { cardNumber: '4000000000000001' });
    assert.equal(r.status, 303);
    const t = app.db.prepare('SELECT id, code FROM tickets WHERE event_id = ?').get(id);
    await waitFor(() => ticketStatus(app, t.id) === 'confirmed');
    assert.equal((await postCheckin(org, id, t.code)).result, M.ok);
    assert.match((await p.get('/my-tickets')).text, new RegExp(`${t.code}</code></td>\\s*<td>sim</td>`));
  });

  test('ingresso confirmado comprado pelo canal de parceiros (0001) → Entrada liberada (C-F05.9, XI-02)', async () => {
    const { id, org } = await publishedEvent(app, { name: 'API Check-in' });
    const t = buyDirect(app, id, '4000000000000001').ticket;
    assert.equal(t.channel, 'partner');
    await waitFor(() => ticketStatus(app, t.id) === 'confirmed');
    assert.equal((await postCheckin(org, id, t.code)).result, M.ok);
    assert.equal(app.deps.tickets.getTicket(app.db, t.id).checkedIn, true);
  });
});
