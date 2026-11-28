// F03 — orquestra a chamada assíncrona ao gateway e aplica a resposta ao ingresso.
import { applyGatewayResult, listPendingTickets } from './repo.js';

export function createPaymentProcessor({ db, gateway, logger = console }) {
  let stopped = false;
  const inflight = new Set();

  function submit(ticket, cardNumber) {
    let call;
    try {
      call = Promise.resolve(gateway.authorize({ ticketId: ticket.id, amountCents: ticket.priceCents, cardNumber }));
    } catch (err) {
      call = Promise.reject(err);
    }
    const p = call
      .then((result) => {
        if (stopped) return;
        applyGatewayResult(db, ticket.id, Boolean(result?.approved));
      })
      .catch((err) => {
        if (!stopped) logger.error?.(`gateway falhou para ${ticket.id}:`, err);
      })
      .finally(() => inflight.delete(p));
    inflight.add(p);
    return p;
  }

  return {
    submit,
    /** Reenvia ao gateway (simulado) os ingressos que ficaram pendentes num desligamento. */
    start() {
      stopped = false;
      const pending = listPendingTickets(db);
      for (const t of pending) submit(t, `000000000000${t.cardLast4}`);
      return pending.length;
    },
    stop() {
      stopped = true;
      gateway.stop?.();
    },
    /** Para testes: espera todas as respostas em andamento. */
    async drain() {
      while (inflight.size) await Promise.all([...inflight]);
    },
  };
}
