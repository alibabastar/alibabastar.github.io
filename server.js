const express = require('express');
const session = require('express-session');
const bcrypt   = require('bcryptjs');
const { v4: uuidv4 } = require('uuid');
const path = require('path');
const { db, seedAdmin, seedPackages } = require('./database');

const app = express();
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(express.static(path.join(__dirname, 'public')));
app.use(session({
  secret: 'wifi-voucher-secret-2024',
  resave: false,
  saveUninitialized: false,
  cookie: { maxAge: 8 * 60 * 60 * 1000 }
}));

// ─── Auth middleware ───────────────────────────────────────────────────────────
function requireAuth(req, res, next) {
  if (req.session && req.session.user) return next();
  res.status(401).json({ error: 'Unauthorized' });
}

// ─── Helper: generate voucher code ───────────────────────────────────────────
function generateCode(prefix = '') {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = prefix ? prefix.toUpperCase().slice(0, 3) + '-' : '';
  for (let i = 0; i < 4; i++) {
    for (let j = 0; j < 4; j++) code += chars[Math.floor(Math.random() * chars.length)];
    if (i < 3) code += '-';
  }
  return code;
}

// ═══════════════════════════════════════════════════════════════════════════════
//  AUTH ROUTES
// ═══════════════════════════════════════════════════════════════════════════════
app.post('/api/auth/login', async (req, res) => {
  const { username, password } = req.body;
  const user = await db.users.findOne({ username });
  if (!user || !(await bcrypt.compare(password, user.password)))
    return res.status(401).json({ error: 'Invalid credentials' });
  req.session.user = { id: user._id, username: user.username, role: user.role };
  res.json({ ok: true, user: req.session.user });
});

app.post('/api/auth/logout', (req, res) => {
  req.session.destroy(() => res.json({ ok: true }));
});

app.get('/api/auth/status', (req, res) => {
  if (req.session && req.session.user) return res.json({ loggedIn: true, user: req.session.user });
  res.json({ loggedIn: false });
});

app.post('/api/auth/change-password', requireAuth, async (req, res) => {
  const { currentPassword, newPassword } = req.body;
  const user = await db.users.findOne({ _id: req.session.user.id });
  if (!user || !(await bcrypt.compare(currentPassword, user.password)))
    return res.status(401).json({ error: 'Current password incorrect' });
  const hash = await bcrypt.hash(newPassword, 10);
  await db.users.update({ _id: user._id }, { $set: { password: hash } });
  res.json({ ok: true });
});

// ═══════════════════════════════════════════════════════════════════════════════
//  PACKAGES ROUTES
// ═══════════════════════════════════════════════════════════════════════════════
app.get('/api/packages', requireAuth, async (req, res) => {
  const packages = await db.packages.find({}).sort({ price: 1 });
  res.json(packages);
});

app.post('/api/packages', requireAuth, async (req, res) => {
  const { name, duration, unit, price, dataLimit, description } = req.body;
  if (!name || !duration || !price) return res.status(400).json({ error: 'name, duration and price required' });
  const pkg = await db.packages.insert({
    name, duration: Number(duration), unit: unit || 'minutes',
    price: parseFloat(price), dataLimit: dataLimit ? Number(dataLimit) : null,
    description: description || '', active: true, createdAt: new Date()
  });
  res.json(pkg);
});

app.put('/api/packages/:id', requireAuth, async (req, res) => {
  const { name, duration, unit, price, dataLimit, description, active } = req.body;
  const update = {};
  if (name !== undefined)        update.name = name;
  if (duration !== undefined)    update.duration = Number(duration);
  if (unit !== undefined)        update.unit = unit;
  if (price !== undefined)       update.price = parseFloat(price);
  if (dataLimit !== undefined)   update.dataLimit = dataLimit ? Number(dataLimit) : null;
  if (description !== undefined) update.description = description;
  if (active !== undefined)      update.active = active;
  await db.packages.update({ _id: req.params.id }, { $set: update });
  res.json({ ok: true });
});

app.delete('/api/packages/:id', requireAuth, async (req, res) => {
  await db.packages.remove({ _id: req.params.id }, {});
  res.json({ ok: true });
});

