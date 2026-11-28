import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import {
  startApp, SEED, localDateTime, createEventVia, publishVia, publishedEvent,
  createManualGateway, ticketStatus, buyDirect, waitFor, sleep,
} from './helpers.js';
import { applyGatewayResult, cancelEventTickets } from '../src/features/tickets/repo.js';
import { seatSummary } from '../src/features/tickets/seats.js';
import { getEvent } from '../src/features/events/repo.js';
import { createPaymentProcessor } from '../src/features/tickets/payments.js';

async function newParticipant(app, name = 'Novo') {
  const c = app.client();
  const email = `p${Date.now()}${Math.random().toString(36).slice(2, 6)}@example.com`;
  const r = await c.post('/signup', { name, email, password: 'segredo1' });
  assert.equal(r.status, 303);
  return c;
}

const lastTicketOf = (app, eventId) =>
  app.db.prepare('SELECT id, code, status, price_cents, user_id FROM tickets WHERE event_id = ? ORDER BY created_at DESC, rowid DESC LIMIT 1').get(eventId);

describe('F03 com gateway simulado rápido (fim a fim)', () => {
  let app;
  before(async () => {
    app = await startApp();
  });
  after(() => app.close());

  test('vitrine lista só publicados com vagas (AC-F03.1, CF-03)', async () => {
    const { id, org } = await publishedEvent(app, { name: 'Publicado Vitrine' });
    await createEventVia(org, { name: 'Rascunho Vitrine' });
    const home = await app.client().get('/');
    assert.match(home.text, /Publicado Vitrine/);
    assert.doesNotMatch(home.text, /Rascunho Vitrine/);
    assert.match(home.text, new RegExp(`id="event-${id}"[\\s\\S]*?Vagas disponíveis: <strong class="available-seats">2</strong>`));
    assert.match(home.text, /R\$ 100,00/);
    assert.match(home.text, /Entre para comprar/);
  });

  test('compra pela vitrine: nasce pendente, confirma com 0001 e aparece em Meus ingressos (AC-F03.3, AC-F03.4, AC-F03.7, CF-02)', async () => {
    const { id } = await publishedEvent(app, { name: 'Show Confirma' });
    const p = await newParticipant(app);
    const t0 = Date.now();
    const r = await p.post(`/events/${id}/purchase`, { cardNumber: '4000000000000001' });
    assert.equal(r.status, 303);
    assert.equal(r.location, '/my-tickets?msg=purchased');
    assert.ok(Date.now() - t0 < 1000);
    const t = lastTicketOf(app, id);
    assert.match(t.code, /^[A-Z2-9]{8}$/);
    await waitFor(() => ticketStatus(app, t.id) === 'confirmed');
    const mine = await p.get('/my-tickets');
    assert.match(mine.text, /Show Confirma/);
    assert.match(mine.text, /data-status="confirmed">confirmado/);
    assert.match(mine.text, new RegExp(t.code));
    // outro participante não vê
    const other = app.client();
    await other.login(SEED.participant);
    assert.doesNotMatch((await other.get('/my-tickets')).text, new RegExp(t.code));
  });

  test('recusa (0002 e outros finais) libera a vaga (AC-F03.4, R08)', async () => {
    const { id } = await publishedEvent(app, { name: 'Show Recusa', capacity: '1' });
    const p = await newParticipant(app);
    await p.post(`/events/${id}/purchase`, { cardNumber: '4000000000000002' });
    const t = lastTicketOf(app, id);
    await waitFor(() => ticketStatus(app, t.id) === 'declined');
    assert.equal(seatSummary(app.db, getEvent(app.db, id)).available, 1);
    const r = buyDirect(app, id, '4000000000000099');
    await waitFor(() => ticketStatus(app, r.ticket.id) === 'declined');
  });

  test('visitante e organizador não compram (CF-02)', async () => {
    const { id, org } = await publishedEvent(app, { name: 'Sem Visitante' });
    const v = await app.client().post(`/events/${id}/purchase`, { cardNumber: '4000000000000001' });
    assert.equal(v.status, 303);
    assert.match(v.location, /^\/login/);
    assert.equal((await org.post(`/events/${id}/purchase`, { cardNumber: '4000000000000001' })).status, 403);
    assert.equal(app.db.prepare('SELECT COUNT(*) n FROM tickets WHERE event_id = ?').get(id).n, 0);
  });

  test('30 compras simultâneas em lotação 5: exatamente 5 ingressos, duas rodadas (AC-F03.6, R07)', async () => {
    for (let round = 0; round < 2; round++) {
      const { id } = await publishedEvent(app, { name: `Carga ${round}`, capacity: '5', price: '10' });
      const results = await Promise.all(
        Array.from({ length: 30 }, (_, i) => Promise.resolve().then(() => buyDirect(app, id, '4000000000000001', `carga${i}@example.com`))),
      );
      assert.equal(results.filter((r) => r.ok).length, 5);
      assert.equal(results.filter((r) => r.error === 'sold_out').length, 25);
      const codes = new Set(results.filter((r) => r.ok).map((r) => r.ticket.code));
      assert.equal(codes.size, 5);
      const occupied = app.db.prepare("SELECT COUNT(*) n FROM tickets WHERE event_id = ? AND status IN ('pending','confirmed')").get(id).n;
      assert.equal(occupied, 5);
    }
  });

  test('30 compras HTTP simultâneas pela vitrine em lotação 5 → 5 sucessos e 25 esgotados (R07)', async () => {
    const { id } = await publishedEvent(app, { name: 'Carga Web', capacity: '5', price: '10' });
    const buyers = await Promise.all(Array.from({ length: 30 }, () => newParticipant(app)));
    const responses = await Promise.all(buyers.map((c) => c.post(`/events/${id}/purchase`, { cardNumber: '4000000000000001' })));
    assert.equal(responses.filter((r) => r.status === 303).length, 5);
    const soldOut = responses.filter((r) => r.status === 409);
    assert.equal(soldOut.length, 25);
    assert.match(soldOut[0].text, /id="purchase-error">Ingressos esgotados/);
  });
});

