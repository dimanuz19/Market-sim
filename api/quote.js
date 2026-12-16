// api/quote.js — Vercel/Netlify serverless-функция
// GET /api/quote?symbols=AAPL,MSFT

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

async function fetchQuotes(symbols) {
  const results = {};
  await Promise.all(symbols.map(async (sym) => {
    const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(sym)}?interval=1m&range=1d`;
    try {
      const json = await httpsGetJson(url);
      const meta = json?.chart?.result?.[0]?.meta;
      const price = meta?.regularMarketPrice;
      const prevClose = meta?.chartPreviousClose ?? meta?.previousClose;
      if (typeof price === 'number') {
        results[sym] = {
          symbol: sym,
          price,
          prevClose: typeof prevClose === 'number' ? prevClose : null,
          currency: meta?.currency || 'USD',
          exchange: meta?.exchangeName || null,
          time: meta?.regularMarketTime || null,
        };
      } else {
        results[sym] = { symbol: sym, error: 'no price' };
      }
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
  if (!symbols.length) {
    res.status(400).json({ error: 'no symbols' });
    return;
  }

  try {
    const data = await fetchQuotes(symbols);
    res.status(200).json(data);
  } catch (e) {
    res.status(502).json({ error: String(e) });
  }
};