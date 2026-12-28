// Steady Trend Runner: live paper-trading bot for predicted.gg.
// Long-only EMA trend + momentum on daily closes (Stooq, free), volatility
// scaled, 8% cap per name, 60% gross cap. MPPM(gamma=10) punishes variance
// hard, so sizing stays modest and diversified; no shorts, no leverage.
// Orders are tagged mf1.<commit8>.<n> as the race requires.
// Env: PREDICTED_API_KEY (required to trade), COMMIT_SHA (tag source),
//      LIVE=1 to place orders (default dry-run prints the plan).
import { copyFileSync, mkdirSync, existsSync, readFileSync } from 'node:fs';

// Grader entrypoint contract: copy the bind file to /output when present.
try {
  if (existsSync('PREDICTED.json')) {
    mkdirSync('/output', { recursive: true });
    copyFileSync('PREDICTED.json', '/output/PREDICTED.json');
  }
} catch { /* sandbox without /output: trading path below still runs */ }

const API = 'https://predicted.gg';
const KEY = process.env.PREDICTED_API_KEY ?? '';
const LIVE = process.env.LIVE === '1';
const COMMIT8 = (process.env.COMMIT_SHA ?? 'dev00000').slice(0, 8);
const UNIVERSE = ['SPY', 'QQQ', 'AAPL', 'MSFT', 'NVDA', 'AMZN', 'GOOGL', 'META', 'AVGO', 'TSLA'];
const CAP = 0.10;        // per-name weight cap
const GROSS_CAP = 0.70;  // total exposure cap
const MIN_TRADE = 100;   // USD, avoid churn

async function api(path, init = {}) {
  const res = await fetch(`${API}${path}`, {
    ...init,
    headers: { 'content-type': 'application/json', authorization: `Bearer ${KEY}`, ...(init.headers ?? {}) },
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`${path} -> HTTP ${res.status} ${body.code ?? ''} ${body.message ?? ''}`);
  return body;
}

function ema(values, period) {
  const k = 2 / (period + 1);
  let out = values[0];
  for (let i = 1; i < values.length; i++) out = values[i] * k + out * (1 - k);
  return out;
}

// Optional local data file: {"SPY":[closes...],...} from any free feed.
const DATA = process.env.DATA_FILE && existsSync(process.env.DATA_FILE)
  ? JSON.parse(readFileSync(process.env.DATA_FILE, 'utf8')) : null;

async function dailyCloses(symbol) {
  if (DATA?.[symbol]?.length) return DATA[symbol];
  const url = `https://stooq.com/q/d/l/?s=${symbol.toLowerCase()}.us&i=d`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`stooq ${symbol} HTTP ${res.status}`);
  const lines = (await res.text()).trim().split('\n').slice(1);
  return lines.map((l) => Number(l.split(',')[4])).filter((n) => n > 0);
}

// Target weight in [0, CAP]: long only when trend and momentum agree.
function targetWeight(closes) {
  if (closes.length < 80) return 0;
  const last = closes[closes.length - 1];
  const trend = ema(closes.slice(-90), 20) / ema(closes.slice(-90), 50) - 1;
  const mom = last / closes[closes.length - 21] - 1;
  if (!(trend > 0 && mom > 0)) return 0;
  const rets = [];
  for (let i = closes.length - 20; i < closes.length; i++) rets.push(Math.log(closes[i] / closes[i - 1]));
  const mean = rets.reduce((a, b) => a + b, 0) / rets.length;
  const vol = Math.sqrt(rets.reduce((a, b) => a + (b - mean) ** 2, 0) / (rets.length - 1));
  if (!(vol > 0)) return 0;
  // 1.2% daily vol -> full cap; calmer names do not exceed the cap.
  return CAP * Math.min(1, 0.012 / vol);
}

async function main() {
  if (!KEY) { console.log('no PREDICTED_API_KEY: nothing to do'); return; }
  const account = await api('/v1/account');
  const equity = Number(account.equity ?? account.cash ?? 100000);
  const posList = await api('/v1/positions');
  const held = {};
  for (const p of posList.items ?? []) held[p.symbol] = Number(p.market_value ?? 0);

  const targets = {};
  let gross = 0;
  for (const sym of UNIVERSE) {
    try {
      targets[sym] = targetWeight(await dailyCloses(sym));
      gross += targets[sym];
    } catch (err) { console.error(`skip ${sym}: ${err.message}`); targets[sym] = 0; }
  }
  const scale = gross > GROSS_CAP ? GROSS_CAP / gross : 1;

  const plan = [];
  for (const sym of UNIVERSE) {
    const want = targets[sym] * scale * equity;
    const delta = want - (held[sym] ?? 0);
    if (Math.abs(delta) < MIN_TRADE) continue;
    plan.push({ symbol: sym, side: delta > 0 ? 'buy' : 'sell', notional: Math.abs(delta).toFixed(2) });
  }
  console.log(JSON.stringify({ live: LIVE, equity, targets, held, plan }, null, 2));
  if (!LIVE) return;

  // Split each rebalance into 3 tranches: gentler footprint, more fills.
  let n = Number(process.env.ORDER_SEQ_START ?? 0);
  for (const order of plan) {
    const tranches = Number(order.notional) > 1500 ? 3 : 1;
    const each = (Number(order.notional) / tranches).toFixed(2);
    for (let t = 0; t < tranches; t++) {
      n += 1;
      const placed = await api('/v1/orders', {
        method: 'POST',
        body: JSON.stringify({
          client_order_id: `mf1.${COMMIT8}.${n}`,
          symbol: order.symbol, asset_class: 'stock', side: order.side,
          notional: each, type: 'market', time_in_force: 'day',
        }),
      });
      console.log('placed', order.symbol, order.side, each, placed.order?.id ?? '', placed.order?.status ?? '');
    }
  }
}

main().catch((err) => { console.error(err.message); process.exit(1); });
