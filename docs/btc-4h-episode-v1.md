# BTC 4h Single-Episode Development Protocol V1

## Question And Scope

Does suppressing repeated entries within an uninterrupted positive 28-day
momentum episode improve modeled after-cost economics relative to the exact
Plan1 momentum28d control? This is ONE new hypothesis, not a horizon, stop,
target, size or exit optimization grid. Intended/tested signal timeframe is 4h,
not proven optimality. BTCUSDT spot only, paper only, no leverage or new observer.

This hypothesis was motivated by already-inspected Plan1 results. Choosing 28
days is post-selection. Registration precedes this NEW comparison's scoring but
does not turn the reused history into prospective or independent validation.

## Two Specifications

- Control: `Btc4hPlan1Momentum28dV1`, unchanged from the completed Plan1 batch.
- Candidate: `Btc4hMomentum28dSingleEpisodeV1`.

At closed signal bar i, positive momentum means close[i] > close[i-168]. Equality
and negative momentum break an episode. An episode is the maximal contiguous
run of positive closed-bar decisions. A filled entry's entry SIGNAL time marks
that episode used. Once flat, no further entry is permitted until a subsequent
episode. A blocked/unfilled setup does not consume an episode. A position can
outlive the episode in which it entered; a new episode beginning while it is
open is eligible after that position exits. Existing engine flat/cooldown and
intrabar-exit processing order remain unchanged. Delayed orders retain their
original signal episode and existing fill policy, even if momentum changes
before filling. Warmup entries are disallowed; an episode already positive at
the scoring start permits its first eligible entry.

All stops, targets, trailing/breakeven, Donchian20 exits, minimum two-bar hold,
maximum 48-bar hold, 0.25% initial stop risk, 10,000 initial capital, 10,000 maximum
entry notional and cash-including-fees cap remain EXACTLY the control settings.
No removal of stops, exposure scaling or continuous full-BTC allocation is tested.
This estimates the whole rule-path effect, not the isolated mechanical effect of
fees: skipped trades also change later equity, sizing and opportunities.

## Data And Costs

Only the existing hash-verified BTC spot 4h development input is permitted:
`reports/research-campaigns/btc-fixed-history-v1/4h/input.json`.
Scoring: 2022-01-01 UTC inclusive to 2025-10-06 UTC exclusive, with the existing
600-bar warmup. Real contiguous 5m execution and 4h aggregation must be verified.
No combined datasets, downloads, reserved historical/final blocks or prospective
validation outcomes may be read. Original engines, candidates and reports stay
unchanged; future integration requires a separate engine copy.

Both rules receive the four fixed Plan1 scenarios (eight cells maximum):
global spot 0.1% fee/side + 2 bps slippage/side; doubled fees/slippage;
one additional 4h entry-delay bar at base costs; EU sensitivity 0.25% fee/side
+ 2 bps slippage/side. Actual account fees remain unverified. Report gross,
fees-only and modeled net side by side with counts; gross attribution remains on
each costed sizing path. No funding or perpetual fee substitution.

## Fixed Decision Policy

Do not weaken the original Plan1 minimum 100 trades, PF >=1.2, positive net,
drawdown <=15%, winner share <=50%, positive doubled-cost/delayed net and
drawdown <=15% stress requirements. Retain conservative close/adverse risk marks.
Require positive absolute AND paired incremental UTC-week block lower bounds
versus the control: 10,000 deterministic resamples, seed 20261119, with the SAME
sampled weeks for both strategies. Charge PnL to exit weeks; explicitly note
that this convention does not remove dependence across multi-week trades.
Use one-sided alpha 0.05/8 for each of these two new claims, accounting for the
six prior Plan1 absolute claims plus two new claims as a limited local budget.
This does NOT cover all earlier searches, the old compression incremental claim,
or restore nominal lifetime error control after adaptive selection. Report this
limitation, the full prior six-rule matrix and the new failures together.

Report the EU scenario regardless of direction. No new sample gates for rare
episodes, no dropping the losing 2022 regime, no favorable-only exit cohorts,
and no automatic rolling, exit-tuning or prospective observer stage. A failed
or insufficient-sample result ends this version. A passing development result
permits manual review only; it is not trading-ready or independently validated.

## Admission Before Scoring

The registration pins its own source, rule adapter, isolated fixture tests,
this document, Plan1 plan/completion/results and their permitted input hash pin.
No market data are read by registration. A later scorer MUST also pin its engine
and runner sources before its first cell, passing these isolated admission tests:

- Real parent adapter parity: rerun control metrics/trades against immutable
  Plan1 for each scenario, rejecting mismatches before interpretation.
- Closed-bar/prefix causality, repeated-entry rejection, equality re-arming,
  blocked/unfilled setups, an episode spanning warmup/scoring start, pending
  delay across an episode boundary, episode change while already positioned,
  actual filled-entry consumption and no duplicated entries.
- Stop-first/both-touched/gap and entry-bar protection; independent fee/quantity
  and terminal accounting; cash exposure, contiguous execution, missing/duplicate
  bar refusal; immutable resumption, interrupted-cell refusal and exclusive lock.
- Correct paired resampling; empty cohorts yield unavailable gross/net rather
  than invented zero-profit samples; source/input/receipt corruption fails closed.

Current isolated rule fixtures are NOT a substitute for these engine integration
tests. Until admission is complete, status is registered-not-scored. Maximum
300 seconds per market cell, 1 GiB V8 heap, hidden network-disabled child,
one exclusive batch lock, no collector restarts, no Neon and no always-on search.
