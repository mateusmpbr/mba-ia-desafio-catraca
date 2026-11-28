// F02 — HTML da área do organizador.
import { html, layout, raw } from '../../views/html.js';
import { formatBRL, formatDateTime, toDateTimeLocalValue } from '../../lib/format.js';

export const EVENT_STATUS_LABELS = { draft: 'Rascunho', published: 'Publicado', cancelled: 'Cancelado' };

const NOTICES = {
  created: 'Evento criado como rascunho.',
  updated: 'Evento atualizado.',
  published: 'Evento publicado.',
  cancelled: 'Evento cancelado.',
};

export function eventListPage(user, events) {
  const rows = events.map(
    (e) => html`<tr>
      <td><a href="/org/events/${e.id}">${e.name}</a></td>
      <td>${formatDateTime(e.startsAt)}</td>
      <td>${e.venue}</td>
      <td>${EVENT_STATUS_LABELS[e.status]}</td>
    </tr>`,
  );
  return layout({
    title: 'Área do organizador',
    user,
    body: html`<h1>Meus eventos</h1>
      <p><a href="/org/events/new">+ Criar evento</a></p>
      ${events.length
        ? html`<table id="org-events"><thead><tr><th>Evento</th><th>Início</th><th>Local</th><th>Status</th></tr></thead><tbody>${rows}</tbody></table>`
        : html`<p>Você ainda não criou eventos.</p>`}`,
  });
}

function eventFormFields(values) {
  return html`<label>Nome <input name="name" required maxlength="200" value="${values.name ?? ''}"></label>
    <label>Data e hora de início <input name="startsAt" type="datetime-local" required value="${values.startsAt ?? ''}"></label>
    <label>Local <input name="venue" required maxlength="200" value="${values.venue ?? ''}"></label>
    <label>Lotação <input name="capacity" type="number" min="1" step="1" required value="${values.capacity ?? ''}"></label>
    <label>Preço (R$) <input name="price" inputmode="decimal" required value="${values.price ?? ''}" placeholder="100,00"></label>`;
}

export function newEventPage(user, { error, values = {} } = {}) {
  return layout({
    title: 'Criar evento',
    user,
    body: html`<h1>Criar evento</h1>
      ${error ? html`<p class="error" id="form-error">${error}</p>` : ''}
      <form method="post" action="/org/events">
        ${eventFormFields(values)}
        <button type="submit">Criar rascunho</button>
      </form>
      <p><a href="/org">Voltar</a></p>`,
  });
}

export function eventToFormValues(event) {
  return {
    name: event.name,
    startsAt: toDateTimeLocalValue(event.startsAt),
    venue: event.venue,
    capacity: String(event.capacity),
    price: (event.priceCents / 100).toFixed(2).replace('.', ','),
  };
}

export function managementPage({ user, event, sectionsHtml, notice, error, values }) {
  const editable = event.status !== 'cancelled';
  const noticeText = NOTICES[notice];
  return layout({
    title: event.name,
    user,
    body: html`<p><a href="/org">← Meus eventos</a></p>
      <h1 id="event-name">${event.name}</h1>
      <p>Status: <strong id="event-status">${EVENT_STATUS_LABELS[event.status]}</strong></p>
      <ul>
        <li>Início: ${formatDateTime(event.startsAt)}</li>
        <li>Local: ${event.venue}</li>
        <li>Lotação: <span id="event-capacity">${event.capacity}</span></li>
        <li>Preço: <span id="event-price">${formatBRL(event.priceCents)}</span></li>
      </ul>
      ${noticeText ? html`<p class="notice" id="notice">${noticeText}</p>` : ''}
      ${error ? html`<p class="error" id="form-error">${error}</p>` : ''}
      ${event.status === 'draft'
        ? html`<form method="post" action="/org/events/${event.id}/publish"><button type="submit">Publicar</button></form>`
        : ''}
      ${editable
        ? html`<section class="card" id="edit-event"><h2>Editar evento</h2>
            <form method="post" action="/org/events/${event.id}">
              ${eventFormFields(values ?? eventToFormValues(event))}
              <button type="submit">Salvar alterações</button>
            </form></section>`
        : html`<p id="not-editable">Evento cancelado: não pode ser editado nem republicado.</p>`}
      ${raw(sectionsHtml)}`,
  });
}

export function notFoundPage(user) {
  return layout({ title: 'Evento não encontrado', user, body: html`<h1>Evento não encontrado</h1><p><a href="/org">Voltar</a></p>` });
}

/** Vitrine (P-F02.5): lista eventos à venda; cada item recebe o "widget" de compra de deps.showcase (F03). */
export function showcasePage({ user, events, renderItem, error }) {
  const items = events.map(
    (e) => html`<article class="card event" id="event-${e.id}" data-event-id="${e.id}">
      <h2>${e.name}</h2>
      <p>${formatDateTime(e.startsAt)} · ${e.venue}</p>
      <p>Preço: <strong>${formatBRL(e.priceCents)}</strong></p>
      ${renderItem(e, user)}
    </article>`,
  );
  return layout({
    title: 'Vitrine',
    user,
    body: html`<h1>Vitrine</h1>
      ${error ? html`<p class="error" id="purchase-error">${error}</p>` : ''}
      ${events.length ? items : html`<p>Nenhum evento à venda no momento.</p>`}`,
  });
}
