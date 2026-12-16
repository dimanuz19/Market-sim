import { state, activeStock, ensurePredictView, resetPredictView } from './state.js';
import { fmtMoney } from './trading.js';
import { attachChartNav } from './chart-nav.js';

const predict = {
  running: false,
  choice: null,
  startPrice: 0,
  startTick: 0,
  ticksToWait: 15,
  lockedEndIdx: 0,
  lastResult: null,
  betCents: 1000,
  stats: {
    total: 0,
    wins: 0,
    streak: 0,
    bestStreak: 0,
    totalBetCents: 0,
    totalWonCents: 0,
  },
};

let predictCanvas, pctx;
let predictNav = null;
let bound = false;
let onUpdateCallback = null;
let onSaveCallback = null;
let chartGeom = null;

export function initPredict(onUpdate, onSave) {
  onUpdateCallback = onUpdate || null;
  onSaveCallback = onSave || null;
  predictCanvas = document.getElementById('predict-chart');
  if (!predictCanvas) return;
  pctx = predictCanvas.getContext('2d');

  predictNav = attachChartNav({
    canvas: predictCanvas,
    getView: () => ensurePredictView(state.activeId),
    getDataLength: () => activeStock().historyCents.length,
    getDataAt: (i) => {
      const stock = activeStock();
      const idx = Math.max(0, Math.min(stock.historyCents.length - 1, i));
      return stock.historyCents[idx] / 100;
    },
    requestRedraw: () => { drawPredictChart(); },
    onViewChanged: () => {},
  });

  if (!bound) {
    bindPredictEvents();
    bound = true;
  }
  window.addEventListener('resize', resizePredictCanvas);
  resizePredictCanvas();
}

function notifyUpdate() {
  if (typeof onUpdateCallback === 'function') onUpdateCallback();
}

function bindPredictEvents() {
  const wrap = document.getElementById('predict-watchlist');
  if (wrap) {
    wrap.addEventListener('click', (e) => {
      const row = e.target.closest('.watch-row');
      if (!row) return;
      if (predict.running) return;
      state.activeId = row.dataset.id;
      predict.lastResult = null;
      resetRound();
      renderPredict();
    });
  }

  const upBtn = document.getElementById('btn-predict-up');
  const downBtn = document.getElementById('btn-predict-down');
  const nextBtn = document.getElementById('btn-predict-next');

  if (upBtn) upBtn.addEventListener('click', () => startRound('up'));
  if (downBtn) downBtn.addEventListener('click', () => startRound('down'));
  if (nextBtn) nextBtn.addEventListener('click', () => {
    predict.lastResult = null;
    resetRound();
    renderPredict();
  });

  const betInput = document.getElementById('predict-bet');
  if (betInput) {
    betInput.addEventListener('input', () => {
      const val = Math.max(1, Math.floor(Number(betInput.value) || 0));
      predict.betCents = val * 100;
      renderPredictBetInfo();
    });
  }

  document.querySelectorAll('.bet-preset').forEach(btn => {
    btn.addEventListener('click', () => {
      if (predict.running) return;
      const b = btn.dataset.bet;
      if (b === 'max') {
        predict.betCents = state.cashCents;
      } else {
        predict.betCents = Math.max(100, Number(b) * 100);
      }
      if (betInput) betInput.value = Math.floor(predict.betCents / 100);
      renderPredictBetInfo();
    });
  });
}

function renderPredictBetInfo() {
  const balEl = document.getElementById('predict-bet-balance');
  const betInput = document.getElementById('predict-bet');
  if (betInput && document.activeElement !== betInput) {
    betInput.value = Math.floor(predict.betCents / 100);
  }
  if (balEl) {
    const bet = predict.betCents;
    const canAfford = bet > 0 && bet <= state.cashCents;
    balEl.innerHTML = `
      Доступно: <b>${fmtMoney(state.cashCents / 100)}</b> ·
      Ставка: <b>${fmtMoney(bet / 100)}</b>
      ${canAfford ? '' : ' · <span style="color:var(--red)">недостаточно</span>'}
    `;
  }
}

