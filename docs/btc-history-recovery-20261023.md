# BTC History Recovery: 2026-10-23

The fixed-history study repeatedly failed its complete-coverage gate. The
failure was real and no strategy evaluation had begun; it was not healthy
progress. The retry supervisor was stopped by saved process identity, leaving
all other research observers, paper states and collection workers untouched.

## Diagnosis

The requested earlier Bybit BTCUSDT spot interval was 2021-09-23 through
2023-06-29 UTC: 185,472 expected five-minute candles. The paginated endpoint
returned 184,272 valid unique bars, missing exactly:

2022-04-11 13:15 UTC through 2022-04-15 17:15 UTC (exclusive end).

Querying this range directly through the five-minute endpoint returned 1,000
older bars outside the requested range, rather than the missing data. These
responses must not be accepted as requested coverage. The original strict
coverage gate correctly rejected the incomplete dataset.

The same venue, instrument and symbol's one-minute endpoint returned all 6,000
required observations. Each group of five complete, unique, valid minutes was
aggregated using first open, maximum high, minimum low, last close and summed
volume. This recovered 1,200 real spot bars, without flat fills, interpolation,
cross-venue prices or perpetual-market substitution.

## Implementation

- `scripts/diagnose_btc_history.js` caches hash-checked raw download pages and
  reports exact gaps, duplicates, invalid values and out-of-range responses.
- Gap probes use batched one-minute requests rather than 1,200 separate calls.
- Minute evidence is saved for every reconstructed five-minute bar.
- `scripts/install_btc_recovered_history.js` refuses incomplete recovery and
  existing execution snapshots, checks the original frozen runner/plan, merges
  only the matching original history, and records recovery provenance.
- The installed 5m execution dataset has 424,512 bars, ending at the original
  development cutoff, before reserved validation data. Native 1h/4h agreement
  remains mandatory in the unchanged preparation runner.
- No original study plan, strategy code, candidates, costs, dates, evidence
  requirements, validation/holdout stages or previous reports were changed.

Generated evidence is in
`reports/research-campaigns/btc-history-recovery-20261023/`; study provenance is
`reports/research-campaigns/btc-fixed-history-v1/recovery-provenance.json`.

```powershell
node tests/btc_history_diagnosis.js
```

The generic frozen downloader is deliberately not patched in place: changing
it would invalidate active experiment hashes. Recovery is an explicit,
same-market data-ingestion step with independent coverage/aggregation checks.
