import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startApp, SEED } from './helpers.js';
import { seed, SEED_USERS } from '../src/db/seed.js';
import { transaction } from '../src/db/index.js';

let app;
before(async () => {
  app = await startApp();
});
after(() => app.close());

test('healthz responde ok', async () => {
  const r = await app.client().get('/healthz');
  assert.equal(r.status, 200);
  assert.deepEqual(r.json, { ok: true });
});

test('seed é idempotente e não duplica contas (AC-F01.5)', () => {
  seed(app.db);
  seed(app.db);
  for (const u of SEED_USERS) {
    const { n } = app.db.prepare('SELECT COUNT(*) AS n FROM users WHERE email = ?').get(u.email);
    assert.equal(n, 1, u.email);
  }
});

test('contas da seed entram e vão para a home do papel (AC-F01.5)', async () => {
  const a = await app.client().post('/login', SEED.orgA);
  assert.equal(a.status, 303);
  assert.equal(a.location, '/org');
  const p = await app.client().post('/login', SEED.participant);
  assert.equal(p.status, 303);
  assert.equal(p.location, '/');
});

test('cadastro, login e logout de participante (AC-F01.4)', async () => {
  const c = app.client();
  const r = await c.post('/signup', { name: 'Ana Teste', email: 'Ana@Example.com', password: 'segredo1' });
  assert.equal(r.status, 303);
  assert.ok(c.cookies.get('sid'));
  const home = await c.get('/');
  assert.match(home.text, /Ana Teste/);
  assert.match(home.text, /Sair/);
  const out = await c.post('/logout', {});
  assert.equal(out.status, 303);
  const org = await c.get('/org');
  assert.equal(org.status, 303);

  const again = await app.client().post('/login', { email: 'ana@example.com', password: 'segredo1' });
  assert.equal(again.status, 303);
  const row = app.db.prepare('SELECT role FROM users WHERE email = ?').get('ana@example.com');
  assert.equal(row.role, 'participant');
});

test('cadastro inválido é rejeitado sem criar sessão (AC-F01.4)', async () => {
  for (const form of [
    { name: 'X', email: SEED.participant.email, password: 'segredo1' },
    { name: 'X', email: 'curta@example.com', password: '123' },
    { name: 'X', email: 'x', password: 'segredo1' },
    { name: '', email: 'semnome@example.com', password: 'segredo1' },
  ]) {
    const c = app.client();
    const r = await c.post('/signup', form);
    assert.equal(r.status, 422, JSON.stringify(form));
    assert.match(r.text, /class="error"/);
    assert.equal(c.cookies.get('sid'), undefined);
  }
});

test('login com senha errada é 401', async () => {
  const r = await app.client().post('/login', { email: SEED.orgA.email, password: 'errada' });
  assert.equal(r.status, 401);
});

test('área do organizador: visitante → login, participante → 403, organizador → 200 (AC-F01.6, R13)', async () => {
  const v = await app.client().get('/org');
  assert.equal(v.status, 303);
  assert.equal(v.location, '/login?next=%2Forg');
  const p = app.client();
  await p.login(SEED.participant);
  assert.equal((await p.get('/org')).status, 403);
  const o = app.client();
  await o.login(SEED.orgA);
  assert.equal((await o.get('/org')).status, 200);
});

test('login respeita next seguro e ignora next externo', async () => {
  const c = app.client();
  const r = await c.post('/login', { ...SEED.orgA, next: '/org/events/x' });
  assert.equal(r.location, '/org/events/x');
  const r2 = await app.client().post('/login', { ...SEED.orgA, next: '//evil.example' });
  assert.equal(r2.location, '/org');
});

test('transaction() faz rollback em erro e recusa função assíncrona', () => {
  const db = app.db;
  assert.throws(() =>
    transaction(db, () => {
      db.prepare("UPDATE users SET name = 'X' WHERE email = ?").run(SEED.orgA.email);
      throw new Error('boom');
    }),
  );
  assert.equal(db.prepare('SELECT name FROM users WHERE email = ?').get(SEED.orgA.email).name, 'Organizador A');
  assert.throws(() => transaction(db, async () => {}), /síncrona/);
  assert.equal(db.isTransaction, false);
});
