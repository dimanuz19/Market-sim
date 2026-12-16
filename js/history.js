import { state } from './state.js';
import { fmtMoney } from './trading.js';

let historyFilter = { search: '', type: 'all' };
let bound = false;

export function renderHistory() {
  const tbody = document.getElementById('history-tbody');
  const emptyEl = document.getElementById('history-empty');
  if (!tbody) return;

  const trades = state.userTrades || [];
  const filtered = trades.filter(t => {
    if (historyFilter.type !== 'all' && t.side !== historyFilter.type) return false;
    if (historyFilter.search) {
      const q = historyFilter.search.toLowerCase();
      if (!(t.ticker || '').toLowerCase().includes(q)) return false;
    }
    return true;
  });

  if (filtered.length === 0) {
    tbody.innerHTML = '';
    if (emptyEl) emptyEl.style.display = '';
    return;
  }
  if (emptyEl) emptyEl.style.display = 'none';

  // Показываем последние сделки сверху
  const rows = filtered.slice().reverse().map(t => {
    const side = t.side || 'buy';
    const typeLabel = side === 'buy' ? 'BUY' : side === 'sell' ? 'SELL' : side === 'bet' ? 'BET' : side.toUpperCase();
    const typeCls = side === 'buy' ? 'history-type-buy' : side === 'sell' ? 'history-type-sell' : 'history-type-bet';
    const price = (t.price || 0) / 100;
    const sum = ((t.qty || 0) * (t.price || 0)) / 100;
    let pnlHtml = '—';
    if (side === 'sell' && typeof t.pnlCents === 'number') {
      const pnl = t.pnlCents / 100;
      const cls = pnl >= 0 ? 'up' : 'down';
      pnlHtml = `<span class="history-pnl ${cls}">${pnl >= 0 ? '+' : ''}${fmtMoney(pnl)}</span>`;
    } else if (side === 'bet') {
      const pnl = t.payout != null ? (t.payout - (t.price || 0)) / 100 : null;
      if (pnl != null) {
        const cls = pnl >= 0 ? 'up' : 'down';
        pnlHtml = `<span class="history-pnl ${cls}">${pnl >= 0 ? '+' : ''}${fmtMoney(pnl)}</span>`;
      }
    }
    return `<tr>
      <td>#${t.tick ?? '—'}</td>
      <td class="${typeCls}">${typeLabel}</td>
      <td class="home-ticker">${t.ticker || '—'}</td>
      <td class="num">${t.qty ?? '—'}</td>
      <td class="num">${fmtMoney(price)}</td>
      <td class="num">${fmtMoney(sum)}</td>
      <td class="num">${pnlHtml}</td>
    </tr>`;
  }).join('');

  tbody.innerHTML = rows;
}

export function bindHistoryEvents() {
  if (bound) return;
  bound = true;

  const searchEl = document.getElementById('history-search');
  const typeEl = document.getElementById('history-type');
  const exportBtn = document.getElementById('btn-export-history');

  if (searchEl) {
    searchEl.addEventListener('input', () => {
      historyFilter.search = searchEl.value || '';
      renderHistory();
    });
  }
  if (typeEl) {
    typeEl.addEventListener('change', () => {
      historyFilter.type = typeEl.value || 'all';
      renderHistory();
    });
  }
  if (exportBtn) {
    exportBtn.addEventListener('click', exportHistoryCSV);
  }
}

export function exportHistoryCSV() {
  const trades = state.userTrades || [];
  const header = ['tick', 'type', 'ticker', 'qty', 'price_usd', 'sum_usd', 'pnl_usd'];
  const lines = [header.join(',')];

  for (const t of trades) {
    const side = (t.side || '').toUpperCase();
    const price = ((t.price || 0) / 100).toFixed(2);
    const sum = (((t.qty || 0) * (t.price || 0)) / 100).toFixed(2);
    let pnl = '';
    if (t.side === 'sell' && typeof t.pnlCents === 'number') pnl = (t.pnlCents / 100).toFixed(2);
    else if (t.side === 'bet' && t.payout != null) pnl = ((t.payout - (t.price || 0)) / 100).toFixed(2);
    lines.push([t.tick ?? '', side, t.ticker ?? '', t.qty ?? '', price, sum, pnl].join(','));
  }

  const csv = '\uFEFF' + lines.join('\n'); // BOM для Excel
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `history_${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}