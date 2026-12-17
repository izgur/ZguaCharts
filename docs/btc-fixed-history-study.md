# BTC Fixed-History Study

Purpose: separate signal quality from rolling winner-selection effects without
another search over indicators or thresholds. BTCUSDT Bybit spot only, paper-only.

## Scope

- Scored history starts 2022-01-01 UTC and stops at the existing development
  cutoff, 2025-10-06 UTC. The old validation and final holdout remain unscored.
- Earlier complete 5m spot history is downloaded, including 100 days of 4h
  warmup. Native 1h and 4h OHLC must agree with aggregation. Missing candles,
  substitutions or incomplete periods are rejected rather than silently omitted.
- 1h: eight existing V2 squeeze configurations, plus two simple baselines.
- 4h: sixteen existing V2 trend/adaptive configurations, plus two simple baselines.
- No new parameter grid or winner selection. All 28 configurations are fixed
  before downloads/evaluation and carried through every consecutive 90-day
  window, including the final partial window.
- Also run each configuration continuously across the full scored history to
  reveal effects of artificial window liquidations and capital resets.

## Baselines and Costs

Cash has zero return. Buy-and-hold uses the same modeled entry/exit fees and
slippage, but its 100% exposure is explicitly not risk-matched to the tactics.

Simple trend: EMA50 above EMA200 plus a close crossing above EMA20. Exit below
EMA50. Simple breakout: close above the previous 20-bar high; exit below the
previous 20-bar low. Both use the common 2.2 ATR protective stop, 5.5 ATR target,
trailing/breakeven settings and 48-bar time stop from the existing risk model.

All active tactics and baselines use real 5m execution, next-open fills, 0.1%
fee per side, 0.02% slippage per side, 0.25% risk per trade, at most one long
position and at most 100% cash exposure. No short spot, live orders or leverage.

## Interpretation

The longer history includes earlier market regimes but is not globally unseen
data. Fixed-window results are exploratory diagnostics, not fresh independent
validation. Comparing many fixed configurations still creates selection bias.
The existing evidence gates are reported without lowering sample requirements.
No result automatically promotes a tactic or opens reserved evaluation stages.

## Operation

```powershell
node tests/btc_fixed_study.js
powershell -NoProfile -File scripts/start-btc-fixed-study.ps1
```

The singleton launcher starts one hidden supervisor. Downloads and evaluations
run sequentially; transient failures retry after 15 minutes. Completed per-window
rows can resume under the same frozen code/input hashes, without overwriting
old experiments. Existing forward observers stay independent and unchanged.

Reports live under `reports/research-campaigns/btc-fixed-history-v1/`:

- `plan.json`: predeclared configurations, runner/engine hashes and caveats.
- `execution.receipt.json`: shared 5m coverage and hash.
- `1h/input.receipt.json`, `4h/input.receipt.json`: verified input hashes.
- Per-timeframe `progress.jsonl`, `report.json`, `report.receipt.json`.
- `summary.json`, `status.json`, `worker-status.json`.

The supervisor exits after finishing the study. Forward-observation workers
continue running; a completed batch does not need to consume a permanent process.
