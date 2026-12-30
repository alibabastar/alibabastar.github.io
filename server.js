'use strict';
const express = require('express');
const session = require('express-session');
const bcrypt = require('bcrypt');
const { v4: uuidv4 } = require('uuid');
const path = require('path');
const db = require('./database');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(express.static(path.join(__dirname, 'public')));
app.use(session({
  secret: process.env.SESSION_SECRET || 'hotspot-secret-key-2024',
  resave: false,
  saveUninitialized: false,
  cookie: { maxAge: 8 * 60 * 60 * 1000 }
}));

function requireAuth(req, res, next) {
  if (req.session && req.session.adminId) return next();
  return res.status(401).json({ error: 'Unauthorized' });
}

function generateVoucherCode(length = 8) {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < length; i++) {
    if (i > 0 && i % 4 === 0) code += '-';
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

// --- Auth ---
app.post('/api/login', async (req, res) => {
  const { username, password } = req.body;
  const admin = db.prepare('SELECT * FROM admins WHERE username = ?').get(username);
  if (!admin) return res.status(401).json({ error: 'Invalid credentials' });
  const ok = await bcrypt.compare(password, admin.password_hash);
  if (!ok) return res.status(401).json({ error: 'Invalid credentials' });
  req.session.adminId = admin.id;
  req.session.username = admin.username;
  res.json({ success: true, username: admin.username });
});

app.post('/api/logout', (req, res) => {
  req.session.destroy();
  res.json({ success: true });
});

app.get('/api/me', requireAuth, (req, res) => {
  res.json({ username: req.session.username });
});

app.post('/api/change-password', requireAuth, async (req, res) => {
  const { current, newPassword } = req.body;
  const admin = db.prepare('SELECT * FROM admins WHERE id = ?').get(req.session.adminId);
  const ok = await bcrypt.compare(current, admin.password_hash);
  if (!ok) return res.status(400).json({ error: 'Current password incorrect' });
  if (!newPassword || newPassword.length < 6) return res.status(400).json({ error: 'New password must be at least 6 characters' });
  const hash = await bcrypt.hash(newPassword, 10);
  db.prepare('UPDATE admins SET password_hash = ? WHERE id = ?').run(hash, req.session.adminId);
  res.json({ success: true });
});

// --- Dashboard Stats ---
app.get('/api/stats', requireAuth, (req, res) => {
  const totalVouchers = db.prepare('SELECT COUNT(*) as c FROM vouchers').get().c;
  const unusedVouchers = db.prepare("SELECT COUNT(*) as c FROM vouchers WHERE status = 'unused'").get().c;
  const usedVouchers = db.prepare("SELECT COUNT(*) as c FROM vouchers WHERE status = 'used'").get().c;
  const soldVouchers = db.prepare("SELECT COUNT(*) as c FROM vouchers WHERE status IN ('sold','used')").get().c;
  const totalRevenue = db.prepare("SELECT COALESCE(SUM(sale_price),0) as r FROM vouchers WHERE status IN ('sold','used')").get().r;
  const todayRevenue = db.prepare("SELECT COALESCE(SUM(sale_price),0) as r FROM vouchers WHERE status IN ('sold','used') AND date(sold_at) = date('now')").get().r;
  const activePackages = db.prepare("SELECT COUNT(*) as c FROM packages WHERE active = 1").get().c;
  const recentSales = db.prepare(`
    SELECT v.code, v.sale_price, v.sold_at, v.buyer_name, p.name as package_name
    FROM vouchers v JOIN packages p ON v.package_id = p.id
    WHERE v.status IN ('sold','used')
    ORDER BY v.sold_at DESC LIMIT 10
  `).all();
  res.json({ totalVouchers, unusedVouchers, usedVouchers, soldVouchers, totalRevenue, todayRevenue, activePackages, recentSales });
});

// --- Packages ---
app.get('/api/packages', requireAuth, (req, res) => {
  const packages = db.prepare('SELECT * FROM packages ORDER BY duration_hours').all();
  res.json(packages);
});

app.post('/api/packages', requireAuth, (req, res) => {
  const { name, duration_hours, data_limit_mb, price, description } = req.body;
  if (!name || !duration_hours || !price) return res.status(400).json({ error: 'name, duration_hours, price are required' });
  const info = db.prepare('INSERT INTO packages (name, duration_hours, data_limit_mb, price, description) VALUES (?, ?, ?, ?, ?)')
    .run(name, parseInt(duration_hours), parseInt(data_limit_mb) || 0, parseFloat(price), description || '');
  res.json({ id: info.lastInsertRowid, success: true });
});

app.put('/api/packages/:id', requireAuth, (req, res) => {
  const { name, duration_hours, data_limit_mb, price, description, active } = req.body;
  db.prepare('UPDATE packages SET name=?, duration_hours=?, data_limit_mb=?, price=?, description=?, active=? WHERE id=?')
    .run(name, parseInt(duration_hours), parseInt(data_limit_mb) || 0, parseFloat(price), description || '', active ? 1 : 0, req.params.id);
  res.json({ success: true });
});

app.delete('/api/packages/:id', requireAuth, (req, res) => {
  const inUse = db.prepare('SELECT COUNT(*) as c FROM vouchers WHERE package_id = ?').get(req.params.id).c;
  if (inUse > 0) return res.status(400).json({ error: 'Package has vouchers, deactivate instead of deleting' });
  db.prepare('DELETE FROM packages WHERE id = ?').run(req.params.id);
  res.json({ success: true });
});

// --- Vouchers ---
app.get('/api/vouchers', requireAuth, (req, res) => {
  const { status, package_id, search, limit = 100, offset = 0 } = req.query;
  let where = [];
  let params = [];
  if (status) { where.push("v.status = ?"); params.push(status); }
  if (package_id) { where.push("v.package_id = ?"); params.push(package_id); }
  if (search) { where.push("v.code LIKE ?"); params.push('%' + search + '%'); }
  const whereStr = where.length ? 'WHERE ' + where.join(' AND ') : '';
  const vouchers = db.prepare(`
    SELECT v.*, p.name as package_name, p.duration_hours, p.price as package_price
    FROM vouchers v JOIN packages p ON v.package_id = p.id
    ${whereStr} ORDER BY v.created_at DESC LIMIT ? OFFSET ?
  `).all(...params, parseInt(limit), parseInt(offset));
  const total = db.prepare(`SELECT COUNT(*) as c FROM vouchers v ${whereStr}`).get(...params).c;
  res.json({ vouchers, total });
});

app.post('/api/vouchers/generate', requireAuth, (req, res) => {
  const { package_id, quantity = 1 } = req.body;
  if (!package_id) return res.status(400).json({ error: 'package_id required' });
  const pkg = db.prepare('SELECT * FROM packages WHERE id = ?').get(package_id);
  if (!pkg) return res.status(404).json({ error: 'Package not found' });
  const qty = Math.min(parseInt(quantity) || 1, 500);
  const insert = db.prepare('INSERT INTO vouchers (code, package_id) VALUES (?, ?)');
  const codes = [];
  const insertMany = db.transaction(() => {
    for (let i = 0; i < qty; i++) {
      let code, exists;
      do {
        code = generateVoucherCode();
        exists = db.prepare('SELECT id FROM vouchers WHERE code = ?').get(code);
      } while (exists);
      insert.run(code, package_id);
      codes.push(code);
    }
  });
  insertMany();
  res.json({ success: true, generated: qty, codes });
});

app.post('/api/vouchers/:id/sell', requireAuth, (req, res) => {
  const { buyer_name, buyer_note, sale_price } = req.body;
  const v = db.prepare('SELECT * FROM vouchers WHERE id = ?').get(req.params.id);
  if (!v) return res.status(404).json({ error: 'Voucher not found' });
  if (v.status !== 'unused') return res.status(400).json({ error: 'Voucher already sold or used' });
  const pkg = db.prepare('SELECT * FROM packages WHERE id = ?').get(v.package_id);
  db.prepare('UPDATE vouchers SET status=?, sold_at=CURRENT_TIMESTAMP, buyer_name=?, buyer_note=?, sale_price=? WHERE id=?')
    .run('sold', buyer_name || '', buyer_note || '', parseFloat(sale_price) || pkg.price, req.params.id);
  res.json({ success: true });
});

app.post('/api/vouchers/:id/delete', requireAuth, (req, res) => {
  const v = db.prepare('SELECT * FROM vouchers WHERE id = ?').get(req.params.id);
  if (!v) return res.status(404).json({ error: 'Not found' });
  if (v.status !== 'unused') return res.status(400).json({ error: 'Can only delete unused vouchers' });
  db.prepare('DELETE FROM vouchers WHERE id = ?').run(req.params.id);
  res.json({ success: true });
});

// --- Customer portal ---
app.post('/api/validate', (req, res) => {
  const { code } = req.body;
  if (!code) return res.status(400).json({ error: 'Code required' });
  const v = db.prepare(`
    SELECT v.*, p.name as package_name, p.duration_hours, p.data_limit_mb
    FROM vouchers v JOIN packages p ON v.package_id = p.id
    WHERE v.code = ?
  `).get(code.trim().toUpperCase());
  if (!v) return res.status(404).json({ error: 'Invalid voucher code' });
  if (v.status === 'used') {
    return res.json({ status: 'used', message: 'This voucher has already been used', used_at: v.used_at, expires_at: v.expires_at });
  }
  if (v.status === 'unused' || v.status === 'sold') {
    const expiresAt = new Date(Date.now() + v.duration_hours * 3600 * 1000).toISOString();
    db.prepare("UPDATE vouchers SET status='used', used_at=CURRENT_TIMESTAMP, expires_at=? WHERE id=?")
      .run(expiresAt, v.id);
    return res.json({
      status: 'activated',
      message: 'Voucher activated successfully!',
      package: v.package_name,
      duration_hours: v.duration_hours,
      data_limit_mb: v.data_limit_mb,
      expires_at: expiresAt
    });
  }
  res.status(400).json({ error: 'Voucher cannot be used' });
});

app.listen(PORT, () => {
  console.log(`HotSpot Voucher Manager running on http://localhost:${PORT}`);
  console.log('Admin panel: http://localhost:' + PORT + '/admin.html');
  console.log('Default login: admin / admin123');
});
