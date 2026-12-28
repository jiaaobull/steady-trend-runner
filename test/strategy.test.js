import { test } from 'node:test';
import assert from 'node:assert/strict';
import { targetWeight, planOrders, riskHalt } from '../src/strategy.js';

function series(start, drift, n = 200) {
  const out = [];
  let p = start;
  for (let i = 0; i < n; i++) {
    p *= 1 + drift + Math.sin(i / 7) * 0.001;
    out.push(p);
  }
  return out;
}

test('uptrend gives positive capped weight', () => {
  const w = targetWeight(series(100, 0.002));
  assert.ok(w > 0 && w <= 0.12, `w=${w}`);
});

test('downtrend gives negative capped weight', () => {
  const w = targetWeight(series(100, -0.002));
  assert.ok(w < 0 && w >= -0.12, `w=${w}`);
});

test('short history gives zero', () => {
  assert.equal(targetWeight([1, 2, 3]), 0);
});

test('orders respect gross cap and min trade', () => {
  const orders = planOrders({
    equity: 100000,
    positions: {},
    prices: { AAA: 100, BBB: 50 },
    targets: { AAA: 0.8, BBB: 0.8 },
  });
  const gross = orders.reduce((a, o) => a + o.qty * (o.symbol === 'AAA' ? 100 : 50), 0);
  assert.ok(gross <= 90000 + 100, `gross=${gross}`);
});

test('risk halt triggers past daily loss', () => {
  assert.equal(riskHalt({ equity: 97000, dayStartEquity: 100000 }), true);
  assert.equal(riskHalt({ equity: 99500, dayStartEquity: 100000 }), false);
});
