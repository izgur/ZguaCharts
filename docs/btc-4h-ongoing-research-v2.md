# BTCUSDT 4h ongoing research V2

Separate bounded mechanism/exit study, paper-only spot. V1 identities, states, code and reports remain unchanged. The existing six-hour coordinator advances V2 instead of V1 after registration and admission. No parallel historical coordinator is authorized.

## Fixed scope and hypotheses

Only the verified contiguous Jan 2022 through October 6 2025 exclusive DEVELOPMENT input is read, with 600 closed 4h warmup bars and real 5m execution. This history was inspected repeatedly and is not independent validation. No downloads, flow/event validation, reserved historical/final data, Neon, orders or leverage.

18 declared hypotheses: three entry mechanisms, two settings each, three exits each. Names include the intended 4h signal timeframe.

- Breakout: close above the previous 20 or 55 highs and above EMA200.
- Pullback: RSI14 crosses 35 or 45 upward while close is above rising EMA200 (six-bar slope).
- Range reversion: close reenters the lower 20-close band at 1.5 or 2 population SD; absolute EMA20/EMA200 distance at most 2%.
- Bracket exit: stop 2 ATR, target 4 ATR, 24-bar cap, protective trailing/breakeven effectively disabled (activation 1e6 R).
- Channel exit: stop 3 ATR, prior 10-low closing exit, 120-bar cap; target/trailing effectively disabled at 1e6 ATR/R.
- Managed exit: stop 2.2 ATR, target 5.5 ATR, trailing 2.8 ATR activated at 1.5R, breakeven 1.5R, 48-bar cap. Range exits at the mean, pullback at RSI60, breakout below prior 10 lows.

Minimum two bars before signal exits. Zero cooldown, one long, 0.25% equity initial-stop risk, cash/notional caps 10,000; no leverage. Protective 5m stops/targets remain active independently. These are hypotheses, not optimized or recommended trading settings.

## Admission and sample feasibility

Independent hand-calculated synthetic tests cover stops/gaps/targets, fees, quantity, cash, next-open alignment, delayed entries, missing coverage refusal and future append causality. Engine and controls must reproduce prior metrics and full trade ledgers. Endpoint exits retain the legacy final signal timestamp; mark durations separately.

Before return scoring, count raw closed-signal opportunities. Fewer than 100 is an unavoidable sample failure and skips all four scenarios. At least 100 is only a necessary upper-bound check: occupancy/exits can reduce completed trades. No thresholds are selected using these counts. Rejects and receipts are retained.

Fixed enumeration balances mechanisms within the registered 18 combinations; no profit-based tuning of this version. All completed/failed cells count against the shared 64 market-attempt UTC daily cap, including V1 and legacy attempts. Three candidates/invocation, four scenarios each; first controls eight cells. Hidden network-disabled children, 1 GiB heap, 300 seconds/cell, 45 minutes/invocation, 32 MiB output. Cache reusable causal EMA/RSI/band features within a frame; reuse exact completed cells. Record elapsed time, cost-lost winners, exit/year attribution and exact full-ledger duplicates. Duplicate paths are flagged, not treated as independent evidence or proof of future equivalence.

## Costs and gates

Spot reference fee 0.1% per side plus separate 2bps slippage per side. Double both, EU 0.25% fee sensitivity, and one 4h entry delay. Actual account fees unverified. Always show N, gross, fees-only and net, with drawdown. Gross/fees-only retain saved costed sizing and are not resized no-cost portfolios.

Retain existing development gates: 100 completed trades, PF1.2, DD15%, concentration and positive stressed net; positive absolute and incremental paired exit-week bootstrap lower bounds against unchanged 28d momentum. Alpha .05/40, 10,000 draws. This is a conservative descriptive development screen, not lifetime adaptive multiplicity control. No automatic promotion or validation.

At exhaustion, stop this grammar and request a separately registered mechanism version; do not silently expand the search or reset evidence. The coordinator remains scheduled to audit status. A passing cell requires manual development review and a separately registered, genuinely unreserved future confirmation plan; no unused confirmation dataset is currently established. Never consume existing reservations for this purpose.

Commands (ZGUA_LOCAL_ONLY=1):

    node scripts/btc_4h_research_loop_v2.js prepare
    node scripts/btc_4h_research_loop_v2.js step
    node scripts/btc_4h_research_loop_v2.js status

Prior flow/collection protocols, their validation dates and December 30 23:00 UTC collection end are unchanged.
