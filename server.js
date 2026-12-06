const express = require('express');
const sqlite3 = require('sqlite3').verbose();
const { v4: uuidv4 } = require('uuid');
const cors = require('cors');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// ── Database setup ──────────────────────────────────────────────────────────
const db = new sqlite3.Database('./hotspot.db', (err) => {
  if (err) { console.error('DB error:', err); process.exit(1); }
  console.log('SQLite connected.');
});

db.serialize(() => {
  db.run(`CREATE TABLE IF NOT EXISTS plans (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    duration_minutes INTEGER NOT NULL,
    bandwidth_mbps INTEGER,
    price REAL NOT NULL,
    description TEXT,
    active INTEGER DEFAULT 1,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`);

  db.run(`CREATE TABLE IF NOT EXISTS vouchers (
    id TEXT PRIMARY KEY,
    code TEXT UNIQUE NOT NULL,
    plan_id INTEGER NOT NULL,
    status TEXT DEFAULT 'unused',
    sold_at DATETIME,
    activated_at DATETIME,
    expires_at DATETIME,
    customer_mac TEXT,
    customer_ip TEXT,
    seller_note TEXT,
    FOREIGN KEY (plan_id) REFERENCES plans(id)
  )`);

  db.run(`CREATE TABLE IF NOT EXISTS sales (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    voucher_id TEXT NOT NULL,
    plan_id INTEGER NOT NULL,
    amount REAL NOT NULL,
    sold_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (voucher_id) REFERENCES vouchers(id)
  )`);

  // Seed default plans if none exist
  db.get('SELECT COUNT(*) as c FROM plans', (err, row) => {
    if (!err && row.c === 0) {
      const stmt = db.prepare(`INSERT INTO plans (name, duration_minutes, bandwidth_mbps, price, description) VALUES (?,?,?,?,?)`);
      stmt.run('30 Minutes', 30, 2, 10, 'Basic 30-min access');
      stmt.run('1 Hour', 60, 5, 20, '1-hour standard access');
      stmt.run('3 Hours', 180, 5, 50, '3-hour extended access');
      stmt.run('1 Day', 1440, 10, 100, 'Full-day unlimited access');
      stmt.run('1 Week', 10080, 10, 500, '7-day weekly pass');
      stmt.finalize();
      console.log('Default plans seeded.');
    }
  });
});

// ── Helper ──────────────────────────────────────────────────────────────────
function generateCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 12; i++) {
    if (i > 0 && i % 4 === 0) code += '-';
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code; // e.g. ABCD-EFGH-IJKL
}

function dbAll(sql, params = []) {
  return new Promise((res, rej) =>
    db.all(sql, params, (err, rows) => err ? rej(err) : res(rows)));
}
function dbGet(sql, params = []) {
  return new Promise((res, rej) =>
    db.get(sql, params, (err, row) => err ? rej(err) : res(row)));
}
function dbRun(sql, params = []) {
  return new Promise((res, rej) =>
    db.run(sql, params, function(err) { err ? rej(err) : res(this); }));
}