// ═══════════════════════════════════════════════════════════════════════════════
//  VOUCHERS ROUTES
// ═══════════════════════════════════════════════════════════════════════════════
app.get('/api/vouchers', requireAuth, async (req, res) => {
  const filter = {};
  if (req.query.status) filter.status = req.query.status;
  if (req.query.packageId) filter.packageId = req.query.packageId;
  const vouchers = await db.vouchers.find(filter).sort({ createdAt: -1 });
  // Enrich with package info
  const packages = await db.packages.find({});
  const pkgMap = Object.fromEntries(packages.map(p => [p._id, p]));
  res.json(vouchers.map(v => ({ ...v, package: pkgMap[v.packageId] || null })));
});

app.post('/api/vouchers/generate', requireAuth, async (req, res) => {
  const { packageId, quantity, prefix, batchNote } = req.body;
  if (!packageId || !quantity) return res.status(400).json({ error: 'packageId and quantity required' });
  const pkg = await db.packages.findOne({ _id: packageId });
  if (!pkg) return res.status(404).json({ error: 'Package not found' });

  const count = Math.min(Number(quantity), 500);
  const vouchers = [];
  const usedCodes = new Set((await db.vouchers.find({}, { code: 1 })).map(v => v.code));

  for (let i = 0; i < count; i++) {
    let code;
    do { code = generateCode(prefix); } while (usedCodes.has(code));
    usedCodes.add(code);
    vouchers.push({
      code, packageId, packageName: pkg.name, packagePrice: pkg.price,
      status: 'unused', batchNote: batchNote || '', createdAt: new Date(),
      soldAt: null, usedAt: null, expiresAt: null, soldTo: null, soldBy: null
    });
  }

  const inserted = await db.vouchers.insert(vouchers);
  res.json({ generated: inserted.length, vouchers: inserted });
});

app.delete('/api/vouchers/:id', requireAuth, async (req, res) => {
  const v = await db.vouchers.findOne({ _id: req.params.id });
  if (!v) return res.status(404).json({ error: 'Not found' });
  if (v.status === 'active') return res.status(400).json({ error: 'Cannot delete an active voucher' });
  await db.vouchers.remove({ _id: req.params.id }, {});
  res.json({ ok: true });
});

app.post('/api/vouchers/sell', requireAuth, async (req, res) => {
  const { voucherId, soldTo, paymentMethod, notes } = req.body;
  const v = await db.vouchers.findOne({ _id: voucherId });
  if (!v) return res.status(404).json({ error: 'Voucher not found' });
  if (v.status !== 'unused') return res.status(400).json({ error: 'Voucher already sold or used' });

  const now = new Date();
  await db.vouchers.update({ _id: voucherId }, { $set: {
    status: 'sold', soldAt: now, soldTo: soldTo || '', soldBy: req.session.user.username
  }});
  await db.sales.insert({
    voucherId, code: v.code, packageId: v.packageId, packageName: v.packageName,
    amount: v.packagePrice, soldTo: soldTo || '', soldBy: req.session.user.username,
    paymentMethod: paymentMethod || 'cash', notes: notes || '', soldAt: now
  });
  res.json({ ok: true });
});

app.post('/api/vouchers/bulk-sell', requireAuth, async (req, res) => {
  const { voucherIds, paymentMethod } = req.body;
  if (!Array.isArray(voucherIds) || !voucherIds.length)
    return res.status(400).json({ error: 'voucherIds array required' });
  const now = new Date();
  let count = 0;
  for (const id of voucherIds) {
    const v = await db.vouchers.findOne({ _id: id });
    if (!v || v.status !== 'unused') continue;
    await db.vouchers.update({ _id: id }, { $set: { status: 'sold', soldAt: now, soldBy: req.session.user.username }});
    await db.sales.insert({
      voucherId: id, code: v.code, packageId: v.packageId, packageName: v.packageName,
      amount: v.packagePrice, soldTo: '', soldBy: req.session.user.username,
      paymentMethod: paymentMethod || 'cash', notes: '', soldAt: now
    });
    count++;
  }
  res.json({ ok: true, count });
});

// ═══════════════════════════════════════════════════════════════════════════════
//  SALES ROUTES
// ═══════════════════════════════════════════════════════════════════════════════
app.get('/api/sales', requireAuth, async (req, res) => {
  const sales = await db.sales.find({}).sort({ soldAt: -1 });
  res.json(sales);
});

