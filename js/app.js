import { TICK_MS, POLL_MS } from './config.js';
import { state, activeStock, ensureView, views, predictViews } from './state.js';
import { initStocks, loadInitialHistory, pollYahoo, step, applySavedPrices } from './market.js';
import { userBuy, userSell, setTradeSaveCallback } from './trading.js';
import { renderHeader, renderWatchlist, renderBook, renderPortfolio } from './ui.js';
import { initChart, resizeCanvas, drawChart, updateScrollbar } from './chart.js';
import { renderHome } from './home.js';
import { renderProfile, bindProfileEvents } from './profile.js';
import { initPredict, renderPredict, predictStep, resizePredictCanvas, exportPredictState, importPredictState } from './predict.js';
import { saveGame, loadGame, clearAll } from './storage.js';
import { pollRates } from './market.js';

let saveTimer = null;
let isResetting = false;

function doSave() {
  if (isResetting) return;
  saveGame({ predict: exportPredictState() });
}

export function setView(view) {
  state.view = view;
  const homeEl = document.getElementById('home-view');
  const chartEl = document.getElementById('chart-view');
  const profileEl = document.getElementById('profile-view');
  const predictEl = document.getElementById('predict-view');
  const btnHome = document.getElementById('btn-home');
  const btnPredict = document.getElementById('btn-predict');

  homeEl.classList.add('hidden');
  chartEl.classList.add('hidden');
  profileEl.classList.add('hidden');
  predictEl.classList.add('hidden');

  if (view === 'home') {
    homeEl.classList.remove('hidden');
    btnHome.classList.add('hidden');
  } else if (view === 'profile') {
    profileEl.classList.remove('hidden');
    btnHome.classList.remove('hidden');
  } else if (view === 'predict') {
    predictEl.classList.remove('hidden');
    btnHome.classList.remove('hidden');
    if (btnPredict) btnPredict.textContent = '💼 Торговля';
    requestAnimationFrame(() => {
      resizePredictCanvas();
      renderPredict();
    });
  } else {
    chartEl.classList.remove('hidden');
    btnHome.classList.remove('hidden');
    if (btnPredict) btnPredict.textContent = '🎯 Угадай направление';
    resizeCanvas();
  }

  renderAll();
  doSave();
}

export function openStock(id) {
  state.activeId = id;
  ensureView(id).followRight = true;
  setView('chart');
}

function renderAll() {
  renderHome();
  renderProfile();
  renderHeader();
  if (state.view === 'chart') {
    renderWatchlist();
    renderBook();
    renderPortfolio();
    drawChart();
    updateScrollbar();
  } else if (state.view === 'predict') {
    renderPredict();
  }
}

function reset() {
  isResetting = true;
  if (saveTimer) clearInterval(saveTimer);
  clearAll();
  location.reload();
}

// ---------- Восстановление состояния из сохранения ----------
function restoreFromSave() {
  const saved = loadGame();
  if (!saved) return false;
    if (saved.rates) state.rates = saved.rates;

  state.tick = saved.tick || 0;
  state.activeId = saved.activeId || 'AAPL';
  state.view = saved.view || 'home';
  state.cashCents = typeof saved.cashCents === 'number' ? saved.cashCents : state.cashCents;
  state.initialCashCents = typeof saved.initialCashCents === 'number' ? saved.initialCashCents : state.initialCashCents;
  state.positions = saved.positions || state.positions;
  state.avgBuyCents = saved.avgBuyCents || state.avgBuyCents;
  state.userTrades = Array.isArray(saved.userTrades) ? saved.userTrades : [];
  if (saved.profile) {
    state.profile = { ...state.profile, ...saved.profile };
    state.currencySymbol = state.profile.currency || '$';
  }

  if (saved.views && typeof saved.views === 'object') {
    for (const k of Object.keys(saved.views)) views[k] = saved.views[k];
  }
  if (saved.predictViews && typeof saved.predictViews === 'object') {
    for (const k of Object.keys(saved.predictViews)) predictViews[k] = saved.predictViews[k];
  }

  applySavedPrices(saved);
  if (saved.predict) importPredictState(saved.predict);

  state.restoredFromSave = true;
  return true;
}

// ---------- Инициализация ----------
initStocks();
restoreFromSave();

bindProfileEvents();
initChart();
initPredict(renderAll, doSave);
setTradeSaveCallback(doSave);

document.getElementById('home-tbody').addEventListener('click', (e) => {
  const tr = e.target.closest('tr');
  if (!tr) return;
  openStock(tr.dataset.id);
});

document.getElementById('profile-holdings').addEventListener('click', (e) => {
  const tr = e.target.closest('tr');
  if (!tr || !tr.dataset.id) return;
  openStock(tr.dataset.id);
});

document.getElementById('watchlist').addEventListener('click', (e) => {
  const row = e.target.closest('.watch-row');
  if (!row) return;
  state.activeId = row.dataset.id;
  ensureView(state.activeId).followRight = true;
  renderAll();
  doSave();
});

const brandHome = document.getElementById('brand-home');
if (brandHome) {
  brandHome.addEventListener('click', () => setView('home'));
}
document.getElementById('btn-close-chart').addEventListener('click', () => setView('home'));
document.getElementById('btn-profile').addEventListener('click', () => setView('profile'));
document.getElementById('btn-predict').addEventListener('click', () => {
  setView(state.view === 'predict' ? 'chart' : 'predict');
});
document.getElementById('btn-buy').addEventListener('click', () => {
  userBuy(Number(document.getElementById('trade-qty').value));
  renderAll();
});
document.getElementById('btn-sell').addEventListener('click', () => {
  userSell(Number(document.getElementById('trade-qty').value));
  renderAll();
});
document.getElementById('btn-reset').addEventListener('click', openResetModal);

function openResetModal() {
  const modal = document.getElementById('reset-modal');
  if (!modal) return;
  modal.classList.remove('hidden');
}

function closeResetModal() {
  const modal = document.getElementById('reset-modal');
  if (!modal) return;
  modal.classList.add('hidden');
}

document.getElementById('btn-reset-cancel').addEventListener('click', closeResetModal);
document.getElementById('btn-reset-confirm').addEventListener('click', () => {
  closeResetModal();
  reset();
});

document.getElementById('reset-modal').addEventListener('click', (e) => {
  if (e.target.id === 'reset-modal') closeResetModal();
});
window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    const modal = document.getElementById('reset-modal');
    if (modal && !modal.classList.contains('hidden')) closeResetModal();
  }
});

// Стартовый экран
setView(state.view || 'home');
resizeCanvas();
renderAll();

loadInitialHistory(renderAll);
pollRates(renderAll);
setInterval(() => pollRates(renderAll), 5 * 60 * 1000);

saveTimer = setInterval(doSave, 5000);

setInterval(() => {
  step(renderAll);
  predictStep();
}, TICK_MS);

setInterval(() => pollYahoo(renderAll), POLL_MS);

window.addEventListener('beforeunload', () => {
  if (isResetting) return;
  doSave();
});

window.addEventListener('trade:updated', () => {
  renderAll();
  doSave();
});

window.marketSim = { state, step, userBuy, userSell, loadInitialHistory, pollYahoo, setView, openStock, views, activeStock, doSave };
window.addEventListener('currency:changed', () => {
  pollRates(renderAll);
});
