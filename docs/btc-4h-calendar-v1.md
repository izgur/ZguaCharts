# BTCUSDT 4h calendar holding study V1

Authorized December16 2026 while the user is away for16+hours. A separate bounded historical spot study, not a change to failed breakout/funding/OI studies. BTCUSDT only, intended4h decision alignment, local-only, no network/Neon/orders/borrowing/leverage, no active-worker changes. Do not promise profitability. Keep the existing collection/research deadline December30 23:00UTC.

## Why test and why be skeptical

Calendar timing is exogenous information, unlike adding another price threshold. Earlier literature described weekday/weekend patterns, but newer replication finds no robust persistent return seasonality. This version is a low-prior falsification test with all seven shifts disclosed, not a paper replication or claim that a weekend anomaly exists. Prior15m entry audits stratified weekend/weekday outcomes descriptively; they did not test these complete cash/BTC weekly holding accounts. Existing history is already inspected, including earlier calendar descriptions, so the new registration is adaptive development, never fresh confirmation.

References checked December16:

- https://www.sciencedirect.com/science/article/pii/S1544612319301710 (earlier temporal-pattern study)
- https://www.sciencedirect.com/science/article/pii/S1544612324004598 (2024 replication: lack of robust persistence)

## Seven fixed profiles and no optimization

For each UTC weekday Monday through Sunday, buy BTC at00:00 and sell48h later, once per common calendar week. Intended4h signal convention: decision from the completed4h bar at midnight, actual execution at the boundary's real5m open. Calendar is known ahead of time; no future close is a feature. Saturday00:00-Monday00:00 is the weekend interpretation, but all seven profiles are mandatory hypotheses, not a post-return choice of the best clock. No tests of other durations, hours, weekdays subsets, price filters or sizes are permitted in this version. Fixed order: Sat,Mon,Sun,Tue,Wed,Thu,Fri.

Only common Monday anchors with every profile's entire48h window plus conservative4h endpoint room inside the approved input are scheduled. This removes partial first/last weeks consistently. Same number of complete episodes for all seven; adjustment orders never inflate samples. Initial10,000 cash, fixed post-cost5% BTC allocation on entry, max notional10,000 at decisions, long/cash only, zero cash interest. No ATR stop, target, daily rebalance or intra-window strategy exit; price gaps remain possible. Weights drift after entry. No claim that this sizing is optimal or risk-equivalent to old0.25%-stop-risk tactics.

Use the existing independently audited allocation executor/post-cost cash arithmetic unchanged. Marks at every real5m open/low/close for adverse drawdown; full intrabar paths/fills are not observed. Entry-delay stress delays ENTRY ONLY by4h and keeps the original fixed exit, so holding becomes44h. It never uses a refreshed price signal. Scheduled exits always precede the terminal boundary; endpoint liquidation must not close any active exposure.

Only the verified existing Jan1 2022-Oct6 2025 exclusive spot5m/4h input with600 warmup bars. No new download, later candle, dashboard cache, funding/OI file, event journal or reserved historical/final/prospective validation is read.

## Costs, controls and unchanged qualification floor

Four scenarios/profile, at most28 new market attempts: base spot0.1% fee/side plus separate2bps slippage/side; double both; entry-only4h delay; EU0.25% fee/side plus2bps. Account/entity fees unverified. Every summary shows episode count, gross, fees-only, slippage/net, DD/PF. Total initial-capital return, not annualized. Gross/fees-only retain costed sizing, not frictionless resized portfolios.

For each profile the paired timing control is the equal-capital mixture of the OTHER SIX full calendar accounts. Average their aligned mark-to-market currency increments: this is a six-sleeve comparator with the same nominal size/duration/frequency. It does not exactly match realized volatility/exposure, and the overlapping profile records are never treated as independent samples. Do not assess any winner before all seven profiles and all four scenarios are complete.

Retain100 completed exposure episodes, PF>=1.2, adverse DD<=15%, winner share<=50%, positive base/doubled/entry-delayed net, positive absolute and incremental paired UTC-week mark-to-market bootstrap lower bounds;10,000 draws, fixed alpha0.05/40, inherited seed. Additionally require positive base net contributions in BOTH predeclared calendar blocks2022-2023 and2024-end. Full yearly views are descriptive, not year-specific tuning. EU is disclosed sensitivity, not a newly hidden gate. All seven comparisons count toward adaptive selection; this screen does not correct unknown lifetime research or all serial dependence. No passed development result is trading-ready.

Only a passing profile may receive manual development review and a separately registered genuinely unreserved future-confirmation proposal. No future protocol/data/observer is authorized by a historical pass. If all fail, preserve results and stop this version; never expand hours/durations or loosen gates while the user is away.

## Operational budget and unattended continuation

Share64 market attempts/UTC day with all historical V1/V2/allocation/legacy/context attempts, including failed attempts. At most3 profiles/invocation, four scenarios each; hidden network-disabled child/profile,1GiB heap,300seconds/group,32MiB output,45minutes/invocation. Refuse steps within50minutes of the overall deadline and batches that might cross their UTC budget day. Register sources/inputs/schedules/admission before scoring, attempt all four cells before launch. Exclusive locks and claims, write-once JSON/SHA256 receipts; partial/orphan groups require audit and are never reset/retried silently. Completed commands verify/preserve; do not rescore. No parallel historical coordinator.

A temporary hourly heartbeat may advance only this fixed queue while the user is away, waiting for the UTC budget reset as necessary. It must remove itself after completion or actionable permanent failure, preserve all evidence, and never modify frozen scientific sources. Existing daily archive collection monitoring remains separate. No claim that local jobs run while the machine is powered off/asleep.

    node tests/btc_4h_calendar_v1.js
    node scripts/btc_4h_calendar_v1.js prepare
    node scripts/btc_4h_calendar_v1.js step
    node scripts/btc_4h_calendar_v1.js status

A complete study writes all28 cell ledgers, all seven gate decisions, comparable costs, calendar-block/year views and a separate integrity audit. No arbitrary multiweek wait is part of this study.
