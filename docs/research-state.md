# Research handoff

**Decision/version record: December17 2026. Verify current metadata, not old counters.**

Active experiment: historical BTCUSDT4h perpetual activity comparison.
Public-flow workers are archival only. Completed research and failure reasons:
[STRATEGIES](../STRATEGIES.md). Goal milestones: [PROGRESS](../PROGRESS.md).

## Authoritative version pointers

| Role | Current artifact |
|---|---|
| Coordinator | [V3 wrapper](../scripts/run_btc_perp_pipeline_v3.ps1) |
| Data admission | [V5 collector](../scripts/btc_perp_history_v5.py); local evidence directory `reports/research-campaigns/btc-perp-history-v5/` |
| Scientific binding | [V3 runner](../scripts/btc_4h_perp_activity_v3.js); [registration](../reports/research-campaigns/btc-4h-perp-activity-v3/registration.json) owns exact hashes |
| Unchanged model | [V1 model](../scripts/btc_4h_perp_activity_math_v1.js): four hypotheses/two controls, four scenarios |
| Scientific contract | [Protocol](btc-4h-perp-activity-v1.md), amended by [technical V2](btc-perp-pipeline-technical-v2.md) and [technical V3](btc-perp-pipeline-technical-v3.md) |

V3 is a technical repair, not another six scientific hypotheses.
[Repair audit](../reports/research-campaigns/btc-perp-pipeline-v1/technical-repair-20261217.json)
preserves prior attempts/cooldowns. Older command examples do not override these pointers.

## Inspect without advancing

After checking locks per [operations](operations.md):

```powershell
$env:ZGUA_LOCAL_ONLY='1'
python scripts/btc_perp_history_v5.py status
node scripts/btc_4h_perp_activity_v3.js status
```

These briefly lock and verify local artifacts. Do not invoke under an active or
ambiguous worker. Missing artifacts require investigation, not replacement.
No progress counts or ETA are maintained here.

## Decision and automation

Finish full admission before the fixed24 cells, independent ledger audit and all
frozen gates. Disclose every result; passing earns manual development review only.
Fresh confirmation needs a separately registered genuinely unreserved window.

Hourly ID `btc-perpetual-historical-research-pipeline-v1` resolves to the current
wrapper above. Advance one bounded chunk/check; only after admission one batch.
Stop/delete on verified completion or actionable permanent blocker; audit without reset.
Daily ID `short-flow-research-monitor` owns archival health/recovery only.

[Flow disposition](../reports/research-campaigns/btc-flow-disposition-v1-20261215/disposition.json)
and identity-clarification.json beside it retire failed original/event studies;
reserved event validation remains unread. No post-Nov24 journal scoring.
[Completed finite queue](../reports/research-campaigns/btc-history-queue-driver-v1/queue-completion-20261216.json)
must not restart. Overall cap remains the AGENTS authorization, never an extension.

Update only on version, authorization, completion or material-blocker changes.
Scientific costs, data windows and gates stay in the frozen protocol, not this guide.
