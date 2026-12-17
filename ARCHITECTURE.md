# ZguaCharts architecture

Canonical component/ownership contract. The C4-style container map describes the
system, not a claim about which processes are currently running.

```mermaid
flowchart LR
  User["User / researcher"] --> UI["Browser: charts / BTC context"]
  UI --> App["Local Flask API"]
  Public["Public market providers"] --> UI
  Public --> App
  Public --> Workers["Bounded public collectors"]
  App --> Storage["Local SQLite / files / caches"]
  App --> Core["Node backtest / research core"]
  Scheduler["Existing automations"] --> Launchers["Identity-checking PowerShell launchers"]
  Launchers --> Workers
  Launchers --> Paper["Bounded paper watcher"]
  Scheduler --> Campaign["Versioned historical coordinator"]
  Campaign --> History["Admitted historical inputs"]
  History --> Core
  Core --> Evidence["Immutable attempts / ledgers / reports / receipts"]
  Workers --> Journals["Public journals + availability receipts"]
  Journals --> App
  Paper --> Candidates["Saved paper candidate state"]
  Workers --> Health["Runtime identities / health metadata"]
  Paper --> Health
```

No live-order or local Neon dependency is part of this workflow. Public
observations are not executable fills or automatically approved research inputs.

| Component | Code / responsibility |
|---|---|
| Web | [app.py](app.py), templates/, static/: routes, rendering, UI state and transport |
| Local startup | [run_server.py](run_server.py): loopback Flask, default port5000, starts chart-alert monitoring |
| Data/storage | [services/storage.py](services/storage.py), [local cache](services/local_market_cache.py), services/market_data.py |
| Display-only BTC | [services/btc_context.py](services/btc_context.py), services/btc_context_tools.py: context, coverage/stale labels |
| Shared engine | core/backtest/, strategies/, indicators/, optimizer/, paper/, reporting/, research/ |
| Operators/studies | cli/, scripts/: adapters, versioned studies, admission/audits, supervisors |
| Verification | tests/: targeted isolated unit/integration/browser fixtures |
| Local evidence | reports/, data/, config/local/: mostly ignored, not source defaults |
| Hosted capability | deploy/, services/deployment.py: separate from local authorization |

## Three flows

1. Display: cache/journal -> Flask payload -> browser. Display observations do not
   become historical research features automatically.
2. Discovery: frozen hypothesis + admitted instrument-specific inputs -> offline
   engine -> ledgers -> independent arithmetic audit -> gates -> manual review.
3. Operations: launcher -> bounded worker -> metadata/checkpoints -> freshness
   supervision. Collection health says nothing about strategy profitability.

Keep formulas in backend/core. Python display indicators and Node research modules
both exist; reuse the relevant authority and test parity where appropriate. Do not
assume every legacy endpoint uses the same versioned campaign engine.

## Trust boundaries

- Local-only storage ignores database URLs and refuses PostgreSQL checkout.
  Inspect guards before persistence edits; do not start/import the app just to read code.
- Campaigns pin sources and evidence: shared-helper edits can invalidate several
  versions. Inspect dependencies before changing them.
- Reserved outcomes remain sealed. Display access is not permission to score them.
- Legacy learning/promotion controls are capabilities, not authorization to use them.


## Change ownership

Backend/core owns indicator formulas, strategy rules, ranking, validation, execution,
risk and metrics. The browser owns presentation, UI preferences and transport.
Runtime config writes belong in ignored config/local/, never tracked defaults;
backups belong in config/backups/. Preserve saved candidate identities/state.

Flask also exposes legacy candidate, learning, paper and research APIs. Their
existence is not permission to promote candidates, enable paper or schedule
learning. Do not copy their historical scheduler examples into the current workflow.
Consult the relevant endpoint/module only when changing that feature.

Local app startup is separate from collectors and versioned historical campaigns.
Hosted PostgreSQL/deployment capabilities are separate from local-only development.
No market-data prefetch should be added implicitly to app startup.
