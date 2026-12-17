# BTCUSDT diagnostic campaign, 2026-10-29

Paper-only. Existing candidates, frozen engines, development receipts, reserved
validation and final holdout stages are not modified. Outputs are local files,
not Neon records. All new inference and replay uses BTCUSDT only.

## Completed work

`scripts/btc_research_diagnostics.js` produced seven audited jobs under
`reports/research-campaigns/btc-diagnostics-20261029/`:

- Verify observer/development receipts and activity for five experiments.
- Audit public spot minute coverage, gaps, partial minutes, spreads and depth.
- Audit public linear coverage independently; other symbols are excluded.
- Consolidate completed exit/partial-profit and entry-confirmation studies.
- Reproduce the frozen 15m observer on actual public spot 5m candles, attribute
  losses to gross trading PnL versus modeled costs, and record entry blockers.
- Audit revised 1h development entry gates and exit attribution.
- Audit revised 4h development entry gates and exit attribution.

`15m-exact-gates.json` adds named, closed-candle entry conditions. The diagnostic
decomposition is checked against the unchanged strategy on every inspected
decision; 1,000 deterministic test decisions also check agreement. This is
explanation, not an ablation or permission to remove the most frequent blocker.

`report.json` is the initial immutable audit output. `followup.json` distinguishes
connection metadata from malformed price rows and records the subsequent exact
gate analysis. Forward replay must reproduce each frozen observer's trade count
and net result; mismatches fail rather than generating new performance claims.

## Findings and limits

Recent 15m squeeze losses have negative gross PnL, not just positive gross PnL
erased by fees. The trend family's hourly bullish context passed only 20 of the
677 scored engine checks in the exact-gate snapshot. Fewer trades in a bearish
period are consistent with the long-only spot design, not proof of a code fault.

The original and revised historical experiments still fail their development
gates. Some selected full-development configurations have positive returns;
that does not override failed chronological-window, sample and uncertainty gates.
The already completed exit and confirmation studies do not justify a repeated
grid or relaxed criteria. Newly inspected forward data is now development
evidence, not a fresh holdout.

Flow coverage is measured over each feed's observed first/last interval, not a
claim of complete historical coverage. Repeated conflicting minute aggregates
are excluded from `researchUsableMinutes`; book samples are also required for
that count. Partial and missing minutes are never interpolated. Public spot and
linear execution assumptions must not be mixed.

## Active script improvements

- `research_observer_guard.js` reads only a bounded tail of the ledger and skips
  already completed intervals before loading/hash-checking the large dataset.
  A started interval without its matching completed ledger now demands an audit
  instead of silently appearing healthy. All three observer wrappers use it;
  the frozen engine and protocol are unchanged.
- The spot collector used to allow a late event to recreate a minute after it
  had been emitted. It now rejects finalized-minute events, retains the final
  watermark across reconnects, and reports `lateEventsDropped` in its status.
  Regression tests reproduce the failure and cover reconnects.
- The spot collector was restarted through its identity-verifying launcher with
  its original UTC end time, 2026-10-30T21:25:01.633Z. It was not silently extended.
  The reconnect minute remains partial; no historical raw files were rewritten.

## Running and testing

For a genuinely new diagnostic snapshot, use a new campaign name:

```powershell
scripts/start-btc-diagnostics.ps1 -Campaign btc-diagnostics-YYYYMMDD-review
node tests/research_observer_guard.js
node tests/btc_research_diagnostics.js
node tests/btc15m_setup_audit.js
node tests/btc15m_entry_study.js
```

The launcher verifies process identity, starts a single hidden worker, and refuses
to repeat an already-started campaign. Inspect `status.json` and `worker-err.log`
on interruption. Do not delete the start receipt or rerun consumed reserved stages.

Next strategy work should be a small preregistered entry-design experiment with
unchanged cost assumptions and proper controls, not parameter tuning to rescue
these few observed losses. Collection and the unchanged control observers continue.
