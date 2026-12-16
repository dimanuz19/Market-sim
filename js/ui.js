import { state, activeStock } from './state.js';
import { fmtMoney } from './trading.js';

export function renderHeader() {
  const tickEl = document.getElementById('stat-tick');
  const cashEl = document.getElementById('stat-cash');
  const pnlEl = document.getElementById('stat-pnl');
  if (!tickEl) return;
  tickEl.textContent = state.tick;
  cashEl.textContent = fmtMoney(state.cashCents / 100);
  let positionsValue = 0;
  for (const s of state.stocks) positionsValue += (state.positions[s.id] || 0) * s.priceCents;
  const totalEquity = state.cashCents + positionsValue;
  const pnl = totalEquity - state.initialCashCents;
  pnlEl.textContent = (pnl >= 0 ? '+' : '') + fmtMoney(pnl / 100);
  pnlEl.className = 'stat-value ' + (pnl >= 0 ? 'up' : 'down');
}

export function renderWatchlist() {
  const wrap = document.getElementById('watchlist');
  if (!wrap) return;
  const scrollTop = wrap.scrollTop;
  const html = state.stocks.map(s => {
    const active = s.id === state.activeId;
    const pos = state.positions[s.id] || 0;
    const price = s.priceCents / 100;
    const initial = s.initialCents / 100;
    const chg = initial ? (price - initial) / initial : 0;
    const chgCls = chg >= 0 ? 'up' : 'down';
    const priceCls = chg >= 0 ? 'up' : 'down';
    return `<div class="watch-row${active ? ' active' : ''}" data-id="${s.id}">
      <div class="watch-row-top">
        <span class="watch-ticker">${s.id}</span>
        <span class="watch-price ${priceCls}">${fmtMoney(price)}</span>
      </div>
      <div class="watch-row-bottom">
        <span class="watch-name">${s.name}</span>
        <span class="watch-change ${chgCls}">${(chg * 100).toFixed(2)}%</span>
        ${pos > 0 ? `<span class="watch-pos">${pos} шт</span>` : ''}
      </div>
    </div>`;
  }).join('');
  wrap.innerHTML = html;
  wrap.scrollTop = scrollTop;
}

export function renderBook() {
  const stock = activeStock();
  const bidsEl = document.getElementById('book-bids');
  const asksEl = document.getElementById('book-asks');
  const spreadEl = document.getElementById('book-spread');
  const titleEl = document.getElementById('chart-title');
  if (!bidsEl || !asksEl) return;
  if (titleEl) titleEl.textContent = `${stock.id} — ${stock.name}`;

  const topBids = stock.book.bids.slice(0, 8);
  const topAsks = stock.book.asks.slice(0, 8);
  bidsEl.innerHTML = topBids.length === 0
    ? '<div class="book-empty">нет заявок</div>'
    : topBids.map(o => `<div class="book-row bid"><span class="price">${fmtMoney(o.price / 100)}</span><span class="qty">${o.qty}</span></div>`).join('');
  asksEl.innerHTML = topAsks.length === 0
    ? '<div class="book-empty">нет заявок</div>'
    : topAsks.map(o => `<div class="book-row ask"><span class="price">${fmtMoney(o.price / 100)}</span><span class="qty">${o.qty}</span></div>`).join('');

  const spread = stock.book.spread();
  if (spreadEl) spreadEl.textContent = spread !== null ? 'spread: ' + fmtMoney(spread / 100) : '—';

  const totalBid = stock.book.bids.reduce((s, o) => s + o.qty, 0);
  const totalAsk = stock.book.asks.reduce((s, o) => s + o.qty, 0);
  const depthEl = document.getElementById('market-depth');
  if (depthEl) depthEl.textContent = `В стакане: BID ${totalBid} / ASK ${totalAsk}`;
}

export function renderPortfolio() {
  const el = document.getElementById('portfolio');
  if (!el) return;
  const rows = state.stocks.map(s => {
    const pos = state.positions[s.id] || 0;
    if (pos === 0) return '';
    const val = pos * s.priceCents;
    return `<div class="portfolio-line"><span>${s.id}</span><span class="val">${pos} × ${fmtMoney(s.priceCents / 100)} = ${fmtMoney(val / 100)}</span></div>`;
  }).join('');

  const active = activeStock();
  const pos = state.positions[active.id] || 0;
  const posValue = pos * active.priceCents;

  el.innerHTML = `
    <div class="portfolio-line"><span>Cash</span><span class="val">${fmtMoney(state.cashCents / 100)}</span></div>
    <div class="portfolio-line"><span>Актив</span><span class="val">${active.id}</span></div>
    <div class="portfolio-line"><span>Позиция (актив)</span><span class="val">${pos} шт</span></div>
    <div class="portfolio-line"><span>Стоимость (актив)</span><span class="val">${fmtMoney(posValue / 100)}</span></div>
    <div class="portfolio-line" style="margin-top:6px; border-top:1px solid var(--border); padding-top:6px;">
      <span>Все позиции</span><span class="val">${state.stocks.reduce((s, x) => s + (state.positions[x.id] || 0), 0)} шт</span>
    </div>
    ${rows}
    <div class="portfolio-line" style="margin-top:6px;"><span>Сделок</span><span class="val">${state.userTrades.length}</span></div>
  `;
}