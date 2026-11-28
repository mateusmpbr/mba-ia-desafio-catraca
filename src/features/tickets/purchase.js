// F03 — compra de um ingresso (R06, R07). Usada pela vitrine e pela API de parceiros (F04).
import { transaction } from '../../db/index.js';
import { newId, newTicketCode } from '../../lib/ids.js';
import { isValidEmail } from '../../lib/format.js';
import { getEvent } from '../events/repo.js';
import { insertTicket } from './repo.js';
import { occupiedSeats } from './seats.js';

export const isValidCardNumber = (v) => typeof v === 'string' && /^\d{16}$/.test(v);

/**
 * Ordem de verificação (igual ao contrato da API): invalid_request → event_not_available → sold_out.
 * Contagem de ocupadas e INSERT acontecem numa transação BEGIN IMMEDIATE síncrona: nenhuma outra compra
 * intercala entre elas (thread único + node:sqlite síncrono), e o gatilho do banco é a última barreira.
 * O gateway é acionado depois do COMMIT, sem ser aguardado: a compra responde pendente na hora.
 *
 * @returns {{ ok: true, ticket } | { ok: false, error: 'invalid_request' | 'event_not_available' | 'sold_out' }}
 */
export function purchaseTicket(deps, { eventId, buyerEmail, cardNumber, userId = null, channel }) {
  const { db } = deps;
  if (!isValidEmail(buyerEmail) || !isValidCardNumber(cardNumber) || !['web', 'partner'].includes(channel)) {
    return { ok: false, error: 'invalid_request' };
  }

  let result;
  try {
    result = transaction(db, () => {
      const event = getEvent(db, eventId);
      if (!event || event.status !== 'published') return { ok: false, error: 'event_not_available' };
      if (occupiedSeats(db, eventId) >= event.capacity) return { ok: false, error: 'sold_out' };
      for (let attempt = 0; ; attempt++) {
        try {
          const ticket = insertTicket(db, {
            id: newId('tkt'),
            eventId,
            userId,
            buyerEmail: buyerEmail.toLowerCase(),
            channel,
            code: newTicketCode(),
            priceCents: event.priceCents,
            cardLast4: cardNumber.slice(-4),
          });
          return { ok: true, ticket };
        } catch (err) {
          if (attempt < 5 && /UNIQUE constraint failed: tickets\.code/.test(err.message)) continue;
          throw err;
        }
      }
    });
  } catch (err) {
    if (/sold_out/.test(err.message)) return { ok: false, error: 'sold_out' };
    throw err;
  }

  if (result.ok) deps.payments.submit(result.ticket, cardNumber);
  return result;
}
