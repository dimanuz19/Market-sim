import { OrderBook } from './orderbook.js';
import { state, ensureView } from './state.js';
import { PROXY_QUOTE, PROXY_HISTORY, CACHE_KEY } from './config.js';
import { PROXY_RATES } from './config.js';

export async function pollRates(onRender) {
  try {
    const res = await fetch(PROXY_RATES);
    if (!res.ok) throw new Error('rates HTTP ' + res.status);
    const data = await res.json();
    if (data && data.rates) {
      state.rates = {
        USD: 1,
        EUR: data.rates.EUR || state.rates.EUR,
        RUB: data.rates.RUB || state.rates.RUB,
      };
    }
  } catch (e) {
    // тихо: оставляем предыдущие курсы
  }
  if (onRender) onRender();
}

export const COMPANIES = [
  { id: 'AAPL',  name: 'Apple Inc.',         start: 18900 },
  { id: 'MSFT',  name: 'Microsoft Corp.',    start: 42000 },
  { id: 'GOOGL', name: 'Alphabet Inc.',      start: 17500 },
  { id: 'AMZN',  name: 'Amazon.com',         start: 18500 },
  { id: 'TSLA',  name: 'Tesla Inc.',         start: 25000 },
  { id: 'NVDA',  name: 'NVIDIA Corp.',       start: 12000 },
  { id: 'META',  name: 'Meta Platforms',     start: 50000 },
  { id: 'NFLX',  name: 'Netflix Inc.',       start: 65000 },
  { id: 'AMD',   name: 'AMD Inc.',           start: 16000 },
  { id: 'INTC',  name: 'Intel Corp.',        start: 3000  },
  { id: 'ORCL',  name: 'Oracle Corp.',       start: 12000 },
  { id: 'CRM',   name: 'Salesforce Inc.',    start: 28000 },
  { id: 'ADBE',  name: 'Adobe Inc.',         start: 55000 },
  { id: 'CSCO',  name: 'Cisco Systems',      start: 5000  },
  { id: 'PEP',   name: 'PepsiCo Inc.',       start: 17000 },
  { id: 'KO',    name: 'Coca-Cola Co.',      start: 6000  },
  { id: 'JPM',   name: 'JPMorgan Chase',     start: 20000 },
  { id: 'BAC',   name: 'Bank of America',    start: 3500  },
  { id: 'V',     name: 'Visa Inc.',          start: 28000 },
  { id: 'MA',    name: 'Mastercard Inc.',    start: 45000 },
  { id: 'WMT',   name: 'Walmart Inc.',       start: 6500  },
  { id: 'DIS',   name: 'Walt Disney Co.',    start: 10000 },
  { id: 'NKE',   name: 'Nike Inc.',          start: 9500  },
  { id: 'XOM',   name: 'Exxon Mobil',        start: 11500 },
  { id: 'CVX',   name: 'Chevron Corp.',      start: 15500 },
];

const BOT_NAMES = ['Greedy', 'Panic', 'Random', 'Arb', 'Momentum', 'Contrarian'];
const BOT_STRATEGIES = ['greedy', 'panic', 'random', 'arb', 'momentum', 'contrarian'];

function makeStock(cfg) {
  const bots = BOT_NAMES.map((name, i) => ({
    id: `${cfg.id}-${name}`,
    strategy: BOT_STRATEGIES[i],
    cashCents: 100000 + Math.floor(Math.random() * 400000),
    position: 50 + Math.floor(Math.random() * 100),
  }));
  return {
    id: cfg.id,
    name: cfg.name,
    priceCents: cfg.start,
    fairCents: cfg.start,
    initialCents: cfg.start,
    historyCents: [cfg.start, cfg.start],
    tradeCount: 0,
    book: new OrderBook(1, cfg.start),
    bots,
    realPrice: null,
    prevClose: null,
    lastRealUpdate: 0,
  };
}

export function initStocks() {
  state.stocks = COMPANIES.map(makeStock);
  COMPANIES.forEach(c => {
    state.positions[c.id] = 0;
    state.avgBuyCents[c.id] = 0;
  });
}

function gaussian(mean = 0, std = 1) {
  let u = 0, v = 0;
  while (u === 0) u = Math.random();
  while (v === 0) v = Math.random();
  return mean + Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v) * std;
}

