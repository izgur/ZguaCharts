# BTCUSDT Research Protocol

This is a separate paper-only path. It does not initialize, reset or promote the
existing paper-multi candidates. Old optimizer output remains exploratory only.

## Fixed Rules

- BTCUSDT, Bybit spot, long-only, no leverage. Perpetual data is not substituted;
  shorts are intentionally disabled until funding and margin models exist.
- 5m OHLCV, verified against venue 15m bars; signal candles derived from 5m.
- 1090 scored days plus 400 15m warmup bars: 730 development, 180 validation,
  180 final holdout. Complete UTC-aligned closed candles only.
- Modeled spot fee 0.1% per side, slippage 0.02% per side. These are conservative
  research assumptions, not a statement of the user's actual exchange fee tier.
- 0.25% initial stop-risk, <=100% cash exposure including entry fee, maximum
  10000 notional, initial capital 10000, one long position at a time.
- Current catalog: 20 configurations across five BTC 15m price-action families;
  see btc15m-strategy-lab.md. The completed predecessor tested 27 configurations
  across three older families. Both are hypotheses, not recommendations.
- Rolling 365-day training / 90-day test windows inside development. Trials log
  all training metrics. Neighboring-parameter median quality selects candidates.
- Flat starts after 400 warmup bars; forced exit at each scored-window end.
  No trade is carried over a training/test boundary; warmup PnL is not scored.
- Aggregate OOS >=100 trades, PF >=1.2, DD <=15%, positive median window, positive
  net return, <=50% gross-profit concentration in one trade/window, and positive
  fifth-percentile week-block bootstrap PnL. Validation and holdout each also need
  >=30 trades and positive independent-period performance. No gates auto-relax.
- Stress doubles modeled fees/slippage, and separately delays fills by a complete
  15m bar. The frozen candidate must remain positive with <=15% DD.
- Fixed-capital window PnL is added rather than misrepresented as compounded.
- Holdout requires passed validation and is consumed BEFORE evaluation. A crash
  consumes its attempt too. Failed holdouts must not be retuned or re-run.
- The historical reserved dates may overlap earlier project experiments. They are
  isolated from THIS protocol's selection, not provably never seen in any prior
  research. Only future forward-paper observations provide genuinely new market
  evidence; a passed historical holdout alone is not proof of an unseen edge.

## Commands

Run from the project root. Choose UTC boundaries aligned to 15 minutes. Example
dates below reserve a finished interval and include enough warmup history.

```powershell
npm run research:btc-protocol -- readiness --from 2023-10-01T00:00:00Z --to 2026-10-01T00:00:00Z
npm run research:btc-protocol -- prepare --dataset reports/research-campaigns/btc-spot-v1 --from 2023-10-01T00:00:00Z --to 2026-10-01T00:00:00Z --fetch true
npm run research:btc-protocol -- develop --dataset reports/research-campaigns/btc-spot-v1
npm run research:btc-protocol -- validate --dataset reports/research-campaigns/btc-spot-v1
npm run research:btc-protocol -- holdout --dataset reports/research-campaigns/btc-spot-v1
npm run research:btc-protocol -- paper-plan --dataset reports/research-campaigns/btc-spot-v1
npm run research:btc-protocol -- paper-start --dataset reports/research-campaigns/btc-spot-v1
npm run research:btc-protocol -- paper-tick --dataset reports/research-campaigns/btc-spot-v1
```

Alternatively prepare with `--input path/to/spot-5m.json --venue path/to/spot-15m.json`.
Inputs must be Bybit spot data from the declared interval. No candle is fabricated
and no missing interval is silently trimmed. Network download uses bounded pages,
timeouts and retries. Gaps, instrument ambiguity, invalid prices or disagreement
with venue 15m prices reject the dataset.

Each dataset has frozen policy, exact UTC splits, coverage, candle hashes and code
hash. Changing engine/protocol code invalidates that experiment. Stage receipts
detect modified reports. Stages have exclusive one-time start markers; concurrent
or repeated attempts fail. Never copy a dataset directory to bypass a consumed
holdout. Hashes protect against accidental edits, not a malicious file owner.

Prepare and development can be expensive. `readiness` runs no search. The current
linear cache is useful only to diagnose coverage and must not be used as spot.

## Forward Paper

Only a passed final holdout produces a forward-paper plan. It requires at least
84 days AND 30 trades of forward observation, with fills, missed signals, fees
and slippage recorded against the simulated assumptions. No plan enables real
orders or overwrites the existing paper watcher. Until a candidate qualifies,
there is no strategy eligible to advance to that stage.

`paper-start` freezes a future forward start and separate candidate receipt.
`paper-tick` downloads only closed BTC spot candles, recomputes the forward model
from that fixed start and appends a separate ledger. It never touches paper-multi
states. Run it periodically after qualification. It records model fills, not
actual exchange orders; real observed fill/slippage calibration remains a review
requirement. Meeting the time/trade minimum requests review, not live approval.

## Verification

`npm run test:btc-protocol` exercises missing-data rejection, accounting,
chronology, risk limits, training/test separation, reserved-period exclusion,
policy gates and write-once artifacts. Existing paper checkpoint tests must also
pass before deployment. Synthetic test results are not market evidence.
