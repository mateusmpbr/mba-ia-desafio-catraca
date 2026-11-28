// F01 — casca: páginas iniciais que as features seguintes substituem (vitrine em F03, área do organizador em F02).
import { requireRole } from '../../auth/sessions.js';
import { html, layout } from '../../views/html.js';

export default {
  name: 'shell',
  register(router) {
    router.get('/', (req, res) =>
      res.html(200, layout({ title: 'Vitrine', user: req.user, body: html`<h1>Vitrine</h1><p>Nenhum evento à venda.</p>` })),
    );
    router.get('/org', requireRole('organizer'), (req, res) =>
      res.html(
        200,
        layout({ title: 'Área do organizador', user: req.user, body: html`<h1>Área do organizador</h1><p>Seus eventos aparecerão aqui.</p>` }),
      ),
    );
  },
};
