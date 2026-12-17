# Historical Entry-Quality Results

Completed 2026-10-30. BTCUSDT spot only, using saved historical 5m data.
No new live-data strategy assessment was launched.

## Engine Audit

All nine hand-calculated fixtures passed across 15m/1h/4h: stop-first when a
5m candle touches stop and target, adverse gap fill, and entry-bar stop.
Independent arithmetic matched all 783 trade records across 54 prior cells:
next-open timing, EMA ATR, quantity, cash exposure, fees, slippage, gross/net
PnL and ending cash. These records include related variants/stresses and are
not 783 independent opportunities.

Important limitations remain: ATR uses EMA rather than Wilder smoothing;
gaps and costs can exceed the nominal risk budget; OHLC does not prove the
intrabar path or available liquidity. Forced endpoint closes are not signals.
The audit found no mismatch in the tested arithmetic, not universal proof of
the engine or real-world execution.

## Entry Quality Without Strategy Exits

Primary horizon is four signal bars, fixed before evaluation. For 15m this
means entry at the next 15m open and exit at the open one hour later. Episodes
are nonoverlapping and use normal modeled costs. Values are average basis
points per unit-cash episode, not account returns; 1 bp equals 0.01%.

| Intended 15m entry | First 120 days | Episodes | Later 60 days | Episodes |
| --- | ---: | ---: | ---: | ---: |
| Existing squeeze control | -32.91 bps | 33 | -3.05 bps | 18 |
| Strong-volume continuation | -21.44 bps | 50 | -5.68 bps | 24 |
| Failed-breakdown reclaim | -23.36 bps | 66 | -13.50 bps | 20 |

All 54 fixed diagnostic cells (nine rules, two blocks, three horizons) are
saved, including sparse 1h/4h results. None of the nine rules passed both
primary-horizon blocks against exact week/regime-matched random and simple
breakout entries plus the doubled-cost absolute-return gate. Unmatchable
benchmarks are reported as unavailable, not replaced by easier comparisons.

The 15m continuation rule's mean gross movement over one hour was only
+2.54 bps in the first block and +18.33 bps in the later block, below normal
round-trip costs of roughly 24 bps. Excursions larger than these endpoints
do not mean those highs were knowable or executable profit-taking points.

## Decision

Conditional exit optimization was skipped because no entry earned it.
The three-policy exit stage is implemented and tested, but no hypothetical
exit profits are presented as real results. The fresh-data protocol proposal
is blocked; no reserved validation/final holdout was accessed and no candidate
was promoted, reset or renamed.

Existing live collectors and paper observers are separate ongoing processes.
They preserve future evidence, not a substitute for historical tests. The next
research change needs a different, falsifiable economic hypothesis, not more
threshold adjustments until these reused blocks look profitable.

Artifacts: `reports/research-campaigns/btc-entry-quality-v1/` contains the
frozen plan, source receipts, engine audit, 54 diagnostic cells, final report
and blocked fresh-data proposal.
