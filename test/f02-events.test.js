import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startApp, SEED, localDateTime, createEventVia, publishVia } from './helpers.js';
import { validateEventInput, MESSAGES } from '../src/features/events/service.js';

let app, orgA, orgB, participant;
before(async () => {
  app = await startApp();
  orgA = app.client();
  await orgA.login(SEED.orgA);
  orgB = app.client();
  await orgB.login(SEED.orgB);
  participant = app.client();
  await participant.login(SEED.participant);
});
after(() => app.close());

test('criar evento válido: nasce rascunho e tem página de gestão própria (AC-F02.1, AC-F02.4)', async () => {
  const id = await createEventVia(orgA, { name: 'Jazz no Porão' });
  assert.match(id, /^evt_[0-9a-z]{12}$/);
  const page = await orgA.get(`/org/events/${id}`);
  assert.equal(page.status, 200);
  assert.match(page.text, /Jazz no Porão/);
  assert.match(page.text, /id="event-status">Rascunho/);
  assert.match(page.text, /action="\/org\/events\/[^"]+\/publish"/);
  assert.match(page.text, /id="edit-event"/);
  const row = app.db.prepare('SELECT status, price_cents, capacity FROM events WHERE id = ?').get(id);
  assert.deepEqual({ ...row }, { status: 'draft', price_cents: 10000, capacity: 2 });
});

test('data no passado ou agora é rejeitada na criação (AC-F02.2, R01)', async () => {
  const before = app.db.prepare('SELECT COUNT(*) n FROM events').get().n;
  const r = await orgA.post('/org/events', { name: 'Ontem', startsAt: localDateTime(-1), venue: 'X', capacity: '2', price: '10' });
  assert.equal(r.status, 422);
  assert.match(r.text, new RegExp(MESSAGES.startsAtPast));
  assert.throws(() => validateEventInput({ name: 'a', venue: 'b', capacity: '1', price: '1', startsAt: '2026-01-01T10:00' }, new Date('2026-01-01T13:00:00Z')), /futuro/);
  assert.equal(app.db.prepare('SELECT COUNT(*) n FROM events').get().n, before);
});

test('lotação e preço inválidos são rejeitados (AC-F02.2, R01)', async () => {
  for (const bad of [{ capacity: '0' }, { capacity: '1.5' }, { capacity: '-3' }, { capacity: 'abc' }, { price: '0' }, { price: '0,00' }, { price: 'abc' }, { price: '-10' }, { name: '' }, { venue: '' }, { startsAt: 'amanhã' }]) {
    const r = await orgA.post('/org/events', { name: 'X', startsAt: localDateTime(10), venue: 'Y', capacity: '2', price: '10', ...bad });
    assert.equal(r.status, 422, JSON.stringify(bad));
  }
});

test('preço aceita formatos em reais', () => {
  const base = { name: 'a', venue: 'b', capacity: '1', startsAt: localDateTime(5) };
  assert.equal(validateEventInput({ ...base, price: '150,00' }).priceCents, 15000);
  assert.equal(validateEventInput({ ...base, price: '150' }).priceCents, 15000);
  assert.equal(validateEventInput({ ...base, price: '1.234,56' }).priceCents, 123456);
  assert.equal(validateEventInput({ ...base, price: '20.5' }).priceCents, 2050);
});

test('rascunho fora da vitrine; publicado aparece (AC-F02.3, R02)', async () => {
  const id = await createEventVia(orgA, { name: 'Show Secreto 123' });
  assert.doesNotMatch((await app.client().get('/')).text, /Show Secreto 123/);
  await publishVia(orgA, id);
  assert.match((await app.client().get('/')).text, /Show Secreto 123/);
  const page = await orgA.get(`/org/events/${id}`);
  assert.match(page.text, /id="event-status">Publicado/);
  const again = await orgA.post(`/org/events/${id}/publish`, {});
  assert.equal(again.status, 409);
});

test('editar evento: data passada rejeitada, preço e lotação aceitos (AC-F02.2, R01, R03)', async () => {
  const id = await createEventVia(orgA, { name: 'Editável' });
  await publishVia(orgA, id);
  const bad = await orgA.post(`/org/events/${id}`, { name: 'Editável', startsAt: localDateTime(-1), venue: 'Bar', capacity: '3', price: '150,00' });
  assert.equal(bad.status, 422);
  assert.match(bad.text, new RegExp(MESSAGES.startsAtPast));
  assert.equal(app.db.prepare('SELECT capacity FROM events WHERE id = ?').get(id).capacity, 2);
  const ok = await orgA.post(`/org/events/${id}`, { name: 'Editável', startsAt: localDateTime(20), venue: 'Bar', capacity: '3', price: '150,00' });
  assert.equal(ok.status, 303);
  assert.match(ok.location, /msg=updated/);
  const page = await orgA.get(`/org/events/${id}`);
  assert.match(page.text, /id="event-price">R\$ 150,00/);
  assert.match(page.text, /id="event-capacity">3/);
});

