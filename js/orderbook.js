export class OrderBook {
  constructor(tickSize = 1, startPrice = 10000) {
    this.tickSize = tickSize;
    this.bids = [];
    this.asks = [];
    this.lastPrice = startPrice;
  }

  addOrder(side, priceCents, qty, owner = 'anon') {
    if (qty <= 0) return [];
    priceCents = Math.max(1, Math.round(priceCents / this.tickSize) * this.tickSize);
    const order = { price: priceCents, qty, owner };
    if (side === 'buy') {
      this.bids.push(order);
      this.bids.sort((a, b) => b.price - a.price);
    } else {
      this.asks.push(order);
      this.asks.sort((a, b) => a.price - b.price);
    }
    return this.match();
  }

  match() {
    const trades = [];
    while (this.bids.length && this.asks.length) {
      const bestBid = this.bids[0];
      const bestAsk = this.asks[0];
      if (bestBid.price < bestAsk.price) break;
      const qty = Math.min(bestBid.qty, bestAsk.qty);
      const price = bestAsk.price;
      trades.push({ price, qty, buyer: bestBid.owner, seller: bestAsk.owner });
      bestBid.qty -= qty;
      bestAsk.qty -= qty;
      if (bestBid.qty <= 0) this.bids.shift();
      if (bestAsk.qty <= 0) this.asks.shift();
      this.lastPrice = price;
    }
    return trades;
  }

  bestBid() { return this.bids[0] || null; }
  bestAsk() { return this.asks[0] || null; }

  spread() {
    const b = this.bestBid(), a = this.bestAsk();
    if (!b || !a) return null;
    return a.price - b.price;
  }

  marketBuy(qty) {
    let remaining = qty, totalCost = 0, filled = 0;
    while (remaining > 0 && this.asks.length) {
      const ask = this.asks[0];
      const take = Math.min(remaining, ask.qty);
      totalCost += take * ask.price;
      filled += take;
      remaining -= take;
      ask.qty -= take;
      if (ask.qty <= 0) this.asks.shift();
    }
    if (remaining > 0) {
      const mmPrice = Math.max(1, this.lastPrice + 2);
      totalCost += remaining * mmPrice;
      filled += remaining;
    }
    if (filled > 0) this.lastPrice = Math.round(totalCost / filled);
    return { filled, avgPrice: filled ? totalCost / filled : 0 };
  }

  marketSell(qty) {
    let remaining = qty, totalProceeds = 0, filled = 0;
    while (remaining > 0 && this.bids.length) {
      const bid = this.bids[0];
      const take = Math.min(remaining, bid.qty);
      totalProceeds += take * bid.price;
      filled += take;
      remaining -= take;
      bid.qty -= take;
      if (bid.qty <= 0) this.bids.shift();
    }
    if (remaining > 0) {
      const mmPrice = Math.max(1, this.lastPrice - 2);
      totalProceeds += remaining * mmPrice;
      filled += remaining;
    }
    if (filled > 0) this.lastPrice = Math.round(totalProceeds / filled);
    return { filled, avgPrice: filled ? totalProceeds / filled : 0 };
  }

  prune(maxPerSide = 40) {
    if (this.bids.length > maxPerSide) this.bids.length = maxPerSide;
    if (this.asks.length > maxPerSide) this.asks.length = maxPerSide;
  }

  ensureLiquidity() {
    if (this.bids.length === 0) {
      const base = Math.max(100, this.lastPrice - 1);
      this.bids.push({ price: base, qty: 20, owner: 'MM' });
    }
    if (this.asks.length === 0) {
      const base = this.lastPrice + 1;
      this.asks.push({ price: base, qty: 20, owner: 'MM' });
    }
  }
}