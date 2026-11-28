import { newToken } from '../lib/ids.js';
import { layout, html } from '../views/html.js';

export const SESSION_COOKIE = 'sid';

export function createSession(db, res, userId) {
  const token = newToken();
  db.prepare('INSERT INTO sessions (token, user_id, created_at) VALUES (?, ?, ?)').run(
    token,
    userId,
    new Date().toISOString(),
  );
  res.setCookie(SESSION_COOKIE, token, { maxAge: 60 * 60 * 24 * 7 });
  return token;
}

export function destroySession(db, req, res) {
  const token = req.cookies[SESSION_COOKIE];
  if (token) db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
  res.setCookie(SESSION_COOKIE, '', { maxAge: 0 });
}

/** Middleware: preenche req.user com { id, name, email, role } ou null. */
export function loadUser(db) {
  const stmt = db.prepare(
    'SELECT u.id, u.name, u.email, u.role FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token = ?',
  );
  return (req, res, next) => {
    const token = req.cookies[SESSION_COOKIE];
    const row = token ? stmt.get(token) : undefined;
    req.user = row ? { id: row.id, name: row.name, email: row.email, role: row.role } : null;
    return next();
  };
}

/** Guarda de papel (R13): visitante vai ao login; papel errado recebe 403 sem dados. */
export function requireRole(role) {
  return (req, res, next) => {
    if (!req.user) {
      return res.redirect(`/login?next=${encodeURIComponent(req.path)}`);
    }
    if (req.user.role !== role) {
      const message = role === 'organizer' ? 'Acesso restrito a organizadores.' : 'Acesso restrito a participantes.';
      return res.html(
        403,
        layout({
          title: 'Acesso restrito',
          user: req.user,
          body: html`<h1>Acesso restrito</h1>
            <p class="error">${message}</p>`,
        }),
      );
    }
    return next();
  };
}
