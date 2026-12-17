# BTC tactics

**Evidence review: December17 2026. Recent development studies, not a lifetime inventory.**
[Goal progress](PROGRESS.md) | [Active versions](docs/research-state.md)

| Family | What is actually tested | State |
|---|---|---|
| 4h Plan1 breakout/trend/momentum | Previous20-bar high; compression median126; positive7/28/84-day momentum; EMA control. Protective2.2ATR stop/5.5ATR target,48-bar cap;0.25% initial stop-risk | Complete; no candidate qualified |
| 4h lifecycle/allocation and mechanism queues | Alternative exits/re-entry/lifecycle and causal BTC/cash target exposure; finite predeclared batches | Complete; [11 tested/11 excluded in final queue](reports/research-campaigns/btc-history-queue-driver-v1/queue-completion-20261216.json); zero review candidates. Not lifetime totals |
| 4h OI/funding context | Fixed lags 4/8/24h; OI expansion or funding filters on breakout | Three OI rules tested; six funding/combined rules excluded before scoring; none passed |
| 4h calendar timing | Each of seven UTC weekdays,48h hold (44h delayed),5% post-cost entry allocation | All seven failed |
| 4h spot activity | Closed-bar up/down sign + low/high close-times-volume versus median28 prior same-time-of-day slots;24h hold (20h delayed),5% allocation | All four hypotheses failed; two controls retained in full report |
| 4h perpetual activity | Same four sign/activity hypotheses + two controls; actual linear trade/mark/funding;24h/20h holds;notional+entry fee<=5% wallet | Pending full data admission;24 fixed cells planned, not new threshold optimization |
| 15m/1h/4h prospective flow/event pressure | Frozen taker/depth and BBO-event-pressure comparisons | Failed/retired; reserved event validation remains unread |

**No summarized study produced a qualified tactic.** Positive base-cost net
does not establish stress robustness, incremental edge or independent validation.
Calendar/activity failed cost/risk/uncertainty gates; OI did not establish
incremental evidence. Full failure lists remain in the original reports.

<details>
<summary>20 saved spot result rows: counts, gross, assumed fees, slippage and net</summary>

BTCUSDT4h spot; Jan1 2022-Oct6 2025 exclusive development; initial capital10,000.
Returns are total initial-capital percentages, not annualized. Gross retains
costed sizing. Assumed global Bybit spot taker0.1%/side; separate2bps slippage/side;
account fees unverified. Full reports retain EU0.25% and stress/delay cases.
N counts completed trades/episodes, not independent samples. Family risk/exposure
differs; this is not a return ranking. Labels abbreviate saved IDs, not rename them.

<!-- strategy-results:start -->
| 4h tactic (family order, not ranking) | N | Gross % | Fees-only % | Slippage % | Net % |
|---|---:|---:|---:|---:|---:|
| Plan1: breakout control | 142 | +8.24 | +5.71 | 0.51 | +5.20 |
| Plan1: compression breakout | 103 | +3.10 | +1.09 | 0.40 | +0.68 |
| Plan1: 7-day momentum | 254 | +11.46 | +7.15 | 0.86 | +6.29 |
| Plan1: 28-day momentum | 239 | +12.42 | +8.41 | 0.80 | +7.60 |
| Plan1: 84-day momentum | 232 | +9.29 | +5.42 | 0.77 | +4.64 |
| Plan1: trend control | 154 | +2.79 | -0.13 | 0.58 | -0.72 |
| OI expansion: 8h lag | 110 | +5.34 | +3.42 | 0.38 | +3.04 |
| OI expansion: 4h lag | 113 | +6.29 | +4.29 | 0.40 | +3.89 |
| OI expansion: 24h lag | 101 | +4.10 | +2.37 | 0.35 | +2.02 |
| Calendar: Saturday | 195 | +0.75 | -1.18 | 0.39 | -1.57 |
| Calendar: Monday | 195 | +4.10 | +2.13 | 0.39 | +1.74 |
| Calendar: Sunday | 195 | +4.16 | +2.19 | 0.39 | +1.80 |
| Calendar: Tuesday | 195 | +4.41 | +2.45 | 0.39 | +2.06 |
| Calendar: Wednesday | 195 | +1.36 | -0.56 | 0.38 | -0.94 |
| Calendar: Thursday | 195 | -1.44 | -3.33 | 0.38 | -3.71 |
| Calendar: Friday | 195 | +0.18 | -1.73 | 0.38 | -2.11 |
| Activity: down / low | 721 | +2.80 | -4.10 | 1.38 | -5.48 |
| Activity: down / high | 708 | +3.20 | -3.62 | 1.36 | -4.99 |
| Activity: up / low | 723 | +1.35 | -5.54 | 1.38 | -6.92 |
| Activity: up / high | 714 | +6.89 | -0.16 | 1.41 | -1.57 |
<!-- strategy-results:end -->

Sources:
[Plan1](reports/research-campaigns/btc-plan1-4h-v1/results.json) |
[OI/context](reports/research-campaigns/btc-4h-context-research-v1/results.json) |
[CalendarV2](reports/research-campaigns/btc-4h-calendar-v2/results.json) |
[Activity](reports/research-campaigns/btc-4h-activity-v1/results.json).
Rows are reconstructed/checked by the offline documentation checker.

</details>

## Pending experiment

Perpetual activity uses actual linear trade/mark/funding inputs, reference
taker0.055%/side + separate2bps slippage/side + signed funding. Account fees/access
remain unverified. Pending N/gross/fees/slippage/funding/net are unavailable,
not zero. See the [frozen protocol](docs/btc-4h-perp-activity-v1.md).
Fixed batch -> independent ledger audit -> every gate -> manual review if earned.
Fresh confirmation needs its own genuinely unreserved registered window.
