# BTCUSDT 4h Breakout Time-Cap Comparison V1

Authorized November28 2026 as the next separate bounded historical investigation.
One candidate, Btc4hBreakoutNoTimeCapV1, versus Btc4hPlan1BreakoutControlV1.
The intended/tested signal timeframe is4h, not proven optimal. No grid.

Question: does mandatory liquidation after48 completed4h bars truncate a breakout
that is otherwise protected? Removing only that forced exit might preserve trends
or might worsen losses, capital occupancy and entry availability. The positive
saved time-exit bucket is descriptive, not evidence for either causal answer.
The earlier aligned MOMENTUM exit changed a channel rule and retained the time
cap; this experiment changes only the BREAKOUT time cap. It does not reopen that
rejected version. No assumption of improvement, attainable excursion or free fill.

Entries, Donchian20 exit, minimum2-bar rule hold, initial2.2ATR stop,5.5ATR target,
trailing/breakeven, cooldown, risk0.25%, initial10,000 and cash/notional caps remain
unchanged. Only the candidate delegates the close-signal exit with maxHoldBars set
to Number.MAX_SAFE_INTEGER; the engine's protective logic and all engine parameters
remain unchanged. End-of-input liquidation remains costed under its documented
timestamp convention. Adverse gaps can exceed the initial stop-risk target.

Before scoring, source-pin the rules, runner, tests, parent lineage, data-map report,
isolated engine and input. Verify full contiguous5m coverage and4h aggregation.
Use ONLY the existing BTCUSDT Bybit spot snapshot, January1 2022 through October6
2025 exclusive, with existing600-bar warmup. This is reused DEVELOPMENT. No later
candles, combined datasets, raw flow journals or reserved outcomes may be opened.
No unreserved independent historical confirmation period has been established.

Eight market evaluations maximum: unchanged control and one candidate, each with
base assumed global spot0.1%/side fee plus2bps/side slippage; doubled fee/slippage;
one extra4h entry-delay bar at base costs; EU0.25%/side fee sensitivity. Actual
account fees unverified. Gross/fees-only retain the same costed sizing path.
Disclose all scenarios/counts, total initial-capital return and intrabar-risk DD.

All FOUR controls must exactly reproduce saved metrics AND trades BEFORE candidate
scoring. The isolated engine must pass accounting, causal-entry, gap/stop/target,
cash-cap and missing-data fixtures. New time-cap fixtures test the control boundary,
candidate continuation, preserved channel/minimum hold and prefix causality.

Keep >=100 trades, PF>=1.2, DD<=15%, largest winner share<=50%, positive doubled-cost
and delayed net, plus positive absolute AND paired incremental exit-week bootstrap
lower bounds. Use existing deterministic10,000-draw seed20261119 and alpha0.05/8.
These are fixed screening gates, not lifetime multiple-testing correction or
independent evidence. Holding across weeks can retain dependence. A passing
development screen permits manual review only, never trading or automatic promotion.

Sequential hidden/network-disabled children: <=300seconds and1GiB heap per cell,
two-hour batch cap. Every failed/interrupted attempt counts; interrupted cells
require audit, never reset/retry. Completed results verify and preserve. No new
observer, automation, risk increase, collection extension or automatic next batch.
Existing studies, engines, saved candidates and services remain unchanged.

Future confirmation requires separately registered genuinely fresh evidence and
separate applicable authorization, outside all current reservations. Collection
still ends December30 23UTC; this experiment does not consume or repurpose either
prospective validation or any historical/final holdout. Local-only, never Neon.

Commands with ZGUA_LOCAL_ONLY=1:

    node tests/btc_4h_time_cap_v1.js
    node scripts/btc_4h_time_cap_study_v1.js prepare
    node scripts/btc_4h_time_cap_study_v1.js run
