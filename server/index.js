// Game Zone purchase server (Google Play Billing verification).
// Run on any Node host. Needs: PACKAGE_NAME, GOOGLE_APPLICATION_CREDENTIALS (service-account.json),
// and the service account must be invited in Play Console > Users & permissions (view financial data + manage orders).
// NOTE: written but not yet run against a real Play account — test with a licensed tester first.
const express = require('express');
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

// TODO: replace with real login (e.g. verify your own session/JWT) — never trust userId from the body in production.
const userOf = (req) => req.header('x-user-id');

const app = express();
app.use(express.json());

app.get('/api/balance', (req, res) => {
  const u = db.prepare('SELECT coins FROM users WHERE id=?').get(userOf(req));
  res.json({ coins: u ? u.coins : 0 });
});

// 1) Client sends purchaseToken after a successful Play Billing purchase.
app.post('/api/purchase/verify', async (req, res) => {
  const userId = userOf(req), { productId, purchaseToken } = req.body || {};
  if (!userId || !COINS[productId] || !purchaseToken) return res.status(400).json({ error: 'bad request' });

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
