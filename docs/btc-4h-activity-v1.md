# BTCUSDT 4h activity-conditioned reversal/momentum V1

Separately authorized December17 2026 after the completed calendar study. BTCUSDT spot only; intended4h signals, one fixed24h holding period, paper/local-only, ZGUA_LOCAL_ONLY=1. No Neon/orders/leverage/shorts, candidate resets, active-worker changes, later data or reserved holdouts. No profitability promise.

## Economic question and transfer limits

Do interactions between last closed4h price direction and relative trading activity improve costed long/cash returns? Published work motivates volume/return interactions, particularly among less active cryptocurrency PAIRS. Applying a relative-activity split WITHIN BTC is our own adaptation, not a replication or a published BTC edge. Volume is not order-book liquidity, signed taker flow, an observed spread or maker fills. Both sides pay existing taker/slippage costs even with low activity.

Primary reference, checked December17:
https://eprints.lancs.ac.uk/172093/1/Babiak_Trading_Volume.pdf

Older4h/15m volume-candle continuation rules were selective breakout/context combinations. This is a complete direction/activity factorial with fixed time exits and price-only controls, not restoring failed observers or removing selected losing exits. All history is repeatedly inspected development, never fresh confirmation.

## Six profiles fixed before returns

Only verified input Jan1 2022-Oct6 2025 exclusive,6004h warmup bars, real5m execution. Same exact input/hash as before; no downloads/context feeds. Each closed4h bar uses close times base-BTC volume as QUOTE-VOLUME PROXY, not actual quote turnover. Compare with median of previous28 days' bars in the SAME UTC4h slot:28 past observations, excluding current bar. Missing/zero-volume references exclude the feature; no interpolation. Below median is low activity, equal/above is high. Direction is close below/above previous close; flat bars generate no event.

Four mandatory hypotheses: down/low reversal, down/high reversal, up/low momentum, up/high momentum. All are longs: down means buying a dip, never shorting. Two controls trade each price sign without activity split on the same feature-complete universe. No other lookback/quantile/threshold/indicator/horizon/exit. All six must have100 full planned episodes for any return scoring; otherwise stop the complete factorial before scoring, never relax the split.

Decision D follows last CLOSED4h bar; buy at real5m open at D; exit D+24h. Re-entry decision STRICTLY AFTER previous exit, giving at least one4h cash interval. Schedules use past-only features. Entry-delay fills the same original decision at D+4h, retaining original exit:20h exposure. No refreshed signal or ideal intrabar exit. Every episode finishes before data end; endpoint liquidation cannot close active exposure.

Initial10,000 cash; fixed post-cost5% entry allocation, max notional10,000, no borrowing, one long, zero cash interest. No ATR stop/target/within-window rebalance; weight may drift. Not risk-equivalent to old stopped0.25%-risk tactics. Preserve corrected exact-full-quantity sales to cash. Separate executor copy changes only admitted decision boundary from midnight to every4h; sizing/cash/cost arithmetic unchanged. No shared frozen helper edited.

## Costs, controls and gates

Six profiles times four scenarios = at most24 new market cells INCLUDING controls. Base assumed global Bybit spot0.1% fee/side plus separate2bps slippage/side, double both, delayed entry, EU0.25% fee sensitivity plus2bps. Account/entity fees unverified. Show counts/gross/fees-only/slippage/net/DD/PF/orders. Gross retains costed sizing, not frictionless resized portfolios; total initial-capital return, not annualized.

Each candidate's paired comparator is same-price-direction unfiltered control, with identical sizing/holding mechanics. This does not exactly match entry events, exposure or realized risk; fewer losing trades alone cannot qualify without positive absolute evidence. Bootstrap aligned weekly marked-account changes, not treating orders/scenarios/overlapping profiles as independent samples.10,000 draws, fixed alpha0.05/40, inherited seed. All four hypotheses count; no best partial result ranking.

Retain100 completed episodes, PF>=1.2, adverse5m-mark DD<=15%, winner share<=50%, positive base/doubled/entry-delayed net, positive absolute/incremental paired lower bounds. Also positive base MTM contributions in BOTH predeclared2022-2023 and2024-end blocks. EU is disclosed sensitivity, not a hidden extra gate. Yearly episode-cohort gross/fees/net and calendar MTM views retained. This conservative screen does not control unknown lifetime adaptive selection, all serial dependence or certify execution.

Passing only permits manual development review, never automatic observer/promotion/validation/holdout access. Genuinely unreserved future confirmation requires separate protocol; none created automatically. If all fail, preserve and stop this exact version; no sign/quantile/horizon/risk changes to improve its report.

## Registration, fixtures and bounds

Pin sources/input/parent completion and executor-adapter fingerprints before feasibility/returns. Tests: same-slot arithmetic/current exclusion, flat/tie/missing-volume policy, future append invariance, chronological/nonoverlapping jobs, original-versus-delayed decisions,4h admission, exact cash closure, hand-calculated costs/quantity, missing execution refusal and independent saved-fill reconciliation. Final audit checks every scheduled fill/cost/cash balance/episode/marked-PnL sum before candidate gates.

Shared64 market attempts/UTC day includes ALL historical/failed/context/calendar versions; at most3 profiles/invocation,four scenarios each. Hidden network-disabled child/profile,1GiB heap,300seconds/group,32MiB output,45minutes/invocation. Overall research end December30 23:00UTC; no new step within50minutes or batch crossing UTC budget day. Exclusive locks/claims, write-once attempts/cells/reports/SHA256 receipts. Partial/orphan attempts require audit; never automatic reset/retry. Reuse completed cells, never rescore. No parallel historical coordinator. Temporary continuation only if this fixed queue cannot finish in available budget.

    node tests/btc_4h_activity_v1.js
    node scripts/btc_4h_activity_v1.js prepare
    node scripts/btc_4h_activity_v1.js step
    node scripts/btc_4h_activity_v1.js status