// ═══════════════════════════════════════════════════════════════════════════════
//  DASHBOARD STATS
// ═══════════════════════════════════════════════════════════════════════════════
app.get('/api/dashboard/stats', requireAuth, async (req, res) => {
  const [totalVouchers, unused, sold, active, expired, totalSales] = await Promise.all([
    db.vouchers.count({}),
    db.vouchers.count({ status: 'unused' }),
    db.vouchers.count({ status: 'sold' }),
    db.vouchers.count({ status: 'active' }),
    db.vouchers.count({ status: 'expired' }),
    db.sales.find({})
  ]);
  const totalRevenue = totalSales.reduce((sum, s) => sum + (s.amount || 0), 0);

  // Revenue last 7 days
  const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
  const recentSales = totalSales.filter(s => new Date(s.soldAt) >= sevenDaysAgo);
  const revenueThisWeek = recentSales.reduce((sum, s) => sum + (s.amount || 0), 0);

  // Revenue by package
  const byPackage = {};
  totalSales.forEach(s => {
    if (!byPackage[s.packageName]) byPackage[s.packageName] = { count: 0, revenue: 0 };
    byPackage[s.packageName].count++;
    byPackage[s.packageName].revenue += s.amount || 0;
  });

  res.json({
    totalVouchers, unused, sold, active, expired,
    totalRevenue, revenueThisWeek,
    totalSalesCount: totalSales.length,
    byPackage
  });
});

// ═══════════════════════════════════════════════════════════════════════════════
//  PORTAL ROUTES (public)
// ═══════════════════════════════════════════════════════════════════════════════
app.post('/api/portal/redeem', async (req, res) => {
  const { code } = req.body;
  if (!code) return res.status(400).json({ error: 'Voucher code required' });
  const cleanCode = code.trim().toUpperCase();
  const v = await db.vouchers.findOne({ code: cleanCode });
  if (!v) return res.status(404).json({ error: 'Invalid voucher code. Please check and try again.' });

  if (v.status === 'expired') return res.status(400).json({ error: 'This voucher has expired.' });
  if (v.status === 'active') {
    return res.json({ ok: true, alreadyActive: true, expiresAt: v.expiresAt, packageName: v.packageName });
  }
  if (v.status === 'unused' || v.status === 'sold') {
    const pkg = await db.packages.findOne({ _id: v.packageId });
    const durationMs = (pkg ? pkg.duration : 60) * 60 * 1000;
    const expiresAt = new Date(Date.now() + durationMs);
    await db.vouchers.update({ _id: v._id }, { $set: { status: 'active', usedAt: new Date(), expiresAt } });
    if (v.status === 'unused') {
      // Auto-record sale if not yet sold
      await db.sales.insert({
        voucherId: v._id, code: v.code, packageId: v.packageId, packageName: v.packageName,
        amount: v.packagePrice, soldTo: 'Walk-in', soldBy: 'portal',
        paymentMethod: 'cash', notes: 'Redeemed at portal', soldAt: new Date()
      });
      await db.vouchers.update({ _id: v._id }, { $set: { soldAt: new Date(), soldTo: 'Walk-in' } });
    }
    return res.json({ ok: true, alreadyActive: false, expiresAt, packageName: v.packageName, duration: pkg ? pkg.duration : 60 });
  }
  res.status(400).json({ error: 'Voucher cannot be redeemed.' });
});

app.get('/api/portal/check/:code', async (req, res) => {
  const code = req.params.code.trim().toUpperCase();
  const v = await db.vouchers.findOne({ code });
  if (!v) return res.status(404).json({ valid: false });
  res.json({ valid: true, status: v.status, packageName: v.packageName, expiresAt: v.expiresAt });
});

// ═══════════════════════════════════════════════════════════════════════════════
//  SERVE FRONTEND
// ═══════════════════════════════════════════════════════════════════════════════
app.get('/', (req, res) => res.sendFile(path.join(__dirname, 'public/index.html')));
app.get('/admin*', (req, res) => {
  const page = req.path.replace('/admin/', '').replace('/admin', '') || 'dashboard';
  const file = path.join(__dirname, `public/admin/${page}.html`);
  res.sendFile(file, err => { if (err) res.sendFile(path.join(__dirname, 'public/admin/dashboard.html')); });
});
app.get('/portal', (req, res) => res.sendFile(path.join(__dirname, 'public/portal/index.html')));

// ─── Start ─────────────────────────────────────────────────────────────────────
const PORT = process.env.PORT || 3000;
(async () => {
  await seedAdmin();
  await seedPackages();
  app.listen(PORT, () => console.log(`WiFi Voucher Manager running at http://localhost:${PORT}`));
})();
