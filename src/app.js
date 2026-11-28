import { createRouter } from './http/router.js';
import { loadUser } from './auth/sessions.js';
import { features as defaultFeatures } from './features/index.js';
import { html, layout } from './views/html.js';

/**
 * Monta a aplicação. `deps` é compartilhado por todas as features:
 * { db, config, managementSections, ...extras } — extras (ex.: gateway) podem ser injetados por testes.
 */
export function createApp({ db, config, features = defaultFeatures, extras = {} }) {
  const router = createRouter();
  const deps = {
    db,
    config,
    managementSections: features.flatMap((f) => f.managementSections ?? []).sort((a, b) => a.order - b.order),
    ...extras,
  };
  for (const feature of features) feature.setup?.(deps);
  router.use(loadUser(db));
  for (const feature of features) feature.register(router, deps);

  const handler = (req, res) =>
    router.handle(req, res, {
      notFound(rq, rs, pathExists) {
        if (rq.path.startsWith('/api/')) return rs.json(pathExists ? 405 : 404, { error: 'not_found' });
        return rs.html(404, layout({ title: 'Não encontrado', user: rq.user, body: html`<h1>Página não encontrada</h1>` }));
      },
      onError(err, rq, rs) {
        console.error(err);
        if (rs.headersSent) return;
        if (rq.path?.startsWith('/api/')) return rs.json(500, { error: 'internal_error' });
        return rs.html(500, layout({ title: 'Erro', user: rq.user ?? null, body: html`<h1>Erro interno</h1>` }));
      },
    });
  return { handler, deps };
}
