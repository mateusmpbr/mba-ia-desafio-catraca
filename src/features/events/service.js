// F02 — regras de evento: validação (R01), lotação x ocupadas (R03), editabilidade (R11).
import { transaction } from '../../db/index.js';
import { newId } from '../../lib/ids.js';
import { parseDateTimeLocal, parseMoneyToCents } from '../../lib/format.js';
import * as repo from './repo.js';

export const MESSAGES = {
  nameRequired: 'Informe o nome do evento.',
  venueRequired: 'Informe o local.',
  startsAtInvalid: 'Informe uma data e hora de início válidas.',
  startsAtPast: 'A data de início precisa estar no futuro.',
  capacityInvalid: 'A lotação precisa ser um número inteiro maior ou igual a 1.',
  priceInvalid: 'O preço precisa ser um valor em reais maior que zero.',
  capacityBelowOccupied: (n) => `A lotação não pode ser menor que as vagas ocupadas (${n}).`,
  notEditable: 'Evento cancelado não pode ser editado.',
  notPublishable: 'Só eventos em rascunho podem ser publicados.',
};

export class DomainError extends Error {
  constructor(message, status = 422) {
    super(message);
    this.status = status;
  }
}

/** Valida e normaliza o formulário de evento. Lança DomainError (422) com a primeira mensagem de erro. */
export function validateEventInput(body, now = new Date()) {
  const name = String(body.name ?? '').trim();
  const venue = String(body.venue ?? '').trim();
  if (!name || name.length > 200) throw new DomainError(MESSAGES.nameRequired);
  const startsAt = parseDateTimeLocal(body.startsAt);
  if (!startsAt) throw new DomainError(MESSAGES.startsAtInvalid);
  if (startsAt.getTime() <= now.getTime()) throw new DomainError(MESSAGES.startsAtPast);
  if (!venue || venue.length > 200) throw new DomainError(MESSAGES.venueRequired);
  const capacityRaw = String(body.capacity ?? '').trim();
  if (!/^\d+$/.test(capacityRaw) || Number(capacityRaw) < 1 || Number(capacityRaw) > 1_000_000) {
    throw new DomainError(MESSAGES.capacityInvalid);
  }
  const priceCents = parseMoneyToCents(body.price);
  if (priceCents === null || priceCents <= 0) throw new DomainError(MESSAGES.priceInvalid);
  return { name, venue, startsAt: startsAt.toISOString(), capacity: Number(capacityRaw), priceCents };
}

export function assertEditable(event) {
  if (event.status === 'cancelled') throw new DomainError(MESSAGES.notEditable, 409);
}

export function createEvent(db, organizerId, body) {
  const input = validateEventInput(body);
  return repo.insertEvent(db, { id: newId('evt'), organizerId, ...input });
}

/** Edita dentro de uma transação síncrona: ocupadas e lotação são lidas e gravadas sem intercalação (R03). */
export function updateEvent(deps, eventId, body) {
  const { db } = deps;
  const input = validateEventInput(body);
  return transaction(db, () => {
    const current = repo.getEvent(db, eventId);
    assertEditable(current);
    const occupied = deps.seats.occupiedSeats(db, eventId);
    if (input.capacity < occupied) throw new DomainError(MESSAGES.capacityBelowOccupied(occupied));
    return repo.updateEventFields(db, eventId, input);
  });
}

export function publishEvent(db, eventId) {
  return transaction(db, () => {
    const current = repo.getEvent(db, eventId);
    if (current.status !== 'draft') throw new DomainError(MESSAGES.notPublishable, 409);
    return repo.markPublished(db, eventId);
  });
}
