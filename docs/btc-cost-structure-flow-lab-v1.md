# Sequential Cost, Price-Response And Relative-Flow Lab V1

Run `node scripts/btc_cost_structure_flow_lab_v1.js`. It freezes a separate
protocol before scoring and runs three stages in order. Each stage has an
exclusive start marker and immutable report/receipt. Interrupted stages require
audit; complete stages are not silently rerun. Source hashes and original parent
receipts are verified. No original candidate, state, frozen engine or prospective
study is changed. No database, external download, live order or leverage is used.

## 1. Cost-Aware Price Structure

BTCUSDT spot, intended15m/1h/4h. One fixed failed20-bar breakdown reclaim:
closed candle low below prior20 low, close back above that low, bullish body.
Compare the same entry without/with a room filter. The room filter requires both
distance to prior20 high and two EMA-ATR14 units to exceed twice the modeled
round-trip cost. This is a causal scale screen, not a target forecast. Entry at
next signal open; fixed exit four signal bars later. One-bar additional delay
is disclosed separately. No ideal high/low exit, trailing/partial-profit fitting
or protective-stop portfolio simulation is performed in this screening stage.

Use the verified pre-reserved development input; score four previously inspected
2022-2023 half-year panels, each with600 warmup bars and complete real5m paths.
All data are reused development, not fresh validation. Match the baseline by
calendar week, causal EMA50/200 regime and fixed ATR-bps bins to ask whether the
room criterion adds more than broad volatility selection. Gates require100
filtered episodes,20 per panel, positive net in3/4 panels and positive adjusted
double-cost absolute/incremental lower bounds. No automatic promotion follows.

## 2. Buying Pressure Versus Price Response

Use one immutable recorded spot-flow checkpoint, with original-decision
publication proofs and complete outcomes. Classify taker imbalance>=0.5 by
prior15m price rising versus not rising. These are neutral descriptive groups:
buying pressure without rising price is NOT declared bullish absorption, and
negative returns do not automatically authorize a reverse/short strategy.
Compare both groups to price-sign controls at15m/1h/4h cadences/holding horizons.

## 3. Past-Only Relative Pressure

One predeclared90th-percentile rule, not a percentile grid. Each decision uses
only earlier originally-available feature windows within48h, with at least96
valid15m windows spanning24h. Current/future features and future outcomes are
excluded from the threshold. Require positive/zero price momentum and positive
depth, then compare static0.5 versus relative pressure on the SAME history-eligible
cohort. Missing reference history yields insufficient evidence, not a fallback.

## Interpretation

Both flow stages reuse recorded data with a fixed November1 UTC earlier/later
split; neither is independent validation. They require100/50 episodes and7/3
days plus positive double-cost/incremental bounds in both parts for even a future
protocol proposal. Family size12 covers three structure models, six neutral
price-response groups and three relative-pressure models. Alpha=0.05/12.
Historical blocks use weekly bootstrap; flow blocks use UTC days.

Every cohort shows gross, fees-only, net with slippage, EU fee sensitivity and
doubled costs. Global spot reference:0.1% per side plus assumed2bps slippage per
side. EU sensitivity:0.25% per side. These are not verified account fees or fills.
Returns are unit-cash episode means, not portfolio profit. Samples are greedy
chronological nonoverlap per model; counts across models must not be summed as
independent trades. All failures are disclosed. Existing prospective validation
and historical/final holdouts remain unopened.

At completion the lab checks the evidence for a next-step proposal. It does not
start another experiment, change current thresholds or tune exits automatically.
