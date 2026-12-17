const { ShadowBook } = require('./btc_shadow_book_v1');
const M = 60000;
function contribution(previous, next) {
  if (![...previous, ...next].every(Number.isFinite) || previous.length !== 4 || next.length !== 4 || [...previous, ...next].some(x => x <= 0) || previous[0] >= previous[2] || next[0] >= next[2]) throw Error('Invalid BBO pair');
  const [bp, bq, ap, aq] = previous, [nbp, nbq, nap, naq] = next;
  return (nbp >= bp ? nbq : 0) - (nbp <= bp ? bq : 0) - (nap <= ap ? naq : 0) + (nap >= ap ? aq : 0);
}
class EventFlow {
  constructor(write) { this.write = write; this.book = new ShadowBook(); this.minutes = new Map(); this.ids = new Set(); this.closedThrough = -Infinity; this.reset(0); }
  reset(now) { this.book.reset(); this.previous = null; this.connectedAt = now; for (const r of this.minutes.values()) r.partial = true; }
  row(now) {
    const minute = Math.floor(now / M) * M;
    if (minute <= this.closedThrough) throw Error('Receiver clock moved into a sealed minute');
    if (!this.minutes.has(minute)) this.minutes.set(minute, { type: 'minute', minute, partial: this.connectedAt > minute,
      ofi: 0, depthSum: 0, bookMessages: 0, contributions: 0, bookSeconds: new Set(), trades: 0, buyNotional: 0, sellNotional: 0, examples: [] });
    return this.minutes.get(minute);
  }
  update(p, now) {
    const snapshot = p.type === 'snapshot' || p.data?.u === 1;
    if (!this.book.apply(p, now)) { this.reset(now); return false; }
    const { bids, asks } = this.book.levels(), next = [bids[0][0], bids[0][1], asks[0][0], asks[0][1]], r = this.row(now);
    if (snapshot) { r.partial = true; this.previous = null; }
    if (this.previous) {
      const value = contribution(this.previous, next); r.ofi += value; r.contributions++;
      if (r.examples.length < 5) r.examples.push({ previous: this.previous, next, contribution: value, receivedAt: now });
    }
    r.bookMessages++; r.depthSum += (next[1] + next[3]) / 2; this.previous = next; return true;
  }
  trade(t, now) {
    const price = Number(t.p), size = Number(t.v), exchangeAt = Number(t.T), id = String(t.i || '');
    if (t.s !== 'BTCUSDT' || !id || !['Buy', 'Sell'].includes(t.S) || ![price, size, exchangeAt].every(Number.isFinite) || price <= 0 || size <= 0 || Math.abs(exchangeAt - now) > 120000 || this.ids.has(id)) return;
    this.ids.add(id); if (this.ids.size > 100000) this.ids.delete(this.ids.values().next().value);
    const r = this.row(now); r.trades++; r[t.S === 'Buy' ? 'buyNotional' : 'sellNotional'] += price * size;
    if (!r.firstTradeReceivedAt) { r.firstTradeReceivedAt = now; r.open = price; }
    r.lastTradeReceivedAt = now; r.close = price;
  }
  heartbeat(now) {
    const r = this.row(now);
    if (this.book.ready && now >= this.book.receivedAt && now - this.book.receivedAt <= 3000 && Math.abs(now - this.book.eventAt) <= 5000) r.bookSeconds.add(Math.floor(now / 1000));
  }
  flush(now, force = false) {
    for (const [minute, r] of this.minutes) {
      if (!force && minute + M + 15000 > now) continue;
      const { bookSeconds, depthSum, ...rest } = r;
      this.write({ ...rest, bookCoveredSeconds: bookSeconds.size, meanBboDepth: r.bookMessages ? depthSum / r.bookMessages : null,
        partial: r.partial || bookSeconds.size < 55 || r.contributions === 0 || !r.trades || minute + M > now });
      this.closedThrough = Math.max(this.closedThrough, minute); this.minutes.delete(minute);
    }
  }
}
const DENSE_OFFSETS = Object.freeze([0, 100, 250, 500, 1000, 2000]);
function denseTargets(now) {
  const anchor = Math.floor(now / 60000) * 60000;
  return DENSE_OFFSETS.map(offset => ({ anchor, offset, target: anchor + offset })).filter(x => now >= x.target && now - x.target <= 75);
}
module.exports = { contribution, EventFlow, denseTargets, DENSE_OFFSETS };
