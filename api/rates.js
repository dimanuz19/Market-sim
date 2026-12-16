const https = require('https');

function httpsGetJson(url) {
  return new Promise((resolve, reject) => {
    https.get(url, { headers: { 'User-Agent': 'Mozilla/5.0' } }, (r) => {
      let body = '';
      r.on('data', c => body += c);
      r.on('end', () => {
        try { resolve(JSON.parse(body)); } catch (e) { reject(e); }
      });
    }).on('error', reject);
  });
}

module.exports = async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  try {
    const data = await httpsGetJson('https://open.er-api.com/v6/latest/USD');
    const r = data.rates || {};
    res.status(200).json({
      base: 'USD',
      rates: {
        USD: 1,
        EUR: r.EUR || 0.92,
        RUB: r.RUB || 92.0,
      },
    });
  } catch (e) {
    res.status(502).json({ error: String(e) });
  }
};