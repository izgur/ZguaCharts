# Historical BTC Opportunity Panels

BTCUSDT spot only. Intended signal frames 15m, 1h and 4h remain separate.
No real orders, leverage, saved-candidate changes or reserved-stage access.

## Fixed Design

Seven calendar half-years run from 2022-01-01 to 2025-07-01. The first four
are discovery, the last three chronological historical confirmation. Every
candle comes from the existing verified 5m snapshot ending before reserved
validation starts on 2025-10-06. These panels have prior research exposure;
confirmation is not described as untouched or independent validation.

At each closed signal candle, compare simple long-spot continuation after an
upward eight-bar move of at least one ATR with reversal after a downward move
of at least one ATR. ATR is EMA(14) true range. Report bullish, bearish and
ranging contexts separately using causal signal-frame EMA50/EMA200 and prior
24-bar EMA50 slope. No short position is implied by bearish context.

Fixed horizons are 4, 16 and 48 signal bars. Normal modeled costs are 0.1%
fee and 0.02% slippage per side. Report normal and double costs, one-signal-bar
entry delay, and excursions, never treating an observed high as an executable
exit. Episodes do not overlap inside a cell; missing/incomplete paths reject.

There are 54 predeclared opportunity models (two families, three regimes,
three horizons and three frames), evaluated over four discovery panels for
216 cells. These are not 216 independent strategies. Random-entry expectation
is weighted to the exact episode calendar-week/regime frequencies; overlapping
pool returns are not counted as independent trades. Weekly bootstrap inference
is exploratory, with alpha 0.05/54 and 5,000 replicates.

## Conditional Stages

Discovery requires >=100 episodes total, >=20 per panel, positive net means
in >=3/4 panels, and positive adjusted lower bounds for doubled-cost net and
excess over the matched random expectation. Choose at most one model per frame
by median discovery-panel net return. Do not use confirmation in ranking.

For selected families, freeze a nine-point neighborhood: lookback 4/8/16 and
threshold 0.75/1/1.25 ATR. The center remains 8 bars and 1 ATR; do not substitute
a lucky neighbor. At least five neighbors must pass discovery. The fixed center
then needs >=20 episodes, positive normal/double-cost/delayed means in every
later panel, plus positive adjusted excess over exact nonoverlapping matched
random ensembles with >=80/100 complete draws. Insufficient matches cannot
be rescued by loosening matching.

Only a stable confirmed center earns actual risk-sized frozen-engine replay:
baseline, 2R-target variant and 50%-at-1R-plus-trailing variant. Test all seven
panels with normal/double costs and delayed entry. Existing protective/soft
exits remain; labels do not promise pure target-only rules. A nominal 0.25%
risk budget is not a guaranteed loss bound. No automatic exit winner is chosen.

If discovery fails, explicitly skip confirmation/exit tuning rather than spend
time making rejected ideas fit more panels. Fresh validation requires a separate
reviewed, frozen full candidate and protocol; the existing holdout stays closed.

Run `node scripts/btc_opportunity_panels.js`. All files under
`reports/research-campaigns/btc-opportunity-panels-v1/` are new. Plan/source/input
receipts are checked, reports write once, and interrupted attempts require audit.
