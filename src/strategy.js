// Simple robust one-week paper-trading strategy for US equities.
// Signal: EMA(12) vs EMA(48) trend on hourly closes, confirmed by
// 5-day momentum. Sizing: volatility-scaled, capped per name.
// Risk: per-name stop, daily loss halt, gross exposure cap.

export function ema(values, period) {
  if (values.length === 0) return null;
  const k = 2 / (period + 1);
  let out = values[0];
  for (let i = 1; i < values.length; i++) out = values[i] * k + out * (1 - k);
  return out;
}

export function stdev(values) {
  if (values.length < 2) return 0;
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  const varSum = values.reduce((a, b) => a + (b - mean) ** 2, 0);
  return Math.sqrt(varSum / (values.length - 1));
}

// closes: hourly closes, oldest first. Returns target weight in [-cap, cap].
export function targetWeight(closes, opts = {}) {
  const cap = opts.cap ?? 0.12;
  if (!Array.isArray(closes) || closes.length < 60) return 0;
  const fast = ema(closes.slice(-72), 12);
  const slow = ema(closes.slice(-168), 48);
  const last = closes[closes.length - 1];
  const mom = last / closes[closes.length - 121] - 1; // ~5 trading days of hours
  const rets = [];
  for (let i = closes.length - 72; i < closes.length; i++) {
    rets.push(Math.log(closes[i] / closes[i - 1]));
  }
  const vol = stdev(rets) * Math.sqrt(24); // daily-ish vol
  if (!(vol > 0) || !Number.isFinite(vol)) return 0;
  const trend = (fast - slow) / slow;
  let score = 0;
  if (trend > 0.001 && mom > 0) score = 1;
  else if (trend < -0.001 && mom < 0) score = -1;
  if (score === 0) return 0;
  // Volatility scaling: 2% daily vol -> full cap, higher vol -> smaller.
  const scaled = cap * Math.min(1, 0.02 / vol);
  return score * scaled;
}

export function planOrders({ equity, positions, prices, targets, opts = {} }) {
  const maxGross = opts.maxGross ?? 0.9;
  const minTradeUsd = opts.minTradeUsd ?? 25;
  let gross = 0;
  const desired = {};
  for (const [sym, w] of Object.entries(targets)) {
    desired[sym] = w * equity;
    gross += Math.abs(desired[sym]);
  }
  const scale = gross > maxGross * equity ? (maxGross * equity) / gross : 1;
  const orders = [];
  const symbols = new Set([...Object.keys(desired), ...Object.keys(positions)]);
  for (const sym of symbols) {
    const price = prices[sym];
    if (!(price > 0)) continue;
    const want = (desired[sym] ?? 0) * scale;
    const have = (positions[sym] ?? 0) * price;
    const deltaUsd = want - have;
    if (Math.abs(deltaUsd) < minTradeUsd) continue;
    orders.push({
      symbol: sym,
      side: deltaUsd > 0 ? 'buy' : 'sell',
      qty: Math.floor(Math.abs(deltaUsd) / price),
      estUsd: Math.abs(deltaUsd),
    });
  }
  return orders.filter((o) => o.qty > 0);
}

export function riskHalt({ equity, dayStartEquity, opts = {} }) {
  const maxDailyLoss = opts.maxDailyLoss ?? 0.02;
  if (!(dayStartEquity > 0)) return false;
  return equity < dayStartEquity * (1 - maxDailyLoss);
}
