import { state, activeStock, ensureView } from './state.js';
import { attachChartNav } from './chart-nav.js';

const canvas = document.getElementById('chart');
const ctx = canvas.getContext('2d');
let dpr = window.devicePixelRatio || 1;

let nav = null;
let chartGeom = null;

const track = document.getElementById('chart-scroll-track');
const thumb = document.getElementById('chart-scroll-thumb');
const followBtn = document.getElementById('chart-follow-btn');
let scrollDrag = { active: false, startX: 0, startLeft: 0 };

// ---------- Настройки отображения графика ----------
const CHART_SETTINGS_KEY = 'marketSimChart_v1';
const chartSettings = {
  mode: 'line',       // 'line' | 'candles'
  showSMA: false,
  showEMA: false,
  showRSI: false,
  candlePeriod: 10,
};

function loadChartSettings() {
  try {
    const raw = localStorage.getItem(CHART_SETTINGS_KEY);
    if (!raw) return;
    const data = JSON.parse(raw);
    if (data && typeof data === 'object') {
      if (data.mode === 'line' || data.mode === 'candles') chartSettings.mode = data.mode;
      if (typeof data.showSMA === 'boolean') chartSettings.showSMA = data.showSMA;
      if (typeof data.showEMA === 'boolean') chartSettings.showEMA = data.showEMA;
      if (typeof data.showRSI === 'boolean') chartSettings.showRSI = data.showRSI;
      if (typeof data.candlePeriod === 'number' && data.candlePeriod >= 2) chartSettings.candlePeriod = data.candlePeriod;
    }
  } catch (e) {}
}
function saveChartSettings() {
  try { localStorage.setItem(CHART_SETTINGS_KEY, JSON.stringify(chartSettings)); } catch (e) {}
}

// ---------- Математика индикаторов ----------
function calcSMA(values, period) {
  const res = new Array(values.length).fill(null);
  let sum = 0;
  for (let i = 0; i < values.length; i++) {
    sum += values[i];
    if (i >= period) sum -= values[i - period];
    if (i >= period - 1) res[i] = sum / period;
  }
  return res;
}

function calcEMA(values, period) {
  const res = new Array(values.length).fill(null);
  if (values.length === 0) return res;
  const k = 2 / (period + 1);
  let ema = values[0];
  res[0] = ema;
  for (let i = 1; i < values.length; i++) {
    ema = values[i] * k + ema * (1 - k);
    if (i >= period - 1) res[i] = ema;
  }
  return res;
}

function calcRSI(values, period = 14) {
  const res = new Array(values.length).fill(null);
  if (values.length < period + 1) return res;
  let gains = 0, losses = 0;
  for (let i = 1; i <= period; i++) {
    const diff = values[i] - values[i - 1];
    if (diff >= 0) gains += diff; else losses -= diff;
  }
  let avgGain = gains / period;
  let avgLoss = losses / period;
  res[period] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);
  for (let i = period + 1; i < values.length; i++) {
    const diff = values[i] - values[i - 1];
    const gain = diff > 0 ? diff : 0;
    const loss = diff < 0 ? -diff : 0;
    avgGain = (avgGain * (period - 1) + gain) / period;
    avgLoss = (avgLoss * (period - 1) + loss) / period;
    res[i] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);
  }
  return res;
}

// ---------- Инициализация ----------
export function initChart() {
  loadChartSettings();
  updateToolbarButtons();

  nav = attachChartNav({
    canvas,
    getView: () => ensureView(state.activeId),
    getDataLength: () => activeStock().historyCents.length,
    getDataAt: (i) => {
      const stock = activeStock();
      const idx = Math.max(0, Math.min(stock.historyCents.length - 1, i));
      return stock.historyCents[idx] / 100;
    },
    requestRedraw: () => { drawChart(); updateScrollbar(); },
    onViewChanged: () => {},
  });

  window.addEventListener('resize', resizeCanvas);
  bindScrollbarEvents();
  bindFollowBtn();
  bindToolbarEvents();
  resizeCanvas();
}

