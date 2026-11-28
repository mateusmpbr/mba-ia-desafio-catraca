// Formatação e parsing de valores de domínio. O produto opera em America/Sao_Paulo (UTC−03:00, sem horário de verão).
const OFFSET_MINUTES = -180;
const OFFSET_LABEL = '-03:00';

export function formatBRL(cents) {
  const value = (Number(cents) / 100).toFixed(2);
  const [int, dec] = value.split('.');
  return `R$ ${int.replace(/\B(?=(\d{3})+(?!\d))/g, '.')},${dec}`;
}

/** Converte "R$ 1.234,56", "150,00", "150.5" ou "150" em centavos inteiros. Retorna null se inválido. */
export function parseMoneyToCents(input) {
  if (input === undefined || input === null) return null;
  let s = String(input).trim().replace(/^R\$\s*/i, '');
  if (!s) return null;
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return null;
  const [int, dec = ''] = s.split('.');
  return Number(int) * 100 + Number(dec.padEnd(2, '0'));
}

/** Lê "YYYY-MM-DDTHH:MM" (input datetime-local) como horário de São Paulo; aceita também ISO com offset. */
export function parseDateTimeLocal(input) {
  if (!input) return null;
  const s = String(input).trim();
  let m = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?$/.exec(s);
  if (m) {
    const [, y, mo, d, h, mi, se = '0'] = m;
    const utc = Date.UTC(+y, +mo - 1, +d, +h, +mi, +se) - OFFSET_MINUTES * 60_000;
    const date = new Date(utc);
    // Rejeita datas que "rolaram" (ex.: 31/02).
    const back = toLocalParts(date);
    if (back.y !== +y || back.mo !== +mo || back.d !== +d || back.h !== +h || back.mi !== +mi) return null;
    return date;
  }
  m = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/.exec(s);
  if (m) {
    const date = new Date(s);
    return Number.isNaN(date.getTime()) ? null : date;
  }
  return null;
}

function toLocalParts(date) {
  const local = new Date(date.getTime() + OFFSET_MINUTES * 60_000);
  return {
    y: local.getUTCFullYear(),
    mo: local.getUTCMonth() + 1,
    d: local.getUTCDate(),
    h: local.getUTCHours(),
    mi: local.getUTCMinutes(),
    s: local.getUTCSeconds(),
  };
}

const pad = (n) => String(n).padStart(2, '0');

/** ISO 8601 com o offset de São Paulo, ex.: 2026-12-05T21:00:00-03:00 */
export function toIsoOffset(value) {
  const p = toLocalParts(new Date(value));
  return `${p.y}-${pad(p.mo)}-${pad(p.d)}T${pad(p.h)}:${pad(p.mi)}:${pad(p.s)}${OFFSET_LABEL}`;
}

/** Valor para <input type="datetime-local">, ex.: 2026-12-05T21:00 */
export function toDateTimeLocalValue(value) {
  const p = toLocalParts(new Date(value));
  return `${p.y}-${pad(p.mo)}-${pad(p.d)}T${pad(p.h)}:${pad(p.mi)}`;
}

/** Exibição, ex.: 05/12/2026 21:00 */
export function formatDateTime(value) {
  const p = toLocalParts(new Date(value));
  return `${pad(p.d)}/${pad(p.mo)}/${p.y} ${pad(p.h)}:${pad(p.mi)}`;
}

export function isValidEmail(value) {
  return typeof value === 'string' && value.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}
