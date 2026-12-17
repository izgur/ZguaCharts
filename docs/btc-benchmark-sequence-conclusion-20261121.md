# BTC 4h Benchmark Sequence Conclusion

Completed November 21, 2026, Europe/Ljubljana. This closes the authorized benchmark
variation sequence. No additional lag, rebalance frequency, exposure multiplier,
indicator grid, observer or strategy search is automatically launched.

## Final Comparison

BTCUSDT spot, unchanged intended/tested 4h breakout. January 1, 2023 through
October 6, 2025 exclusive, UTC. Total period returns, not annualized. Every
comparison uses previously inspected DEVELOPMENT, not independent validation.

| Path | Gross | Fees only | Net | Daily-close DD | Daily volatility | Mean sampled BTC weight |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Unchanged breakout | 9.879% | 7.736% | 7.308% | 2.514% | 0.1180% | 2.964% |
| Original held BTC/cash | 17.214% | 17.192% | 17.187% | 4.196% | 0.2350% | 9.178% |
| Monthly BTC/cash | 6.523% | 6.507% | 6.504% | 0.833% | 0.0680% | 2.769% |
| 24h-lagged breakout exposure | 6.696% | 5.035% | 4.702% | 4.372% | 0.1244% | 2.970% |

Reference assumptions: global Bybit spot taker 0.1% per side, modeled slippage
2 bps per side, separately deducted in net. Actual account fees are unverified.
Gross/fees-only attribute each costed quantity path, not independently resized
frictionless portfolios. No perpetual fees or funding assumptions enter spot.

Original breakout: 110 entries and 110 exits. Held BTC/cash: one round trip.
Monthly control: 35 executions including entry and terminal liquidation.
Lagged control: 1,009 daily target decisions and 435 executions, 230 buys and
205 sells, including liquidation. Round trips and executions are different units;
none of these counts creates new independent research samples.

The lagged control paid 166.142 USDT modeled fees and 33.229 USDT slippage on
10,000 initial capital. Each nonterminal target uses the strategy exposure
observed exactly 86,400 seconds earlier. Initial January 1 exposure uses the
allowed December 31, 2022 observation, never a fabricated zero. Every source
timestamp, target, execution and daily mark is retained with the result receipt.

## What We Learned

The original held passive benchmark's larger return came with pronounced weight
drift and higher realized risk. Monthly rebalancing reduced drift and risk, but
its smaller return did not by itself establish a strategy timing advantage.

The final delayed-copy comparison is more informative descriptively: breakout
earned 2.606 percentage points more net, with very similar sampled average BTC
exposure and slightly LOWER daily volatility than its lagged copy. This pattern
is consistent with original implementation timing mattering on this history.
It is not proof that all of the difference is predictive entry/exit alpha.

The delayed copy embeds the strategy's own decisions, is not an independent or
randomized control, and omits original intraday stops/entries. A one-day shift
changes the exposure path. All questions were motivated by previously inspected
results, and no correction for adaptive lifetime selection or independent
confirmation has been supplied. Daily-close risk and exposure snapshots also do
not capture intraday risk. Do not describe these portfolios as exactly matched.

## Decision

Useful timing remains a PLAUSIBLE, UNCONFIRMED hypothesis. No strategy is
qualified for trading, and no original sample or uncertainty gate is weakened.
The rejected Plan1 batch and single-episode branch remain rejected. This audit
does not reopen their conditional stages or authorize sizing up to chase returns.

Stop benchmark variations here. Continue the separately frozen studies without
tuning or reading their validation early: original assessment no earlier than
December 15 UTC; the separate event protocol only after its December 30 23:00 UTC
window ends. The collection authorization is unchanged. No reserved historical
or final holdout was consumed by this work.

## Verification

Isolated fixtures passed for the exact 24h lag, same-day/future exclusion,
pretrade boundary, terminal timing, post-cost sizing, cash cap, missing evidence,
prefix causality and accounting. The new registration pins all sources and prior
audit/Plan1/input/cell lineage before scoring. Repeat commands preserve completed
reports, and source/result/completion receipts guard reuse. No collector, saved
candidate, old result or frozen protocol source was modified.

Latest artifacts:
`reports/research-campaigns/btc-lagged-exposure-audit-v1/`.
Protocol: `docs/btc-lagged-exposure-audit-v1.md`.
