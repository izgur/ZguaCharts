# BTC Collection Support V1

## Separate Operational Audit Follow-Up

Read `docs/btc-operational-review-v1.md` when reviewing the bounded November 16-17
audit. Its original pinned reporter can flag status updates during its polling
window as future-clock warnings and missing status reads as worker transitions.
Do not restart a healthy collector on those flags alone. After audit status is
completed, run `node scripts/review_btc_operational_audit.js 20261116T221508Z`
for a separate immutable interpretation with receipts; preserve original sources
and reports. Preliminary output is explicitly partial, not a completed 24-hour
review. This is operational metadata only, never strategy/holdout evaluation.

## November 10 Reconnect Repair

The user authorized operational fixes and a controlled replacement of the stalled
shadow recorder. Its watchdog now gives each CONNECTING attempt its own 15-second
handshake allowance, checks OPEN sockets against the 60-second message timeout,
and leaves CLOSING/CLOSED sockets to the reconnect scheduler. A stale timestamp
from the previous connection no longer aborts a fresh handshake. Message handling
also stops at the original interval deadline. Regression fixtures cover initial
handshake, failed attempt, retry, idle OPEN timeout and deadline cleanup.

Only the identity-verified stalled shadow worker was replaced; the existing
guardian restored it with the same November 13 interval end. Historical gaps and
all prior reports remain unchanged. Frozen book measurement, prospective sources,
costs, thresholds and candidate states were not modified. Operational optimization
permission does not authorize live trading, research tuning or deadline extensions.

`node tests/btc_shadow_reconnect_v1.js`

Implemented November 6, 2026. BTCUSDT spot public data only. No orders, leverage,
account API keys, Neon access, candidate changes or strategy promotion.

## Continuity

Start/reuse the hidden guardian:

`powershell -NoProfile -ExecutionPolicy Bypass -File scripts/start-btc-collection-support.ps1 -Worker guardian`

The identity-checked launcher and named mutex prevent duplicate guardians.
Every 20 seconds the guardian uses the existing spot supervisor launcher.
An active worker is reused, never killed or extended. Expired bounded intervals
are renewed only inside the saved authorization and the independent hard cap,
December 30, 2026 at 23:00 UTC. The original November 6 followup deadline is
unrelated and remains unchanged. Renewal still permits a short boundary gap;
this is not a zero-loss or reboot-persistence guarantee. After a reboot, the
existing daily monitor can restore the guardian; no Windows startup task was
installed. Network-enabled execution is required.

The guardian itself stops at the overall cap. Shadow collectors have explicit
intervals of at most seven days. Authorization changes and permanent recorder
failures require review; the guardian does not reset them or loop-restart them.
The original spot collector and frozen strategy source files are unchanged.

Health: `config/local/btc-continuity-health.json` and
`reports/market-execution-shadow/status.json`. Saved runtime identity files are
`config/local/btc-guardian-runtime.json` and `btc-shadow-runtime.json`.

When the original spot feed is degraded, a maximum of one read-only connectivity
probe every five minutes records DNS, public REST status/RTT/approximate clock
offset and public spot WebSocket connectivity. Historical November 6 outage
cause remains unconfirmed; successful current probes cannot explain it.

## Zero-Entry Audit

`node scripts/audit_btc_flow_gate_v1.js`

Reads the latest immutable DEVELOPMENT snapshot only, verifying original source,
input/result receipts and development boundaries. Independently reconstructs
volume-weighted five-minute signed taker imbalance, equal-minute mean depth and
the fixed price momentum. No outcome/return scoring or threshold grid is run.
Reports and receipts are saved under `btc-flow-gate-audit-v1`.

The November 6 audit reproduced 274/68/17 accepted feature windows for
15m/1h/4h with zero formula or signed-notional mismatches. The 0.5 signed
imbalance gate is equivalent to 75% buy notional. Maximum accepted buy share
was 74.6194% (15m/1h) and 66.3298% (4h); zero windows passed the fixed gate.
This verifies arithmetic on collected inputs, not raw-feed completeness.
The threshold and active prospective study remain unchanged.

