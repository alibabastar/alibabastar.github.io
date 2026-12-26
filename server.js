const express = require('express');
const { v4: uuidv4 } = require('uuid');
const path = require('path');
const db = require('./database');

const app = express();
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// ─── Helpers ─────────────────────────────────────────────────────────────────

function generateCode(length = 10) {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < length; i++) {
    if (i > 0 && i % 4 === 0) code += '-';
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

function adminAuth(req, res, next) {
  const token = req.headers['x-admin-token'];
  const settings = db.getSettings();
  if (token !== settings.adminPassword) {
    return res.status(401).json({ error: 'Unauthorized' });
  }
  next();
}

// ─── Auth ─────────────────────────────────────────────────────────────────────

app.post('/api/auth/login', (req, res) => {
  const { password } = req.body;
  const settings = db.getSettings();
  if (password !== settings.adminPassword) {
    return res.status(401).json({ error: 'Invalid password' });
  }
  res.json({ token: settings.adminPassword, businessName: settings.businessName });
});

// ─── Settings ─────────────────────────────────────────────────────────────────

app.get('/api/settings', adminAuth, (req, res) => {
  res.json(db.getSettings());
});

app.put('/api/settings', adminAuth, (req, res) => {
  const updated = db.updateSettings(req.body);
  res.json(updated);
});

// ─── Packages ─────────────────────────────────────────────────────────────────

app.get('/api/packages', (req, res) => {
  res.json(db.getPackages().filter(p => p.active));
});

app.get('/api/admin/packages', adminAuth, (req, res) => {
  res.json(db.getPackages());
});

app.post('/api/admin/packages', adminAuth, (req, res) => {
  const { name, duration, price, speed } = req.body;
  if (!name || !duration || price === undefined) {
    return res.status(400).json({ error: 'name, duration, and price are required' });
  }
  const pkg = {
    id: 'pkg_' + uuidv4().replace(/-/g, '').slice(0, 8),
    name,
    duration: parseInt(duration),
    price: parseFloat(price),
    speed: speed || 'Unlimited',
    active: true,
    createdAt: Date.now()
  };
  db.createPackage(pkg);
  res.json(pkg);
});

app.put('/api/admin/packages/:id', adminAuth, (req, res) => {
  const pkg = db.updatePackage(req.params.id, req.body);
  if (!pkg) return res.status(404).json({ error: 'Package not found' });
  res.json(pkg);
});

app.delete('/api/admin/packages/:id', adminAuth, (req, res) => {
  const ok = db.deletePackage(req.params.id);
  if (!ok) return res.status(404).json({ error: 'Package not found' });
  res.json({ success: true });
});

// ─── Vouchers ─────────────────────────────────────────────────────────────────

app.get('/api/admin/vouchers', adminAuth, (req, res) => {
  const { packageId, status } = req.query;
  const vouchers = db.getVouchers({ packageId, status });
  // Enrich with package info
  const packages = db.getPackages();
  const pkgMap = Object.fromEntries(packages.map(p => [p.id, p]));
  const enriched = vouchers.map(v => ({ ...v, package: pkgMap[v.packageId] || null }));
  res.json(enriched);
});

app.post('/api/admin/vouchers/generate', adminAuth, (req, res) => {
  const { packageId, quantity } = req.body;
  const pkg = db.getPackage(packageId);
  if (!pkg) return res.status(404).json({ error: 'Package not found' });
  const qty = Math.min(parseInt(quantity) || 1, 500);

  const existing = new Set(db.getVouchers().map(v => v.code));
  const newVouchers = [];
  let attempts = 0;

  while (newVouchers.length < qty && attempts < qty * 10) {
    attempts++;
    const code = generateCode();
    if (!existing.has(code)) {
      existing.add(code);
      newVouchers.push({
        id: uuidv4(),
        code,
        packageId,
        packageName: pkg.name,
        duration: pkg.duration,
        price: pkg.price,
        speed: pkg.speed,
        status: 'unused',
        createdAt: Date.now(),
        usedAt: null,
        usedBy: null,
        expiresAt: null
      });
    }
  }

  db.createVouchers(newVouchers);
  res.json({ generated: newVouchers.length, vouchers: newVouchers });
});

app.delete('/api/admin/vouchers', adminAuth, (req, res) => {
  const { ids } = req.body;
  if (!Array.isArray(ids)) return res.status(400).json({ error: 'ids array required' });
  db.deleteVouchers(ids);
  res.json({ success: true });
});

// ─── Redemption (Customer) ────────────────────────────────────────────────────

app.post('/api/redeem', (req, res) => {
  const { code, deviceId } = req.body;
  if (!code) return res.status(400).json({ error: 'Voucher code required' });

  const cleanCode = code.trim().toUpperCase().replace(/\s+/g, '');
  const voucher = db.getVoucher(cleanCode);

  if (!voucher) return res.status(404).json({ error: 'Invalid voucher code' });
  if (voucher.status === 'used') {
    return res.status(409).json({ error: 'This voucher has already been used' });
  }
  if (voucher.status === 'expired') {
    return res.status(410).json({ error: 'This voucher has expired' });
  }

  const now = Date.now();
  const expiresAt = now + voucher.duration * 60 * 1000;

  const updated = db.updateVoucher(cleanCode, {
    status: 'used',
    usedAt: now,
    usedBy: deviceId || req.ip,
    expiresAt
  });

  db.recordSale({
    id: uuidv4(),
    voucherCode: cleanCode,
    packageId: voucher.packageId,
    packageName: voucher.packageName,
    price: voucher.price,
    duration: voucher.duration,
    usedBy: deviceId || req.ip,
    soldAt: now,
    expiresAt
  });

  res.json({
    success: true,
    message: `Connected! Your session lasts ${formatDuration(voucher.duration)}.`,
    duration: voucher.duration,
    speed: voucher.speed,
    expiresAt,
    packageName: voucher.packageName
  });
});

// ─── Dashboard Stats ──────────────────────────────────────────────────────────

app.get('/api/admin/stats', adminAuth, (req, res) => {
  const vouchers = db.getVouchers();
  const sales = db.getSales();
  const packages = db.getPackages();

  const now = Date.now();
  const todayStart = new Date().setHours(0, 0, 0, 0);

  const totalRevenue = sales.reduce((s, x) => s + x.price, 0);
  const todayRevenue = sales.filter(s => s.soldAt >= todayStart).reduce((s, x) => s + x.price, 0);
  const todaySales = sales.filter(s => s.soldAt >= todayStart).length;

  res.json({
    totalVouchers: vouchers.length,
    unusedVouchers: vouchers.filter(v => v.status === 'unused').length,
    usedVouchers: vouchers.filter(v => v.status === 'used').length,
    totalRevenue: totalRevenue.toFixed(2),
    todayRevenue: todayRevenue.toFixed(2),
    todaySales,
    totalSales: sales.length,
    activePackages: packages.filter(p => p.active).length
  });
});

app.get('/api/admin/sales', adminAuth, (req, res) => {
  const sales = db.getSales().sort((a, b) => b.soldAt - a.soldAt);
  res.json(sales);
});

// ─── Helpers ──────────────────────────────────────────────────────────────────

function formatDuration(minutes) {
  if (minutes < 60) return `${minutes} minutes`;
  if (minutes < 1440) return `${minutes / 60} hour${minutes / 60 !== 1 ? 's' : ''}`;
  if (minutes < 10080) return `${minutes / 1440} day${minutes / 1440 !== 1 ? 's' : ''}`;
  return `${minutes / 10080} week${minutes / 10080 !== 1 ? 's' : ''}`;
}

// ─── Fallback ─────────────────────────────────────────────────────────────────

app.get('/admin', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'admin.html'));
});

app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`WiFi Voucher System running at http://localhost:${PORT}`);
  console.log(`Admin panel: http://localhost:${PORT}/admin`);
  console.log(`Default admin password: admin123`);
});