// ---------- Лента и новости (экспортируем, чтобы использовать в других модулях) ----------
export function addTape(side, stock, priceCents, qty, who = '') {
  const tapeEl = document.getElementById('tape');
  if (!tapeEl) return;
  const row = document.createElement('div');
  row.className = 'tape-row';
  const time = new Date().toTimeString().slice(0, 8);
  row.innerHTML = `
    <span class="time">${time}</span>
    <span class="${side}">${side.toUpperCase()}</span>
    <span>${qty} ${stock.id}</span>
    <span>@ $${(priceCents / 100).toFixed(2)}</span>
    ${who ? `<span class="who">${who}</span>` : ''}
  `;
  tapeEl.prepend(row);
  while (tapeEl.children.length > 60) tapeEl.removeChild(tapeEl.lastChild);
}

export function addNews(text, kind = 'neutral') {
  const list = document.getElementById('news-list');
  if (!list) return;
  const item = document.createElement('div');
  item.className = 'news-item' + (kind === 'pos' ? ' pos' : kind === 'neg' ? ' neg' : '');
  item.textContent = text;
  list.prepend(item);
  while (list.children.length > 8) list.removeChild(list.lastChild);
}

// ---------- Прокси-кэш ----------
export function saveHistoryCache() {
  try {
    const payload = {};
    for (const s of state.stocks) {
      payload[s.id] = {
        historyCents: s.historyCents.slice(-1200),
        prevClose: s.prevClose,
        initialCents: s.initialCents,
      };
    }
    localStorage.setItem(CACHE_KEY, JSON.stringify(payload));
  } catch (e) {}
}

export function loadHistoryCache() {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return false;
    const payload = JSON.parse(raw);
    let loadedAny = false;
    for (const s of state.stocks) {
      const entry = payload[s.id];
      if (entry && Array.isArray(entry.historyCents) && entry.historyCents.length > 1) {
        s.historyCents = entry.historyCents;
        if (typeof entry.prevClose === 'number') s.prevClose = entry.prevClose;
        if (typeof entry.initialCents === 'number') s.initialCents = entry.initialCents;
        s.priceCents = s.historyCents[s.historyCents.length - 1];
        s.book.lastPrice = s.priceCents;
        s.fairCents = s.priceCents;
        loadedAny = true;
      }
    }
    return loadedAny;
  } catch (e) {
    return false;
  }
}

export async function loadInitialHistory(onRender) {
  const hadCache = loadHistoryCache();
  if (hadCache) {
    for (const s of state.stocks) ensureView(s.id).followRight = true;
    if (onRender) onRender();
  }
  const symbols = state.stocks.map(s => s.id).join(',');
  try {
    const res = await fetch(`${PROXY_HISTORY}?symbols=${encodeURIComponent(symbols)}&range=1d&interval=5m`);
    if (!res.ok) throw new Error('history HTTP ' + res.status);
    const data = await res.json();
    let loadedAny = false;
    for (const s of state.stocks) {
      const h = data[s.id];
      if (!h || !Array.isArray(h.points) || h.points.length === 0) continue;
      const cents = h.points.map(p => Math.round(p.c * 100)).filter(x => x > 0);
      if (cents.length < 2) continue;
      s.historyCents = cents;
      s.priceCents = cents[cents.length - 1];
      s.initialCents = cents[0];
      s.fairCents = s.priceCents;
      s.book.lastPrice = s.priceCents;
      if (typeof h.prevClose === 'number') s.prevClose = h.prevClose;
      s.realPrice = s.priceCents / 100;
      loadedAny = true;
    }
    if (loadedAny) {
      state.yahooStatus = 'live';
      state.lastYahooTime = Date.now();
      saveHistoryCache();
      for (const s of state.stocks) ensureView(s.id).followRight = true;
    }
  } catch (e) {
    state.yahooError = String(e.message || e);
    if (!hadCache) state.yahooStatus = 'offline';
  }
  state.historyLoaded = true;
  if (onRender) onRender();
}

