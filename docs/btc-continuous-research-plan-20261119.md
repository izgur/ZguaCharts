# BTC Continuous Research Proposal

Implementation update: the user approved **4h only** for new research. The first
registered bounded batch is described in `docs/btc-plan1-4h-v1.md`; its exact
source-pinned plan controls execution. The 1h/15m proposals below are deferred,
not approved new searches. Existing frozen studies remain unchanged.

Prepared November 19, 2026, Europe/Ljubljana. Status: planning document, NOT a
registered experiment, started optimizer, scheduled service or profitability
claim. No strategy, threshold, new research gate or future date is frozen by
this document. Exact protocol registration must precede any new scoring.

## Objective And Boundaries

Find a repeatable BTCUSDT after-cost advantage at comparable risk, not the
largest optimized historical percentage. Intended signal frames remain 15m,
1h and 4h; the first priority is 4h. Published long-horizon momentum evidence
does not prove an intraday adaptation or optimal signal timeframe.

All work remains paper-only and local-only, without Neon, orders or leverage.
Existing candidates/checkpoints and retired observer dispositions are preserved.
The original six-cell and separate three-cell prospective protocols remain
unchanged. Their reserved data cannot become development data for this search.
The XRP/BNB forensic exception does not authorize new multi-symbol discovery.

Public collection remains capped at December 30, 2026, 23:00 UTC. Neither this
plan nor a passing backtest extends it. New prospective evidence after that cap
would require explicit separate collection authorization and registered dates.

## Evidence To Carry Forward

- The legacy +338.98% XRP Simple ATR return reproduced in the legacy engine,
  not a corrected full-history model. Its risk, exposure and execution defects
  prevent treating that headline as validated capital growth.
- The fixed BTC 4h breakout reproduced over January 2022 to October 6, 2025
  exclusive: 142 trades, +8.24% gross, +5.71% fees-only, +5.20% net. Doubled
  fees/slippage left +1.80%; an extra signal-bar delay left +3.41% net.
- Those BTC results assume spot taker fees 0.1% and slippage 2 bps per side,
  0.25% initial stop risk and at most 100% cash exposure. They are reused
  development account results, not annualized returns or independent evidence.
  Actual fees remain unverified. Gross holds the costed position path fixed.
- The breakout uncertainty gate still fails. Its better result does not prove
  that any particular complex filter is harmful: controls differ in entries,
  exits and time exposure. A matched, one-change comparison is needed.
- Many 15m price-action, range-reclaim and flow branches already failed. Do not
  resurrect them under new names, repeat their grids or optimize exits merely
  to make a losing gross entry look positive.

See `docs/legacy-return-and-breakout-audit-20261119.md` and prior campaign reports.

## External Evidence And Its Limits

1. Liu and Tsyvinski document historical cryptocurrency time-series momentum
   and investor-attention effects. This motivates a hypothesis, not a present
   BTC profitability claim, an intraday threshold or an assurance after costs.
   https://www.nber.org/papers/w24877
2. Moskowitz, Ooi and Pedersen study time-series momentum across asset futures.
   This is broad trend evidence, not a direct test of this BTC spot setup.
   https://www.aqr.com/Insights/Research/Journal-Article/Time-Series-Momentum
3. Bailey et al. explain backtest-selection overfitting; Bailey and Lopez de
   Prado discuss selection bias and non-normality in Sharpe comparisons. Use
   cumulative trial records and appropriate diagnostics, not a statistical
   certificate computed from incomplete historical trial counts.
   https://www.davidhbailey.com/dhbpapers/backtest-prob.pdf
   https://davidhbailey.com/dhbpapers/deflated-sharpe.pdf
4. Crypto carry has a different economic basis but involves paired spot/futures
   exposures and risks. It is a deferred literature item, not permission for
   futures positions, shorting, leverage or a new carry campaign.
   https://www.bis.org/publications/working-paper-1087-crypto-carry
5. Bybit distinguishes spot and derivative fees; account rates vary with tier
   and region. Public candle and funding APIs are separate. API availability
   does not prove complete historical coverage or original publication timing.
   https://www.bybit.com/en/help-center/article/Trading-Fee-Structure
   https://bybit-exchange.github.io/docs/v5/market/kline
   https://bybit-exchange.github.io/docs/v5/market/history-fund-rate

Influencer popularity, copy-trading ranks, screenshots and TradingView likes
are idea sources at most. Without reproducible rules, timestamped data and
complete accounting, they are not evidence eligible for strategy ranking.

## Work Packages In Order

### 1. Simulator Admission And Data Firewall

Audit the isolated corrected engine before any new search. Require contiguous
real execution bars, prior-bar features, closed signal bars, next-open fills,
stop-first ambiguous candles, adverse gaps, entry-bar protection, endpoint-cost
reconciliation and insolvency rejection. Test causal higher-timeframe joins and
verify that chunking/restarting does not alter continuous-run trade decisions.
Fixtures must also catch missing execution data and an unavailable benchmark.

Use explicitly allowlisted development inputs only. Manifest venue, instrument,
timezone, intervals, warmup, half-open UTC boundaries, hashes, missingness and
all exclusions. Check signal OHLC against aggregation and venue bars. No cache
substitution, backfilled order flow or silent shorter-window repair.