## Independent Execution Shadow

The guardian starts/reuses a separate hidden recorder. It subscribes only to
`orderbook.50.BTCUSDT` and `publicTrade.BTCUSDT` on the public spot stream.
It handles snapshot replacement and delta deletion, invalidates crossed,
out-of-order or stale books, and waits for fresh snapshots after reconnects.
It does not assume update IDs are consecutive.

Every ten seconds it stores up to 50 levels per side, timestamps, update/sequence
IDs, apparent transport lag, spread and immediate visible-book sweeps at fixed
100/1,000/10,000 USDT sizes. Insufficient visible depth is unavailable, not an
assumed fill. A same-book buy/sell estimate is not a real round trip, maker fill,
strategy profit or future execution guarantee. Gross estimates already include
visible spread/depth; fee-adjusted views use assumed global spot 0.1% per side
and EU 0.25% sensitivity. No extra fixed slippage is added to these quote views.
Account fees are unverified. Transport lag includes clock offset and cannot
identify one-way latency or latency-related execution impact.

Independent minute trade totals retain five sanitized raw trade examples per
minute, deduplicate IDs and mark reconnect/initial/unfinished minutes partial.
This is limited evidence, not a complete raw trade archive. Journals are capped
at 128 MiB per UTC day; hitting the cap creates a permanent failure requiring
audit. No raw quote data enters the frozen strategy runner.

`node scripts/report_btc_execution_shadow_v1.js`

Writes timestamped report/receipt pairs under `btc-execution-shadow-v1`.
Compares complete minutes from both subscriptions, excluding ambiguous primary
duplicates. Different totals require investigation, never rewriting receipts.
Reports disclose sample counts and gross/reference-fee views. Empty samples
remain unavailable. Shadow diagnostic reporting is blocked from November 24
UTC to prevent validation-period previews; collection itself remains bounded by
the separate public collection authorization.

## Tests And References

### Execution Data Readiness

After a fresh execution-shadow report, run
`node scripts/btc_shadow_readiness_v1.js`. The separate fixed data-quality
policy requires at least 24 hours observed, at least 95% occupied ten-second
quote bins, at least 95% complete comparable mature minutes, no quote gap over
three minutes and zero collector disagreements. Bins prevent a burst of repeated
samples from disguising missing time. The fixed fifteen-second publication grace
is excluded from mature-minute expectations. These are engineering review gates,
not strategy optimization thresholds or independent validation.

The runner requires a source execution report no older than five minutes and
verifies its receipt and paper/BTC/spot scope. It saves a compact input snapshot,
input hash, source hash, result and receipt under `btc-shadow-readiness-v1`;
completed outputs are preserved and checked. It cannot run during the reserved
validation period. Passing only permits reviewing the execution dataset; it does
not change frozen fees/slippage, qualify a strategy or establish actual fills.

First check: 88 quotes, 13/13 complete minutes agree, quote-bin coverage 98.86%,
longest quote gap about 10.1 seconds. Only 0.246 hours observed, so readiness is
correctly pending. Wait for fresh evidence instead of weakening the 24-hour gate.

`node tests/btc_shadow_readiness_v1.js`

`node tests/btc_collection_support_v1.js`

`powershell -NoProfile -ExecutionPolicy Bypass -File tests/btc_collection_authorization.ps1`

These cover book lifecycle/staleness, depth insufficiency, duplicate/late trades,
partial minutes, independent formula arithmetic, reconciliation, expiry/caps and
PowerShell parsing. They do not claim a simulated exchange or interruption-proof
operating system. Repeated live launch checks must preserve saved identities.

Primary specifications:
- https://bybit-exchange.github.io/docs/v5/websocket/public/orderbook
- https://bybit-exchange.github.io/docs/v5/websocket/public/trade
- https://bybit-exchange.github.io/docs/v5/market/time
