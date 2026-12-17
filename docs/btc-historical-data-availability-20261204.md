# Historical data availability - December4 2026

Six input classes for this project; these are not six strategies or percentages
of every possible trading idea. All six registered historical-queue candidates
use class1 and require no live-data wait. BTCUSDT-only discovery,4h signals.

| Class | State | Interpretation |
|---|---|---|
| Price and volume candles | Ready locally | Verified4h signals and contiguous5m execution, Jan2022-Oct6 2025 development; RSI, MA, bands, ATR and channel features derivable |
| Funding | Historical API available, new dataset not audited | Derivative funding context, not a reason to block candle research; publication timing and venue/instrument scope still need audit |
| Open interest | Historical API available, new dataset not audited | Derivative position context; available history/coverage/causal timestamping must be checked before scoring |
| Tick-level trade flow | Bybit documents downloadable historical archives; required-window coverage not audited | Historical trade archives are an option, but recent-trade endpoints alone are not a verified multi-year archive |
| Full order-book event/depth history | Required archive not established | REST snapshot endpoint is not a reconstruction of past order events; vendor/archive coverage may exist and needs verification |
| Own fill/queue/transport timing | Required historical record absent | Candles or public snapshots cannot establish our past real fills, queue position or receive-time timing; models remain models |

Only class1 is ready for the present new search. Classes2 and3 are accessible in
principle but not certified as complete or causally available on our dates.
Class4 has a documented archive source but is not yet audited. Classes5-6 lack our required verified historical record, rather than being proved globally unobtainable. Recorded live
flow studies remain separate and their reserved outcomes stay unopened.

Primary documentation checked December4:

- https://bybit-exchange.github.io/docs/v5/market/kline
- https://bybit-exchange.github.io/docs/v5/market/history-fund-rate
- https://bybit-exchange.github.io/docs/v5/market/open-interest
- https://bybit-exchange.github.io/docs/v5/market/orderbook
- https://bybit-exchange.github.io/docs/v5/market/recent-trade

Historical availability does not make previously inspected data independent
validation. All existing reservations and the Dec30 23UTC collection cap remain.