Create an exposure map from earlier reports: previously inspected dates are
development, even when chronological folds are labeled OOS. Maintain a global
denylist for every existing reserved historical/final/prospective interval.
Predeclare what would require genuinely future evidence; do not manufacture
an untouched historical holdout from already studied years.

Deliverable: tested runner admission report and frozen development data manifest.

### 2. First Bounded Historical Batch

Research priorities, not implemented or optimized rules:

| Priority | Intended family | Economic question | Comparison |
|---|---|---|---|
| 1 | BTC 4h channel breakout | Does prior volatility contraction improve subsequent breakout follow-through after costs? | Existing frozen breakout versus one added past-only condition; unchanged sizing/exits |
| 2 | BTC 4h slow momentum / cash | Can a slower past-return state capture persistent moves with less turnover? | Fixed momentum rule versus cash and risk/exposure-matched BTC baseline |
| Conditional | BTC 1h entry timing | Can closed-1h execution timing improve a qualifying 4h setup without reducing its gross edge? | Same eligible 4h parent events and costs, with one predeclared timing alternative |
| Deferred | BTC 15m new entries | Is there independently supported information large enough to pay costs? | No new grid until the economic/data case is specified |

No more than six new entry specifications in the initial batch. Controls,
stresses and all auxiliary evaluations must also be logged, not hidden because
they are not called strategies. Exact lookbacks, conditions, outcome horizons,
exit policy, matching, multiplicity treatment and sample gates must be frozen
before scoring. No additional variant after inspecting initial results.

Keep exits fixed while testing entries. A later exit experiment is conditional
on a parent earning it under its own predeclared development gate. Do not tune
entry and exit parameters together to chase peak return.

Names must contain their intended signal timeframe and a new version. Existing
saved tactic identities and research sources are never overwritten or reset.

Deliverable: complete result matrix, including failures and absent cohorts.

### 3. Comparable Economics And Robustness

Primary path: BTCUSDT spot long/cash, same initial equity and risk budget for
each rule, one position, no leverage, no assumed maker fills. Do not increase
risk to recover a target headline percentage. Report capital utilization and
volatility/exposure matching; equal trade risk alone is not equal portfolio risk.

Each result must include counts/dates, gross, assumed fees-only/net, separately
disclosed slippage, turnover, funding if relevant, continuous marked-equity
drawdown including intrabar risk, year/regime attribution and concentration.
Zero samples are unavailable, not zero profit. Record both forced end marks
and natural exits. Costed-path gross attribution is not a zero-cost rerun.

Spot reference: global taker 0.1% each side, EU sensitivity 0.25% each side,
modeled slippage 2 bps each side and doubled primary costs. Actual entity/tier
is unconfirmed. For any separately authorized derivative study use derivative
fees, actual funding settlements and mark/margin rules; never swap lower
derivative fees into spot results. Quote diagnostics are not actual fills.

Run fixed temporal folds within development, purging overlapping positions and
providing indicator warmup without scoring it. Any selection occurs inside
each training fold, not on its later fold. Reused folds remain development.
Test delays, adverse gaps, missing-data refusal, concentration and reasonable
predeclared parameter neighbors. Look for broad stability, not an isolated peak.

Use matched simple benchmarks and time-block uncertainty. Keep a cumulative
trial/failure registry across batches. DSR/PBO or similar diagnostics cannot
erase earlier selection exposure, dependence or unknown lifetime trial counts.

Ranking is lexicographic: data/execution validity first, predeclared after-cost
evidence second, risk/stability third, then return among survivors. A system
must be allowed to rank cash first or return no candidate.

### 4. Evidence Gate Before New Confirmation

Retain current experiment gates exactly. A new campaign needs its own protocol
before scoring; sample counts, independent time blocks, benchmark matching,
positive stressed net uncertainty and drawdown requirements cannot be lowered
after failures. Treat sparse 4h samples as low-powered, not as permission to
declare success. Do not interpret overlapping trades/variants as independent.

Only a passing new development screen can justify registering separate future
confirmation dates. Avoid ALL existing reserved periods. Do not start another
strategy observer merely because a mean return is positive. Confirmation can
take months and may need new collection authorization after the existing cap.
Any passing result requests manual research/execution review, never deployment.

### 5. Repeatable Operation Rather Than Endless Optimization

Proposed batch worker: one local singleton, immutable plan/source/input receipts,
resumable per-cell outputs, explicit resource/deadline limits and an append-only
trial ledger. Pause/refuse corrupt data, orphan attempts or changed code rather
than silently restarting, repairing receipts or consuming reserved data.

One batch at a time. At most six initial specifications; a second batch needs
a written new causal hypothesis and cumulative-selection accounting, not an
automatic grid expansion. Review weekly; no automatic champion promotion or
weekly strategy replacement. Rejected branches stay rejected unless genuinely
new independent evidence supports a separately registered investigation.

No new always-on search or automation is started by this proposal. The first
implementation milestone would be the admission suite/data firewall, followed
by protocol registration for the bounded historical batch. Existing collection
and quiet notifications continue under their unchanged authorization.

## What Success Means

Success is a reproducible after-cost result surviving the specified evidence
gates and independent review, or a clear rejection with preserved evidence.
Neither a calendar deadline nor more compute guarantees a profitable strategy.
We cannot promise the most profitable BTC tactic or replace honest validation
with a longer list of indicators, famous traders or optimized return headlines.
