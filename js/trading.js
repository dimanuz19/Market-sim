import { state, activeStock, ensureView } from './state.js';
import { addTape, addNews } from './market.js';

let onTradeSave = null;
export function setTradeSaveCallback(cb) {
  onTradeSave = cb || null;
}

export function fmtMoney(x) {
  const cur = state.profile.currency || '$';
  const code = cur === '€' ? 'EUR' : cur === '₽' ? 'RUB' : 'USD';
  const rate = (state.rates && state.rates[code]) || 1;
  const value = x * rate;
  return cur + value.toFixed(2);
}

export function userBuy(qty) {
  qty = Math.floor(qty);
  if (qty <= 0) return;
  const stock = activeStock();
  stock.book.ensureLiquidity();
  const ask = stock.book.bestAsk();
  if (!ask) { addNews('❌ Стакан пуст (нет продавцов)', 'neg'); return; }
  const worstPrice = Math.max(ask.price, stock.book.lastPrice + 2);
  if (qty * worstPrice > state.cashCents) { addNews('❌ Недостаточно средств', 'neg'); return; }
  const result = stock.book.marketBuy(qty);
  if (result.filled === 0) return;

  const oldPos = state.positions[stock.id] || 0;
  const oldAvg = state.avgBuyCents[stock.id] || 0;
  const newPos = oldPos + result.filled;
  const newAvg = Math.round((oldPos * oldAvg + result.filled * result.avgPrice) / newPos);
  state.avgBuyCents[stock.id] = newAvg;
  state.positions[stock.id] = newPos;

  state.cashCents -= result.avgPrice * result.filled;
  stock.tradeCount++;
  state.userTrades.push({
    side: 'buy',
    ticker: stock.id,
    qty: result.filled,
    price: result.avgPrice,
    tick: state.tick,
    ts: Date.now(),
    historyIdx: stock.historyCents.length - 1,
  });
  addTape('buy', stock, result.avgPrice, result.filled, 'YOU');
  addNews(`✅ Куплено ${result.filled} ${stock.id} @ ${fmtMoney(result.avgPrice / 100)}`, 'pos');

  stock.priceCents = stock.book.lastPrice;
  pushHistory(stock);

  if (typeof onTradeSave === 'function') onTradeSave();
}

export function userSell(qty) {
  qty = Math.floor(qty);
  if (qty <= 0) return;
  const stock = activeStock();
  const pos = state.positions[stock.id] || 0;
  if (qty > pos) { addNews('❌ Недостаточно акций', 'neg'); return; }
  stock.book.ensureLiquidity();
  const bid = stock.book.bestBid();
  if (!bid) { addNews('❌ Стакан пуст (нет покупателей)', 'neg'); return; }
  const result = stock.book.marketSell(qty);
  if (result.filled === 0) return;

  // P&L относительно средней цены покупки
  const avgBuy = state.avgBuyCents[stock.id] || 0;
  const pnlCents = Math.round((result.avgPrice - avgBuy) * result.filled);

  state.positions[stock.id] -= result.filled;
  if (state.positions[stock.id] === 0) state.avgBuyCents[stock.id] = 0;
  state.cashCents += result.avgPrice * result.filled;
  stock.tradeCount++;
  state.userTrades.push({
    side: 'sell',
    ticker: stock.id,
    qty: result.filled,
    price: result.avgPrice,
    tick: state.tick,
    ts: Date.now(),
    pnlCents,
    historyIdx: stock.historyCents.length - 1,
  });
  addTape('sell', stock, result.avgPrice, result.filled, 'YOU');
  addNews(`✅ Продано ${result.filled} ${stock.id} @ ${fmtMoney(result.avgPrice / 100)}`, 'pos');

  stock.priceCents = stock.book.lastPrice;
  pushHistory(stock);

  if (typeof onTradeSave === 'function') onTradeSave();
}

function pushHistory(stock) {
  const last = stock.historyCents[stock.historyCents.length - 1];
  if (stock.priceCents !== last) {
    stock.historyCents.push(stock.priceCents);
    if (stock.historyCents.length > 1200) stock.historyCents.shift();
    const v = ensureView(stock.id);
    if (v.followRight) v.endIdx = stock.historyCents.length - 1;
  }
}

/**
 * Продать все имеющиеся акции по всем компаниям по рыночной цене.
 * Возвращает { totalQty, totalProceedsCents, details }.
 */
export function userSellAll() {
  let totalQty = 0;
  let totalProceedsCents = 0;
  const details = [];

  for (const stock of state.stocks) {
    const pos = state.positions[stock.id] || 0;
    if (pos <= 0) continue;

    stock.book.ensureLiquidity();
    const result = stock.book.marketSell(pos);
    if (result.filled === 0) continue;

    const avgBuy = state.avgBuyCents[stock.id] || 0;
    const pnlCents = Math.round((result.avgPrice - avgBuy) * result.filled);

    state.positions[stock.id] -= result.filled;
    if (state.positions[stock.id] === 0) state.avgBuyCents[stock.id] = 0;

    state.cashCents += result.avgPrice * result.filled;
    stock.tradeCount++;

    state.userTrades.push({
      side: 'sell',
      ticker: stock.id,
      qty: result.filled,
      price: result.avgPrice,
      tick: state.tick,
      ts: Date.now(),
      pnlCents,
      historyIdx: stock.historyCents.length - 1,
    });

    addTape('sell', stock, result.avgPrice, result.filled, 'YOU');
    addNews(`✅ Продано ${result.filled} ${stock.id} @ ${fmtMoney(result.avgPrice / 100)}`, 'pos');

    stock.priceCents = stock.book.lastPrice;
    pushHistory(stock);

    totalQty += result.filled;
    totalProceedsCents += result.avgPrice * result.filled;
    details.push({
      ticker: stock.id,
      qty: result.filled,
      avgPrice: result.avgPrice,
      pnlCents,
    });
  }

  if (totalQty > 0) {
    if (typeof onTradeSave === 'function') onTradeSave();
  }

  return { totalQty, totalProceedsCents, details };
}