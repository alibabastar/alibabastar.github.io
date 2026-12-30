const express = require('express');
const router = express.Router();
const bcrypt = require('bcryptjs');
const { db } = require('../database');
const { requireAdmin } = require('../middleware/auth');

// Login page
router.get('/login', (req, res) => {
  if (req.session && req.session.isAdmin) return res.redirect('/admin/dashboard');
  res.sendFile('admin/login.html', { root: 'public' });
});

// Login POST
router.post('/login', (req, res) => {
  const { username, password } = req.body;
  const admin = db.get('admin').value();
  if (!admin || admin.username !== username) {
    return res.status(401).json({ success: false, error: 'Invalid credentials' });
  }
  if (!bcrypt.compareSync(password, admin.password)) {
    return res.status(401).json({ success: false, error: 'Invalid credentials' });
  }
  req.session.isAdmin = true;
  req.session.username = admin.username;
  res.json({ success: true });
});

// Logout
router.post('/logout', (req, res) => {
  req.session.destroy();
  res.json({ success: true });
});

// Dashboard redirect
router.get('/dashboard', requireAdmin, (req, res) => {
  res.sendFile('admin/dashboard.html', { root: 'public' });
});

router.get('/', requireAdmin, (req, res) => {
  res.redirect('/admin/dashboard');
});

// Get dashboard stats
router.get('/api/stats', requireAdmin, (req, res) => {
  const vouchers = db.get('vouchers').value();
  const now = new Date();
  const totalVouchers = vouchers.length;
  const usedVouchers = vouchers.filter(v => v.usedAt).length;
  const activeVouchers = vouchers.filter(v => {
    if (!v.usedAt) return false;
    const expiry = new Date(new Date(v.usedAt).getTime() + v.durationMinutes * 60000);
    return expiry > now;
  }).length;
  const unusedVouchers = vouchers.filter(v => !v.usedAt).length;
  const expiredVouchers = vouchers.filter(v => {
    if (!v.usedAt) return false;
    const expiry = new Date(new Date(v.usedAt).getTime() + v.durationMinutes * 60000);
    return expiry <= now;
  }).length;
  const totalRevenue = vouchers.filter(v => v.usedAt).reduce((sum, v) => sum + (v.price || 0), 0);
  const todayRevenue = vouchers.filter(v => {
    if (!v.usedAt) return false;
    const usedDate = new Date(v.usedAt).toDateString();
    return usedDate === now.toDateString();
  }).reduce((sum, v) => sum + (v.price || 0), 0);

  res.json({
    totalVouchers, usedVouchers, activeVouchers, unusedVouchers,
    expiredVouchers, totalRevenue, todayRevenue
  });
});

// Get settings
router.get('/api/settings', requireAdmin, (req, res) => {
  res.json(db.get('settings').value());
});

// Update settings
router.put('/api/settings', requireAdmin, (req, res) => {
  const { businessName, currency, timezone } = req.body;
  db.set('settings', { businessName, currency, timezone }).write();
  res.json({ success: true });
});

// Change admin password
router.put('/api/change-password', requireAdmin, (req, res) => {
  const { currentPassword, newPassword } = req.body;
  const admin = db.get('admin').value();
  if (!bcrypt.compareSync(currentPassword, admin.password)) {
    return res.status(400).json({ error: 'Current password is incorrect' });
  }
  const hash = bcrypt.hashSync(newPassword, 10);
  db.set('admin.password', hash).write();
  res.json({ success: true });
});

module.exports = router;