describe('F03 com gateway controlado', () => {
  let app, gateway;
  before(async () => {
    gateway = createManualGateway();
    app = await startApp({ extras: { gateway } });
  });
  after(() => app.close());

  test('cartão fora de 16 dígitos é rejeitado sem criar ingresso (AC-F03.2, R06)', async () => {
    const { id } = await publishedEvent(app, { name: 'Cartão Inválido' });
    const p = await newParticipant(app);
    for (const card of ['123', '40000000000000011', '400000000000000a', '']) {
      const r = await p.post(`/events/${id}/purchase`, { cardNumber: card });
      assert.equal(r.status, 422, card);
      assert.match(r.text, /O número do cartão deve ter 16 dígitos\./);
    }
    assert.equal(app.db.prepare('SELECT COUNT(*) n FROM tickets WHERE event_id = ?').get(id).n, 0);
  });

  test('ordem de verificação: invalid_request → event_not_available → sold_out (P-F03.1)', async () => {
    const { id, org } = await publishedEvent(app, { name: 'Ordem', capacity: '1' });
    const draft = await createEventVia(org, { name: 'Ordem Rascunho' });
    assert.deepEqual(buyDirect(app, 'evt_naoexiste', '123'), { ok: false, error: 'invalid_request' });
    assert.deepEqual(app.deps.purchase({ eventId: id, buyerEmail: 'x', cardNumber: '4000000000000001', channel: 'partner' }), { ok: false, error: 'invalid_request' });
    assert.deepEqual(buyDirect(app, 'evt_naoexiste'), { ok: false, error: 'event_not_available' });
    assert.deepEqual(buyDirect(app, draft), { ok: false, error: 'event_not_available' });
    assert.equal(buyDirect(app, id).ok, true);
    assert.deepEqual(buyDirect(app, id), { ok: false, error: 'sold_out' });
  });

  test('pendente ocupa vaga e vitrine mostra Ingressos esgotados (AC-F03.3, AC-F03.5, R05, R07)', async () => {
    const { id } = await publishedEvent(app, { name: 'Lota Pendente', capacity: '1' });
    const p = await newParticipant(app);
    const r = await p.post(`/events/${id}/purchase`, { cardNumber: '4000000000000004' });
    assert.equal(r.status, 303);
    const t = lastTicketOf(app, id);
    assert.equal(t.status, 'pending');
    const p2 = await newParticipant(app);
    const home = await p2.get('/');
    assert.match(home.text, new RegExp(`id="event-${id}"[\\s\\S]*?<p class="soldout">Ingressos esgotados</p>`));
    const attempt = await p2.post(`/events/${id}/purchase`, { cardNumber: '4000000000000001' });
    assert.equal(attempt.status, 409);
    assert.match(attempt.text, /Ingressos esgotados/);
    assert.match((await p.get('/my-tickets')).text, /data-status="pending">pendente/);
    gateway.resolve(t.id, false);
    await waitFor(() => ticketStatus(app, t.id) === 'declined');
    assert.match((await p2.get('/')).text, new RegExp(`id="event-${id}"[\\s\\S]*?class="available-seats">1<`));
    assert.match((await p.get('/my-tickets')).text, /data-status="declined">recusado/);
  });

  test('gatilho do banco recusa ingresso além da lotação (AC-F03.6, R07)', async () => {
    const { id } = await publishedEvent(app, { name: 'Gatilho', capacity: '1' });
    assert.equal(buyDirect(app, id).ok, true);
    const now = new Date().toISOString();
    assert.throws(
      () =>
        app.db.prepare(
          `INSERT INTO tickets (id, event_id, buyer_email, channel, code, status, price_cents, card_last4, created_at, updated_at)
           VALUES ('tkt_forcado', ?, 'x@example.com', 'partner', 'FORCADO1', 'pending', 100, '0001', ?, ?)`,
        ).run(id, now, now),
      /sold_out/,
    );
    assert.throws(() => app.db.prepare('UPDATE events SET capacity = 0 WHERE id = ?').run(id));
  });

  test('resposta do gateway só altera ingresso pendente (AC-F03.8, R11)', async () => {
    const { id } = await publishedEvent(app, { name: 'Guarda', capacity: '3' });
    const a = buyDirect(app, id).ticket;
    const b = buyDirect(app, id).ticket;
    gateway.resolve(a.id, true);
    await waitFor(() => ticketStatus(app, a.id) === 'confirmed');
    const counts = cancelEventTickets(app.db, id);
    assert.deepEqual(counts, { refunded: 1, cancelled: 1 });
    assert.equal(ticketStatus(app, a.id), 'refunded');
    assert.equal(ticketStatus(app, b.id), 'cancelled');
    gateway.resolve(b.id, true);
    await sleep(30);
    assert.equal(ticketStatus(app, b.id), 'cancelled');
    assert.equal(applyGatewayResult(app.db, a.id, false), false);
    assert.equal(ticketStatus(app, a.id), 'refunded');
  });

  test('lotação abaixo das ocupadas é rejeitada com ingressos reais; aumentar é aceito (CF-04, R03)', async () => {
    const { id, org } = await publishedEvent(app, { name: 'Lotação Real', capacity: '2' });
    buyDirect(app, id);
    buyDirect(app, id);
    const form = { name: 'Lotação Real', startsAt: localDateTime(30), venue: 'Bar', price: '100,00' };
    const bad = await org.post(`/org/events/${id}`, { ...form, capacity: '1' });
    assert.equal(bad.status, 422);
    assert.match(bad.text, /A lotação não pode ser menor que as vagas ocupadas \(2\)\./);
    assert.equal((await org.post(`/org/events/${id}`, { ...form, capacity: '2' })).status, 303);
    assert.equal((await org.post(`/org/events/${id}`, { ...form, capacity: '3' })).status, 303);
  });

  test('preço novo vale só para compras posteriores (CF-04, R03)', async () => {
    const { id, org } = await publishedEvent(app, { name: 'Preço Muda', capacity: '3', price: '100,00' });
    const first = buyDirect(app, id).ticket;
    await org.post(`/org/events/${id}`, { name: 'Preço Muda', startsAt: localDateTime(30), venue: 'Bar', capacity: '3', price: '150,00' });
    const second = buyDirect(app, id).ticket;
    assert.equal(first.priceCents, 10000);
    assert.equal(second.priceCents, 15000);
    assert.equal(app.db.prepare('SELECT price_cents p FROM tickets WHERE id = ?').get(first.id).p, 10000);
  });

  test('evento cancelado: vagas disponíveis 0 e compra indisponível (R05)', async () => {
    const { id } = await publishedEvent(app, { name: 'Cancelado Vagas', capacity: '4' });
    app.db.prepare("UPDATE events SET status = 'cancelled' WHERE id = ?").run(id);
    assert.equal(seatSummary(app.db, getEvent(app.db, id)).available, 0);
    assert.deepEqual(buyDirect(app, id), { ok: false, error: 'event_not_available' });
  });

  test('recuperação no boot reenvia pendentes ao gateway', async () => {
    const { id } = await publishedEvent(app, { name: 'Recupera', capacity: '2' });
    const t = buyDirect(app, id, '4000000000000003').ticket;
    const gw2 = createManualGateway();
    const processor = createPaymentProcessor({ db: app.db, gateway: gw2 });
    assert.ok(processor.start() >= 1);
    const call = gw2.calls.find((c) => c.ticketId === t.id);
    assert.equal(call.cardNumber.slice(-4), '0003');
    gw2.resolve(t.id, true);
    await waitFor(() => ticketStatus(app, t.id) === 'confirmed');
    processor.stop();
  });
});
