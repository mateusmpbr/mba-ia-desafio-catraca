// Roteador HTTP mínimo sobre node:http: rotas com parâmetros, middlewares, parse de corpo e cookies.

const BODY_LIMIT = 64 * 1024;

export function createRouter() {
  const routes = [];
  const middlewares = [];

  function add(method, path, handlers) {
    const keys = [];
    const pattern = path
      .split('/')
      .map((part) => {
        if (part.startsWith(':')) {
          keys.push(part.slice(1));
          return '([^/]+)';
        }
        return part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      })
      .join('/');
    routes.push({ method, regex: new RegExp(`^${pattern}/?$`), keys, handlers });
  }

  const router = {
    use(fn) {
      middlewares.push(fn);
    },
    get(path, ...handlers) {
      add('GET', path, handlers);
    },
    post(path, ...handlers) {
      add('POST', path, handlers);
    },
    match(method, pathname) {
      let pathExists = false;
      for (const route of routes) {
        const m = route.regex.exec(pathname);
        if (!m) continue;
        pathExists = true;
        if (route.method !== method && !(method === 'HEAD' && route.method === 'GET')) continue;
        const params = {};
        route.keys.forEach((k, i) => {
          params[k] = decodeURIComponent(m[i + 1]);
        });
        return { route, params };
      }
      return { route: null, pathExists };
    },
    async handle(req, res, { notFound, onError } = {}) {
      decorate(req, res);
      try {
        const url = new URL(req.url, 'http://localhost');
        req.path = url.pathname;
        req.query = Object.fromEntries(url.searchParams);
        req.cookies = parseCookies(req.headers.cookie);
        const found = router.match(req.method, req.path);
        req.params = found.params ?? {};
        if (req.method === 'POST' || req.method === 'PUT' || req.method === 'PATCH') {
          await readBody(req);
        } else {
          req.body = {};
        }
        const chain = [...middlewares, ...(found.route ? found.route.handlers : [])];
        if (!found.route) {
          chain.push((rq, rs) =>
            notFound ? notFound(rq, rs, found.pathExists) : rs.text(found.pathExists ? 405 : 404, 'Not found'),
          );
        }
        await run(chain, req, res);
      } catch (err) {
        if (onError) onError(err, req, res);
        else {
          console.error(err);
          if (!res.headersSent) res.text(500, 'Internal Server Error');
        }
      }
    },
  };
  return router;
}

async function run(chain, req, res) {
  let i = 0;
  const next = async () => {
    const fn = chain[i++];
    if (!fn || res.writableEnded) return;
    await fn(req, res, next);
  };
  await next();
}

function decorate(req, res) {
  res.html = (status, body, headers = {}) => send(res, status, body, { 'content-type': 'text/html; charset=utf-8', ...headers });
  res.json = (status, obj, headers = {}) =>
    send(res, status, JSON.stringify(obj), { 'content-type': 'application/json; charset=utf-8', ...headers });
  res.text = (status, body) => send(res, status, body, { 'content-type': 'text/plain; charset=utf-8' });
  res.redirect = (location, status = 303) => send(res, status, '', { location });
  res.setCookie = (name, value, opts = {}) => {
    const parts = [`${name}=${encodeURIComponent(value)}`, 'Path=/', 'HttpOnly', 'SameSite=Lax'];
    if (opts.maxAge !== undefined) parts.push(`Max-Age=${opts.maxAge}`);
    const prev = res.getHeader('set-cookie');
    res.setHeader('set-cookie', [...(Array.isArray(prev) ? prev : prev ? [prev] : []), parts.join('; ')]);
  };
}

function send(res, status, body, headers) {
  if (res.writableEnded) return;
  res.statusCode = status;
  for (const [k, v] of Object.entries(headers)) res.setHeader(k, v);
  res.end(body);
}

export function parseCookies(header) {
  const out = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx < 0) continue;
    const key = part.slice(0, idx).trim();
    try {
      out[key] = decodeURIComponent(part.slice(idx + 1).trim());
    } catch {
      out[key] = part.slice(idx + 1).trim();
    }
  }
  return out;
}

async function readBody(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > BODY_LIMIT) {
      req.body = {};
      req.bodyError = 'too_large';
      return;
    }
    chunks.push(chunk);
  }
  const raw = Buffer.concat(chunks).toString('utf8');
  const type = (req.headers['content-type'] ?? '').split(';')[0].trim().toLowerCase();
  req.rawBody = raw;
  if (type === 'application/json' || (type === '' && raw.trimStart().startsWith('{'))) {
    try {
      const parsed = raw.length ? JSON.parse(raw) : null;
      if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
        req.body = {};
        req.bodyError = 'invalid_json';
      } else {
        req.body = parsed;
      }
    } catch {
      req.body = {};
      req.bodyError = 'invalid_json';
    }
  } else if (type === 'application/x-www-form-urlencoded') {
    req.body = Object.fromEntries(new URLSearchParams(raw));
  } else {
    req.body = {};
    if (raw.length) req.bodyError = 'unsupported_media_type';
  }
}
