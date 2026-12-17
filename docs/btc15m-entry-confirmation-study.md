# BTCUSDT 15m confirmation study

Paper-only. BTCUSDT spot, 15m setup, real Bybit 5m execution. Existing saved
candidates, core source files and reserved evaluation dates are untouched.

## Frozen design

`scripts/btc15m_entry_study.js` clones the existing exit-lab snapshot into
`reports/research-campaigns/btc15m-entry-confirmation-v1/engine` and applies a
guarded adapter only inside that clone. Input, runner and engine hashes are saved
in `plan.json` and checked on resume. There is no promotion or live-order path.

Four existing selective entries (trend/squeeze, ATR2.2/3) each have three modes:

- Immediate: original next-open entry, unchanged control.
- Fixed delay: next 5m open after waiting one completed 5m bar, no price filter.
- Confirmation: intended `Btc15mPullbackReclaimV2` or
  `Btc15mBreakoutAcceptanceV2`, not claims of optimality.

Pullback: within the first two completed 5m bars after the setup closes, require
a green candle closing above the setup's EMA20 and above the preceding 5m high.
For the first candidate bar the preceding high is the setup candle high (also
the final 5m high is no higher than this), deliberately requiring a stronger
reclaim. Fill at the following real 5m open; otherwise expire after ten minutes.

Breakout: first and second completed 5m closes must both remain above the
15m setup's prior-20-bar high. A first-close failure cancels immediately, without
later resurrection. Fill at the third 5m open, ten minutes after setup close.

Stops/targets remain the original distances based on the closed 15m signal ATR,
anchored at actual fill. Risk, fees and slippage are unchanged; confirmation does
not fill at an earlier price. Whole portfolio simulations are rerun, including
changed position occupancy. All raw flat-state setup opportunities are recorded
independently of occupancy and compared between modes.

Period: final 180 development days ending exclusively 2025-10-06 UTC; first
120 days versus later 60. Both blocks have been reused and are NOT a holdout.
Initial equity 10,000 per block, risk0.25%, fees0.1% and slippage0.02% each side.
Screening requires at least30 trades and positive net in each block, which is
only a minimum screening condition, not sufficient evidence for promotion.

## First completed results

Returns below are percentages of initial equity, not raw price changes.

| Entry / stop | Immediate first / later | Delay first / later | Confirm first / later | Confirm trades |
|---|---|---|---|---|
| Pullback /2.2 | -1.74 /-0.50 | -2.76 /-0.63 | -0.96 /+0.66 |17 /3|
| Pullback /3 | -1.12 /-1.27 | -1.14 /-1.19 | -0.90 /+0.50 |17 /3|
| Squeeze /2.2 | -6.21 /+0.77 | -6.58 /-0.84 | -5.47 /-0.61 |29 /15|
| Squeeze /3 | -3.89 /+0.38 | -4.28 /-0.45 | -3.56 /-0.07 |29 /15|

No variant qualifies. Pullback confirmation is a useful diagnostic improvement,
not a profitable finding: the later positive result rests on only three trades.
Squeeze acceptance misses enough price movement to erase the later-block edge;
waiting itself is costly. Do not tighten thresholds repeatedly on these blocks.

## Spot-flow collection

`scripts/start-btc-spot-flow.ps1` starts one hidden identity-verified worker,
`scripts/collect_btc_spot_flow.js`, for seven days. It connects only to the public
Bybit SPOT endpoint for BTCUSDT trades and depth50. No credentials, account data,
orders, leverage or other symbols are used. Existing linear collector unchanged.

Storage: local `reports/market-flow-spot`, not Neon. Minute aggregates include
buy/sell notional, signed notional, event/receive times, trade count, sampled
spread and depth imbalance within10bps of mid. Book sampling is bounded to1Hz;
no raw depth stream is retained. Snapshot/delta reconstruction, deletes, trade-ID
deduplication, reconnect resets and partial-minute flags are implemented. Late
trades beyond2min are discarded; no zero-volume data is fabricated for gaps.
Status is written every10s. First minutes, reconnect minutes and unfinished
minutes must be excluded from inference. RPI liquidity is absent from this feed.
Collection stops after seven days; no automatic historical file deletion.

This new data cannot validate 2025 entries retrospectively. First assess coverage
and spread/depth quality; then preregister a small forward paper test with
completed flow windows. Calendar and cross-venue archived features remain later
stages, not dependencies downloaded or integrated in this first study.

## Commands

`node tests/btc15m_entry_study.js`

`node scripts/btc15m_entry_study.js`

`node scripts/summarize_btc15m_entry_study.js`

`powershell -NoProfile -ExecutionPolicy Bypass -File scripts/start-btc-spot-flow.ps1`

`summary.json` includes opportunity counts, missed profitable control signals,
top-five-win concentration, drawdown and weekly realized P&L. Weekly numbers are
descriptive, not a statistical significance claim. Absent control entries can
also result from occupancy changes; they are not all explicit rejected setups.
