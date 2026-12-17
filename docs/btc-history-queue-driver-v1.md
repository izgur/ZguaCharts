# Deterministic BTC historical queue driver V1

Operational coordinator for the existing finite BTCUSDT4h historical queue, authorized for the user's20-hour absence on December15. It changes no frozen scientific sources, hypotheses, data windows, costs, candidates, gates or attempt budgets. It creates no permanent/background worker and no parallel automation. The existing hourly automation invokes this driver instead of manually repeating the same command sequence.

Commands with ZGUA_LOCAL_ONLY=1:

    node tests/btc_history_queue_driver_v1.js
    node scripts/run_btc_history_queue_v1.js prepare
    node scripts/run_btc_history_queue_v1.js status
    node scripts/run_btc_history_queue_v1.js step

One exclusive driver lock plus existing stage locks prevent overlapping handoffs. Actual identities must be audited for ambiguous locks; never delete markers. Each invocation runs at most one existing V2 step, its existing diagnostics after new completed candidates, then at most one allocation step only after V2 completes and the shared budget admits it. The64-attempt UTC cap includes both studies, V1 and legacy failures; underlying scripts remain authoritative. No extra market tests are introduced by reports or fixtures.

The driver stops the invocation on any child error and leaves a run-attempt record for audit; no automatic retry/reset. Completed status/report records are receipt-backed. The driver uses existing worker/cell deadlines rather than forcibly interrupting a strategy step sooner and risking an orphan child. No new step starts within50 minutes of the December30 23UTC authorization end. Metadata/report children have180-second timeouts and32MiB output caps; strategy children retain their registered limits.

A consolidated snapshot reports all registered V2/allocation candidates, exclusions and matching controls, with counts and gross/fees-only/net. It is an evidence summary, never a new scoring method or cross-family ranking. These allocation models have different exposure/risk from the stopped strategies. Positive summaries do not qualify a tactic beyond its original gates; no reserved historical/final/flow/event validation is read.

Fixtures cover budget exhaustion, at most one step per stage, V2-to-allocation handoff, no handoff before V2 completion, read-only status, unexpected queue growth and stopping after an error. On complete finite queues, save the final comparison and do not silently invent another grammar or promote a strategy.
