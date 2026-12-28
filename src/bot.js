// Live runner for predicted.gg paper trading.
// Dry-run by default: prints planned orders, places nothing.
// Set PREDICTED_API_KEY and LIVE=1 to place orders via the HTTP API.
// The API key is read from the environment only, never stored in the repo.

import { targetWeight, planOrders, riskHalt } from './strategy.js';

const API = process.env.PREDICTED_API_BASE ?? 'https://api.predicted.gg';
const KEY = process.env.PREDICTED_API_KEY ?? '';
const LIVE = process.env.LIVE === '1';
const UNIVERSE = (process.env.UNIVERSE ??
  'SPY,QQQ,AAPL,MSFT,NVDA,AMZN,GOOGL,META,AVGO,TSLA').split(',');

async function api(path, init = {}) {
  const res = await fetch(`${API}${path}`, {
    ...init,
    headers: {
      'content-type': 'application/json',
      ...(KEY ? { authorization: `Bearer ${KEY}` } : {}),
      ...(init.headers ?? {}),
    },
  });
  if (!res.ok) throw new Error(`${path} -> HTTP ${res.status}`);
  return res.json();
}

async function main() {
  if (LIVE && !KEY) throw new Error('LIVE=1 needs PREDICTED_API_KEY');
  const account = KEY ? await api('/v1/account') : { equity: 100000, positions: {} };
  const equity = account.equity ?? account.cash ?? 100000;
  const positions = account.positions ?? {};
  if (riskHalt({ equity, dayStartEquity: account.dayStartEquity ?? equity })) {
    console.log('daily loss halt: no new orders');
    return;
  }
  const prices = {};
  const targets = {};
  for (const sym of UNIVERSE) {
    try {
      const bars = await api(`/v1/stocks/${sym}/bars?timeframe=1h&limit=200`);
      const closes = (bars.bars ?? bars).map((b) => b.c ?? b.close);
      prices[sym] = closes[closes.length - 1];
      targets[sym] = targetWeight(closes);
    } catch (err) {
      console.error(`skip ${sym}: ${err.message}`);
    }
  }
  const orders = planOrders({ equity, positions, prices, targets });
  console.log(JSON.stringify({ live: LIVE, equity, targets, orders }, null, 2));
  if (!LIVE) return;
  for (const order of orders) {
    const placed = await api('/v1/orders', {
      method: 'POST',
      body: JSON.stringify({ symbol: order.symbol, side: order.side, qty: order.qty, type: 'market' }),
    });
    console.log('placed', order.symbol, order.side, order.qty, placed.id ?? '');
  }
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
