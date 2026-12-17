# BTCUSDT 4h automated historical research queue V2

Authorized December4 2026: a separate bounded historical optimizer, independent
of public-flow collection, sealed prospective studies and earlier rejected versions.
Six rule specifications, fixed before scoring; two coarse alternatives in each
of three mechanisms. RSI14 recovery through30 or40 aboveEMA200 exits atRSI50;
20 or40-close lower2-population-SD band re-entry exits at its rolling mean;
EMA20/50 orEMA50/200 upward transitions exit when fast<=slow. All decisions use
completed4h candles, next5m opens; min2/max48-bar discretionary hold. Existing
2.2ATR stops,5.5ATR targets, trailing/breakeven, cooldown,0.25% initial stop risk,
initial10,000, cash/notional caps remain unchanged. No leverage, orders or Neon.
These broad mechanisms overlap previously explored technical ideas; this is an
explicit new fixed comparison, not independent evidence or a claim of novelty.

One candidate/session/UTC day; first session now, subsequent scheduled sessions.
Two unchanged controls (breakout and28d momentum) are rerun in all four scenarios
before first candidate scoring, then verified/reused. Exact full trade-list AND
metric parity is mandatory. Paired incremental evidence is against momentum28d,
chosen before scoring rather than the weaker historical trend control. All
results disclosed; no retuning, queue expansion or automatic next campaign.

Only pinned Bybit BTCUSDT spot Jan1 2022-Oct6 2025 exclusive DEVELOPMENT;600-bar
warmup and contiguous actual5m execution. No new downloads, later candles,
combined datasets, post-cutoff flow outcomes or reserved history/validation.
Sources/engine/input/admission/parent history are registered before any scoring.
Existing completed Plan1, episode, aligned-exit, pilot and time-cap decisions
remain unchanged. Lifetime trial count is unknown; no global duplicate/selection
correction is claimed. Identical cells in this queue are reused, not rescored.

Four costs/scenarios: spot assumed0.1% fee/side plus2bps slippage/side; double
both; extra4h entry delay at base costs; EU0.25% fee/side plus2bps slippage.
Account fees unverified. Gross/fees-only retain costed sizing, not frictionless
resized portfolios. Show counts and all cost views. Empty cohorts=N/A.

Budget:6 candidates,32 expected unique market cells including8 controls, hard
cap40 including failed attempts. First session<=12 cells, later<=4. Worker<=300s,
1GiB heap,32MiB output; session<=60min. Exclusive locks and immutable attempts,
receipts and daily markers. Orphans/permanent errors need audit; never reset.
Stop after6 sessions or Dec30 23UTC, whichever is first. No active-worker reload.

Gates retained:>=100 trades, PF>=1.2, DD<=15%, single winner<=50% of positive PnL,
positive base/doubled/delayed net, positive absolute AND incremental exit-week
bootstrap lower bounds. Fixed10,000 paired draws, seed20261124,alpha0.05/40.
Unknown lifetime selection and multi-week dependence remain. Results are reused
DEVELOPMENT, not independent validation. No scoring-driven changes to thresholds.
Year/regime/duration/concentration summaries are descriptive, not new filters.
A passing cell is a manual research-review candidate only, never trading-ready.

Automation runs the next registered session only and removes itself after queue
completion/deadline or an unresolved integrity failure. It does not modify the
separate flow monitor. Fresh independent confirmation needs its own registered
and authorized period outside every current reservation; no observer, original
validation reuse or collection extension is authorized by this queue.

With ZGUA_LOCAL_ONLY=1:

    node tests/btc_4h_history_queue_v2.js
    node scripts/btc_4h_history_queue_v2.js prepare
    node scripts/btc_4h_history_queue_v2.js step

## Audited execution repair

V1 stopped before any candidate was scored: its worker allowlist omitted the declared breakout reference. Its four completed momentum controls and one failed control attempt remain immutable. The failure audit is btc-4h-history-queue-repair-20261204/audit.json. V2 changes only execution admission for the two declared controls, adds a regression fixture, and reuses the four audited momentum cells without rerunning them. The six rule definitions, order, thresholds, costs, historical dates and gates are byte-identical sharedV1 rules. Aggregate budget includes the failedV1 attempt:32 successful unique cells plus1 failed attempt expected, hard cap40. FirstV2 session registers12 cells but computes only8; later sessions compute4. No attempt reset or retry, no observation-driven strategy change. Prior versions and their sources are untouched.