export async function pollYahoo(onRender) {
  const symbols = state.stocks.map(s => s.id).join(',');
  try {
    const res = await fetch(`${PROXY_QUOTE}?symbols=${encodeURIComponent(symbols)}`);
    if (!res.ok) throw new Error('proxy HTTP ' + res.status);
    const data = await res.json();
    let anyPrice = false;
    for (const s of state.stocks) {
      const q = data[s.id];
      if (!q || typeof q.price !== 'number') continue;
      applyRealPrice(s, q.price, q.prevClose);
      anyPrice = true;
    }
    if (anyPrice) {
      state.yahooStatus = 'live';
      state.yahooError = null;
      state.lastYahooTime = Date.now();
    } else {
      state.yahooStatus = 'offline';
      state.yahooError = 'no prices in response';
    }
  } catch (e) {
    state.yahooStatus = 'offline';
    state.yahooError = String(e.message || e);
  }
  if (onRender) onRender();
  saveHistoryCache();
}

function applyRealPrice(stock, price, prevClose) {
  if (!stock) return;
  stock.realPrice = price;
  if (typeof prevClose === 'number') stock.prevClose = prevClose;
  const newPriceCents = Math.round(price * 100);
  if (newPriceCents !== stock.priceCents) {
    stock.priceCents = newPriceCents;
    stock.book.lastPrice = newPriceCents;
    stock.fairCents = Math.round(stock.fairCents * 0.7 + newPriceCents * 0.3);
    pushHistory(stock);
  }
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

// ---------- Боты ----------
function botDecide(stock, bot) {
  const price = stock.priceCents;
  const fair = stock.fairCents;
  const h = stock.historyCents;
  const lastPast = h.length > 8 ? h[h.length - 8] : price;
  const trendUp = price > lastPast;
  const trendDown = price < lastPast;
  const canBuy = bot.cashCents > price * 2;
  const canSell = bot.position > 1;
  if (Math.random() > 0.8) return null;
  switch (bot.strategy) {
    case 'greedy':
      if (price <= fair && canBuy) return { side: 'buy', qty: 1 + Math.floor(Math.random() * 8), priceOffset: 0 };
      if (price > fair && canSell) return { side: 'sell', qty: 1 + Math.floor(Math.random() * 8), priceOffset: 0 };
      break;
    case 'panic':
      if (trendDown && canSell) return { side: 'sell', qty: Math.min(bot.position, 3 + Math.floor(Math.random() * 10)), priceOffset: 0 };
      if (canBuy) return { side: 'buy', qty: 1 + Math.floor(Math.random() * 4), priceOffset: 1 };
      break;
    case 'random':
      return { side: Math.random() < 0.5 ? 'buy' : 'sell', qty: 1 + Math.floor(Math.random() * 6), priceOffset: Math.floor(Math.random() * 3) };
    case 'arb': {
      const side = Math.random() < 0.5 ? 'buy' : 'sell';
      return { side, qty: 1 + Math.floor(Math.random() * 4), priceOffset: Math.floor(Math.random() * 4) };
    }
    case 'momentum':
      if (trendUp && canBuy) return { side: 'buy', qty: 1 + Math.floor(Math.random() * 5), priceOffset: 0 };
      if (trendDown && canSell) return { side: 'sell', qty: 1 + Math.floor(Math.random() * 5), priceOffset: 0 };
      break;
    case 'contrarian':
      if (trendDown && canBuy) return { side: 'buy', qty: 1 + Math.floor(Math.random() * 5), priceOffset: 0 };
      if (trendUp && canSell) return { side: 'sell', qty: 1 + Math.floor(Math.random() * 5), priceOffset: 0 };
      break;
  }
  if (canBuy && Math.random() < 0.5) return { side: 'buy', qty: 1 + Math.floor(Math.random() * 3), priceOffset: 1 };
  if (canSell) return { side: 'sell', qty: 1 + Math.floor(Math.random() * 3), priceOffset: 1 };
  return null;
}

function applyTradeToBot(bot, trade) {
  if (trade.buyer === bot.id) { bot.cashCents -= trade.price * trade.qty; bot.position += trade.qty; }
  if (trade.seller === bot.id) { bot.cashCents += trade.price * trade.qty; bot.position -= trade.qty; }
}

function marketMakerPulse(stock) {
  const fair = stock.fairCents;
  const price = stock.book.lastPrice;
  const qty = 1 + Math.floor(Math.random() * 3);
  if (price < fair - 1) {
    const res = stock.book.marketBuy(qty);
    if (res.filled) {
      stock.tradeCount++;
      addTape('buy', stock, res.avgPrice, res.filled, 'MM→market');
      stock.priceCents = stock.book.lastPrice;
    }
  } else if (price > fair + 1) {
    const res = stock.book.marketSell(qty);
    if (res.filled) {
      stock.tradeCount++;
      addTape('sell', stock, res.avgPrice, res.filled, 'MM→market');
      stock.priceCents = stock.book.lastPrice;
    }
  }
}

export function step(onRender) {
  if (state.paused) return;
  state.tick++;
  for (const stock of state.stocks) {
    for (const bot of stock.bots) {
      const decision = botDecide(stock, bot);
      if (!decision) continue;
      if (decision.side === 'buy') {
        const maxQty = Math.floor(bot.cashCents / (stock.priceCents + 5));
        decision.qty = Math.min(decision.qty, maxQty);
        if (decision.qty <= 0) continue;
      } else {
        decision.qty = Math.min(decision.qty, bot.position);
        if (decision.qty <= 0) continue;
      }
      const price = stock.priceCents + decision.priceOffset * (decision.side === 'buy' ? -1 : 1);
      const trades = stock.book.addOrder(decision.side, price, decision.qty, bot.id);
      for (const t of trades) {
        applyTradeToBot(bot, t);
        stock.tradeCount++;
        addTape('buy', stock, t.price, t.qty, `${t.buyer}→${t.seller}`);
      }
    }
    if (state.tick % 2 === 0) marketMakerPulse(stock);
    if (stock.book.lastPrice !== stock.priceCents) stock.priceCents = stock.book.lastPrice;
    if (state.yahooStatus !== 'live') {
      const drift = gaussian(0, 0.0005) * stock.fairCents;
      stock.fairCents = Math.max(100, Math.round(stock.fairCents + drift));
      stock.priceCents = Math.max(100, Math.round(stock.priceCents * (1 + gaussian(0, 0.0003))));
    }
    stock.book.lastPrice = stock.priceCents;
    stock.book.prune(40);
    stock.book.ensureLiquidity();
    pushHistory(stock);
    if (stock.historyCents.length < 2) stock.historyCents.push(stock.priceCents);
  }
  if (onRender) onRender();
}

// ---------- Новостной генератор ----------
const NEWS_TEMPLATES = [
  { text: 'отчиталась о рекордной прибыли', impact: +0.05, kind: 'pos' },
  { text: 'получила крупный контракт', impact: +0.03, kind: 'pos' },
  { text: 'Регулятор начал расследование', impact: -0.05, kind: 'neg' },
  { text: 'потеряла крупного клиента', impact: -0.04, kind: 'neg' },
  { text: 'Аналитики повысили рейтинг', impact: +0.02, kind: 'pos' },
  { text: 'Аналитики понизили рейтинг', impact: -0.02, kind: 'neg' },
  { text: 'Общий рынок растёт', impact: +0.015, kind: 'pos' },
  { text: 'Общий рынок падает', impact: -0.015, kind: 'neg' },
];

export function generateNews(stock) {
  const tpl = NEWS_TEMPLATES[Math.floor(Math.random() * NEWS_TEMPLATES.length)];
  const shift = Math.round(stock.fairCents * tpl.impact);
  stock.fairCents = Math.max(100, stock.fairCents + shift);
  addNews(`${stock.id} ${tpl.text}`, tpl.kind);
}

export function applySavedPrices(saveData) {
  if (!saveData || !saveData.stocks) return;
  for (const s of state.stocks) {
    const saved = saveData.stocks[s.id];
    if (!saved) continue;
    if (typeof saved.priceCents === 'number') s.priceCents = saved.priceCents;
    if (typeof saved.initialCents === 'number') s.initialCents = saved.initialCents;
    if (Array.isArray(saved.historyCents) && saved.historyCents.length > 1) {
      s.historyCents = saved.historyCents;
    }
    if (typeof saved.prevClose === 'number') s.prevClose = saved.prevClose;
    s.book.lastPrice = s.priceCents;
    s.fairCents = s.priceCents;
  }
}