# Market Data

Open Community > Market Dashboard for the source-card dashboard, or Community > Market Data for the directory and Explorer. These routes have their own frontends; neither their widgets nor chart runtimes load on the normal chart page. Browsing Sources makes no provider requests. The Dashboard reads five cached snapshot series and displays a real BTC price chart. Source search, category filters and favourites work independently from charts. Favourites share the Explorer preference document. Data Explorer uses independent, bounded reads of collected snapshots. Charts share timestamps, zoom and crosshair positions, with distinct units and honest gaps.

## Available adapters

- Bybit: BTC/ETH price, open interest, funding, account-count long/short ratio and spot/perpetual quote-turnover ratio.
- DefiLlama: global stablecoin circulating USD value.
- Alternative.me: daily Fear & Greed, with attribution.
- Deribit: BTC/ETH volatility index; this is not options skew.
- Coinalyze: reported buy/sell-volume CVD and liquidation volumes, only after configuring a server-side `COINALYZE_API_KEY`.

Exchange netflows, MVRV Z-Score, options skew and global liquidity currently have external chart links only. Directory access labels distinguish free websites, APIs, libraries, paid services and unverified offerings. No paid charts are scraped or approximated.

## Operations

Apply schema migrations before deploying. Default web requests never contact providers. The separate worker stores up to 2,000 observations per series in PostgreSQL `market_data_cache`; the web process retains at most 32 snapshots. Each payload is capped at 2 MB, provider responses at 4 MiB. Requests have timeouts, fixed destinations and no redirects. Failures retain previous snapshots, visibly marked stale.

For an initial development collection:

```powershell
./.venv-production/Scripts/python.exe scripts/collect_market_data.py --once --frames 1h,4h,1d
```

Start a single hidden local collector, checking saved process identity first:

```powershell
./scripts/start-market-data-collector.ps1
# Explicitly select production snapshots (does not change accounts or trades):
./scripts/start-market-data-collector.ps1 -Environment production
```

The production worker uses the ignored `.env.production`; development uses `.env`. This collector is unrelated to paper/order-flow trading workers. It polls sequentially every five minutes with per-metric freshness checks and rate-limit spacing. Global daily metrics refresh every six hours. Snapshots are flagged stale after 15 minutes (12 hours for global daily datasets), rather than misrepresenting a sequential collector as a real-time feed. A locally hosted worker stops when the PC shuts down. An always-on deployment requires a separate worker or scheduled job; no paid Render worker is provisioned automatically.

Provider history varies: Bybit OI is capped at 200 observations, funding at 200 events. Period presets run from one week to five years plus all collected history; a long requested window does not invent missing data. Daily Bybit price/turnover uses up to two bounded pages (2,000 candles); daily Deribit IV requests up to five years. Intraday history is shorter. CVD starts at zero at the first returned observation, not at the asset's inception. Optional browser auto-refresh only reloads snapshots and is off by default.

Dataset headings link to their provider chart/metrics page where a verified path exists. Some provider pages require selecting the asset or metric on their site. Hover a sidebar dataset name for 550 ms, focus it with the keyboard or tap it to open interpretation details. These explain constructive/risk context without claiming certainty or recommending an entry.

Click an Explorer chart (or focus it and press Enter/Space) to expand its existing chart into a full-screen dialog. Metadata and source stay above the chart. The asset/interval/period/comparison selectors and dataset legend are available inside the dialog. Changing them updates cached data without leaving full-screen mode. Escape or the close icon reverses the expansion; dragging still pans. Expansion itself does not re-fetch data. Reduced-motion preferences suppress the transition; periodic browser refresh pauses while the dialog is open.

Expanded charts have labelled return buttons at the top and bottom; double-clicking an already expanded plot also returns to the Explorer. The native right-click menu is preserved. Dataset details end with nine Performance tiles (1D/3D/1W/2W/1M/3M/6M/1Y/5Y). Positive-baseline price/size metrics use percentage change, funding uses percentage-point changes, and indices/signed flow use point changes. Calendar periods clamp month ends; insufficient history, nonpositive percentage denominators and large baseline gaps show unavailable. Daily observations are not interpolated.

The Charts right sidebar ends with the same Performance grid for its active instrument, enabled and expanded by default. Visibility is controlled by the final checkbox in Watchlist settings; expanded/collapsed state is saved separately. It prefers collected Bybit BTC/ETH daily snapshots, otherwise requests a bounded 2,000-candle daily history. Requests are independent of chart rendering, cached for five minutes, deduplicated and serialized; only eight histories are retained in browser memory.

