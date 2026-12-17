# Bounded Recorded-Flow Followup

Run `node scripts/run_spot_flow_checkpoint.js` from this repository.
It verifies the frozen parent protocol and baseline, checks prior input hashes,
rejects interrupted attempts, and runs the daily reassessment gate. Concurrent
workers cannot run together. No existing report or candidate state is reset.

A new assessment requires both a NEW UTC day and at least 720 additional
accepted publication minutes. Otherwise only readiness status is updated;
unchanged data are not repeatedly backtested. Each assessment has an exclusive
attempt marker, a frozen input snapshot/receipt and an immutable dated report.
The guard detects an orphan marker before the next day can proceed.

Features, thresholds, outcome proxies, global/EU reference cost scenarios and
sample gates remain exactly those of `btc-spot-flow-edge-v1`. The moving 70/30
split is repeated descriptive monitoring, never independent validation or a
reason for automatic promotion. No tactic worker or live orders are started.

The current collection interval still ends 2026-11-06 21:57 UTC (22:57 local).
Even ideal coverage through that deadline can supply at most nine calendar
days from the first eligible day, below the fourteen-day minimum. The earliest
calendar date with fourteen distinct days is 2026-11-11, assuming valid data
every day; enough filtered signals could take longer. No deadline is extended
automatically. Review collection usefulness and authorization before extending.

Account entity and actual fees remain unresolved. An optional user-supplied
`config/local/research-execution-profile.json` can record:

```json
{
  "confirmedByUser": true,
  "entity": "bybit-eu",
  "market": "spot",
  "symbol": "BTCUSDT",
  "makerFeePct": 0.25,
  "takerFeePct": 0.25
}
```

The numbers above illustrate the schema, NOT verified account rates. Use only
rates the user explicitly confirms; do not infer them from location or published
tables. No API credentials belong in this file. A confirmed profile requires a
separate fee-calibrated frozen protocol; it does not rewrite reference snapshots.

The existing daily heartbeat can call this guarded entry point. Stay quiet for
healthy/unchanged/insufficient-data states. Notify only for a meaningful data or
processing failure, qualified evidence requiring review, or the collection
deadline requiring an explicit decision. Preserve the current bounded deadline,
paper-only safeguards and reserved holdout.

Outputs: `reports/research-campaigns/btc-spot-flow-followup-v1/`.
