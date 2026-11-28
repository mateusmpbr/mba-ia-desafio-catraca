// HTML com escape automático. `html\`...\`` escapa toda interpolação, exceto valores criados por raw()/html.

class SafeHtml {
  constructor(value) {
    this.value = value;
  }
  toString() {
    return this.value;
  }
}

export function raw(value) {
  return new SafeHtml(String(value));
}

export function escapeHtml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function render(value) {
  if (value === null || value === undefined || value === false) return '';
  if (value instanceof SafeHtml) return value.value;
  if (Array.isArray(value)) return value.map(render).join('');
  return escapeHtml(value);
}

export function html(strings, ...values) {
  let out = strings[0];
  values.forEach((v, i) => {
    out += render(v) + strings[i + 1];
  });
  return new SafeHtml(out);
}

export function layout({ title, user, body, status }) {
  const nav = user
    ? html`<span class="who">Olá, ${user.name}</span>
        ${user.role === 'participant' ? html`<a href="/my-tickets">Meus ingressos</a>` : ''}
        ${user.role === 'organizer' ? html`<a href="/org">Área do organizador</a>` : ''}
        <form method="post" action="/logout" class="inline"><button type="submit">Sair</button></form>`
    : html`<a href="/login">Entrar</a> <a href="/signup">Criar conta</a>`;
  return html`<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title} · Catraca</title>
<style>
  body { font-family: system-ui, sans-serif; margin: 0 auto; max-width: 960px; padding: 16px; color: #1d1d1f; }
  header { display: flex; gap: 12px; align-items: center; flex-wrap: wrap; border-bottom: 1px solid #ddd; padding-bottom: 8px; margin-bottom: 16px; }
  header .brand { font-weight: 700; margin-right: auto; text-decoration: none; color: inherit; }
  form.inline { display: inline; }
  .card { border: 1px solid #ddd; border-radius: 8px; padding: 12px; margin: 12px 0; }
  .error { color: #b00020; font-weight: 600; }
  .notice { color: #0a6b2d; font-weight: 600; }
  .message { font-size: 1.2em; font-weight: 700; padding: 8px; border: 2px solid #333; display: inline-block; }
  table { border-collapse: collapse; width: 100%; }
  th, td { text-align: left; border-bottom: 1px solid #eee; padding: 6px; }
  label { display: block; margin: 6px 0; }
  .soldout { color: #b00020; font-weight: 700; }
</style>
</head>
<body>
<header><a class="brand" href="/">Catraca</a> ${nav}</header>
<main>
${body}
</main>
</body>
</html>`.toString();
}
