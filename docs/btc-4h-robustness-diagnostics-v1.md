# BTC 4h robustness diagnostics V1

A separate read-only analysis of completed BTCUSDT 4h spot V2 development ledgers. It acquires the existing coordinator lock for a consistent snapshot, verifies pinned V2 policy/input/engine identity and trial/cell receipts, then saves immutable source/input/result receipts. It never advances a strategy cell, changes a candidate/gate or accesses prospective/reserved data.

Run after completed V2 reports, with ZGUA_LOCAL_ONLY=1:

    node scripts/report_btc_4h_robustness_v1.js

For each candidate and all four registered scenarios it presents saved baseline, excluding the best 1/3/5 positive-net trades, excluding the best exit-year and excluding forced endpoint closes. Each view retains N, gross, assumed-fees-only and net; empty cohorts remain unavailable, never zero profit. These are subtractions from saved cash flows with retained position sizing, not new executable backtests, resized accounts, risk curves or independent evidence. Do not select thresholds/years/exits from these diagnostics. Existing decisions remain unchanged. Actual account fees remain unverified.

Timing compares completed batch wall timestamps with the sum of recorded engine timers for newly attempted cells only, excluding reused controls. Outside-engine time includes worker startup, validation, parsing, statistics and I/O; it does not identify a particular bottleneck or establish a caching speedup. Any future engine/runner optimization needs a separately registered source version and exact trade-ledger reproduction before use. Current V2 stays frozen.

Fixture tests:

    node tests/btc_4h_robustness_v1.js

Tests cover independent cash-flow subtraction, gross/fee/slippage consistency, strongest-year selection, endpoint removal, nullable empty results, absence of mutation and timing validation. No market data or additional strategy cells are scored by these tests.
