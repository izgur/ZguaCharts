# BTC 4h Research Pilot V1

User-authorized November24 2026: a bounded autonomous research queue, not a
continuous unlimited parameter search. All earlier rejected studies and sealed
prospective studies remain unchanged. No orders, leverage, Neon or live signals.

Five fixed entry mechanisms are registered in their entirety BEFORE market
scoring: upper-quartile breakout close, consecutive breakout closes, three-close
positive28d momentum persistence, one-ATR extension cap versus EMA20, and volume
at least the preceding20-candle mean. Each keeps its original breakout/momentum
control, protective exits, stops/targets/trailing, sizing, 0.25% stop risk and
cash cap. Constants are fixed hypotheses, not optimized values. Their selection
is adaptive to earlier knowledge; all results remain exploratory development.

Use ONLY the hash-pinned BTCUSDT spot4h historical input Jan2022-Oct6 2025
exclusive, existing warmup and real5m execution. No downloads, live outcomes,
reserved historical/final holdouts or either reserved prospective validation.
Control trades/metrics must exactly reproduce each saved cost scenario. Cache
verified controls for later reuse: two controls x four scenarios plus five new
candidates x four scenarios =28 expected NEW market evaluations, hard cap40.
Failed/interrupted attempts count. Maximum one candidate/eight new cells per
UTC day and60minutes of research-worker wall time per session. Hidden worker
timeouts are <=300seconds, also bounded by session and overall deadlines.
Exclusive locks prevent overlap. Interrupted sessions/cells require audit,
never automatic resets or retries. No queue expansion or parameter revisions.

Base spot fees0.1%/side plus2bps/side slippage, doubled fees/slippage, one extra4h
entry-delay bar, EU fee0.25%/side sensitivity. Actual account fees unverified.
Always disclose count, gross, fees-only and net. No perpetual-fee substitution.

Require >=100 trades, PF>=1.2, DD<=15%, largest winner share<=50%, positive base,
doubled-cost and delayed net, positive absolute AND paired incremental exit-week
bootstrap lower bounds, fixed10,000draws/seed20261124 and pilot-wide alpha0.05/40.
This does NOT correct unknown lifetime trials or remove long-trade dependence.
Passing means manual DEVELOPMENT review only. No strategy promotion or observer.

Stop after five completed sessions or Nov29 2026 at23UTC, whichever comes first,
or stop for an integrity failure. The first session is run manually Nov24; four
remaining sessions may run daily at10:00 Europe/Ljubljana. The automation must
delete itself once the queue finishes, hard deadline is reached, or an unresolved
integrity failure prevents safe continuation. It must not change the existing
short-flow monitor. The script enforces one session per UTC day even if triggered
twice. It writes only NEW immutable pilot reports, receipts and trial ledger.

Fresh confirmation requires separately authorized future dates/data, cannot
reuse reserved validation, and cannot extend Dec30 23UTC collection authorization.
Winning historical means, gross-only gains and regime buckets cannot qualify.

```powershell
$env:ZGUA_LOCAL_ONLY='1'
node tests/btc_4h_research_pilot_v1.js
node scripts/btc_4h_research_pilot_v1.js prepare
node scripts/btc_4h_research_pilot_v1.js step
```
