// F03 — gateway de pagamento simulado (modo padrão). Decide pelo final do cartão; responde de forma assíncrona.

/** Regras do brief: final → [aprovado, atraso mínimo (s), atraso máximo (s)]. */
export const SIMULATED_RULES = {
  '0001': { approved: true, min: 2, max: 5 },
  '0002': { approved: false, min: 2, max: 5 },
  '0003': { approved: true, min: 30, max: 40 },
  '0004': { approved: false, min: 30, max: 40 },
};
export const DEFAULT_RULE = { approved: false, min: 2, max: 5 };

export function ruleFor(cardNumber) {
  return SIMULATED_RULES[String(cardNumber).slice(-4)] ?? DEFAULT_RULE;
}

/**
 * @param {{ delayScale?: number, random?: () => number }} opts
 *   delayScale multiplica o atraso (1 no modo padrão; testes usam 0.001).
 */
export function createSimulatedGateway({ delayScale = 1, random = Math.random } = {}) {
  const timers = new Set();
  return {
    name: 'simulated',
    /** @returns {Promise<{ approved: boolean }>} */
    authorize({ cardNumber }) {
      const rule = ruleFor(cardNumber);
      const seconds = rule.min + random() * (rule.max - rule.min);
      const ms = Math.max(0, Math.round(seconds * 1000 * delayScale));
      return new Promise((resolve) => {
        const t = setTimeout(() => {
          timers.delete(t);
          resolve({ approved: rule.approved });
        }, ms);
        timers.add(t);
      });
    },
    stop() {
      for (const t of timers) clearTimeout(t);
      timers.clear();
    },
  };
}