function bindToolbarEvents() {
  const btnLine = document.getElementById('btn-chart-line');
  const btnCandles = document.getElementById('btn-chart-candles');
  const btnSMA = document.getElementById('btn-ind-sma');
  const btnEMA = document.getElementById('btn-ind-ema');
  const btnRSI = document.getElementById('btn-ind-rsi');

  if (btnLine) btnLine.addEventListener('click', () => { chartSettings.mode = 'line'; saveChartSettings(); updateToolbarButtons(); drawChart(); });
  if (btnCandles) btnCandles.addEventListener('click', () => { chartSettings.mode = 'candles'; saveChartSettings(); updateToolbarButtons(); drawChart(); });
  if (btnSMA) btnSMA.addEventListener('click', () => { chartSettings.showSMA = !chartSettings.showSMA; saveChartSettings(); updateToolbarButtons(); drawChart(); });
  if (btnEMA) btnEMA.addEventListener('click', () => { chartSettings.showEMA = !chartSettings.showEMA; saveChartSettings(); updateToolbarButtons(); drawChart(); });
  if (btnRSI) btnRSI.addEventListener('click', () => { chartSettings.showRSI = !chartSettings.showRSI; saveChartSettings(); updateToolbarButtons(); drawChart(); });
}

function updateToolbarButtons() {
  const btnLine = document.getElementById('btn-chart-line');
  const btnCandles = document.getElementById('btn-chart-candles');
  const btnSMA = document.getElementById('btn-ind-sma');
  const btnEMA = document.getElementById('btn-ind-ema');
  const btnRSI = document.getElementById('btn-ind-rsi');

  if (btnLine) btnLine.classList.toggle('active', chartSettings.mode === 'line');
  if (btnCandles) btnCandles.classList.toggle('active', chartSettings.mode === 'candles');
  if (btnSMA) btnSMA.classList.toggle('active', chartSettings.showSMA);
  if (btnEMA) btnEMA.classList.toggle('active', chartSettings.showEMA);
  if (btnRSI) btnRSI.classList.toggle('active', chartSettings.showRSI);
}

// ---------- Ползунок ----------
function bindScrollbarEvents() {
  let startLeftTouch = 0;
  let startXTouch = 0;
  let touchActive = false;

  function setViewFromRatio(ratio) {
    const stock = activeStock();
    const view = ensureView(stock.id);
    const dataLen = stock.historyCents.length;
    const visible = chartGeom ? (chartGeom.endIdx - chartGeom.startIdx + 1) : dataLen;
    const maxStart = Math.max(0, dataLen - visible);
    view.startIdx = Math.floor(ratio * maxStart);
    view.endIdx = Math.min(dataLen - 1, view.startIdx + visible - 1);
    view.followRight = (view.endIdx >= dataLen - 1 - 0.01);
    drawChart();
    updateScrollbar();
  }

  if (track) {
    track.addEventListener('mousedown', (e) => {
      if (e.target === thumb) return;
      const rect = track.getBoundingClientRect();
      const rel = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
      setViewFromRatio(rel);
    });
    track.addEventListener('touchstart', (e) => {
      if (e.target === thumb) return;
      const rect = track.getBoundingClientRect();
      const rel = Math.max(0, Math.min(1, (e.touches[0].clientX - rect.left) / rect.width));
      setViewFromRatio(rel);
      e.preventDefault();
    }, { passive: false });
  }

  if (thumb) {
    const startDrag = (clientX) => {
      touchActive = true;
      startXTouch = clientX;
      startLeftTouch = parseFloat(thumb.style.left) || 0;
    };
    const moveDrag = (clientX) => {
      if (!touchActive) return;
      const trackW = track.clientWidth;
      const thumbW = parseFloat(thumb.style.width) || 12;
      const maxLeft = trackW - thumbW;
      const dx = clientX - startXTouch;
      const newLeft = Math.max(0, Math.min(maxLeft, startLeftTouch + dx));
      const ratio = newLeft / Math.max(1, maxLeft);
      setViewFromRatio(ratio);
      thumb.style.left = newLeft + 'px';
      if (followBtn) {
        const stock = activeStock();
        const view = ensureView(stock.id);
        followBtn.classList.toggle('off', !view.followRight);
        followBtn.textContent = view.followRight ? '▶ LIVE' : '▶ Follow';
      }
    };
    const endDrag = () => { touchActive = false; };

    thumb.addEventListener('mousedown', (e) => {
      e.stopPropagation();
      startDrag(e.clientX);
      canvas.style.cursor = 'grabbing';
    });
    window.addEventListener('mousemove', (e) => { if (touchActive) moveDrag(e.clientX); });
    window.addEventListener('mouseup', () => { if (touchActive) { endDrag(); canvas.style.cursor = 'crosshair'; } });

    thumb.addEventListener('touchstart', (e) => {
      e.stopPropagation();
      startDrag(e.touches[0].clientX);
      e.preventDefault();
    }, { passive: false });
    thumb.addEventListener('touchmove', (e) => {
      e.stopPropagation();
      moveDrag(e.touches[0].clientX);
      e.preventDefault();
    }, { passive: false });
    thumb.addEventListener('touchend', endDrag);
    thumb.addEventListener('touchcancel', endDrag);
  }

  window.addEventListener('mousemove', (e) => {
    if (!scrollDrag.active) return;
    // старое поведение для мыши (если вдруг осталось)
  });
}

