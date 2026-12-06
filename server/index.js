// Game Zone purchase server (Google Play Billing verification).
// Run on any Node host. Needs: AUTH_SECRET (random 32+ chars), PACKAGE_NAME, GOOGLE_APPLICATION_CREDENTIALS (service-account.json),
// and the service account must be invited in Play Console > Users & permissions (view financial data + manage orders).
// NOTE: written but not yet run against a real Play account — test with a licensed tester first.
const express = require('express');
const crypto = require('crypto');
const Database = require('better-sqlite3');
const { google } = require('googleapis');

const PACKAGE_NAME = process.env.PACKAGE_NAME || 'com.gamezone.app';
const COINS = { coins_100: 100, coins_200: 200, coins_300: 300, coins_400: 400, coins_500: 500, coins_1000: 1000, coins_2000: 2000 };

const db = new Database('gamezone.db');
db.exec(`
CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, coins INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS purchases (
  purchase_token TEXT PRIMARY KEY,          -- unique: one token can never pay twice
  order_id TEXT UNIQUE,                     -- unique: one order can never pay twice
  user_id TEXT NOT NULL, product_id TEXT NOT NULL, coins INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'credited',  -- credited | refunded
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
);`);

const auth = new google.auth.GoogleAuth({ scopes: ['https://www.googleapis.com/auth/androidpublisher'] });
const publisher = google.androidpublisher({ version: 'v3', auth });

// ---- Accounts + signed login tokens (the user id always comes from a verified token, never from the request body) ----
const SECRET = process.env.AUTH_SECRET;
if (!SECRET || SECRET.length < 32) { console.error('Set AUTH_SECRET to a random string of 32+ characters.'); process.exit(1); }
db.exec(`CREATE TABLE IF NOT EXISTS accounts (email TEXT PRIMARY KEY, name TEXT NOT NULL, salt TEXT NOT NULL, hash TEXT NOT NULL, created_at TEXT DEFAULT CURRENT_TIMESTAMP);`);
const b64 = (b) => Buffer.from(b).toString('base64url');
const sign = (data) => crypto.createHmac('sha256', SECRET).update(data).digest('base64url');
const makeToken = (email) => { const p = b64(JSON.stringify({ sub: email, exp: Date.now() + 30 * 864e5 })); return p + '.' + sign(p); };
function userOf(req) {
  const m = /^Bearer (.+)$/.exec(req.header('authorization') || ''); if (!m) return null;
  const [p, sig] = m[1].split('.'); if (!p || !sig) return null;
  const good = Buffer.from(sign(p)), got = Buffer.from(sig);
  if (good.length !== got.length || !crypto.timingSafeEqual(good, got)) return null;
  try { const d = JSON.parse(Buffer.from(p, 'base64url').toString()); return d.exp > Date.now() ? d.sub : null; } catch { return null; }
}
const hashPw = (pw, salt) => crypto.scryptSync(pw, salt, 64).toString('hex');
const tries = new Map(); // simple brute-force limit: 10 failed logins / 15 min per ip+email
const tooMany = (k) => { const t = (tries.get(k) || []).filter((x) => Date.now() - x < 9e5); tries.set(k, t); return t.length >= 10; };
const emailOk = (e) => typeof e === 'string' && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e) && e.length < 200;

const app = express();
app.use(express.json({ limit: '20kb' }));

app.post('/api/signup', (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase(), name = String(req.body?.name || '').trim(), pw = String(req.body?.password || '');
  if (!emailOk(email) || name.length < 3 || name.length > 40 || pw.length < 8 || pw.length > 200) return res.status(400).json({ error: 'invalid input' });
  if (db.prepare('SELECT 1 FROM accounts WHERE email=?').get(email)) return res.status(409).json({ error: 'exists' });
  const salt = crypto.randomBytes(16).toString('hex');
  db.prepare('INSERT INTO accounts (email,name,salt,hash) VALUES (?,?,?,?)').run(email, name, salt, hashPw(pw, salt));
  res.json({ token: makeToken(email), name });
});

