const MINUTE = 60000;
class ShadowBook {
  constructor() { this.reset(); }
  reset() { this.bids = new Map(); this.asks = new Map(); this.ready = false; this.update = 0; this.sequence = 0; }
  apply(p, receivedAt) {
    const d = p.data || {};
    if (d.s !== 'BTCUSDT') return false;
    const snapshot = p.type === 'snapshot' || d.u === 1;
    if (!snapshot && !this.ready) return false;
    if (!Number.isSafeInteger(d.u) || !Number.isSafeInteger(d.seq)) { this.reset(); return false; }
    if (!snapshot && (d.u <= this.update || d.seq < this.sequence)) { this.reset(); return false; }
    if (snapshot) this.reset();
    for (const [levels, side] of [[d.b, this.bids], [d.a, this.asks]]) {
      if (!Array.isArray(levels)) { this.reset(); return false; }
      for (const pair of levels) {
        const price = Number(pair[0]), size = Number(pair[1]);
        if (!Number.isFinite(price) || !Number.isFinite(size) || price <= 0 || size < 0) { this.reset(); return false; }
        if (!size) side.delete(price); else side.set(price, size);
      }
    }
    const { bids, asks } = this.levels();
    if (!bids.length || !asks.length || bids[0][0] >= asks[0][0]) { this.reset(); return false; }
    this.update = d.u; this.sequence = d.seq; this.eventAt = Number(p.cts || p.ts); this.receivedAt = receivedAt;
    this.ready = Number.isFinite(this.eventAt); return this.ready;
  }
  levels() { return { bids: [...this.bids].sort((a, b) => b[0] - a[0]).slice(0, 50), asks: [...this.asks].sort((a, b) => a[0] - b[0]).slice(0, 50) }; }
  sample(now, notionals = [100, 1000, 10000]) {
    if (!this.ready || now - this.receivedAt > 3000 || now < this.receivedAt || Math.abs(now - this.eventAt) > 5000) return null;
    const { bids, asks } = this.levels(), mid = (bids[0][0] + asks[0][0]) / 2;
    return { type: 'quote', at: now, eventAt: this.eventAt, receivedAt: this.receivedAt,
      apparentTransportLagMs: this.receivedAt - this.eventAt, update: this.update, sequence: this.sequence,
      spreadBps: (asks[0][0] - bids[0][0]) / mid * 10000, bids, asks,
      sweeps: notionals.map(quote => {
        const buy = sweep(asks, quote, 'quote'), sell = buy.complete ? sweep(bids, buy.base, 'base') : null;
        const views = sell?.complete ? costViews(quote, sell.quote) : null;
        return { quoteNotional: quote, buy, immediateSell: sell, costViews: views };
      }) };
  }
}
function sweep(levels, amount, unit) {
  if (!(amount > 0) || !Number.isFinite(amount) || !['base', 'quote'].includes(unit)) throw Error('Invalid sweep');
  let remaining = amount, base = 0, quote = 0;
  for (const [price, available] of levels) {
    const quantity = Math.min(available, unit === 'quote' ? remaining / price : remaining);
    base += quantity; quote += quantity * price; remaining -= quantity * (unit === 'quote' ? price : 1);
    if (remaining <= amount * 1e-10) break;
  }
  const complete = remaining <= amount * 1e-10;
  return { complete, base, quote, vwap: complete && base > 0 ? quote / base : null, unfilled: Math.max(0, remaining) };
}
function costViews(entryQuote, exitQuote) {
  return { grossNoFeeBps: (exitQuote / entryQuote - 1) * 10000,
    assumedBybitSpotFeeNetBps: (exitQuote / entryQuote * .999 / 1.001 - 1) * 10000,
    assumedEuSpotFeeNetBps: (exitQuote / entryQuote * .9975 / 1.0025 - 1) * 10000,
    note: 'Same-book visible-depth round trip, not realized profit/fill. Spread/visible depth already included; no extra assumed slippage or latency impact. Account fees unverified.' };
}
class TradeMinutes {
  constructor(write) { this.write = write; this.rows = new Map(); this.ids = new Map(); this.closedThrough = -Infinity; this.connectedAt = Infinity; this.late = 0; }
  reset(now) { this.connectedAt = now; for (const r of this.rows.values()) r.partial = true; }
  add(t, receivedAt) {
    const time = Number(t.T), price = Number(t.p), size = Number(t.v), id = String(t.i || '');
    if (t.s !== 'BTCUSDT' || !id || !['Buy', 'Sell'].includes(t.S) || !Number.isFinite(time) || !Number.isFinite(price) || !Number.isFinite(size) || price <= 0 || size <= 0 || Math.abs(time - receivedAt) > 120000) return false;
    const minute = Math.floor(time / MINUTE) * MINUTE;
    if (minute <= this.closedThrough) { this.late++; return false; }
    if (this.ids.has(id)) return false;
    this.ids.set(id, time); if (this.ids.size > 100000) this.ids.delete(this.ids.keys().next().value);
    if (!this.rows.has(minute)) this.rows.set(minute, { type: 'trade-minute', minute, partial: this.connectedAt > minute, trades: 0, buyNotional: 0, sellNotional: 0, examples: [] });
    const r = this.rows.get(minute); r.trades++; r[t.S === 'Buy' ? 'buyNotional' : 'sellNotional'] += price * size;
    if (r.examples.length < 5) r.examples.push({ id, time, price, size, side: t.S, receivedAt });
    return true;
  }
  flush(now, force = false) {
    for (const [minute, r] of this.rows) {
      if (!force && minute + MINUTE + 15000 > now) continue;
      const total = r.buyNotional + r.sellNotional;
      this.write({ ...r, publishedAt: now, partial: r.partial || minute + MINUTE > now,
        takerImbalance: total > 0 ? (r.buyNotional - r.sellNotional) / total : null });
      this.closedThrough = Math.max(this.closedThrough, minute); this.rows.delete(minute);
    }
  }
}
module.exports = { ShadowBook, TradeMinutes, sweep, costViews };