function bindFollowBtn() {
  if (!followBtn) return;
  followBtn.addEventListener('click', () => {
    const stock = activeStock();
    const view = ensureView(stock.id);
    view.followRight = true;
    view.endIdx = stock.historyCents.length - 1;
    if (chartGeom) {
      const visible = chartGeom.endIdx - chartGeom.startIdx + 1;
      view.startIdx = Math.max(0, view.endIdx - visible + 1);
    }
    drawChart();
    updateScrollbar();
  });
}

export function resizeCanvas() {
  if (state.view !== 'chart') return;
  const rect = canvas.parentElement.getBoundingClientRect();
  if (rect.width === 0 || rect.height === 0) return;
  dpr = window.devicePixelRatio || 1;
  canvas.width = Math.max(1, Math.floor(rect.width * dpr));
  canvas.height = Math.max(1, Math.floor(rect.height * dpr));
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  drawChart();
  updateScrollbar();
}

export function updateScrollbar() {
  if (!track || !thumb) return;
  const stock = activeStock();
  const view = ensureView(stock.id);
  const dataLen = stock.historyCents.length;
  if (dataLen < 2) return;
  let s = view.startIdx, e = view.endIdx;
  if (s == null || e == null) { s = 0; e = dataLen - 1; }
  const visible = Math.max(1, e - s + 1);
  const trackW = track.clientWidth;
  const thumbW = Math.max(12, Math.min(trackW, (visible / dataLen) * trackW));
  const maxLeft = trackW - thumbW;
  const left = (s / Math.max(1, dataLen - visible)) * maxLeft;
  thumb.style.width = thumbW + 'px';
  thumb.style.left = Math.max(0, Math.min(maxLeft, left)) + 'px';
  if (followBtn) {
    followBtn.classList.toggle('off', !view.followRight);
    followBtn.textContent = view.followRight ? '▶ LIVE' : '▶ Follow';
  }
}

