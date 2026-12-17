# Start here

ZguaCharts: Flask/plain-JavaScript charts, Node research core, Python data services
and bounded paper/public-data workers. Product views support multiple assets;
strategy research is BTCUSDT-only.

| Task | Read next |
|---|---|
| Research / current versions | [Research handoff](research-state.md), then its protocol |
| Service health / recovery | [Operations](operations.md); version pointers are in the handoff |
| Code ownership / data flow | [Architecture](../ARCHITECTURE.md) |
| BTC display | [Display contract](btc-context-display.md), relevant code/tests |
| Installation / general features | [README](../README.md) |
| Human tactics / milestones | [STRATEGIES](../STRATEGIES.md) / [PROGRESS](../PROGRESS.md) |

## New chat

Read [AGENTS.md](../AGENTS.md), this page and only the relevant row.
Inspect `git status --short`; set `$env:ZGUA_LOCAL_ONLY='1'` before application
commands. Check evidence/locks before action. Never rescore to recover context.

Most runtime/reports are Git-ignored. Missing local evidence in a fresh checkout
means **unverified**, not zero performance. Do not initialize replacements or
download reserved periods. Commit reviewed source/docs to include them in a checkout;
a new chat in this same workspace can read uncommitted files.

Paste into a new chat:
> Read AGENTS.md and docs/START-HERE.md. Verify current evidence. My task: [task].

Offline doc check: `python scripts/check_project_docs.py`.
[Instruction-design rationale](agent-guide-design.md). No extra reading is required.
