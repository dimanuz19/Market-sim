import { state, views, predictViews } from './state.js';
import { PROFILE_KEY } from './config.js';

const SAVE_KEY = 'marketSimSave_v1';
const SAVE_VERSION = 1;

/** Собрать все данные для сохранения */
export function buildSavePayload(extra = {}) {
  const stocks = {};
  for (const s of state.stocks) {
    stocks[s.id] = {
      priceCents: s.priceCents,
      initialCents: s.initialCents,
      historyCents: s.historyCents.slice(-300),
      prevClose: s.prevClose,
    };
  }
  return {
    version: SAVE_VERSION,
    savedAt: Date.now(),
    view: state.view,
    activeId: state.activeId,
    tick: state.tick,
    cashCents: state.cashCents,
    initialCashCents: state.initialCashCents,
    positions: state.positions,
    avgBuyCents: state.avgBuyCents,
    userTrades: state.userTrades.slice(-300),
    profile: state.profile,
    views,
    predictViews,
    predict: extra.predict || null,
    stocks,
  };
}

/** Сохранить в localStorage */
export function saveGame(extra = {}) {
  try {
    const payload = buildSavePayload(extra);
    localStorage.setItem(SAVE_KEY, JSON.stringify(payload));
    return true;
  } catch (e) {
    return false;
  }
}

/** Прочитать из localStorage */
export function loadGame() {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return null;
    const data = JSON.parse(raw);
    if (!data || data.version !== SAVE_VERSION) return null;
    return data;
  } catch (e) {
    return null;
  }
}

/** Стереть всё */
export function clearAll() {
  try {
    localStorage.removeItem(SAVE_KEY);
    localStorage.removeItem('marketSimHistory_v3');
    localStorage.removeItem(PROFILE_KEY);
    localStorage.removeItem('marketSim');
  } catch (e) {}
}

export { SAVE_KEY };