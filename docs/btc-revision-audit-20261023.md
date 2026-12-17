# BTC 1h / 4h Development Audit and V2 Experiment

Scope: BTCUSDT Bybit spot only. All figures below are descriptive development
results, selected after viewing the V1 reports. They are not independent proof.

## Findings

- The selected 1h squeeze configuration made $485.12 gross, paid $175.61 fees
  and $35.12 modeled slippage, leaving $274.39 net over two development years.
  Costs consumed about 43% of gross profit. Its family failed rolling OOS gates.
- On 4h, selected trend and adaptive variants made only 21 and 18 trades over
  two years. This is insufficient evidence. A zero OOS trade count means the
  training selector chose cash, not that the engine cannot trade.
- For selected 4h trend entry checks, 38 bars were blocked only by volume-flow,
  33 only by reclaim timing, and 23 only by candle confirmation. These are
  counterfactual condition counts, not extra obtainable trades.
- Removing volume filters generally worsened development results. V2 retains
  them rather than choosing more signals at the expense of quality.
- Divergence exits were sometimes costly or premature, but also protected
  profitable moves. V2 compares a conditional exit rather than deleting it.
- The detailed cost totals reconcile gross less fees/slippage to net within
  rounding tolerance. Audit excursion statistics use signal-bar best closes,
  not intrabar highs and not a claim of obtainable maximum profits.

Machine-readable audits live under `reports/research-campaigns/` as
`btc-1h-audit-20261023.json` and `btc-4h-audit-20261023.json`.

## Predeclared V2 Grid

- 1h squeeze: recent squeeze window 8 vs 16 completed bars.
- 4h trend/adaptive: EMA20 pullback touch within 2 vs 4 bars (including current
  fully closed signal bar). All other entry checks remain unchanged.
- Cross each with baseline vs profit-structure divergence exit: the latter
  requires at least 0.5 initial-risk gain and a close below EMA20. Protective
  stops, time exits and EMA50/momentum failure remain available.
- ATR stops 2.2 vs 3; original selective candle, volume and context filters.
- 8 hourly + 16 four-hour configurations = 24 hypotheses; 120 training
  evaluations over rolling fits plus final development fits, followed by 12
  development-only feature ablations. No automatic retuning after those results.

V2 reuses the verified frozen spot history and unopened reserved periods in
new directories, with new code hashes. It does not modify V1 engines, the 15m
engine, candidate states, risk limits, fees or minimum sample gates. No live
orders or leverage. Reserved validation/holdout require explicit eligible-stage
execution and are not opened by the worker.

One hidden identity-tracked worker runs the historical stages sequentially,
then observes fixed hypotheses on closed future candles every 15 minutes. Both
forward starts are fixed before historical processing. Six hours can complete
computations but cannot establish a statistically useful forward track record.

```powershell
node tests/btc_revision_rules.js
node tests/btc_revision_engine.js
powershell -NoProfile -File scripts/start-btc-revision.ps1
```

Progress: per-experiment `development-progress.jsonl`, `development.json`,
`ablation.json`, `watch-status.json` and `research-observer-ledger.jsonl`.
Supervisor summary: `reports/research-campaigns/btc-revision-summary.json`.
Existing workers remain separate and their prior results are preserved.
