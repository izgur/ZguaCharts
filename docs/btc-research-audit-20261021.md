# BTC-only research: audit and next protocol

All future strategy discovery is BTCUSDT-only until the user explicitly changes
scope. The completed multi-asset campaign is retained unchanged as historical
evidence, not as a list of deployment-ready winners. No new search was launched.

## Confirmed Problems

- Lower-timeframe execution is enabled by any nonempty execution series. The
  engine then disables signal-candle protective stops globally, including periods
  before, after, or between available execution bars. Missing execution fills can
  fall back to signal candles. This is not consistently modeled 5m execution.
- Default sizing permits 100000 notional against 10000 starting equity, with no
  mandatory equity-relative exposure cap. Insolvency does not terminate the run.
- A fixed-parameter forensic replay reproduced the historical ETH breakout
  drawdown of 140.6537%, with negative marked equity. The current inputs are mutable
  caches, not an exact archived original dataset; return differences cannot be
  attributed solely to a strategy change.
- Four chronological slices reuse parameters optimized on the entire history.
  They measure sensitivity, not independent walk-forward performance.
- Replacement eligibility is computed before fold and cost-stress evidence is
  attached. It is not an approval gate for independent validation.
- End-of-data close fees and slippage are not generally reconciled back to the
  final equity-curve point. Simple-runner terminal equity has a similar mismatch.
- Ranking heavily rewards full-period return, permitting high-return, excessive
  drawdown configurations to outrank more conservative candidates.
- Reports record a requested period, not immutable input candles and coverage.
  Current BTC 15m cache contains only 2916 bars (about 30 days); this does NOT prove
  that the original campaign used only 30 days. Original snapshots are absent.
- Profit factor was checked: percentage contributions are relative to constant
  initial equity and agree with currency PnL. This is not a confirmed PF defect.

Machine-readable evidence: reports/research-campaigns/15m-anomaly-audit-20261021.json.

## Recommended Sequence

1. Repair and test the simulator before another search. Reject uncovered execution
   intervals rather than silently substituting bars. Require chronological fills,
   closed-bar signals, stop-first ambiguous OHLC handling, and gap-aware fills.
   Reconcile realized PnL, fees, final cash, and equity curve. Fail a research run
   on insolvency or accounting inconsistencies; never hide losses by clamping DD.
2. Freeze one BTCUSDT venue/instrument dataset. Derive 15m signals from complete
   5m candles, verify against venue bars, and archive UTC boundaries, candle hash,
   source, missing-bar report, code version, costs and every tested parameter set.
   Abort on gaps and incomplete bars. No automatic cherry-picking shorter windows.
3. Standardize no-leverage exposure: one position, <=100% of equity including
   fees, 0.25% initial stop-risk target (smaller if exposure-capped). For shorts,
   explicitly model a 1x perpetual instrument, funding and margin rules; otherwise
   test long-only first. No live trading or account leverage changes.
4. Reserve an untouched final time block BEFORE searching. Prefer at least three
   years if complete 5m data is available: first 24 months for development, next
   six months for validation, last six months for final holdout. If insufficient,
   declare insufficient evidence rather than relaxing the gate.
5. Search only three simple BTC families initially: trend breakout, pullback
   continuation, and range mean reversion. Use a small predeclared grid, log every
   trial, and choose broad parameter plateaus rather than the single best return.
6. Within development, use rolling training windows and later nonoverlapping test
   windows. Select parameters on training ONLY; preserve warmup history, never
   score warmup returns, and purge overlapping position horizons at boundaries.
   Freeze the selection rule before inspecting validation.
7. Predeclare research gates: positive aggregate out-of-sample return after costs,
   PF >=1.2, DD <=15%, positive median test window, no insolvency, >=100 aggregate
   out-of-sample trades, and no single trade/window dominating profits. Report
   uncertainty with time-block resampling; stress 2x fees and slippage, delayed
   fills and funding. These are proposed gates, not guarantees of profitability.
8. Use final holdout once for a frozen finalist; failure means reject, not retune
   on it. Then forward-paper the frozen version for at least 8-12 weeks and enough
   trades to compare fills/costs with simulation. Continue existing paper states
   separately; do not promote or reset them as part of this audit.

## Interpretation

The 55 jobs completed, but completion does not validate their statistics. The
31,750 parameter backtests were exploratory in-sample searches. Repair data and
execution validity first; more optimization on this pipeline would amplify the
same defects and selection bias. No improved profitability is claimed.
