# Market structure and Cipher B-style divergence annotations

Original ZguaCharts calculations. No proprietary LuxAlgo or Market Cipher code
is copied, executed, or represented as an exact match. No research engine or
saved strategy/paper state is modified. These are chart indicators, not a
profitability claim or new automated-trading rules.

## Market Structure & Liquidity

Enable `market_structure` in the chart indicator menu.

- Strict confirmed high/low pivots: defaults5 bars each side for internal
  structure and20 for swing structure, separately configurable.
- A CLOSED candle beyond an unbroken pivot gives BOS in the established
  direction or CHoCH against it. First breaks initialize direction and use BOS.
  Each pivot breaks only once. Internal labels use an `i` prefix and dashed
  lines; swing lines are solid. Identical internal/swing labels are deduplicated.
- EQH/EQL compare consecutive confirmed highs/lows within0.1 times the14-bar
  simple-average true range at confirmation; default3 bars each side.
- BSL/SSL sweeps require a wick through an unbroken level without a closing
  break; at most one sweep per pivot. These describe OHLC behavior, not proven
  resting orders, institutional intent, or actual liquidation events.
- Markers appear at the next bar opening after the confirming candle closes.
  Lines connect the historical pivot/level to the break, sweep or equal pivot.
  They do not imply the event was known at the first endpoint.
- Default24 recent events, hard configurable maximum150. Internal structure is
  off by default; explicit saved settings are preserved. Toggles cover internal,
  swing, equal levels and sweeps. This initial implementation does not include
  proprietary order-block classification, filled supply/demand zones or FVGs.
- Liquidity uses independent strict seven-left/seven-right pivot highs/lows.
  The latest three untouched levels and latest touched level per side are drawn solid to confirmation, dotted forward
  until first touch by a closed candle (including equality). A wick touch ends
  the line whether the close rejects or breaks it. Forming candles do not
  finalize touches. Labels identify inferred buyside/sellside liquidity, not
  actual orders or a measured chance of a breakout. Replay calculates from its
  supplied prefix only; lines are retrospective annotations after confirmation.
  Only the newest untouched level on each side receives a text label, avoiding
  repeated overlapping names; the other retained levels still have visible lines.

Definitions/reference, not copied source:
https://docs.luxalgo.com/platform/algos/price-action-concepts/market-structures
https://docs.luxalgo.com/platform/algos/price-action-concepts/liquidity

## Cipher B-style Oscillator

Regular divergences enabled by default; hidden divergences optional. Defaults:
strict WaveTrend primary-wave pivot3 left/3 right,5 to80 bars between successive
pivots of the same side. Actual price lows/highs are sampled at those oscillator
pivots. This is not the independent extrema of unrelated rolling windows.

Bullish regular: price lower low, WaveTrend higher low; green connecting line.
Bearish regular: price higher high, WaveTrend lower high; red connecting line.
Hidden variants invert the relative price/oscillator relationships. Equality is
not a divergence. No oversold/overbought requirement is implied by this version.
Only consecutive same-side pivots are compared; skipped short pivots can reduce
signals. Confirmation markers are at the next opening after all right bars close.
Connections are two pixels wide; hidden connections are dotted. Confirmation
circles remain at their observation time, not backdated to the pivot.
Cross arrows now require a closed-bar WT cross from below -40 (Recovery) or
above +40 (Rollover), with five bars between displayed crosses. They appear at
the next opening, anchored to WaveTrend rather than the flow histogram.

## Confluence, not probability

The chart-only summary excludes the forming candle. Each direction can receive
25 points for WT/signal alignment, 20 for flow sign, 15 for centered RSI sign,
25 for a divergence confirmed within eight observed bars, and 15 for a qualifying
cross within three closed bars. Ties/zeros do not earn directional points.
Review requires at least 60 points AND a fresh cross or divergence; otherwise
Wait. These correlated, uncalibrated weights are not a win probability, entry
authorization or position-aware exit logic. No research engine is changed.
The older shared bias-score function remains unchanged for existing consumers.

Lower studies have their own settings/help toolbar and are no longer duplicated
in the price-chart label list. Help explains abbreviations, markers, timing and
score weights; annotation records without a studies list no longer crash it.

The reference screenshot resembles the public VuManChu interpretation:
https://www.tradingview.com/script/Msm4SjwI-VuManChu-Cipher-B-Divergences/
Our formula/parameters and display are not a certified equivalent to it or to a
paid Market Cipher product.

## Rendering and tests

The segment renderer now supports both the price chart and oscillator charts.
Annotations do not extend price autoscaling. Refreshes update existing chart
instances; changing event lists does not trigger chart reconstruction.

`python -m unittest tests.test_chart_structure tests.test_indicator_parameters tests.test_indicator_catalog tests.test_extended_indicators tests.test_community_indicators`

`python tests/generate_structure_fixture.py`

`node tests/chart_structure_browser.js`

Tests cover delayed availability, prefix/replay stability, duplicate prevention,
equal-level tolerance, wick sweeps, settings, bounded output, rendered segments,
desktop/mobile screenshots and stable refresh instances. Fixtures are synthetic,
not trading-performance evidence.
