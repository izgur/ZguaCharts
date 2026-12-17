# BTCUSDT 4h perpetual activity comparison V1

Separately authorized December17 2026 under continuing paper-only BTC research. ACTUAL Bybit BTCUSDT USDT-perpetual trade/mark/funding records, not cheaper fees on spot candles. All six activity profiles (four hypotheses/two controls) fixed, not only the best old spot rule. Dates remain previously inspected development Jan1 2022-Oct6 2025 exclusive plus6004h warmup bars. No reserved data/Neon/orders/shorts/borrowing or leverage setting accessed/enabled; existing candidates/workers unchanged. No promise of profit, account eligibility or verified fees.

## Data admission and information firewall

Require complete source admission by scripts/btc_perp_history_v4.py: real5m linear trade prices, real5m linear mark prices, native4h aggregation agreement, preserved funding records. No interpolation/substituted venue/shorter period. Public API limits defer bounded recovery, never relax admission. Earlier errors/attempts preserved; max900 COMBINED historical-data HTTP requests including failed/probe/recovery requests, max100/hourly invocation at<=1request/second, transient error defers>=1h, permanent coverage/scope/third failed attempt requires audit. No strategy scoring before completion receipt. Collection ends December30 23UTC.

Exact activity definition retained: last CLOSED4h close times baseBTC volume as quote-turnover proxy versus median28 previous days' SAME UTC4h slot; down/up sign, low (<median)/high (>=median), flat/missing-volume excluded. Four mandatory down-low/down-high reversal, up-low/up-high momentum profiles plus same-direction price-only controls. This within-BTC adaptation is not a literature replication or independent confirmation of old spot results. Holds24h, entry-only delay4h gives20h; at least one4h cash interval. Schedules use ONLY actual perpetual trade-bar features, not mark/funding data as predictors. Funding is cash-flow outcome data, never a future settled-rate feature.

## Fully cash-funded model and funding

Initial10,000 USDT wallet. Long only. Entry notional PLUS entry commission capped at5% of available cash, notional cap10,000, no borrowing or leverage configuration. Remaining wallet is cash collateral; zero cash interest. Continuous model BTC quantities, not certified historical lot/minimum rules. No other positions, collateral haircuts, liquidation/insurance/ADL or venue margin-engine certification claimed; nonpositive wallet/equity refuses run. Sizing differs slightly from spot post-cost target, not exact risk matching across products.

Trade5m open drives modeled taker entries/exits. Real mark5m open/low/close marks drive net equity/adverse DD; OHLC is not full intrabar path or observed fills. Perpetual quantity creates PnL exposure, not a spot principal purchase. Wallet pays commissions/signed funding; closing realizes quantity times slipped exit-minus-entry price. Report Gross PRICE PnL, trading-fees-only PRICE PnL, separate slippage, signed FUNDING COST and total NET. Gross retains saved costed sizing, not a resized zero-cost account.

Long funding payment = quantity times funding-time mark-open proxy times historical settled decimal rate. Positive is cost, negative income. Candle open is a historical price proxy, not captured account settlement mark. At entry/exit timestamps funding inclusion is uncertain: conservatively charge positive funding but credit NO negative funding at either boundary. Interior settlements use signed rates. This models the documented +/-5second ambiguity, not measured execution timing. Publication/revision histories uncertified; settled rate never a known forecast.

Four scenarios/profile: base assumed global Bybit perpetual taker0.055%/side plus separate2bps slippage/side; double both; entry-only4h delay; adverse funding (double positive payments, zero negative income) at base fees/slippage. Actual entity/account fees and derivative access unverified; maker0.02% NOT assumed executable. Fourth scenario is funding sensitivity, not a spot EU fee. No funding credit on spot results/perpetual fee on spot history.

## Gates and bounded pipeline

Six profiles times four scenarios = at most24 new market cells INCLUDING controls. Register source/specification/dataset-plan/spot-parent pins and synthetic admission BEFORE data scoring. Only after admitted full data does prepare freeze input hash and feasibility. All six require>=100 full episodes, otherwise reject complete factorial before scoring. Preserve100 episodes, PF>=1.2, adverse DD<=15%, winner share<=50%, positive base/doubled/entry-delayed net and positive absolute/incremental paired weekly MTM lower bounds against same-direction price-only control. Additionally positive adverse-funding net and positive base MTM contributions in BOTH2022-2023 and2024-end.10,000 draws, fixed alpha0.05/40, inherited seed. Events/turnover/exposure differ, not exact risk matching; profiles/scenarios overlap and screens do not correct unknown lifetime selection/all serial dependence. No partial-result winner selection.

Independent fixtures: raw PnL, commissions, slippage, collateral, funding signs/boundaries/adverse stress, delayed decisions, missing marks, future append, nullable empty cohorts. Final ledger audit independently reconciles scheduled entry/exit/quantity/costs/funding/wallet/episode/MTM before gates. Existing spot/scientific sources unchanged.

Shared64 market attempts/UTC day includes ALL older failed/context/calendar/activity/perpetual attempts. Max3 profiles/invocation,four scenarios each; hidden network-disabled child/profile,1GiB heap,300seconds/group,32MiB output,45minutes/invocation. No step within50minutes of overall December30 23UTC deadline or across UTC budget day. Exclusive locks/claims and write-once attempts/cells/reports/SHA256 receipts. Partial/orphan/source mismatch requires audit, no reset/retry. Completed results verify/preserve without rescoring.

A temporary hourly pipeline may advance ONE historical-data chunk and ONLY AFTER complete admission ONE strategy batch. Stop/delete at complete verified results, actionable permanent error or deadline; never add hypotheses unattended. Archive monitor separate. Passing permits manual DEVELOPMENT review only, no automatic live/observer/promotion or reserved/future validation. Genuinely unreserved future confirmation requires separate protocol; none launched automatically.

    python tests/btc_perp_history_v4.py
    node tests/btc_4h_perp_activity_v1.js
    python scripts/btc_perp_history_v4.py status
    python scripts/btc_perp_history_v4.py step
    node scripts/btc_4h_perp_activity_v1.js register
    node scripts/btc_4h_perp_activity_v1.js prepare
    node scripts/btc_4h_perp_activity_v1.js step
    node scripts/btc_4h_perp_activity_v1.js status

Official definitions checked December17:

- https://bybit-exchange.github.io/docs/v5/market/kline
- https://bybit-exchange.github.io/docs/v5/market/mark-kline
- https://www.bybit.com/en/help-center/article/Trading-Fee-Structure
- https://www.bybit.com/en/help-center/article/Funding-fee-calculation