// ---------- Основной рендер ----------
export function drawChart() {
  if (state.view !== 'chart') return;
  const rect = canvas.parentElement.getBoundingClientRect();
  const W = rect.width, H = rect.height;
  if (W === 0 || H === 0) return;

  const rsiHeight = chartSettings.showRSI ? Math.max(60, Math.floor((H - 50) * 0.2)) : 0;
  const pad = { top: 28, right: 60, bottom: 34, left: 12 };
  const totalPlotH = H - pad.top - pad.bottom;
  const pricePlotH = totalPlotH - rsiHeight - (rsiHeight ? 8 : 0);
  const plotW = W - pad.left - pad.right;

  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = '#171a23';
  ctx.fillRect(0, 0, W, H);

  const stock = activeStock();
  const fullData = stock.historyCents.map(c => c / 100);
  if (fullData.length === 0) return;
  let dataAll = fullData.slice();
  if (dataAll.length === 1) dataAll = [dataAll[0], dataAll[0]];
  const len = dataAll.length;

  const view = ensureView(stock.id);
  if (view.pxPerPoint == null) {
    const defaultVisible = Math.min(len, 120);
    view.pxPerPoint = plotW / Math.max(1, defaultVisible - 1);
    view.endIdx = len - 1;
    view.startIdx = Math.max(0, len - defaultVisible);
    view.followRight = true;
  }
  if (view.followRight) {
    const visible = Math.max(2, Math.round(plotW / view.pxPerPoint) + 1);
    view.endIdx = len - 1;
    view.startIdx = Math.max(0, view.endIdx - visible + 1);
  }

  let startIdx = Math.max(0, Math.floor(view.startIdx));
  let endIdx = Math.min(len - 1, Math.ceil(view.endIdx));
  if (endIdx <= startIdx) endIdx = Math.min(len - 1, startIdx + 1);

  const data = dataAll.slice(startIdx, endIdx + 1);

  const min = Math.min(...data), max = Math.max(...data);
  const span = Math.max(max - min, 0.5);
  const lo = min - span * 0.1, hi = max + span * 0.1;

  const xOf = (i) => pad.left + i * view.pxPerPoint;
  const yOf = (v) => pad.top + (1 - (v - lo) / (hi - lo)) * pricePlotH;
  const yToPrice = (y) => { const t = (y - pad.top) / pricePlotH; return hi - t * (hi - lo); };

  chartGeom = {
    pad, plotW, plotH: pricePlotH, data, lo, hi, W, H,
    startIdx, endIdx, len, yToPrice,
  };
  if (nav) nav.setGeom(chartGeom);

  // Сетка
  ctx.strokeStyle = '#232838';
  ctx.lineWidth = 1;
  ctx.fillStyle = '#8b93a7';
  ctx.font = '11px ui-monospace, monospace';
  ctx.textBaseline = 'middle';
  const gridLines = 5;
  for (let i = 0; i <= gridLines; i++) {
    const v = lo + ((hi - lo) * i) / gridLines;
    const y = yOf(v);
    ctx.beginPath();
    ctx.moveTo(pad.left, y);
    ctx.lineTo(pad.left + plotW, y);
    ctx.stroke();
    ctx.fillText(v.toFixed(2), pad.left + plotW + 6, y);
  }

  // Цена: линия или свечи
  if (chartSettings.mode === 'candles') {
    drawCandles(data, startIdx, xOf, yOf, view);
  } else {
    drawLine(data, xOf, yOf, plotW, pricePlotH, pad);
  }

  // SMA / EMA
  if (chartSettings.showSMA || chartSettings.showEMA) {
    if (chartSettings.showSMA) {
      const sma = calcSMA(dataAll, 20);
      drawIndicator(sma.slice(startIdx, endIdx + 1), '#f59e0b', xOf, yOf);
    }
    if (chartSettings.showEMA) {
      const ema = calcEMA(dataAll, 20);
      drawIndicator(ema.slice(startIdx, endIdx + 1), '#a78bfa', xOf, yOf);
    }
  }

  // Fair line
  const fairPrice = stock.fairCents / 100;
  if (fairPrice >= lo && fairPrice <= hi) {
    const fairY = yOf(fairPrice);
    ctx.setLineDash([4, 4]); ctx.strokeStyle = '#60a5fa'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(pad.left, fairY); ctx.lineTo(pad.left + plotW, fairY); ctx.stroke();
    ctx.setLineDash([]); ctx.fillStyle = '#60a5fa'; ctx.fillText('fair', pad.left + 4, fairY - 8);
  }

  // Метки сделок пользователя
  drawUserTrades(stock, startIdx, endIdx, xOf, yOf, pad, plotW, pricePlotH);

  // RSI
  if (chartSettings.showRSI) {
    drawRSIPanel(dataAll, startIdx, endIdx, pad, plotW, H, rsiHeight, xOf);
  }

  // Перекрестие
  const cursor = nav ? nav.getCursor() : null;
  if (cursor && cursor.active) {
    const cx = cursor.x, cy = cursor.y;
    const idxInWindow = Math.max(0, Math.min(data.length - 1, cursor.dataIndex - startIdx));
    const pointX = xOf(idxInWindow);
    const pointY = yOf(data[idxInWindow]);

    ctx.setLineDash([4, 4]); ctx.strokeStyle = 'rgba(230, 233, 240, 0.45)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(pad.left, cy); ctx.lineTo(cx, cy); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(cx, pad.top); ctx.lineTo(cx, pad.top + totalPlotH); ctx.stroke();

    ctx.strokeStyle = 'rgba(96, 165, 250, 0.55)'; ctx.setLineDash([3, 3]);
    ctx.strokeRect(
      Math.min(pointX, pad.left),
      Math.min(pointY, cy),
      Math.abs(cx - Math.min(pointX, pad.left)),
      Math.abs(cy - Math.min(pointY, cy))
    );
    ctx.setLineDash([]);

    ctx.beginPath(); ctx.arc(pointX, pointY, 4.5, 0, Math.PI * 2); ctx.fillStyle = '#60a5fa'; ctx.fill();
    ctx.strokeStyle = '#0f1117'; ctx.lineWidth = 1.5; ctx.stroke();

    const priceAtCursor = yToPrice(cy);
    const labelY = cy, labelTextY = priceAtCursor.toFixed(2);
    ctx.font = 'bold 11px ui-monospace, monospace';
    ctx.fillStyle = '#1e2230'; ctx.fillRect(W - pad.right + 2, labelY - 9, pad.right - 6, 18);
    ctx.strokeStyle = '#60a5fa'; ctx.lineWidth = 1; ctx.strokeRect(W - pad.right + 2, labelY - 9, pad.right - 6, 18);
    ctx.fillStyle = '#e6e9f0'; ctx.textBaseline = 'middle'; ctx.fillText(labelTextY, W - pad.right + 7, labelY);

    const infoText = `${stock.id}  $${data[idxInWindow].toFixed(2)}`;
    ctx.font = 'bold 11px ui-monospace, monospace';
    const iw = ctx.measureText(infoText).width + 14;
    let boxX = pointX + 8, boxY = pointY - 28;
    if (boxX + iw > pad.left + plotW) boxX = pointX - iw - 8;
    if (boxY < pad.top) boxY = pointY + 10;
    ctx.fillStyle = 'rgba(30, 34, 48, 0.95)'; ctx.fillRect(boxX, boxY, iw, 20);
    ctx.strokeStyle = '#60a5fa'; ctx.lineWidth = 1; ctx.strokeRect(boxX, boxY, iw, 20);
    ctx.fillStyle = '#e6e9f0'; ctx.textBaseline = 'middle'; ctx.fillText(infoText, boxX + 7, boxY + 10);

    const pct = ((data[idxInWindow] - data[0]) / data[0]) * 100;
    const globalIdx = startIdx + idxInWindow;
    const subText = `#${globalIdx + 1}  ${pct >= 0 ? '+' : ''}${pct.toFixed(2)}%`;
    ctx.font = '10px ui-monospace, monospace';
    const sw = ctx.measureText(subText).width + 14;
    ctx.fillStyle = 'rgba(30, 34, 48, 0.85)'; ctx.fillRect(boxX, boxY + 22, sw, 16);
    ctx.fillStyle = '#8b93a7'; ctx.fillText(subText, boxX + 7, boxY + 30);
  }
}

