// proxy.js — локальный прокси к Yahoo Finance (без npm-зависимостей)
// Запуск: node proxy.js
// Маршруты:
//   /quote?symbols=AAPL,MSFT
//   /history?symbols=AAPL,MSFT&range=1d&interval=5m

const http = require('http');
const https = require('https');

const PORT = 8787;

const server = http.createServer((req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  const url = new URL(req.url, `http://localhost:${PORT}`);

  if (url.pathname === '/quote') {
    const symbols = parseSymbols(url.searchParams.get('symbols'));
    if (!symbols.length) return badRequest(res, 'no symbols');
    fetchQuotes(symbols)
      .then(data => ok(res, data))
      .catch(err => badGateway(res, err));
    return;
  }

  if (url.pathname === '/history') {
    const symbols = parseSymbols(url.searchParams.get('symbols'));
    const range = url.searchParams.get('range') || '1d';
    const interval = url.searchParams.get('interval') || '5m';
    if (!symbols.length) return badRequest(res, 'no symbols');
    fetchHistories(symbols, range, interval)
      .then(data => ok(res, data))
      .catch(err => badGateway(res, err));
    return;
  }

  res.writeHead(404, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({ error: 'not found' }));
});

function parseSymbols(raw) {
  return (raw || '').split(',').map(s => s.trim().toUpperCase()).filter(Boolean);
}
function ok(res, data) {
  res.writeHead(200, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(data));
}
function badRequest(res, msg) {
  res.writeHead(400, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({ error: msg }));
}
function badGateway(res, err) {
  res.writeHead(502, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({ error: String(err) }));
}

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

server.listen(PORT, () => {
  console.log(`Proxy running: http://localhost:${PORT}/quote?symbols=AAPL,MSFT`);
  console.log(`History:       http://localhost:${PORT}/history?symbols=AAPL&range=1d&interval=5m`);
});