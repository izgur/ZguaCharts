# Historical BTC funding/OI timing audit V1

BTCUSDT only, prospective research engineering for intended4h signals. This separate audit uses only previously downloaded Bybit linear context and the verified pre-October6 2025 spot development input. It never scores strategy returns, uses a dashboard cache, changes a candidate or opens reserved journals.

## What the sources establish

Bybit's funding history describes settled historical rates; it is not a forecast of the next funding event. Open-interest records are derivative quantities; BTCUSDT linear OI is denominated in BTC and aggregates both sides. Rising OI alone is not net buying or proof that longs dominate. Current documentation does not supply per-record historical publication times, revisions or an enforceable maximum publication delay:

- https://bybit-exchange.github.io/docs/v5/market/history-fund-rate
- https://bybit-exchange.github.io/docs/v5/market/open-interest

Complete historical timestamp grids do not certify decision-time availability. Current documentation is not proof that every historical record was originally published unchanged.

## Fixed assumption-sensitive joins

At each4h decision D in the existing development input, use only event data with assumed availability STRICTLY BEFORE D. No zero-lag join is permitted. Fixed embargo sensitivities are4h,8h and24h, declared before any context-based return tests. These are assumptions, not measured delay bounds.

- Funding: preserve the actual settlement timestamp; assumed availability T plus embargo. Never use a future settled rate as a known current forecast. Maximum event age: embargo plus8h.
- OI: conservatively add one4h interval to its timestamp before the embargo, because interval/sample endpoint interpretation is not publication evidence. Assumed availability T plus4h plus embargo. Maximum observation age: embargo plus8h.
- OI24h change requires the exact T-minus24h reference. Missing rows stay missing; no nearest-time replacement or interpolation.
- Spot reference is the previous CLOSED4h candle. Its final5m close must match; a real5m execution-open timestamp at D must exist. Candle-boundary availability and fills remain modeled, not measured.

Every row and report marks historical publication availability as uncertified. These joined files are engineering artifacts, not approved strategy inputs or trading evidence. A subsequent strategy must separately register its assumptions, controls, costs and lag sensitivities before any scoring.

## Important display-cache finding

The existing daily funding display helper keeps the last settlement of each UTC day under that day's bucket timestamp. That is a display aggregation, not a historically available funding value at midnight. Reusing that daily series as a midnight backtest feature could introduce future information. This audit instead joins the raw settlement records with their exact event timestamps. Existing displays and frozen studies are unchanged; no claim is made that prior backtests used the display cache.

## Reproduction

    node tests/btc_context_timing_v1.js
    node scripts/audit_btc_context_timing_v1.js

Set ZGUA_LOCAL_ONLY=1. The audit disables network access, verifies source/input/provenance receipts, registers its plan before joining, and preserves completed outputs. Reports never evaluate gross/net returns; those values are unavailable. Spot funding is context only, not credited as funding income or charged as a spot fee. Any future derivative research must separately model derivative fees and funding.
