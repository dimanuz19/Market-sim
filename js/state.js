import { PROFILE_KEY } from './config.js';

export const defaultProfile = {
  name: 'Трейдер',
  email: '',
  avatar: '🦊',
  currency: '$',
};

export function loadProfile() {
  try {
    const raw = localStorage.getItem(PROFILE_KEY);
    if (!raw) return { ...defaultProfile };
    const p = JSON.parse(raw);
    return { ...defaultProfile, ...p };
  } catch (e) {
    return { ...defaultProfile };
  }
}

export function saveProfile(profile) {
  try {
    localStorage.setItem(PROFILE_KEY, JSON.stringify(profile));
  } catch (e) {}
}

export const state = {
  tick: 0,
  activeId: 'AAPL',
  view: 'home', // 'home' | 'chart' | 'profile'
  stocks: [],
  cashCents: 1000000,
  initialCashCents: 1000000,
  positions: {},
  avgBuyCents: {},
  userTrades: [],
  paused: false,
  yahooStatus: 'init',
  yahooError: null,
  lastYahooTime: 0,
  historyLoaded: false,
  profile: loadProfile(),
  currencySymbol: '$',
  restoredFromSave: false,
  rates: { USD: 1, EUR: 0.92, RUB: 92.0 },
  baseCurrency: 'USD',
};

state.currencySymbol = state.profile.currency || '$';

export function activeStock() {
  return state.stocks.find(s => s.id === state.activeId);
}

// Виды (zoom/pan) на каждый тикер
export const views = {};
export function ensureView(id) {
  if (!views[id]) {
    views[id] = { pxPerPoint: null, startIdx: 0, endIdx: null, followRight: true };
  }
  return views[id];
}
export function resetView(id) {
  views[id] = { pxPerPoint: null, startIdx: 0, endIdx: null, followRight: true };
}

// Вид (zoom/pan) для канваса в режиме «Угадай направление»
export const predictViews = {};
export function ensurePredictView(id) {
  if (!predictViews[id]) {
    predictViews[id] = { pxPerPoint: null, startIdx: 0, endIdx: null, followRight: true };
  }
  return predictViews[id];
}
export function resetPredictView(id) {
  predictViews[id] = { pxPerPoint: null, startIdx: 0, endIdx: null, followRight: true };
}