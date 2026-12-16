const isLocal =
  location.hostname === 'localhost' ||
  location.hostname === '127.0.0.1' ||
  location.protocol === 'file:';

export const PROXY_BASE = isLocal ? 'http://localhost:8787' : '';
export const PROXY_QUOTE = isLocal ? `${PROXY_BASE}/quote` : '/api/quote';
export const PROXY_HISTORY = isLocal ? `${PROXY_BASE}/history` : '/api/history';
export const PROXY_RATES = isLocal ? `${PROXY_BASE}/rates` : '/api/rates';

export const TICK_MS = 1000;
export const POLL_MS = 5000;
export const CACHE_KEY = 'marketSimHistory_v3';
export const PROFILE_KEY = 'marketSimProfile_v1';