test('lotação abaixo das vagas ocupadas é rejeitada (R03, gancho de ocupadas)', async () => {
  const id = await createEventVia(orgA, { name: 'Ocupado', capacity: '5' });
  const original = app.deps.seats.occupiedSeats;
  app.deps.seats.occupiedSeats = (db, eventId) => (eventId === id ? 3 : original(db, eventId));
  try {
    const r = await orgA.post(`/org/events/${id}`, { name: 'Ocupado', startsAt: localDateTime(20), venue: 'Bar', capacity: '2', price: '10' });
    assert.equal(r.status, 422);
    assert.match(r.text, /A lotação não pode ser menor que as vagas ocupadas \(3\)\./);
    const ok = await orgA.post(`/org/events/${id}`, { name: 'Ocupado', startsAt: localDateTime(20), venue: 'Bar', capacity: '3', price: '10' });
    assert.equal(ok.status, 303);
  } finally {
    app.deps.seats.occupiedSeats = original;
  }
});

test('organizador só vê e opera os próprios eventos (AC-F02.5, R13)', async () => {
  const id = await createEventVia(orgA, { name: 'Exclusivo de A', venue: 'Local Secreto A', price: '77,70' });
  assert.match((await orgA.get('/org')).text, /Exclusivo de A/);
  assert.doesNotMatch((await orgB.get('/org')).text, /Exclusivo de A/);
  for (const r of [
    await orgB.get(`/org/events/${id}`),
    await orgB.post(`/org/events/${id}`, { name: 'Hack', startsAt: localDateTime(20), venue: 'X', capacity: '9', price: '1' }),
    await orgB.post(`/org/events/${id}/publish`, {}),
  ]) {
    assert.equal(r.status, 404);
    assert.doesNotMatch(r.text, /Exclusivo de A|Local Secreto A|77,70/);
  }
  const row = app.db.prepare('SELECT name, status FROM events WHERE id = ?').get(id);
  assert.deepEqual({ ...row }, { name: 'Exclusivo de A', status: 'draft' });
});

test('participante e visitante não acessam a gestão (R13, CF-01)', async () => {
  const id = await createEventVia(orgA, { name: 'Fechado P' });
  const p = await participant.get(`/org/events/${id}`);
  assert.equal(p.status, 403);
  assert.doesNotMatch(p.text, /Fechado P/);
  const v = await app.client().get(`/org/events/${id}`);
  assert.equal(v.status, 303);
  assert.equal(v.location, `/login?next=${encodeURIComponent(`/org/events/${id}`)}`);
  assert.equal((await app.client().post('/org/events', { name: 'x' })).status, 303);
  assert.equal((await participant.post('/org/events', { name: 'x' })).status, 403);
});

test('evento cancelado não pode ser editado nem republicado (AC-F02.6, R11)', async () => {
  const id = await createEventVia(orgA, { name: 'Vai Cancelar' });
  await publishVia(orgA, id);
  app.db.prepare("UPDATE events SET status = 'cancelled' WHERE id = ?").run(id);
  const page = await orgA.get(`/org/events/${id}`);
  assert.doesNotMatch(page.text, /id="edit-event"/);
  assert.match(page.text, /id="not-editable"/);
  const edit = await orgA.post(`/org/events/${id}`, { name: 'Novo', startsAt: localDateTime(20), venue: 'X', capacity: '9', price: '1' });
  assert.equal(edit.status, 409);
  assert.equal((await orgA.post(`/org/events/${id}/publish`, {})).status, 409);
  const row = app.db.prepare('SELECT name, status FROM events WHERE id = ?').get(id);
  assert.deepEqual({ ...row }, { name: 'Vai Cancelar', status: 'cancelled' });
  assert.doesNotMatch((await app.client().get('/')).text, /Vai Cancelar/);
});

test('página de gestão renderiza as seções registradas (P-F02.2)', async () => {
  const id = await createEventVia(orgA, { name: 'Com Seções' });
  app.deps.managementSections.push({ id: 'probe', order: 999, render: ({ event }) => `PROBE:${event.id}` });
  try {
    const page = await orgA.get(`/org/events/${id}`);
    assert.match(page.text, new RegExp(`id="section-probe">PROBE:${id}`));
  } finally {
    app.deps.managementSections.pop();
  }
});