Panels preserve raw units. The full-width dataset legend replaces the Explorer sidebar and lists every metric; up to eight available datasets can be selected. Stable swatches match their plotted lines. Disabled entries retain their explanation controls. All available metrics get original-unit readings, even when not selected; Overlay adds a separate standardized z-score value rather than replacing the real value. Loading the Explorer reads each available metric sequentially from shared snapshots only, not from providers. Chart descriptions are not displayed; detailed interpretations remain in the legend's hover/info panel.

Optional Overlay adds a standardized z-score comparison over the shared coverage window, with distinct colours and synchronized crosshairs; it never forward-fills gaps. A flat series maps to zero. Standardized overlap is not a correlation coefficient or performance return. Raw panels remain below it for inspection. Comparison presets group leverage, liquidity/sentiment and volatility context.

Signed-in users save favourites/comparison preferences to their PostgreSQL profile; guests save on their device. Public snapshots are shared, not personal backtest results. Comparison links contain metric/asset/interval selections only.

## Personal Dashboard 2

### History, Movers and Loading

Spot pair catalogues retain all listed quote currencies, including BTC/ETH/BNB quotes. Binance instrument records expose base/quote assets, and Dashboard 2 search accepts `ETH/BTC` and compact symbols. Search results can pin or add charts from any configured exchange, not only Bybit USDT markets. Prices below one use finer chart precision, and pair charts retain their actual quote unit.

The Market indices sidebar links ETH/BTC to the native chart and BTC.D, ETH.D, BTC.D+ETH.D, USDT.D, TOTAL, TOTAL2, TOTAL3 and OTHERS to TradingView historical charts. Seven new local datasets use CoinGecko `/global`: BTC, ETH, BTC+ETH and USDT capitalization shares, total capitalization, capitalization excluding BTC, and capitalization excluding BTC+ETH. They share one provider response and accumulate last-observed daily history from integration onward; the free endpoint does not provide a historical dominance backfill. BTC+ETH is explicitly the named two assets, not a dynamic top-two basket. Provider methodologies differ from TradingView; these are not claimed to be exact CRYPTOCAP replicas.

The main A action fits directly to finite candle high/low values with padding and cancels pending range synchronization. Invalid stored ranges are not frozen into live updates. Changing instrument/timeframe resets its old price scale, while ordinary updates preserve valid manual ranges.

Routine indicator refreshes now reuse existing chart containers, canvases and series when their structure/settings match. A real structural change still rebuilds the studies. Refreshes preserve price ranges, restore logical ranges synchronously, and avoid redundant axis-width writes. New candles and prepended history immediately pad existing studies with matching timestamp-only whitespace while calculations are pending, preventing a temporary logical-index mismatch without inventing indicator values. Regression checks retain canvas identity, delay indicator responses during a history prepend, verify matching chart coordinates and check that candles remain rendered.

The Explorer always refreshes its shared snapshots every minute while visible, including an expanded chart; manual refresh and auto-refresh controls are removed. Funding daily history is paginated once (up to 40 requests), retained in the snapshot and incrementally merged thereafter. The daily value is the last observed funding event per UTC day, not a sum or annualized rate. Each series response explicitly flags requested periods that exceed its real history. Selecting five years never fabricates older observations; intraday and other providers may still have shorter coverage.

Dashboard 2 confines the metric strip and universal search to its main column. The right sidebar begins at the same height with ten gainers and ten losers among CoinGecko's top 200 by market capitalization, then the watchlist. Its Bubbles button opens a native fullscreen dialog with all ranked assets, 24-hour percentage changes, proportional absolute-change bubble areas (a small visibility floor applies), hover values, provider chart links and an accessible market list. Escape and the close icon return to the dashboard. Rankings include stablecoins and wrapped assets if ranked by the provider; absent/invalid readings are excluded, not replaced with exchange-only rankings.

One CoinGecko `coins/markets` request is collected every 15 minutes and saved as `markets:top200`; web requests only read this snapshot. A free `COINGECKO_DEMO_API_KEY` may be set on the server if keyless access is unavailable. Failed collection retains the previous cache; snapshots older than an hour are labelled stale. No new tables are required. Provider reference: https://docs.coingecko.com/reference/coins-markets.

The experimental progressive-loading path and its saved preference/UI have been removed following intermittent chart blanking. Charts use the original concurrent indicator/tactic startup after candles arrive. Watchlist prices still publish before watchlist signals. Study-canvas reuse and synchronized timestamp padding remain in place. Tactic overlay refreshes now reuse compatible series and preserve the main price/time range.

FreshV3 BTC/USD-family markets use cash (zero return) as their strength benchmark unless an explicit benchmark is supplied. Comparing BTC 4h strictly against itself previously blocked every entry. Altcoins retain BTC-relative comparisons and RelativeStrengthV2 is unchanged. This is a research-only behavior correction, not a promoted or proven profitable tactic.

