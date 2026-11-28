// F01 — contas: cadastro de participante, login, logout e a casca da área do organizador.
import { hashPassword, verifyPassword } from '../../auth/passwords.js';
import { createSession, destroySession } from '../../auth/sessions.js';
import { newId } from '../../lib/ids.js';
import { isValidEmail } from '../../lib/format.js';
import { html, layout } from '../../views/html.js';

export const MIN_PASSWORD_LENGTH = 6;

function safeNext(next) {
  return typeof next === 'string' && next.startsWith('/') && !next.startsWith('//') ? next : null;
}

function signupPage(user, { error, values = {} } = {}) {
  return layout({
    title: 'Criar conta',
    user,
    body: html`<h1>Criar conta de participante</h1>
      ${error ? html`<p class="error" id="form-error">${error}</p>` : ''}
      <form method="post" action="/signup">
        <label>Nome <input name="name" required value="${values.name ?? ''}"></label>
        <label>E-mail <input name="email" type="email" required value="${values.email ?? ''}"></label>
        <label>Senha (mínimo ${MIN_PASSWORD_LENGTH} caracteres) <input name="password" type="password" required></label>
        <button type="submit">Criar conta</button>
      </form>
      <p>Já tem conta? <a href="/login">Entrar</a></p>`,
  });
}

function loginPage(user, { error, next, email } = {}) {
  return layout({
    title: 'Entrar',
    user,
    body: html`<h1>Entrar</h1>
      ${error ? html`<p class="error" id="form-error">${error}</p>` : ''}
      <form method="post" action="/login">
        <input type="hidden" name="next" value="${next ?? ''}">
        <label>E-mail <input name="email" type="email" required value="${email ?? ''}"></label>
        <label>Senha <input name="password" type="password" required></label>
        <button type="submit">Entrar</button>
      </form>
      <p>Não tem conta? <a href="/signup">Criar conta</a></p>`,
  });
}

export function homeFor(user) {
  return user?.role === 'organizer' ? '/org' : '/';
}

export function createUser(db, { name, email, password, role }) {
  const id = newId('usr');
  db.prepare('INSERT INTO users (id, name, email, password_hash, role, created_at) VALUES (?, ?, ?, ?, ?, ?)').run(
    id,
    name,
    email,
    hashPassword(password),
    role,
    new Date().toISOString(),
  );
  return { id, name, email, role };
}

export default {
  name: 'accounts',
  register(router, { db }) {
    router.get('/healthz', (req, res) => res.json(200, { ok: true }));

    router.get('/signup', (req, res) => res.html(200, signupPage(req.user)));

    router.post('/signup', (req, res) => {
      const name = String(req.body.name ?? '').trim();
      const email = String(req.body.email ?? '').trim().toLowerCase();
      const password = String(req.body.password ?? '');
      const values = { name, email };
      let error = null;
      if (!name) error = 'Informe o nome.';
      else if (!isValidEmail(email)) error = 'E-mail inválido.';
      else if (password.length < MIN_PASSWORD_LENGTH) error = `A senha precisa ter pelo menos ${MIN_PASSWORD_LENGTH} caracteres.`;
      else if (db.prepare('SELECT 1 FROM users WHERE email = ?').get(email)) error = 'E-mail já cadastrado.';
      if (error) return res.html(422, signupPage(req.user, { error, values }));
      const user = createUser(db, { name, email, password, role: 'participant' });
      createSession(db, res, user.id);
      return res.redirect('/');
    });

    router.get('/login', (req, res) => res.html(200, loginPage(req.user, { next: safeNext(req.query.next) })));

    router.post('/login', (req, res) => {
      const email = String(req.body.email ?? '').trim().toLowerCase();
      const password = String(req.body.password ?? '');
      const next = safeNext(req.body.next);
      const row = db.prepare('SELECT id, name, email, role, password_hash FROM users WHERE email = ?').get(email);
      if (!row || !verifyPassword(password, row.password_hash)) {
        return res.html(401, loginPage(req.user, { error: 'E-mail ou senha inválidos.', next, email }));
      }
      createSession(db, res, row.id);
      return res.redirect(next ?? homeFor(row));
    });

    router.post('/logout', (req, res) => {
      destroySession(db, req, res);
      return res.redirect('/');
    });
  },
};
