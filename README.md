# predicted-stocks-week bot

A simple, robust paper-trading bot for a one-week US equities race on
predicted.gg, built for the make.fun bounty
`predicted-stocks-week-01`.

## Strategy

- Universe: liquid large caps and index ETFs (SPY, QQQ, AAPL, MSFT,
  NVDA, AMZN, GOOGL, META, AVGO, TSLA), configurable via `UNIVERSE`.
- Signal: EMA(12) vs EMA(48) trend on hourly closes, confirmed by
  roughly 5-day momentum; flat when they disagree.
- Sizing: volatility-scaled, capped at 12% of equity per name,
  90% gross exposure cap.
- Risk: 2% daily loss halt, minimum trade size to avoid churn.

## Run it

```sh
node --test          # unit tests, zero dependencies
node src/bot.js      # dry-run: prints planned orders, places nothing
PREDICTED_API_KEY=... LIVE=1 node src/bot.js   # live paper trading
```

The API key is read from the environment only and is never stored in
this repository. Node.js 22+ required.