// ---------- Линия ----------
function drawLine(data, xOf, yOf, plotW, plotH, pad) {
  const isUp = data[data.length - 1] >= data[0];
  const lineColor = isUp ? '#22c55e' : '#ef4444';
  ctx.beginPath(); ctx.lineWidth = 1.5; ctx.strokeStyle = lineColor; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  data.forEach((v, i) => {
    const x = xOf(i), y = yOf(v);
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  });
  ctx.stroke();

  const lastVisibleX = xOf(data.length - 1);
  ctx.lineTo(Math.min(pad.left + plotW, lastVisibleX), pad.top + plotH);
  ctx.lineTo(xOf(0), pad.top + plotH);
  ctx.closePath();
  ctx.fillStyle = isUp ? 'rgba(34,197,94,0.08)' : 'rgba(239,68,68,0.08)';
  ctx.fill();

  const lastX = lastVisibleX, lastY = yOf(data[data.length - 1]);
  if (lastX <= pad.left + plotW) {
    ctx.beginPath(); ctx.arc(lastX, lastY, 3.5, 0, Math.PI * 2); ctx.fillStyle = lineColor; ctx.fill();
  }
}

// ---------- Свечи ----------
function drawCandles(data, globalStartIdx, xOf, yOf, view) {
  const period = Math.max(2, chartSettings.candlePeriod);
  const candlesMap = new Map();

  for (let i = 0; i < data.length; i++) {
    const globalIdx = globalStartIdx + i;
    const cIdx = Math.floor(globalIdx / period);
    const price = data[i];
    if (!candlesMap.has(cIdx)) {
      candlesMap.set(cIdx, { open: price, high: price, low: price, close: price, firstLocal: i, lastLocal: i });
    } else {
      const c = candlesMap.get(cIdx);
      c.high = Math.max(c.high, price);
      c.low = Math.min(c.low, price);
      c.close = price;
      c.lastLocal = i;
    }
  }
  const candles = Array.from(candlesMap.values());
  const candleWidth = Math.max(2, Math.min(20, view.pxPerPoint * period * 0.7));

  for (const c of candles) {
    const xCenter = xOf(c.firstLocal + (c.lastLocal - c.firstLocal) / 2);
    const xLeft = xCenter - candleWidth / 2;
    const yOpen = yOf(c.open);
    const yClose = yOf(c.close);
    const yHigh = yOf(c.high);
    const yLow = yOf(c.low);
    const isUp = c.close >= c.open;
    const color = isUp ? '#22c55e' : '#ef4444';

    ctx.strokeStyle = color;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(xCenter, yHigh);
    ctx.lineTo(xCenter, yLow);
    ctx.stroke();

    const bodyTop = Math.min(yOpen, yClose);
    const bodyBottom = Math.max(yOpen, yClose);
    const bodyH = Math.max(1, bodyBottom - bodyTop);
    ctx.fillStyle = color;
    ctx.fillRect(xLeft, bodyTop, candleWidth, bodyH);
  }
}

