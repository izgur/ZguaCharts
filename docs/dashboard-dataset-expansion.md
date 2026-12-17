# Dataset-aware Dashboard 3 expansion

Price rows open the native single-pane Charts modal, with indicators and the
existing Open Charts/Back to Dashboard toolbar actions. Dataset overlay/panel
rows now expand their own existing charts directly; no BTCUSDT substitution and
no initial redirect to the Data Explorer.

The expanded dataset row retains metric IDs, real values, sources, normalization
mode, asset context, interval, period, data availability and coverage notes. Its
existing chart instances move into the modal and back rather than being replaced
with a price iframe. Selections changed in the modal persist to the dashboard.
Refreshing or changing interval/period keeps the Back to Dashboard action present.
The optional Open Data Explorer link carries the current complete selection and
controls. Outside click, Escape and browser Back restore the row to its original
position. Native-price iframe messages require matching origin AND source.

Supported collected datasets use one generic rendering path: price context, open
interest, funding, account long/short, spot/perpetual turnover, price basis,
stablecoin supply, IV, sentiment, dominance and market-cap variants. They remain
metric charts, not synthetic OHLC candles. Native price-only drawing/indicator
tools are not automatically applied to them. No unavailable data is substituted,
and limited dominance history is still limited when expanded.

Verification: `node tests/dashboard_dataset_links.js` and
`node tests/dashboard3_browser.js`. Tests distinguish dataset and price expansion,
exercise BTC/ETH dominance, change period in the modal, preserve chart identity,
check actual deep-link values, return/restore, and cover desktop/mobile layouts.
