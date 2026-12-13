const crypto = require('crypto');

const PASSWORD = process.env.EWS_PASSWORD || 'weneverknow';
const SECRET = process.env.EWS_SECRET || 'ews-putr-cianjur-v2-hmac-secret-2026';
const COOKIE_NAME = 'ews_putr_session';

function signToken(payload) {
  const data = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto.createHmac('sha256', SECRET).update(data).digest('base64url');
  return `${data}.${sig}`;
}

function verifyToken(token) {
  if (!token || !token.includes('.')) return false;
  const [data, sig] = token.split('.');
  const expected = crypto.createHmac('sha256', SECRET).update(data).digest('base64url');
  if (sig !== expected) return false;
  try {
    const payload = JSON.parse(Buffer.from(data, 'base64url').toString('utf8'));
    return payload.exp && payload.exp > Date.now();
  } catch {
    return false;
  }
}

function parseCookies(req) {
  const header = req.headers.cookie || '';
  return Object.fromEntries(
    header.split(';').map(c => {
      const idx = c.indexOf('=');
      if (idx === -1) return [];
      return [c.slice(0, idx).trim(), decodeURIComponent(c.slice(idx + 1).trim())];
    }).filter(x => x.length === 2)
  );
}

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'GET') {
    const cookies = parseCookies(req);
    const valid = verifyToken(cookies[COOKIE_NAME]);
    return res.status(200).json({ authenticated: valid });
  }

  if (req.method === 'POST') {
    const { action, password } = req.body || {};
    if (action === 'logout') {
      res.setHeader('Set-Cookie', `${COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0; Secure`);
      return res.status(200).json({ ok: true });
    }
    if (password === PASSWORD) {
      const token = signToken({ role: 'kadis_putr', exp: Date.now() + 12 * 60 * 60 * 1000 });
      res.setHeader('Set-Cookie', `${COOKIE_NAME}=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=43200; Secure`);
      return res.status(200).json({ ok: true });
    }
    return res.status(401).json({ ok: false, error: 'Kode akses tidak valid.' });
  }

  return res.status(405).json({ error: 'Method not allowed' });
};
