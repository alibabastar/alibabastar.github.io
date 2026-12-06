const express = require('express');
const { v4: uuidv4 } = require('uuid');
const { read, write } = require('../data/db');
const { requireAuth, requireAdmin } = require('../middleware/auth');

const router = express.Router();

// Generate random voucher code
function genCode(prefix = '') {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = prefix ? prefix.toUpperCase() + '-' : '';
  for (let i = 0; i < 4; i++) {
    for (let j = 0; j < 4; j++) code += chars[Math.floor(Math.random() * chars.length)];
    if (i < 3) code += '-';
  }
  return code;
}

// Generate vouchers (admin)
router.post('/generate', requireAdmin, (req, res) => {
  const { planId, quantity, prefix, notes } = req.body;
  const qty = Math.min(parseInt(quantity) || 1, 500);
  const plans = read('plans');
  const plan = plans.find(p => p.id === planId);
  if (!plan) return res.json({ success: false, message: 'Plan not found' });

  const vouchers = read('vouchers');
  const existing = new Set(vouchers.map(v => v.code));
  const generated = [];

  for (let i = 0; i < qty; i++) {
    let code;
    do { code = genCode(prefix); } while (existing.has(code));
    existing.add(code);
    const v = {
      id: uuidv4(),
      code,
      planId,
      planName: plan.name,
      duration: plan.duration,
      dataLimitMB: plan.dataLimitMB,
      price: plan.price,
      status: 'unused',   // unused | sold | active | expired | depleted
      notes: notes || '',
      generatedAt: new Date().toISOString(),
      generatedBy: req.user.id,
      soldAt: null,
      soldBy: null,
      activatedAt: null,
      expiresAt: null,
      deviceInfo: null,
      dataUsedMB: 0,
    };
    generated.push(v);
    vouchers.push(v);
  }

  write('vouchers', vouchers);
  res.json({ success: true, count: generated.length, vouchers: generated });
});

// List vouchers
router.get('/list', requireAuth, (req, res) => {
  const vouchers = read('vouchers');
  const { status, planId, search } = req.query;
  let list = vouchers;
  if (status) list = list.filter(v => v.status === status);
  if (planId) list = list.filter(v => v.planId === planId);
  if (search) {
    const q = search.toLowerCase();
    list = list.filter(v => v.code.toLowerCase().includes(q) || v.planName.toLowerCase().includes(q));
  }
  list = list.sort((a, b) => new Date(b.generatedAt) - new Date(a.generatedAt));
  res.json(list);
});

// Sell a voucher
router.post('/sell', requireAuth, (req, res) => {
  const { voucherId, buyerName, buyerPhone, paymentMethod } = req.body;
  const vouchers = read('vouchers');
  const v = vouchers.find(x => x.id === voucherId);
  if (!v) return res.json({ success: false, message: 'Voucher not found' });
  if (v.status !== 'unused') return res.json({ success: false, message: 'Voucher already sold or used' });

  v.status = 'sold';
  v.soldAt = new Date().toISOString();
  v.soldBy = req.user.id;
  v.buyerName = buyerName || '';
  v.buyerPhone = buyerPhone || '';
  v.paymentMethod = paymentMethod || 'cash';

  // Record sale
  const sales = read('sales');
  sales.push({
    id: uuidv4(),
    voucherId: v.id,
    code: v.code,
    planName: v.planName,
    price: v.price,
    soldBy: req.user.username,
    soldAt: v.soldAt,
    buyerName: v.buyerName,
    buyerPhone: v.buyerPhone,
    paymentMethod: v.paymentMethod,
  });

  write('vouchers', vouchers);
  write('sales', sales);
  res.json({ success: true, voucher: v });
});

// Delete voucher (admin only, unused only)
router.delete('/:id', requireAdmin, (req, res) => {
  let vouchers = read('vouchers');
  const v = vouchers.find(x => x.id === req.params.id);
  if (!v) return res.json({ success: false, message: 'Not found' });
  if (v.status !== 'unused') return res.json({ success: false, message: 'Can only delete unused vouchers' });
  vouchers = vouchers.filter(x => x.id !== req.params.id);
  write('vouchers', vouchers);
  res.json({ success: true });
});

// Stats
router.get('/stats', requireAuth, (req, res) => {
  const vouchers = read('vouchers');
  const sales = read('sales');
  const stats = {
    total: vouchers.length,
    unused: vouchers.filter(v => v.status === 'unused').length,
    sold: vouchers.filter(v => v.status === 'sold').length,
    active: vouchers.filter(v => v.status === 'active').length,
    expired: vouchers.filter(v => v.status === 'expired').length,
    depleted: vouchers.filter(v => v.status === 'depleted').length,
    revenue: sales.reduce((s, x) => s + x.price, 0),
    salesToday: sales.filter(s => s.soldAt.startsWith(new Date().toISOString().slice(0, 10))).length,
  };
  res.json(stats);
});

module.exports = router;