// ---------- Индикаторы ----------
function drawIndicator(values, color, xOf, yOf) {
  ctx.beginPath();
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.2;
  ctx.setLineDash([]);
  let started = false;
  for (let i = 0; i < values.length; i++) {
    const v = values[i];
    if (v == null) continue;
    const x = xOf(i);
    const y = yOf(v);
    if (!started) { ctx.moveTo(x, y); started = true; }
    else ctx.lineTo(x, y);
  }
  ctx.stroke();
}

// ---------- Метки сделок (правильная привязка по historyIdx) ----------
function drawUserTrades(stock, startIdx, endIdx, xOf, yOf, pad, plotW, plotH) {
  const trades = state.userTrades.filter(
    t => t.ticker === stock.id && (t.side === 'buy' || t.side === 'sell')
  );
  if (trades.length === 0) return;

  // Берём только последние 30 сделок, чтобы не засорять график
  const recent = trades.slice(-30);

  // Группируем по (historyIdx + side), чтобы несколько покупок в одной точке
  // показывались одной меткой, а не «зубцами»
  const grouped = new Map();
  for (const t of recent) {
    const idx = (typeof t.historyIdx === 'number') ? t.historyIdx : t.tick;
    if (typeof idx !== 'number') continue;
    const key = `${idx}_${t.side}`;
    if (!grouped.has(key)) {
      grouped.set(key, { idx, side: t.side, qty: t.qty || 0, price: t.price });
    } else {
      const g = grouped.get(key);
      g.qty += (t.qty || 0);
    }
  }

  // Рисуем каждую уникальную метку
  for (const g of grouped.values()) {
    const idx = g.idx;
    if (idx < startIdx || idx > endIdx) continue;
    const localIdx = idx - startIdx;
    const x = xOf(localIdx);
    const price = (g.price || 0) / 100;
    const y = yOf(price);
    if (x < pad.left || x > pad.left + plotW) continue;

    const isBuy = g.side === 'buy';

    // Метка: маленький треугольник с отступом от линии/свечи
    const offset = isBuy ? 14 : -14;
    const size = 6;
    ctx.beginPath();
    if (isBuy) {
      // ▲ над ценой покупки
      ctx.moveTo(x, y - offset - size);
      ctx.lineTo(x - size, y - offset + size);
      ctx.lineTo(x + size, y - offset + size);
    } else {
      // ▼ над ценой продажи (или под — но чтобы не перекрывать свечи, тоже над)
      ctx.moveTo(x, y - offset + size);
      ctx.lineTo(x - size, y - offset - size);
      ctx.lineTo(x + size, y - offset - size);
    }
    ctx.closePath();
    ctx.fillStyle = isBuy ? '#22c55e' : '#ef4444';
    ctx.fill();
    ctx.strokeStyle = '#0f1117';
    ctx.lineWidth = 1;
    ctx.stroke();
  }
}

