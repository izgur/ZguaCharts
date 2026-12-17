# Bundled Lightweight Charts

Base: TradingView Lightweight Charts 5.2.0, Apache License 2.0.

Local patch (2026-10-18): price-scale `setVisibleRange` converts public price
values into the internal logarithmic range using the bundle's own `ui` transform
and log formula, matching the inverse conversion already in `getVisibleRange`.
The original setter wrote raw prices into the logarithmic scale, causing
non-finite visible prices, empty price labels and disappearing candles after
Fit, indicator refresh, replay or live-price freezing. Normal-scale behavior is
unchanged. License and attribution remain intact.

Charts load this versioned local asset only, so a CDN fallback cannot silently
restore an unfixed build.

Regression: `tests/chart_log_refresh_browser.js`. Recheck this patch before
replacing the bundle; remove it when an upstream release fixes the setter.
