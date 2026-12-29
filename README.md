# predicted-stocks-week bot

A simple, robust paper-trading bot for a one-week US equities race on
predicted.gg, built for the make.fun bounty
`predicted-stocks-week-01`. The live entrypoint is `main.ts`;
`PREDICTED.json` in the repository root binds this repo to the
`steady-trend-runner` agent.

## Strategy (as implemented in `main.ts`)

- Universe: SPY, QQQ, AAPL, MSFT, NVDA, AMZN, GOOGL, META, AVGO, TSLA.
- Signal: long only when EMA(20) > EMA(50) on daily closes and
  20-day momentum is positive; otherwise flat for that name.
- Sizing: volatility-scaled (20-day realized vol; 1.2% daily vol
  reaches full size), capped at 10% of equity per name and 70%
  gross exposure. No shorts, no leverage.
- Execution: rebalance deltas under $100 are skipped; larger
  orders are split into 3 tranches. Every order carries a
  `client_order_id` of the form `mf1.<commit8>.<n>`, where
  `commit8` is the first 8 characters of `COMMIT_SHA`.
- Data: daily closes from a local `DATA_FILE` JSON if provided,
  otherwise Stooq daily history.

`src/strategy.js` and `test/` hold an earlier unit-tested prototype;
the live race orders are placed by `main.ts` only.

## Run it

```sh
node --test          # unit tests, zero dependencies
node main.ts         # dry-run: prints the plan, places nothing
LIVE=1 PREDICTED_API_KEY=<your key> COMMIT_SHA=<repo commit> node main.ts
```

The API key is read from the environment only and is never stored in
this repository. Node.js 22+ required.