All chart surfaces format axis/crosshair timestamps in the browser's local timezone using `Intl.DateTimeFormat`, including daylight-saving changes. Underlying candle timestamps remain UTC epoch seconds for alignment, indicators and backtests. `/charts` deep links accept any syntactically valid symbol and configured source/timeframe rather than a BTC/ETH-only subset. FreshV3 on <=5-minute or non-five-minute-multiple signal charts displays a compatible-timeframe notice and does not invoke the backtest engine; the backend independently rejects these combinations before fetching candles. Valid FreshV3 still requires real 5m execution coverage.

Dashboard 2 now defaults to every connected non-price metric (migrating the original five-metric defaults once). External-only feeds are omitted from Customize and remain in the source directory. API-key integrations have a separate section with server-side setup instructions for `COINALYZE_API_KEY`; keys are never stored in layouts. Coinalyze CVD/liquidations and the additional reported buy-volume share feed are available after connection. Another keyless feed, perpetual/spot price basis, compares timestamp-matched Bybit closing prices as `100*(perpetual/spot-1)`; funding, basis and buy-volume-share changes use percentage points. References: https://api.coinalyze.net/v1/doc/ and https://bybit-exchange.github.io/docs/v5/market/kline.

Charts account snapshots retain the market-workspace document, while individual chart-layout snapshots exclude it; loading an older chart layout cannot erase the personal dashboard. The symbol-add field is cleared after a successful pin.

The compact header now defaults to two rows with each price displayed inline (symbol, value, selected-period change). Customize/refresh live inside the Z-logo menu; the introductory heading and always-visible layout selector have been removed. Saved layouts remain selectable inside Customize. Its Add price form provides exchange-specific symbol suggestions and a change period; each pinned item also has exchange and period selectors. The default Bybit 24-hour prices use the shared batch snapshot. Other exchanges/periods reuse bounded candle reads (up to 63 points for hourly changes or 33 daily points for monthly changes), with a five-minute client cache and no substitution from another exchange. Ticker clicks open Charts; hover retains details.

External-only and API-key-gated metrics can be pinned, but show their access requirement and provider links rather than fabricated numerical readings. Their Performance grid remains unavailable until a validated feed is connected. Back-forward-cache restoration rebuilds chart observers/runtimes after pagehide cleanup, preventing an empty workspace after Back navigation.

`/community/market-data/dashboard2` is a separate, independently loaded workspace. The Z logo opens navigation on hover or click. The full remaining header is a configurable price strip, defaulting to twelve major Bybit USDT perpetuals (BTC/ETH/SOL/BNB/XRP/DOGE/ADA/TRX/AVAX/LINK/SUI/LTC); this is a curated starting selection, not a claimed live market-cap ranking. Overflow pans automatically, pauses on hover/focus and honors reduced-motion settings; manual horizontal scrolling remains available. Users can choose one to three header rows and pin/reorder/remove prices through Customize and symbol search.

The separate non-price strip defaults to BTC funding, long/short account ratio, global stablecoin supply, BTC spot/perpetual turnover ratio and Fear & Greed. Hover for 550 ms or click a reading to inspect its source, interpretation, caveats and nine Performance periods. Funding uses percentage-point changes, indices use point changes, positive-baseline quantities use percentage change. Daily history is loaded only when requested and unavailable periods stay unavailable.

One collector batch call to Bybit `GET /v5/market/tickers?category=linear` saves bounded numeric-only USDT perpetual quotes under `quotes:bybit` in the existing snapshot table. `/api/market-data/quotes` reads that snapshot, filters up to 36 requested symbols, explicitly reports missing symbols and flags old snapshots. Production web requests never initiate provider calls. Existing collector launchers need a restart after updating this collector; no new schema migration is needed beyond 002. Source reference: https://bybit-exchange.github.io/docs/v5/market/tickers.

Universal search groups exchange instruments, datasets and provider sources, with pin/add-chart/open-chart/API-doc actions. Symbol charts reuse the ordinary read-only candle endpoint; derivative Explorer datasets retain their validated BTC/ETH coverage. Rows can switch between candle charts, normalized overlays, aligned raw panels, performance and the source directory. Customize provides row reorder, duplicate/remove, chart height and one/two-column layout, plus reorderable sidebar modules. Fullscreen moves the same row (including controls) into a native dialog; return buttons, Escape and double-click close it. Every applicable row links to Charts with symbol, exchange and timeframe.

Workspace documents are account-scoped under `zgua-market-workspace-v1` (PostgreSQL when configured), with local device saving for guests. Up to eight named workspaces, 24 rows/workspace, eight datasets/row and 36 pinned prices protect the client/server from unbounded layouts. Only visible/expanded rows refresh; offscreen charts release resources after 30 seconds and retain their visible time range. Requests are deduplicated, limited to two concurrent operations with a bounded queue, and cache at most 48 browser responses. No trading workers or tactic rules are started by this page.
