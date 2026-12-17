# BTC 4h Episode Execution And Results

Completed November 19, 2026. The registered protocol, rule adapter and original
Plan1 sources were not modified. This separate execution implementation pins
its own runner, statistics, admission tests, engine copy and allowed input hash
before the first market cell. No ongoing collector, saved candidate or reserved
historical/final/prospective block was modified or evaluated.

## Admission And Operations

The isolated engine passed episode, pending-delay, warmup, equality re-arming,
filled-entry consumption, prefix-causality, stop/gap/entry-bar, independent
accounting, cash-limit and incomplete-data refusal fixtures. Source/input pin
corruption, receipts, whole-cell reuse, interrupted-cell refusal, exclusive locks,
paired resampling and unchanged gates were tested using isolated fixtures.
All four control reruns reproduced Plan1 metrics AND individual trades exactly
before the new candidate's market cells were admitted.

A preparation-only circular-import error occurred before any market cell.
Its attempt record and engine were preserved under
`reports/research-campaigns/btc-4h-episode-v1/preparation-audit-20261119T132305Z/`.
The unregistered runner export order was repaired, audited and admitted again;
no scored cell, frozen rule, research receipt or candidate state was reset.

Commands, with `ZGUA_LOCAL_ONLY=1`:

```powershell
node tests/btc_4h_episode_v1.js
node tests/btc_4h_episode_admission_v1.js
node scripts/btc_4h_episode_study_v1.js prepare
node scripts/btc_4h_episode_study_v1.js run
```

Preparation and completed runs reuse identity-verified artifacts. Market cells
run sequentially in hidden network-disabled Node children, capped at 300 seconds
and 1 GiB V8 heap each. Eight cells maximum; there is no background search.
Completed-cell and interrupted-attempt guards must not be bypassed.

## Results

BTCUSDT spot, intended/tested 4h signals and 5m execution. Previously inspected
development: 2022-01-01 inclusive to 2025-10-06 exclusive, UTC. Total initial-account
returns, NOT annualized. Base assumed global Bybit spot taker fee 0.1% per side;
modeled slippage 2 bps per side, deducted separately in net. Actual account fees
remain unverified. Gross and fees-only attribute each costed sizing path.

| Rule | Scenario | N | Gross | Fees only | Net | Drawdown |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| Momentum28d control | Base | 239 | 12.416% | 8.406% | 7.603% | 3.135% |
| Single episode | Base | 93 | 7.252% | 5.595% | 5.263% | 2.294% |
| Momentum28d control | Double cost | 236 | 12.137% | 4.476% | 2.944% | 3.927% |
| Single episode | Double cost | 92 | 5.988% | 2.805% | 2.168% | 2.515% |
| Momentum28d control | Extra 4h entry delay | 226 | 10.606% | 6.797% | 6.036% | 3.506% |
| Single episode | Extra 4h entry delay | 95 | 5.403% | 3.701% | 3.361% | 2.889% |
| Momentum28d control | EU fee sensitivity | 239 | 12.006% | 2.270% | 1.491% | 4.174% |
| Single episode | EU fee sensitivity | 93 | 7.164% | 3.071% | 2.744% | 2.584% |

Double cost uses 0.2% fee and 4 bps slippage per side. EU sensitivity uses
0.25% fee and 2 bps slippage per side. Delay retains base costs.

Single-episode base modeled fees/slippage were 165.70/33.14 currency units,
versus control 401.08/80.22 on 10,000 initial capital. Lower cost accompanies
fewer entries and changed sizing/position paths; this is not a fee-only causal
decomposition. Base profit factor rose from 1.252 to 1.466, but net return fell.
Do not cherry-pick the favorable EU or drawdown comparison as a qualification.

## Frozen Decision

REJECTED. The candidate has 93 base trades versus the unchanged minimum 100.
Its adjusted absolute UTC-week bootstrap lower bound is -3.179%; its paired
incremental lower bound against the control is -12.993%. Both required bounds
must be positive. Alpha is 0.05/8 with 10,000 identical paired week draws.
Dependence across multi-week trades and adaptive/lifetime selection remain
limitations. More resampling or existing trades are not independent evidence.

The reused gate helper labels the incremental failure
`no_incremental_compression_evidence`. In THIS frozen result that inherited
machine identifier means **no positive paired incremental episode-rule bound**;
no compression rule was tested here. Preserve the scored source and label;
do not rewrite the results to change a cosmetic identifier.

This version stops. No reduced sample gate, parameter expansion, automatic
rolling stage, exit optimization, increased risk, paper observer or trading
promotion. All prior Plan1 failures and its full scenario matrix remain linked
in the new results. Existing frozen prospective studies continue independently.

Artifacts: `reports/research-campaigns/btc-4h-episode-v1/` contains the original
registration, execution plan, admission, eight cell results/receipts, append-only
trial ledger, cumulative-history registry, full results and completion receipt.
