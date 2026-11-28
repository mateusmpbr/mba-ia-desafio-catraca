// Utilitários de teste: sobe a app real em porta efêmera, com banco em memória e seed.
import { createServer } from 'node:http';
import { openDatabase } from '../src/db/index.js';
import { seed, SEED_PASSWORD } from '../src/db/seed.js';
import { createApp } from '../src/app.js';
import { features } from '../src/features/index.js';
import { loadConfig } from '../src/config.js';

export const SEED = {
  orgA: { email: 'org.a@catraca.dev', password: SEED_PASSWORD },
  orgB: { email: 'org.b@catraca.dev', password: SEED_PASSWORD },
  participant: { email: 'participante@catraca.dev', password: SEED_PASSWORD },
};
export const PARTNER_KEY = 'test-partner-key';

export async function startApp({ env = {}, extras = {} } = {}) {
  const config = loadConfig({ GATEWAY_DELAY_SCALE: '0.001', PARTNER_API_KEY: PARTNER_KEY, ...env });
  const db = openDatabase(':memory:');
  seed(db);
  const { handler, deps } = createApp({ db, config, features, extras });
  for (const f of features) await f.start?.(deps);
  const server = createServer(handler);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  return {
    base,
    db,
    deps,
    client: () => new Client(base),
    async close() {
      for (const f of features) f.stop?.(deps);
      await new Promise((resolve) => server.close(resolve));
      db.close();
    },
  };
}

export class Client {
  constructor(base) {
    this.base = base;
    this.cookies = new Map();
  }
  cookieHeader() {
    return [...this.cookies].map(([k, v]) => `${k}=${v}`).join('; ');
  }
  async request(method, path, { form, json, headers = {} } = {}) {
    const h = { ...headers };
    let body;
    if (form) {
      h['content-type'] = 'application/x-www-form-urlencoded';
      body = new URLSearchParams(form).toString();
    } else if (json !== undefined) {
      h['content-type'] = 'application/json';
      body = typeof json === 'string' ? json : JSON.stringify(json);
    }
    if (this.cookies.size) h.cookie = this.cookieHeader();
    const res = await fetch(this.base + path, { method, headers: h, body, redirect: 'manual' });
    for (const c of res.headers.getSetCookie()) {
      const [pair, ...attrs] = c.split(';');
      const [k, v] = pair.split('=');
      if (attrs.some((a) => a.trim().toLowerCase() === 'max-age=0')) this.cookies.delete(k.trim());
      else this.cookies.set(k.trim(), v);
    }
    const text = await res.text();
    let data;
    try {
      data = JSON.parse(text);
    } catch {
      data = undefined;
    }
    return { status: res.status, location: res.headers.get('location'), text, json: data, headers: res.headers };
  }
  get(path, opts) {
    return this.request('GET', path, opts);
  }
  post(path, form, opts = {}) {
    return this.request('POST', path, { form, ...opts });
  }
  async login({ email, password }) {
    const r = await this.post('/login', { email, password });
    if (r.status !== 303) throw new Error(`login falhou para ${email}: ${r.status}`);
    return r;
  }
}

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Espera até `fn()` ser truthy (polling), ou falha após `timeout` ms. */
export async function waitFor(fn, { timeout = 3000, interval = 20 } = {}) {
  const start = Date.now();
  for (;;) {
    const v = await fn();
    if (v) return v;
    if (Date.now() - start > timeout) throw new Error('waitFor: tempo esgotado');
    await sleep(interval);
  }
}
