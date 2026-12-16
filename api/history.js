// api/history.js — Vercel/Netlify serverless-функция
// GET /api/history?symbols=AAPL,MSFT&range=1d&interval=5m

const https = require('https');

const YHEADERS = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124.0 Safari/537.36',
  'Accept': 'application/json',
};

function httpsGetJson(url) {
  return new Promise((resolve, reject) => {
    https.get(url, { headers: YHEADERS }, (r) => {
      let body = '';
      r.on('data', c => body += c);
      r.on('end', () => {
        try { resolve(JSON.parse(body)); }
        catch (e) { reject(new Error('parse: ' + e.message + ' status=' + r.statusCode)); }
      });
    }).on('error', reject);
  });
}

async function fetchHistories(symbols, range, interval) {
  const results = {};
  await Promise.all(symbols.map(async (sym) => {
    const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(sym)}?interval=${encodeURIComponent(interval)}&range=${encodeURIComponent(range)}`;
    try {
      const json = await httpsGetJson(url);
      const result = json?.chart?.result?.[0];
      const timestamps = result?.timestamp || [];
      const closes = result?.indicators?.quote?.[0]?.close || [];
      const meta = result?.meta || {};
      const points = [];
      for (let i = 0; i < timestamps.length; i++) {
        const c = closes[i];
        if (typeof c === 'number' && c > 0) {
          points.push({ t: timestamps[i], c });
        }
      }
      results[sym] = {
        symbol: sym,
        points,
        prevClose: meta.chartPreviousClose ?? meta.previousClose ?? null,
        currency: meta.currency || 'USD',
      };
    } catch (e) {
      results[sym] = { symbol: sym, error: String(e) };
    }
  }));
  return results;
}

module.exports = async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }

  const symbolsParam = (req.query && req.query.symbols) || '';
  const symbols = symbolsParam.split(',').map(s => s.trim().toUpperCase()).filter(Boolean);
  const range = (req.query && req.query.range) || '1d';
  const interval = (req.query && req.query.interval) || '5m';

  if (!symbols.length) {
    res.status(400).json({ error: 'no symbols' });
    return;
  }

  try {
    const data = await fetchHistories(symbols, range, interval);
    res.status(200).json(data);
  } catch (e) {
    res.status(502).json({ error: String(e) });
  }
};