import { state } from './state.js';
import { fmtMoney } from './trading.js';

export function renderHome() {
  const tbody = document.getElementById('home-tbody');
  if (!tbody) return;

  let totalPosValue = 0;
  for (const s of state.stocks) totalPosValue += (state.positions[s.id] || 0) * s.priceCents;
  const equity = state.cashCents + totalPosValue;
  const pnl = equity - state.initialCashCents;

  const summary = document.getElementById('home-summary');
  if (summary) {
    summary.innerHTML = `
      <span>Капитал: <b>${fmtMoney(equity / 100)}</b></span>
      <span>Cash: <b>${fmtMoney(state.cashCents / 100)}</b></span>
      <span>P&L: <b style="color:${pnl >= 0 ? 'var(--green)' : 'var(--red)'}">${pnl >= 0 ? '+' : ''}${fmtMoney(pnl / 100)}</b></span>
      <span>Позиций: <b>${state.stocks.reduce((s, x) => s + (state.positions[x.id] || 0), 0)} шт</b></span>
    `;
  }

  const rows = state.stocks.map(s => {
    const price = s.priceCents / 100;
    const initial = s.initialCents / 100;
    const chg = initial ? (price - initial) / initial : 0;
    const cls = chg >= 0 ? 'up' : 'down';
    const pos = state.positions[s.id] || 0;
    const val = (pos * s.priceCents) / 100;
    return `<tr data-id="${s.id}">
      <td class="home-ticker">${s.id}</td>
      <td class="home-name">${s.name}</td>
      <td class="num home-price ${cls}">${fmtMoney(price)}</td>
      <td class="num home-chg ${cls}">${chg >= 0 ? '+' : ''}${(chg * 100).toFixed(2)}%</td>
      <td class="num ${pos > 0 ? 'home-pos' : ''}">${pos > 0 ? pos : '—'}</td>
      <td class="num">${pos > 0 ? fmtMoney(val) : '—'}</td>
      <td class="num"><button class="btn btn-small">Открыть</button></td>
    </tr>`;
  }).join('');
  tbody.innerHTML = rows;
}