function resetRound() {
  predict.running = false;
  predict.choice = null;
  predict.startPrice = 0;
  predict.startTick = 0;
  const msg = document.getElementById('predict-message');
  if (msg) { msg.textContent = ''; msg.className = 'predict-message'; }
  const upBtn = document.getElementById('btn-predict-up');
  const downBtn = document.getElementById('btn-predict-down');
  const nextBtn = document.getElementById('btn-predict-next');
  if (upBtn) upBtn.disabled = false;
  if (downBtn) downBtn.disabled = false;
  if (nextBtn) nextBtn.style.display = 'none';
}

function startRound(choice) {
  if (predict.running) return;

  const bet = predict.betCents;
  if (bet <= 0) { showMsg('Введите ставку больше 0', 'lose'); return; }
  if (bet > state.cashCents) { showMsg('❌ Недостаточно средств для ставки', 'lose'); return; }

  state.cashCents -= bet;
  state.userTrades.push({ side: 'bet', ticker: activeStock().id, qty: 1, price: bet, tick: state.tick });
  predict.stats.totalBetCents += bet;

  const stock = activeStock();
  predict.running = true;
  predict.choice = choice;
  predict.startPrice = stock.priceCents;
  predict.startTick = state.tick;
  predict.lockedEndIdx = Math.max(1, stock.historyCents.length - 1);
  predict.lastResult = null;

  const upBtn = document.getElementById('btn-predict-up');
  const downBtn = document.getElementById('btn-predict-down');
  const nextBtn = document.getElementById('btn-predict-next');
  if (upBtn) upBtn.disabled = true;
  if (downBtn) downBtn.disabled = true;
  if (nextBtn) nextBtn.style.display = 'none';

  showMsg(`Ставка ${fmtMoney(bet / 100)} принята: ${choice === 'up' ? '⬆ ВВЕРХ' : '⬇ ВНИЗ'} · ждём ${predict.ticksToWait} сек…`, 'neutral');
  notifyUpdate();
  renderPredict();
}

function showMsg(text, kind = 'neutral') {
  const msg = document.getElementById('predict-message');
  if (!msg) return;
  msg.className = 'predict-message ' + kind;
  msg.textContent = text;
}

export function predictOnTick() {
  if (!predict.running) return;
  const stock = activeStock();
  const elapsed = state.tick - predict.startTick;
  if (elapsed < predict.ticksToWait) {
    const msg = document.getElementById('predict-message');
    if (msg) msg.textContent = `Ставка ${fmtMoney(predict.betCents / 100)}: ${predict.choice === 'up' ? '⬆ ВВЕРХ' : '⬇ ВНИЗ'} · осталось ${predict.ticksToWait - elapsed} сек…`;
    return;
  }
  finishRound(stock);
}

function finishRound(stock) {
  predict.running = false;
  const delta = stock.priceCents - predict.startPrice;
  const pct = predict.startPrice ? (delta / predict.startPrice) * 100 : 0;
  const bet = predict.betCents;
  const win = (predict.choice === 'up' && delta > 0) || (predict.choice === 'down' && delta < 0);
  const draw = delta === 0;

  predict.stats.total++;
  if (win) {
    predict.stats.wins++;
    predict.stats.streak++;
    if (predict.stats.streak > predict.stats.bestStreak) predict.stats.bestStreak = predict.stats.streak;
    const payout = bet * 2;
    state.cashCents += payout;
    predict.stats.totalWonCents += bet;
    predict.lastResult = { win: true, delta, pct, choice: predict.choice, dir: delta >= 0 ? 'up' : 'down', bet, payout };
  } else if (draw) {
    state.cashCents += bet;
    predict.lastResult = { win: false, draw: true, delta, pct, choice: predict.choice, dir: 'flat', bet, payout: bet };
  } else {
    predict.stats.streak = 0;
    predict.lastResult = { win: false, delta, pct, choice: predict.choice, dir: delta > 0 ? 'up' : 'down', bet, payout: 0 };
  }

  if (draw) showMsg(`Цена не изменилась (0.00%). Ничья — ставка ${fmtMoney(bet / 100)} возвращена.`, 'neutral');
  else if (win) showMsg(`✅ Верно! Цена ${delta > 0 ? 'выросла' : 'упала'} на ${fmtMoney(Math.abs(delta) / 100)} (${pct >= 0 ? '+' : ''}${pct.toFixed(2)}%). Выигрыш ×2: +${fmtMoney(bet / 100)}`, 'win');
  else showMsg(`❌ Не угадал. Цена ${delta > 0 ? 'выросла' : 'упала'} на ${fmtMoney(Math.abs(delta) / 100)} (${pct >= 0 ? '+' : ''}${pct.toFixed(2)}%). Ставка ${fmtMoney(bet / 100)} потеряна.`, 'lose');

  const upBtn = document.getElementById('btn-predict-up');
  const downBtn = document.getElementById('btn-predict-down');
  const nextBtn = document.getElementById('btn-predict-next');
  if (nextBtn) nextBtn.style.display = '';
  if (upBtn) upBtn.disabled = true;
  if (downBtn) downBtn.disabled = true;

  notifyUpdate();
  if (typeof onSaveCallback === 'function') onSaveCallback();
}

