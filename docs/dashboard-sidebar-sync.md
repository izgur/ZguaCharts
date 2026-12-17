# Dashboard sidebar and synchronized history

- Only rows whose Sync checkbox is enabled participate. Their union timeline
  supplies the same logical indices; the visible range is clamped to the
  intersection of their real histories, with a six-coarse-bar minimum span.
- Logical-range events catch scrolling beyond the first/last real timestamp.
  Updates are coalesced into the next animation frame because the library's
  range getter can still hold the previous value inside a range callback.
  Shared right-axis minimum widths keep equal timestamps horizontally aligned.
- Pinned prices and the dashboard watchlist show Last, 1h, 4h and 1d columns.
  One cached hourly history request per exchange/symbol supplies all three
  changes. Missing reference history stays unavailable; percentages use at most
  two decimal places. The pinned heading's plus button opens the existing
  exchange/symbol add form. Existing layout symbols and exchanges are retained.
- Crypto Movers owns the Bubbles button in its heading rather than its footer.
- Dashboard and Charts share the existing alert editor/API. Their sidebar shows
  active/saved counts, up to six saved alerts, and the three latest triggers.
  Guest access remains gated by the server; no account or permission is inferred
  from the guest's personalized menu label. Dashboard writes use its session's
  CSRF token. No live trading or strategy/research behavior is changed.

Checks: `tests/dashboard3_browser.js`, `tests/chart_presentation.js`,
`tests/test_market_data.py`, `tests/test_chart_alerts.py`.