// ── Plans API ───────────────────────────────────────────────────────────────
app.get('/api/plans', async (req, res) => {
  try {
    const plans = await dbAll('SELECT * FROM plans WHERE active=1 ORDER BY price');
    res.json(plans);
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.get('/api/plans/all', async (req, res) => {
  try {
    const plans = await dbAll('SELECT * FROM plans ORDER BY price');
    res.json(plans);
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.post('/api/plans', async (req, res) => {
  try {
    const { name, duration_minutes, bandwidth_mbps, price, description } = req.body;
    if (!name || !duration_minutes || price == null) return res.status(400).json({ error: 'name, duration_minutes, price required' });
    const r = await dbRun(
      'INSERT INTO plans (name, duration_minutes, bandwidth_mbps, price, description) VALUES (?,?,?,?,?)',
      [name, duration_minutes, bandwidth_mbps || null, price, description || '']
    );
    res.json({ id: r.lastID, message: 'Plan created' });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.put('/api/plans/:id', async (req, res) => {
  try {
    const { name, duration_minutes, bandwidth_mbps, price, description, active } = req.body;
    await dbRun(
      'UPDATE plans SET name=?, duration_minutes=?, bandwidth_mbps=?, price=?, description=?, active=? WHERE id=?',
      [name, duration_minutes, bandwidth_mbps, price, description, active != null ? active : 1, req.params.id]
    );
    res.json({ message: 'Plan updated' });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.delete('/api/plans/:id', async (req, res) => {
  try {
    await dbRun('UPDATE plans SET active=0 WHERE id=?', [req.params.id]);
    res.json({ message: 'Plan deactivated' });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// ── Vouchers API ─────────────────────────────────────────────────────────────
app.get('/api/vouchers', async (req, res) => {
  try {
    const { status, plan_id, limit = 100 } = req.query;
    let sql = `SELECT v.*, p.name as plan_name, p.price, p.duration_minutes
               FROM vouchers v JOIN plans p ON v.plan_id=p.id WHERE 1=1`;
    const params = [];
    if (status) { sql += ' AND v.status=?'; params.push(status); }
    if (plan_id) { sql += ' AND v.plan_id=?'; params.push(plan_id); }
    sql += ' ORDER BY v.sold_at DESC LIMIT ?';
    params.push(parseInt(limit));
    const rows = await dbAll(sql, params);
    res.json(rows);
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.post('/api/vouchers/generate', async (req, res) => {
  try {
    const { plan_id, quantity = 1, seller_note } = req.body;
    if (!plan_id) return res.status(400).json({ error: 'plan_id required' });
    const plan = await dbGet('SELECT * FROM plans WHERE id=? AND active=1', [plan_id]);
    if (!plan) return res.status(404).json({ error: 'Plan not found' });

    const vouchers = [];
    for (let i = 0; i < Math.min(quantity, 100); i++) {
      let code, exists = true;
      while (exists) {
        code = generateCode();
        exists = await dbGet('SELECT id FROM vouchers WHERE code=?', [code]);
      }
      const id = uuidv4();
      await dbRun(
        'INSERT INTO vouchers (id, code, plan_id, seller_note) VALUES (?,?,?,?)',
        [id, code, plan_id, seller_note || '']
      );
      vouchers.push({ id, code, plan_name: plan.name, price: plan.price, duration_minutes: plan.duration_minutes });
    }
    res.json({ vouchers, count: vouchers.length });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.post('/api/vouchers/sell', async (req, res) => {
  try {
    const { code } = req.body;
    if (!code) return res.status(400).json({ error: 'code required' });
    const v = await dbGet(
      'SELECT v.*, p.name as plan_name, p.price, p.duration_minutes FROM vouchers v JOIN plans p ON v.plan_id=p.id WHERE v.code=?',
      [code.toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/(.{4})(?=.)/g, '$1-')]
    );
    if (!v) return res.status(404).json({ error: 'Voucher not found' });
    if (v.status !== 'unused') return res.status(400).json({ error: `Voucher is already ${v.status}` });

    const now = new Date().toISOString();
    await dbRun('UPDATE vouchers SET status=?, sold_at=? WHERE id=?', ['sold', now, v.id]);
    await dbRun('INSERT INTO sales (voucher_id, plan_id, amount) VALUES (?,?,?)', [v.id, v.plan_id, v.price]);
    res.json({ ...v, status: 'sold', sold_at: now });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// Customer activates voucher on the captive portal
app.post('/api/vouchers/activate', async (req, res) => {
  try {
    const { code, mac, ip } = req.body;
    if (!code) return res.status(400).json({ error: 'code required' });
    const normalized = code.toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/(.{4})(.{4})(.{4})/, '$1-$2-$3');
    const v = await dbGet(
      'SELECT v.*, p.name as plan_name, p.duration_minutes, p.bandwidth_mbps FROM vouchers v JOIN plans p ON v.plan_id=p.id WHERE v.code=?',
      [normalized]
    );
    if (!v) return res.status(404).json({ error: 'Invalid voucher code' });
    if (v.status === 'expired') return res.status(400).json({ error: 'Voucher has expired' });
    if (v.status === 'active') return res.status(400).json({ error: 'Voucher is already active', expires_at: v.expires_at });

    const now = new Date();
    const expires = new Date(now.getTime() + v.duration_minutes * 60000);
    await dbRun(
      'UPDATE vouchers SET status=?, activated_at=?, expires_at=?, customer_mac=?, customer_ip=? WHERE id=?',
      ['active', now.toISOString(), expires.toISOString(), mac || null, ip || null, v.id]
    );
    res.json({
      success: true,
      plan_name: v.plan_name,
      duration_minutes: v.duration_minutes,
      bandwidth_mbps: v.bandwidth_mbps,
      activated_at: now.toISOString(),
      expires_at: expires.toISOString()
    });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// Check voucher status (used by captive portal)
app.get('/api/vouchers/check/:code', async (req, res) => {
  try {
    const code = req.params.code.toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/(.{4})(.{4})(.{4})/, '$1-$2-$3');
    const v = await dbGet(
      'SELECT v.*, p.name as plan_name, p.duration_minutes, p.bandwidth_mbps, p.price FROM vouchers v JOIN plans p ON v.plan_id=p.id WHERE v.code=?',
      [code]
    );
    if (!v) return res.status(404).json({ error: 'Not found' });

    // Auto-expire check
    if (v.status === 'active' && v.expires_at && new Date(v.expires_at) < new Date()) {
      await dbRun('UPDATE vouchers SET status=? WHERE id=?', ['expired', v.id]);
      v.status = 'expired';
    }
    res.json(v);
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// ── Sales / Reports API ──────────────────────────────────────────────────────
app.get('/api/reports/summary', async (req, res) => {
  try {
    const today = new Date(); today.setHours(0,0,0,0);
    const [total, todaySales, byPlan, voucherStats] = await Promise.all([
      dbGet('SELECT SUM(amount) as total_revenue, COUNT(*) as total_sales FROM sales'),
      dbGet('SELECT SUM(amount) as revenue, COUNT(*) as count FROM sales WHERE sold_at >= ?', [today.toISOString()]),
      dbAll(`SELECT p.name, COUNT(s.id) as sales_count, SUM(s.amount) as revenue
             FROM sales s JOIN plans p ON s.plan_id=p.id
             GROUP BY p.id ORDER BY revenue DESC`),
      dbGet('SELECT COUNT(*) as total, SUM(CASE WHEN status="unused" THEN 1 ELSE 0 END) as unused, SUM(CASE WHEN status="sold" THEN 1 ELSE 0 END) as sold, SUM(CASE WHEN status="active" THEN 1 ELSE 0 END) as active_now, SUM(CASE WHEN status="expired" THEN 1 ELSE 0 END) as expired FROM vouchers')
    ]);
    res.json({ total, today: todaySales, byPlan, voucherStats });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.get('/api/reports/sales', async (req, res) => {
  try {
    const { days = 7 } = req.query;
    const rows = await dbAll(
      `SELECT date(sold_at) as date, SUM(amount) as revenue, COUNT(*) as count
       FROM sales WHERE sold_at >= datetime('now', ?)
       GROUP BY date(sold_at) ORDER BY date`,
      [`-${days} days`]
    );
    res.json(rows);
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// ── Serve UI pages ───────────────────────────────────────────────────────────
app.get('/', (req, res) => res.sendFile(path.join(__dirname, 'public', 'portal.html')));
app.get('/admin', (req, res) => res.sendFile(path.join(__dirname, 'public', 'admin.html')));
app.get('/pos', (req, res) => res.sendFile(path.join(__dirname, 'public', 'pos.html')));

app.listen(PORT, () => {
  console.log(`\nHotspot Manager running at http://localhost:${PORT}`);
  console.log(`  Customer Portal : http://localhost:${PORT}/`);
  console.log(`  POS / Sales     : http://localhost:${PORT}/pos`);
  console.log(`  Admin Dashboard : http://localhost:${PORT}/admin`);
});