app.post('/api/login', (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase(), pw = String(req.body?.password || '');
  const key = req.ip + '|' + email;
  if (tooMany(key)) return res.status(429).json({ error: 'too many attempts' });
  const a = emailOk(email) && pw.length <= 200 ? db.prepare('SELECT * FROM accounts WHERE email=?').get(email) : null;
  const ok = a && crypto.timingSafeEqual(Buffer.from(hashPw(pw, a.salt), 'hex'), Buffer.from(a.hash, 'hex'));
  if (!ok) { tries.get(key).push(Date.now()); return res.status(401).json({ error: 'wrong email or password' }); }
  res.json({ token: makeToken(email), name: a.name });
});

app.get('/api/balance', (req, res) => {
  if (!userOf(req)) return res.status(401).json({ error: 'login required' });
  const u = db.prepare('SELECT coins FROM users WHERE id=?').get(userOf(req));
  res.json({ coins: u ? u.coins : 0 });
});

// 1) Client sends purchaseToken after a successful Play Billing purchase.
app.post('/api/purchase/verify', async (req, res) => {
  const userId = userOf(req), { productId, purchaseToken } = req.body || {};
  if (!userId) return res.status(401).json({ error: 'login required' });
  if (!COINS[productId] || !purchaseToken) return res.status(400).json({ error: 'bad request' });

  // Duplicate check first (cheap) — same token => return current balance, no new coins.
  if (db.prepare('SELECT 1 FROM purchases WHERE purchase_token=?').get(purchaseToken))
    return res.json({ duplicate: true, coins: db.prepare('SELECT coins FROM users WHERE id=?').get(userId)?.coins || 0 });

  try {
    // 2) Ask Google if the purchase is real.
    const { data } = await publisher.purchases.products.get({ packageName: PACKAGE_NAME, productId, token: purchaseToken });
    if (data.purchaseState !== 0) return res.status(402).json({ error: 'not purchased (pending/cancelled)' });
    if (data.consumptionState === 1) return res.status(409).json({ error: 'already consumed' });

    // 3) Credit coins atomically; UNIQUE constraints stop races/duplicates.
    const tx = db.transaction(() => {
      db.prepare('INSERT INTO purchases (purchase_token, order_id, user_id, product_id, coins) VALUES (?,?,?,?,?)')
        .run(purchaseToken, data.orderId, userId, productId, COINS[productId]);
      db.prepare('INSERT INTO users (id, coins) VALUES (?,?) ON CONFLICT(id) DO UPDATE SET coins = coins + excluded.coins')
        .run(userId, COINS[productId]);
    });
    tx();

    // 4) Consume so the same product can be bought again (consumable coins).
    await publisher.purchases.products.consume({ packageName: PACKAGE_NAME, productId, token: purchaseToken });
    res.json({ ok: true, coins: db.prepare('SELECT coins FROM users WHERE id=?').get(userId).coins });
  } catch (e) {
    if (String(e.message).includes('UNIQUE')) return res.json({ duplicate: true });
    console.error(e.message); res.status(500).json({ error: 'verification failed' });
  }
});

// 5) Refunds: Play sends Real-time Developer Notifications (Pub/Sub push subscription -> this URL).
app.post('/api/play/rtdn', (req, res) => {
  try {
    const msg = JSON.parse(Buffer.from(req.body.message.data, 'base64').toString());
    const v = msg.voidedPurchaseNotification;            // refund / chargeback
    if (v && v.purchaseToken) {
      const p = db.prepare('SELECT * FROM purchases WHERE purchase_token=? AND status=?').get(v.purchaseToken, 'credited');
      if (p) db.transaction(() => {
        db.prepare("UPDATE purchases SET status='refunded' WHERE purchase_token=?").run(p.purchase_token);
        db.prepare('UPDATE users SET coins = MAX(0, coins - ?) WHERE id=?').run(p.coins, p.user_id);
      })();
    }
  } catch (e) { console.error(e.message); }
  res.sendStatus(204);                                    // always ack so Pub/Sub does not retry forever
});

app.listen(process.env.PORT || 8080, () => console.log('Game Zone server up'));
