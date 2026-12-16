import { state, saveProfile } from './state.js';
import { fmtMoney, userSellAll } from './trading.js';
import { renderHistory, bindHistoryEvents } from './history.js';

let profileDirty = false;

export function renderProfile() {
  const p = state.profile;
  const avatarEl = document.getElementById('profile-avatar');
  const nameEl = document.getElementById('profile-name');
  const emailEl = document.getElementById('profile-email');
  const curEl = document.getElementById('profile-currency');

  if (avatarEl) avatarEl.textContent = p.avatar || '🦊';

  // Показываем выбранный аватар на кнопке «Профиль» в шапке
  const btnProfile = document.getElementById('btn-profile');
  if (btnProfile) {
    btnProfile.textContent = `${p.avatar || '🦊'} Профиль`;
  }

  // Поля ввода не перезаписываем, пока пользователь редактирует
  if (!profileDirty) {
    if (nameEl) nameEl.value = p.name || '';
    if (emailEl) emailEl.value = p.email || '';
    if (curEl) curEl.value = p.currency || '$';
  }

  document.querySelectorAll('.avatar-opt').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.avatar === p.avatar);
  });

  // Сводка
  let totalPosValue = 0;
  for (const s of state.stocks) totalPosValue += (state.positions[s.id] || 0) * s.priceCents;
  const equity = state.cashCents + totalPosValue;
  const pnl = equity - state.initialCashCents;

  const summary = document.getElementById('profile-summary');
  if (summary) {
    summary.innerHTML = `
      <span>Капитал: <b>${fmtMoney(equity / 100)}</b></span>
      <span>Cash: <b>${fmtMoney(state.cashCents / 100)}</b></span>
      <span>Портфель: <b>${fmtMoney(totalPosValue / 100)}</b></span>
      <span>P&L: <b style="color:${pnl >= 0 ? 'var(--green)' : 'var(--red)'}">${pnl >= 0 ? '+' : ''}${fmtMoney(pnl / 100)}</b></span>
      <span>Сделок: <b>${state.userTrades.length}</b></span>
    `;
  }

  // Таблица моих акций
  const holdEl = document.getElementById('profile-holdings');
  if (holdEl) {
    const holdings = state.stocks.filter(s => (state.positions[s.id] || 0) > 0);
    if (holdings.length === 0) {
      holdEl.innerHTML = `<tr><td colspan="8" style="color:var(--muted); text-align:center; padding:16px;">Пока нет купленных акций</td></tr>`;
    } else {
      holdEl.innerHTML = holdings.map(s => {
        const pos = state.positions[s.id] || 0;
        const avgCents = state.avgBuyCents[s.id] || 0;
        const curCents = s.priceCents;
        const cost = (pos * avgCents) / 100;
        const curVal = (pos * curCents) / 100;
        const pnlVal = curVal - cost;
        const pnlPct = avgCents ? ((curCents - avgCents) / avgCents) * 100 : 0;
        const cls = pnlVal >= 0 ? 'up' : 'down';
        return `<tr data-id="${s.id}">
          <td class="home-ticker">${s.id}</td>
          <td class="home-name">${s.name}</td>
          <td class="num">${pos}</td>
          <td class="num">${fmtMoney(avgCents / 100)}</td>
          <td class="num">${fmtMoney(curCents / 100)}</td>
          <td class="num">${fmtMoney(curVal)}</td>
          <td class="num ${cls}" style="color:${pnlVal >= 0 ? 'var(--green)' : 'var(--red)'}">${pnlVal >= 0 ? '+' : ''}${fmtMoney(pnlVal)} (${pnlPct >= 0 ? '+' : ''}${pnlPct.toFixed(2)}%)</td>
          <td class="num"><button class="btn btn-small">Открыть</button></td>
        </tr>`;
      }).join('');
    }
  }

    // Кнопка «Продать всё» активна только когда есть позиции
  const btnSellAll = document.getElementById('btn-sell-all');
  if (btnSellAll) {
    const totalQty = state.stocks.reduce((s, x) => s + (state.positions[x.id] || 0), 0);
    btnSellAll.disabled = totalQty <= 0;
    btnSellAll.title = totalQty > 0 ? `Продать все акции (${totalQty} шт.)` : 'Нет акций для продажи';
  }

  // История сделок
  renderHistory();
}

export function bindProfileEvents() {
  const avatarPicker = document.getElementById('profile-avatar-picker');
  if (avatarPicker) {
    avatarPicker.addEventListener('click', (e) => {
      const btn = e.target.closest('.avatar-opt');
      if (!btn) return;
      state.profile.avatar = btn.dataset.avatar;
      renderProfile();
    });
  }

  const nameEl = document.getElementById('profile-name');
  const emailEl = document.getElementById('profile-email');
  const curEl = document.getElementById('profile-currency');

  if (nameEl) {
    nameEl.addEventListener('input', () => {
      profileDirty = true;
      state.profile.name = nameEl.value;
    });
  }
  if (emailEl) {
    emailEl.addEventListener('input', () => {
      profileDirty = true;
      state.profile.email = emailEl.value;
    });
  }
  if (curEl) {
    curEl.addEventListener('change', () => {
      profileDirty = true;
      state.profile.currency = curEl.value;
      state.currencySymbol = curEl.value || '$';
      window.dispatchEvent(new CustomEvent('currency:changed'));
    });
  }

  const btnSave = document.getElementById('btn-save-profile');
  if (btnSave) {
    btnSave.addEventListener('click', () => {
      state.profile.name = (nameEl.value || '').trim() || 'Трейдер';
      state.profile.email = (emailEl.value || '').trim();
      state.profile.currency = curEl.value || '$';
      state.currencySymbol = state.profile.currency;
      saveProfile(state.profile);
      profileDirty = false;

      const saved = document.getElementById('profile-saved');
      if (saved) {
        saved.textContent = '✅ Профиль сохранён';
        setTimeout(() => { saved.textContent = ''; }, 2000);
      }
      renderProfile();
      window.dispatchEvent(new CustomEvent('currency:changed'));
    });
  }

  bindHistoryEvents();

    const btnSellAll = document.getElementById('btn-sell-all');
  if (btnSellAll) {
    btnSellAll.addEventListener('click', () => {
      const totalQty = state.stocks.reduce((s, x) => s + (state.positions[x.id] || 0), 0);
      if (totalQty <= 0) return;
      if (!confirm(`Продать все акции (${totalQty} шт.) по текущей рыночной цене?`)) return;
      const res = userSellAll();
      if (res.totalQty > 0) {
        // уведомление в новости
        // (addNews уже вызвано внутри userSellAll для каждого тикера)
        window.dispatchEvent(new CustomEvent('trade:updated'));
      }
    });
  }
}