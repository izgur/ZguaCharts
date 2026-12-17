# BTCUSDT 4h BTC/cash allocation study V1

Authorized December15 2026 after the flow-futility review. A separately versioned historical mechanism comparison, queued behind the frozen V2 study in the existing coordinator. No new coordinator, worker restart or collection extension. All original sources/results/candidates and reserved data stay unchanged. Local-only, spot long/cash, no Neon, orders or leverage.

## Distinct question and controls

Does a slower BTC/cash allocation lifecycle preserve momentum participation with fewer stop/re-entry costs? Existing episode, aligned-exit and no-time-cap experiments retained protective strategy exits. This study instead targets a cash/BTC weight and has no ATR stops, take-profit or forced holding-period exit. No claim that removing stops is safer or better. The monthly/lagged-exposure audits were passive or copies of an existing strategy, not this causal momentum allocation rule. The post-cost rebalance arithmetic is reused unchanged from the audited monthly benchmark helper.

Signals are completed 4h candles; decisions occur daily at UTC midnight, from the last closed 4h close compared with its 7-day or 28-day lag. Positive momentum targets BTC, otherwise cash. Two weights: fixed5%, or3% annualized volatility target capped at10%, using sample SD of28 prior daily log returns times sqrt365. These are declared research settings, not optimized risk recommendations. Target notional is capped at10,000 at rebalances; weights can drift between decisions. One-day cadence, zero cash interest, no borrowing or shorting. Initial capital10,000. A delayed scenario fills the frozen decision four hours later.

Two controls always target BTC under the identical fixed/volatility weight function. They share the sizing rule, not exact realized exposure or risk with the cash-timing candidate. Full-size buy-and-hold is not substituted as a risk-matched control. No comparison of raw net returns to the old0.25%-stop-risk strategies establishes superiority.

Only verified BTCUSDT spot input Jan1 2022 through Oct6 2025 exclusive, with600 closed4h warmup bars and real5m execution. All history is inspected DEVELOPMENT, never independent validation. No later candles, flow/event journals, reserved historical/final data or downloads are read.

## Feasibility and gates

Four candidates: 7/28-day momentum times fixed/volatility weights. Before any return scoring, count daily positive-momentum exposure episodes. The7-day pair has122 possible episodes, the28-day pair63 on the approved input. The latter is rejected before scoring. This preflight inspected counts only; no new candidate returns were scored. Rebalance orders never count as independent samples. Controls are comparators, not qualifying tactics.

Retain100 completed exposure episodes, PF1.2, adverse-mark drawdown15%, concentration and positive stressed net; positive absolute and matched-control incremental weekly lower bounds. Use the existing deterministic10,000-draw paired screen, alpha.05/40, with weekly mark-to-market account changes, not treating every allocation fill as an independent episode. Long exposures can retain cross-week dependence. This is a conservative development screen, not lifetime selection correction. Even passing permits manual development review only; independent confirmation is not established.

## Execution and accounting

Post-cost target quantities use the unchanged audited cash-sizing equations. Each decision fills at the next available scheduled5m open, never before its closed4h information. Missing bars/decision fills are errors. Last5m open before the endpoint liquidates the portfolio, with costs and its actual execution timestamp. Mark open, low and close on each5m bar for the adverse-mark drawdown; this does not reconstruct the full intrabar path or observed fills. An exposure episode spans cash-to-BTC through return-to-cash; its PnL includes every intermediate rebalance cost. Gross/fees-only retain costed sizing, not a separately resized no-cost account.

Assumed global Bybit spot fee0.1%/side and separate2bps slippage/side, double both, one4h entry delay and EU0.25%-fee sensitivity. Actual account fees unverified. Every result shows episode count, adjustment-order count, gross, fees-only, net and drawdown.

## Bounded coordinator

Prepare now; do not score before V2's eligible queue completes. Share the existing64 strategy-market-attempt UTC daily cap with V1, V2, legacy and all failed attempts. At most three candidates per invocation plus two unchanged controls; four scenarios each. One hidden network-disabled child evaluates a registered rule's four cost scenarios, parsing/verifying the input once. Register all four cell attempts before launch; failures/interrupted groups require audit, never reset/retry. Each grouped child <=300s,1GiB heap,32MiB output; invocation <=45min and original December30 23UTC budget end. Completed cells reuse exact receipts. No partial portfolio checkpoints or live observers.

Source/input/parent policy, admission fixtures and feasibility receipts are frozen before return tests. At most24 cells for the original six specs; the two infeasible candidates are never scored, so16 cells are expected. Source changes require a new version. No silent grammar expansion or automatic promotion.

Commands with ZGUA_LOCAL_ONLY=1:

    node tests/btc_4h_allocation_v1.js
    node scripts/btc_4h_allocation_v1.js prepare
    node scripts/btc_4h_allocation_v1.js status
    node scripts/btc_4h_allocation_v1.js step
