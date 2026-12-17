# BTC 4h Aligned Momentum Exit V1

Authorized November24 2026 after the completed trade-failure audit. A separate
bounded exploratory comparison, not a reopening of rejected Plan1, single-episode,
benchmark, or prospective studies. Those reports/decisions remain untouched.

One new candidate: Btc4hMomentum28dAlignedExitV1. Unchanged control:
Btc4hPlan1Momentum28dV1. Both use the same 168-bar positive momentum entries.
Candidate changes ONLY the discretionary Donchian20 exit to nonpositive 168-bar
momentum on completed 4h closes. Equality exits. Minimum2/maximum48-bar hold,
next-open fills, stops, targets, trailing/breakeven, cooldown, sizing and cash caps
remain unchanged. Missing exit features are errors, not fabricated signals.

Motivation is horizon consistency, NOT proof from negative Donchian-exit buckets.
Entry and exit have different jobs; using the same horizon may be WORSE. The
historical audit did not establish a beneficial rule change. This new bounded
test is specifically exploratory and cannot turn reused history into validation.

Only the pinned BTCUSDT spot 4h input covering Jan2022 to Oct6 2025 exclusive,
including existing 600-bar warmup and real5m execution, is permitted. Sources,
parent completion, historical input, isolated engine and admission tests are
registered before any new market cell. No raw flow journals or reserved data.
Network is disabled; live candidates/services and all original engines unchanged.

Eight cells maximum: two rules x base, double-cost, extra4h entry delay and EU
sensitivity. Every control scenario must reproduce the exact saved metrics AND
trade list before any candidate cell. No grid, retries, alternate thresholds,
added timeframe, expanding candidate set, new observer or automatic next stage.
Cells time out after300 seconds; batch cap two hours. Completed cells/attempts
have immutable receipts; interrupted work requires audit, never state reset.

Base costs: assumed global Bybit spot0.1% per side and2bps slippage per side.
Double-cost doubles both. EU fee sensitivity0.25% per side. Actual fees unverified.
Gross/fees-only/net use the same costed sizing path and10,000 initial capital.

Retain >=100 trades, PF>=1.2, DD<=15%, largest winner share<=50%, positive base,
double-cost and delayed net, and positive absolute AND paired incremental weekly
lower bounds. Reuse fixed paired10,000-draw exit-week bootstrap, alpha0.05/8.
This is not lifetime multiple-testing correction; long-trade dependence remains.
Any passing cell permits manual DEVELOPMENT review only, not trading promotion.
Future independent testing needs separately authorized dates/data; never consume
either reserved prospective validation or extend Dec30 23UTC collection permission.

```powershell
$env:ZGUA_LOCAL_ONLY='1'
node tests/btc_4h_aligned_exit_v1.js
node scripts/btc_4h_aligned_exit_study_v1.js prepare
node scripts/btc_4h_aligned_exit_study_v1.js run
```