// ---------- RSI ----------
function drawRSIPanel(dataAll, startIdx, endIdx, pad, plotW, H, rsiHeight, xOf) {
  const rsi = calcRSI(dataAll, 14);
  const rsiSlice = rsi.slice(startIdx, endIdx + 1);

  const panelTop = H - pad.bottom - rsiHeight;
  const panelH = rsiHeight;

  ctx.fillStyle = '#13161e';
  ctx.fillRect(pad.left, panelTop, plotW, panelH);
  ctx.strokeStyle = '#232838';
  ctx.lineWidth = 1;
  ctx.strokeRect(pad.left, panelTop, plotW, panelH);

  const levels = [30, 50, 70];
  for (const lvl of levels) {
    const y = panelTop + (1 - lvl / 100) * panelH;
    ctx.setLineDash([3, 3]);
    ctx.strokeStyle = lvl === 50 ? 'rgba(139,147,167,0.4)' : 'rgba(234,179,8,0.4)';
    ctx.beginPath(); ctx.moveTo(pad.left, y); ctx.lineTo(pad.left + plotW, y); ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = '#8b93a7';
    ctx.font = '9px ui-monospace, monospace';
    ctx.fillText(String(lvl), pad.left + plotW + 4, y);
  }

  ctx.fillStyle = '#a78bfa';
  ctx.font = '10px ui-monospace, monospace';
  ctx.fillText('RSI(14)', pad.left + 4, panelTop + 10);

  const yOfRSI = (v) => panelTop + (1 - v / 100) * panelH;
  ctx.beginPath();
  ctx.strokeStyle = '#a78bfa';
  ctx.lineWidth = 1.2;
  let started = false;
  for (let i = 0; i < rsiSlice.length; i++) {
    const v = rsiSlice[i];
    if (v == null) continue;
    const x = xOf(i);
    const y = yOfRSI(v);
    if (!started) { ctx.moveTo(x, y); started = true; }
    else ctx.lineTo(x, y);
  }
  ctx.stroke();
}