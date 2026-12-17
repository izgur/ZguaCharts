# Operations: inspect before acting

Set `$env:ZGUA_LOCAL_ONLY='1'` in every application/worker command.
Commands below are entry points, not instructions to start everything.

## Inspect

Read config/local/btc-research-collection-authorization.json, paper-watch-health.json,
btc-continuity-health.json, btc-worker-recovery-health.json and
btc-event-supervisor-health.json. Read status.json under reports/market-flow-spot/,
reports/market-execution-shadow/ and reports/market-event-flow-v1/. For newer
linear journals inspect only mtime/size, not outcome contents.
Wrapper health may be launch-time only: confirm child identity and live freshness.

| Group | Runtime names in config/local/ (.json) | Recovery entry |
|---|---|---|
| Paper wrapper/child | paper-watcher-runtime; bounded-paper-health | scripts/start-paper-watch.ps1 |
| Linear wrapper/child | flow-collector-runtime; bounded-linear-health | scripts/start-flow-collector.ps1 |
| Spot collector/supervisor | btc-spot-flow-runtime; btc-spot-flow-supervisor-runtime | scripts/start-btc-spot-supervisor.ps1 -RenewAuthorizedInterval |
| Guardian/shadow | btc-guardian-runtime; btc-shadow-runtime | scripts/start-btc-collection-support.ps1 -Worker guardian |
| Paper/linear recovery | btc-recovery-runtime | scripts/start-btc-collection-support.ps1 -Worker recovery |
| Event collector/supervisor | btc-event-runtime; btc-event-supervisor-runtime | scripts/start-btc-collection-support.ps1 -Worker event-supervisor |

Use hidden network-enabled PowerShell with -NoProfile -ExecutionPolicy Bypass.
Nine saved role identities do not mean nine total OS processes: wrappers have
children. Optional display/context/liquidation workers are separate.

Exact identity = PID + executable/nodePath/shellPath + exact UTC start ticks.
Parse the raw ISO startedAt string: JSON DateTime -> string coercion can lose
fractional seconds and cause false mismatches. Verify wrapper children too.
Ambiguous/orphan/permanent failures require audit, not lock deletion or reset.

Only absent/expired eligible workers may renew within the cap. Never kill a
healthy worker for reload or deadline extension. November10's narrow exception
allows a tested repair of a genuinely stalled non-permanent worker, preserving
its deadline/data with before/after identity audit and no duplicates.
See [support](btc-collection-support-v1.md) and [recovery](btc-worker-recovery-and-review-v1.md).
Five retired price observers stay retired. No reboot-persistence task is implied.

## Historical pipeline

Use [research-state](research-state.md) for active versions, automation IDs,
protocols and inspection commands. Do not launch another coordinator to check status.
The shared coordinator lock is reports/research-campaigns/btc-perp-pipeline-v1/worker.lock.
Status verifiers may briefly acquire locks and parse substantial local data.

## Application and targeted checks

Before an explicitly requested app start, check the existing listener/identity.
Default: `python run_server.py` at http://127.0.0.1:5000. Other sessions/tests
may use other ports. Do not blindly run start-local.ps1: it can stop the saved PID.
App imports/startup can activate services; set local-only first.

Choose only relevant checks:

- Storage: `python -m unittest tests.test_local_storage_boundary`.
- Context: `python -m unittest tests.test_btc_context`;
  `node tests/btc_context_browser.js` (read its local-server requirements).
- Admission/model/coordinator: choose the isolated fixtures named by the current research protocol.

Use isolated fixtures, not real candidates/reserved data/production DB.
Do not run every package.json script: many launch searches or mutate state.


## Documentation verification

Run `python scripts/check_project_docs.py` for offline links/format/size and
the saved strategy table. Missing ignored evidence is reported as unavailable;
`--require-evidence` makes missing evidence fail on the existing research machine.
`--refresh-strategies` rebuilds only the marked table from four receipt-verified
completed reports. It never runs a strategy, provider request or worker.
After any documentation change, run the checker and its isolated fixtures:
`python -m unittest tests.test_project_docs`.

Latest broad source verification: [December17 record](validation-20261217.md).
It lists incomplete checks and does not replace task-specific validation.
