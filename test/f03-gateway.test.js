import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSimulatedGateway, ruleFor } from '../src/features/tickets/gateway.js';

test('tabela de finais do gateway simulado (AC-F03.4, R08)', () => {
  assert.deepEqual(ruleFor('4000000000000001'), { approved: true, min: 2, max: 5 });
  assert.deepEqual(ruleFor('4000000000000002'), { approved: false, min: 2, max: 5 });
  assert.deepEqual(ruleFor('4000000000000003'), { approved: true, min: 30, max: 40 });
  assert.deepEqual(ruleFor('4000000000000004'), { approved: false, min: 30, max: 40 });
  assert.deepEqual(ruleFor('4000000000000009'), { approved: false, min: 2, max: 5 });
});

test('atraso respeita o intervalo, escalado (min e max do random)', async () => {
  for (const [card, random, expectedMs, approved] of [
    ['4000000000000001', () => 0, 20, true],
    ['4000000000000001', () => 0.999999, 50, true],
    ['4000000000000004', () => 0, 300, false],
    ['4000000000000003', () => 0.999999, 400, true],
    ['4000000000000007', () => 0.5, 35, false],
  ]) {
    const gw = createSimulatedGateway({ delayScale: 0.01, random });
    const t0 = performance.now();
    const r = await gw.authorize({ ticketId: 't', cardNumber: card });
    const elapsed = performance.now() - t0;
    assert.equal(r.approved, approved, card);
    assert.ok(elapsed >= expectedMs - 5 && elapsed < expectedMs + 60, `${card}: ${elapsed}ms ~ ${expectedMs}ms`);
  }
});

test('modo padrão (escala 1): atraso real entre 2 e 5 s para 0001', async () => {
  let captured;
  const realSetTimeout = globalThis.setTimeout;
  globalThis.setTimeout = (fn, ms) => {
    captured = ms;
    return realSetTimeout(fn, 0);
  };
  try {
    await createSimulatedGateway({ delayScale: 1 }).authorize({ cardNumber: '4000000000000001' });
    assert.ok(captured >= 2000 && captured <= 5000, String(captured));
    await createSimulatedGateway({ delayScale: 1 }).authorize({ cardNumber: '4000000000000003' });
    assert.ok(captured >= 30000 && captured <= 40000, String(captured));
  } finally {
    globalThis.setTimeout = realSetTimeout;
  }
});

test('stop() cancela respostas pendentes', async () => {
  const gw = createSimulatedGateway({ delayScale: 1 });
  let resolved = false;
  gw.authorize({ cardNumber: '4000000000000001' }).then(() => (resolved = true));
  gw.stop();
  await new Promise((r) => setTimeout(r, 30));
  assert.equal(resolved, false);
});
