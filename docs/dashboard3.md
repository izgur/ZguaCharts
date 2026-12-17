# Dashboard 3

Experimental route: `/community/market-data/dashboard3`. Dashboard 2 and its saved
layouts remain separate. On first visit Dashboard 3 copies the current account or
device's Dashboard 2 layout, then stores changes under `zgua-market-workspace-v3`.

- Market metric snapshots occupy the compact, horizontally scrollable header.
- Pinned prices occupy the first right-sidebar module, ahead of crypto movers.
- Row controls share the title line on desktop and wrap on small screens.
- Wheel/pointer zoom and pan synchronize visible timestamps across loaded rows,
  not price scales. Timestamp-only whitespace represents missing coverage.
- Annual/monthly candles are retained if their interval overlaps the requested
  period, even when their opening date lies before it.
- Dashboard chart links explicitly request one chart. Charts also recognize a
  same-origin dashboard referrer, preventing old saved eight-chart layouts from
  overriding dashboard navigation.
- Plot clicks open the actual Charts application in an isolated same-origin
  full-viewport iframe, with normal tools and indicator settings. A short
  transform/opacity transition respects reduced-motion preferences. A floating
  back arrow, Escape and browser Back return to the retained dashboard. Native
  child dialogs get first opportunity to consume Escape.
- Bubble ranges are 100-rank buckets through 1250. The separate hourly collector
  requests five bounded 250-market CoinGecko pages and retains prior snapshots
  on failure. Missing/unranked/invalid markets are not fabricated; available
  counts and timestamps remain visible. The initial live snapshot contained
  1181 valid markets and included 100 markets in the 1001-1100 bucket.
- Bubble tooltips sit outside the hovered circle where space allows and include
  price, rank, market cap, circulating/total/maximum supply and 24h volume.
- Short-period exchange requests are bounded to the visible rank bucket and
  remain three-at-a-time. Unsupported markets/history remain unavailable.

Verification: `tests/dashboard3_browser.js` covers fixtures, desktop/mobile,
independent layout storage, synchronized charts, visible annual-candle pixels,
rank 1001, statistics and native one-chart navigation. The live browser test
checks actual market snapshots and the native Charts route. Backend tests cover
the new route, bounded collection and cache-only web requests.
