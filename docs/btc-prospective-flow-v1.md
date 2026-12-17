# Prospective BTC Flow Protocol V1

Prepare: `node scripts/btc_prospective_flow_v1.js --prepare`
Daily development check: `node scripts/btc_prospective_flow_v1.js --checkpoint`
One validation assessment, only after its window ends:
`node scripts/btc_prospective_flow_v1.js --validate`

All boundaries below are UTC. Development: November 3 inclusive to November 24
exclusive. Validation: November 24 inclusive to December 15 exclusive. These are
future periods frozen before collection, not relabeled old optimization data.
Development observations are descriptive; no tuning or additional hypotheses
may be introduced under this protocol. Six predeclared cells: two entry rules
at 15m, 1h and 4h decision/holding cadences. Names include the intended timeframe.

Both rules are spot long-only and require positive five-minute taker imbalance
at least 0.5 and mean depth imbalance above zero. Continuation requires positive
or zero lagged 15-minute momentum; absorption requires negative momentum.
They share the fixed 15-minute feature definition across the three cadences;
this does not assert each feature is optimal for that timeframe. Price-only
baselines use the same momentum sign and execution assumptions. Testing the
second hypothesis prospectively is not evidence that earlier negative flow
results have improved. No short selling, leverage, new orders or saved-candidate
changes are involved.

Every feature minute needs a unique matching publication receipt available
before the original decision time. One-minute lag accounts for publication
delay. Missing/conflicting data are excluded, never backfilled with invented
flow. Outcomes need complete intervening minutes and first-trade proxies within
five seconds of entry/exit. These proxies are not executable fills.

Every cohort reports mean gross bps, Bybit global spot fees-only (0.1% per
side), net including assumed 2bps slippage per side, EU 0.25% sensitivity and
doubled primary costs. These are reference assumptions, not verified account
fees. Derivative research must separately label 0.055% taker/0.02% maker rates
and funding; cheaper perpetual fees must not be applied to spot returns.

Per cell: at least 100/50 development/validation nonoverlapping episodes,
7/3 distinct days and three day-bootstrap blocks. Positive doubled-cost absolute
and incremental primary-net lower bounds are required in both stages. The six
fixed comparisons use alpha 0.05/6. Day and momentum-bin matched benchmarks
use the same holding horizon and costs. Bounds with so few days are only screens,
not proof of stable returns. All cells are disclosed; no best-cell cherry-picking.

Validation cannot be scored before December 15. Seal development first; the
validation report is written once. Each stage has an exclusive attempt marker,
input snapshot/receipt and result receipt. An orphan attempt requires audit.
No reserved historical or final holdout is opened. Any passing cell requires
manual execution/fee/further-paper review, not automatic deployment.

Run `node scripts/report_btc_flow_cost_views.js` for a separate gross/net view
of the latest completed old checkpoint. Frozen old reports are not rewritten.
No database is used by these research scripts. Local-only development remains
enabled and production settings remain unchanged.