function renderPredictWatchlist() {
  const wrap = document.getElementById('predict-watchlist');
  if (!wrap) return;
  const scrollTop = wrap.scrollTop;
  const html = state.stocks.map(s => {
    const active = s.id === state.activeId;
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
      </div>
    </div>`;
  }).join('');
  wrap.innerHTML = html;
  wrap.scrollTop = scrollTop;
}

export function resizePredictCanvas() {
  if (!predictCanvas) return;
  const parent = predictCanvas.parentElement;
  const rect = parent.getBoundingClientRect();
  if (rect.width === 0 || rect.height === 0) {
    requestAnimationFrame(resizePredictCanvas);
    return;
  }
  const dpr = window.devicePixelRatio || 1;
  predictCanvas.width = Math.max(1, Math.floor(rect.width * dpr));
  predictCanvas.height = Math.max(1, Math.floor(rect.height * dpr));
  pctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  drawPredictChart();
}

function drawPredictChart() {
  if (!predictCanvas || !pctx) return;
  const rect = predictCanvas.parentElement.getBoundingClientRect();
  const W = rect.width, H = rect.height;
  if (W === 0 || H === 0) return;

  const pad = { top: 24, right: 60, bottom: 30, left: 12 };
  const plotW = W - pad.left - pad.right;
  const plotH = H - pad.top - pad.bottom;

  pctx.clearRect(0, 0, W, H);
  pctx.fillStyle = '#171a23';
  pctx.fillRect(0, 0, W, H);

  const stock = activeStock();
  let dataAll = stock.historyCents.map(c => c / 100);
  if (dataAll.length === 0) return;
  if (dataAll.length === 1) dataAll = [dataAll[0], dataAll[0]];
  const fullLen = dataAll.length;

  // Ограничиваем историю до lockedEndIdx, если идёт раунд
  const cutoff = predict.running ? predict.lockedEndIdx : fullLen - 1;
  const allowed = dataAll.slice(0, cutoff + 1);
  if (allowed.length < 2) {
    allowed.push(allowed[0]);
  }

  const view = ensurePredictView(stock.id);
  if (view.pxPerPoint == null) {
    const defaultVisible = Math.min(allowed.length, 120);
    view.pxPerPoint = plotW / Math.max(1, defaultVisible - 1);
    view.endIdx = allowed.length - 1;
    view.startIdx = Math.max(0, allowed.length - defaultVisible);
    view.followRight = true;
  }
  if (view.followRight) {
    const visible = Math.max(2, Math.round(plotW / view.pxPerPoint) + 1);
    view.endIdx = allowed.length - 1;
    view.startIdx = Math.max(0, view.endIdx - visible + 1);
  }

  let startIdx = Math.max(0, Math.floor(view.startIdx));
  let endIdx = Math.min(allowed.length - 1, Math.ceil(view.endIdx));
  if (endIdx <= startIdx) endIdx = Math.min(allowed.length - 1, startIdx + 1);
  const data = allowed.slice(startIdx, endIdx + 1);

  const min = Math.min(...data), max = Math.max(...data);
  const span = Math.max(max - min, 0.5);
  const lo = min - span * 0.12, hi = max + span * 0.12;

  const xOf = (i) => pad.left + i * view.pxPerPoint;
  const yOf = (v) => pad.top + (1 - (v - lo) / (hi - lo)) * plotH;
  const yToPrice = (y) => { const t = (y - pad.top) / plotH; return hi - t * (hi - lo); };

  chartGeom = { pad, plotW, plotH, data, lo, hi, W, H, startIdx, endIdx, len: allowed.length };
  if (predictNav) predictNav.setGeom(chartGeom);

  // сетка
  pctx.strokeStyle = '#232838';
  pctx.lineWidth = 1;
  pctx.fillStyle = '#8b93a7';
  pctx.font = '11px ui-monospace, monospace';
  pctx.textBaseline = 'middle';
  const gridLines = 5;
  for (let i = 0; i <= gridLines; i++) {
    const v = lo + ((hi - lo) * i) / gridLines;
    const y = yOf(v);
    pctx.beginPath(); pctx.moveTo(pad.left, y); pctx.lineTo(pad.left + plotW, y); pctx.stroke();
    pctx.fillText(v.toFixed(2), pad.left + plotW + 6, y);
  }

  // линия
  const isUp = data[data.length - 1] >= data[0];
  const lineColor = isUp ? '#22c55e' : '#ef4444';
  pctx.beginPath();
  pctx.lineWidth = 1.5;
  pctx.strokeStyle = lineColor;
  pctx.lineJoin = 'round';
  pctx.lineCap = 'round';
  data.forEach((v, i) => { const x = xOf(i), y = yOf(v); if (i === 0) pctx.moveTo(x, y); else pctx.lineTo(x, y); });
  pctx.stroke();

  pctx.lineTo(xOf(data.length - 1), pad.top + plotH);
  pctx.lineTo(xOf(0), pad.top + plotH);
  pctx.closePath();
  pctx.fillStyle = isUp ? 'rgba(34,197,94,0.08)' : 'rgba(239,68,68,0.08)';
  pctx.fill();

  const lastX = xOf(data.length - 1), lastY = yOf(data[data.length - 1]);
  pctx.beginPath(); pctx.arc(lastX, lastY, 4, 0, Math.PI * 2); pctx.fillStyle = lineColor; pctx.fill();
  pctx.strokeStyle = '#0f1117'; pctx.lineWidth = 1.5; pctx.stroke();

  // «Сейчас» — только если view прижат к правому краю
  if (view.followRight) {
    pctx.setLineDash([4, 4]);
    pctx.strokeStyle = 'rgba(234,179,8,0.7)';
    pctx.lineWidth = 1;
    pctx.beginPath(); pctx.moveTo(lastX, pad.top); pctx.lineTo(lastX, pad.top + plotH); pctx.stroke();
    pctx.setLineDash([]);
    pctx.fillStyle = '#eab308';
    pctx.font = 'bold 10px ui-monospace, monospace';
    pctx.fillText('СЕЙЧАС', lastX - 22, pad.top + 8);
  }

  // Фактическое «будущее» — только когда раунд завершён и view прижат к правому краю
  if (predict.lastResult && view.followRight && stock.historyCents.length > predict.lockedEndIdx + 1) {
    const after = stock.historyCents.slice(predict.lockedEndIdx).map(c => c / 100);
    if (after.length >= 2) {
      const futureW = Math.min(plotW * 0.28, 220);
      const xOfFuture = (i) => lastX + (i / Math.max(1, after.length - 1)) * futureW;
      pctx.beginPath();
      pctx.lineWidth = 1.5;
      pctx.setLineDash([4, 3]);
      pctx.strokeStyle = predict.lastResult.win ? '#22c55e' : '#ef4444';
      after.forEach((v, i) => {
        const x = xOfFuture(i);
        const y = yOf(v);
        if (i === 0) pctx.moveTo(x, y);
        else pctx.lineTo(x, y);
      });
      pctx.stroke();
      pctx.setLineDash([]);
    }
  }

  // Перекрестие
  const cursor = predictNav ? predictNav.getCursor() : null;
  if (cursor && cursor.active) {
    const cx = cursor.x, cy = cursor.y;
    const idxInWindow = Math.max(0, Math.min(data.length - 1, cursor.dataIndex - startIdx));
    const pointX = xOf(idxInWindow), pointY = yOf(data[idxInWindow]);

    pctx.setLineDash([4, 4]);
    pctx.strokeStyle = 'rgba(230,233,240,0.45)';
    pctx.lineWidth = 1;
    pctx.beginPath(); pctx.moveTo(pad.left, cy); pctx.lineTo(cx, cy); pctx.stroke();
    pctx.beginPath(); pctx.moveTo(cx, pad.top); pctx.lineTo(cx, pad.top + plotH); pctx.stroke();

    pctx.strokeStyle = 'rgba(96,165,250,0.55)';
    pctx.setLineDash([3, 3]);
    pctx.strokeRect(
      Math.min(pointX, pad.left),
      Math.min(pointY, cy),
      Math.abs(cx - Math.min(pointX, pad.left)),
      Math.abs(cy - Math.min(pointY, cy))
    );
    pctx.setLineDash([]);

    pctx.beginPath(); pctx.arc(pointX, pointY, 4.5, 0, Math.PI * 2);
    pctx.fillStyle = '#60a5fa'; pctx.fill();
    pctx.strokeStyle = '#0f1117'; pctx.lineWidth = 1.5; pctx.stroke();

    const priceAtCursor = yToPrice(cy);
    const labelY = cy, labelTextY = priceAtCursor.toFixed(2);
    pctx.font = 'bold 11px ui-monospace, monospace';
    pctx.fillStyle = '#1e2230'; pctx.fillRect(W - pad.right + 2, labelY - 9, pad.right - 6, 18);
    pctx.strokeStyle = '#60a5fa'; pctx.lineWidth = 1; pctx.strokeRect(W - pad.right + 2, labelY - 9, pad.right - 6, 18);
    pctx.fillStyle = '#e6e9f0'; pctx.textBaseline = 'middle'; pctx.fillText(labelTextY, W - pad.right + 7, labelY);

    const infoText = `${stock.id}  $${data[idxInWindow].toFixed(2)}`;
    pctx.font = 'bold 11px ui-monospace, monospace';
    const iw = pctx.measureText(infoText).width + 14;
    let boxX = pointX + 8, boxY = pointY - 28;
    if (boxX + iw > pad.left + plotW) boxX = pointX - iw - 8;
    if (boxY < pad.top) boxY = pointY + 10;
    pctx.fillStyle = 'rgba(30,34,48,0.95)'; pctx.fillRect(boxX, boxY, iw, 20);
    pctx.strokeStyle = '#60a5fa'; pctx.lineWidth = 1; pctx.strokeRect(boxX, boxY, iw, 20);
    pctx.fillStyle = '#e6e9f0'; pctx.textBaseline = 'middle'; pctx.fillText(infoText, boxX + 7, boxY + 10);
  }
}

export function renderPredict() {
  if (state.view !== 'predict') return;
  renderPredictWatchlist();
  resizePredictCanvas();
  drawPredictChart();
  renderPredictBetInfo();

  const titleEl = document.getElementById('predict-title');
  const stock = activeStock();
  if (titleEl) titleEl.textContent = `🎯 Угадай направление — ${stock.id} (${fmtMoney(stock.priceCents / 100)})`;

  const statsEl = document.getElementById('predict-stats');
  if (statsEl) {
    const acc = predict.stats.total ? ((predict.stats.wins / predict.stats.total) * 100).toFixed(0) : '0';
    const netCents = predict.stats.totalWonCents - (predict.stats.totalBetCents - predict.stats.totalWonCents);
    statsEl.innerHTML = `
      <span>Раундов: <b>${predict.stats.total}</b></span>
      <span>Угадано: <b>${predict.stats.wins}</b> (${acc}%)</span>
      <span>Серия: <b>${predict.stats.streak}</b></span>
      <span>Лучшая серия: <b>${predict.stats.bestStreak}</b></span>
      <span>Чистый профит: <b style="color:${netCents >= 0 ? 'var(--green)' : 'var(--red)'}">${netCents >= 0 ? '+' : ''}${fmtMoney(netCents / 100)}</b></span>
    `;
  }

  const upBtn = document.getElementById('btn-predict-up');
  const downBtn = document.getElementById('btn-predict-down');
  if (predict.running) {
    if (upBtn) upBtn.disabled = true;
    if (downBtn) downBtn.disabled = true;
  }
}

export function predictStep() {
  predictOnTick();
  if (state.view === 'predict') renderPredict();
}

export const predictState = predict;

/** Экспорт состояния для сохранения (вызывается из storage.buildSavePayload) */
export function exportPredictState() {
  return {
    betCents: predict.betCents,
    stats: { ...predict.stats },
  };
}

/** Импорт состояния из сохранения */
export function importPredictState(saved) {
  if (!saved) return;
  if (typeof saved.betCents === 'number' && saved.betCents > 0) {
    predict.betCents = saved.betCents;
  }
  if (saved.stats && typeof saved.stats === 'object') {
    predict.stats = { ...predict.stats, ...saved.stats };
  }
}