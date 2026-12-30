const express = require('express');
const router = express.Router();
const { v4: uuidv4 } = require('uuid');
const QRCode = require('qrcode');
const { db } = require('../database');
const { requireAdmin } = require('../middleware/auth');

function generateCode(length = 8) {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < length; i++) {
    if (i > 0 && i % 4 === 0) code += '-';
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

function getDurationMinutes(duration, unit) {
  switch (unit) {
    case 'hours': return duration * 60;
    case 'days': return duration * 1440;
    case 'weeks': return duration * 10080;
    default: return duration; // minutes
  }
}

// Get all vouchers (admin)
router.get('/', requireAdmin, (req, res) => {
  const { status, planId, search } = req.query;
  let vouchers = db.get('vouchers').value();
  const now = new Date();

  if (planId) vouchers = vouchers.filter(v => v.planId === planId);
  if (search) vouchers = vouchers.filter(v => v.code.includes(search.toUpperCase()));
  if (status === 'unused') vouchers = vouchers.filter(v => !v.usedAt);
  if (status === 'active') vouchers = vouchers.filter(v => {
    if (!v.usedAt) return false;
    const expiry = new Date(new Date(v.usedAt).getTime() + v.durationMinutes * 60000);
    return expiry > now;
  });
  if (status === 'expired') vouchers = vouchers.filter(v => {
    if (!v.usedAt) return false;
    const expiry = new Date(new Date(v.usedAt).getTime() + v.durationMinutes * 60000);
    return expiry <= now;
  });

  // Add computed status to each
  vouchers = vouchers.map(v => {
    let computedStatus = 'unused';
    if (v.usedAt) {
      const expiry = new Date(new Date(v.usedAt).getTime() + v.durationMinutes * 60000);
      computedStatus = expiry > now ? 'active' : 'expired';
    }
    return { ...v, status: computedStatus };
  });

  res.json(vouchers.reverse()); // newest first
});

// Generate vouchers (admin)
router.post('/generate', requireAdmin, (req, res) => {
  const { planId, quantity, customPrice, batchNote } = req.body;
  const plan = db.get('plans').find({ id: planId }).value();
  if (!plan) return res.status(400).json({ error: 'Invalid plan' });

  const qty = Math.min(parseInt(quantity) || 1, 500);
  const price = customPrice !== undefined ? parseFloat(customPrice) : plan.price;
  const durationMinutes = getDurationMinutes(plan.duration, plan.durationUnit);
  const generated = [];
  const batchId = uuidv4();

  for (let i = 0; i < qty; i++) {
    let code;
    do { code = generateCode(8); } while (db.get('vouchers').find({ code }).value());
    const voucher = {
      id: uuidv4(),
      code,
      planId: plan.id,
      planName: plan.name,
      durationMinutes,
      speed: plan.speed,
      price,
      batchId,
      batchNote: batchNote || '',
      createdAt: new Date().toISOString(),
      usedAt: null,
      deviceInfo: null
    };
    db.get('vouchers').push(voucher).write();
    generated.push(voucher);
  }

  res.json({ success: true, count: generated.length, batchId, vouchers: generated });
});

// Delete voucher (admin)
router.delete('/:id', requireAdmin, (req, res) => {
  const voucher = db.get('vouchers').find({ id: req.params.id }).value();
  if (!voucher) return res.status(404).json({ error: 'Voucher not found' });
  if (voucher.usedAt) return res.status(400).json({ error: 'Cannot delete a used voucher' });
  db.get('vouchers').remove({ id: req.params.id }).write();
  res.json({ success: true });
});

// Delete unused vouchers in batch
router.delete('/batch/:batchId', requireAdmin, (req, res) => {
  const removed = db.get('vouchers').remove(v => v.batchId === req.params.batchId && !v.usedAt).write();
  res.json({ success: true, removed: removed.length });
});

// Get QR code for a voucher
router.get('/:id/qr', requireAdmin, async (req, res) => {
  const voucher = db.get('vouchers').find({ id: req.params.id }).value();
  if (!voucher) return res.status(404).json({ error: 'Not found' });
  const qr = await QRCode.toDataURL(voucher.code);
  res.json({ qr, code: voucher.code });
});

// ---- Public endpoint: validate & activate voucher ----
router.post('/redeem', (req, res) => {
  const { code, deviceInfo } = req.body;
  if (!code) return res.status(400).json({ error: 'Code is required' });

  const voucher = db.get('vouchers').find({ code: code.toUpperCase().trim() });
  const v = voucher.value();
  if (!v) return res.status(404).json({ error: 'Invalid voucher code' });
  if (v.usedAt) {
    const expiry = new Date(new Date(v.usedAt).getTime() + v.durationMinutes * 60000);
    if (expiry > new Date()) {
      return res.json({
        success: true,
        alreadyActive: true,
        message: 'This voucher is already active',
        expiresAt: expiry.toISOString(),
        planName: v.planName,
        speed: v.speed
      });
    }
    return res.status(400).json({ error: 'This voucher has already been used and has expired' });
  }

  const now = new Date();
  voucher.assign({ usedAt: now.toISOString(), deviceInfo: deviceInfo || null }).write();
  const expiresAt = new Date(now.getTime() + v.durationMinutes * 60000);

  res.json({
    success: true,
    message: 'Voucher activated successfully!',
    planName: v.planName,
    speed: v.speed,
    durationMinutes: v.durationMinutes,
    expiresAt: expiresAt.toISOString()
  });
});

// Public: check voucher status
router.get('/check/:code', (req, res) => {
  const v = db.get('vouchers').find({ code: req.params.code.toUpperCase().trim() }).value();
  if (!v) return res.status(404).json({ error: 'Invalid code' });
  if (!v.usedAt) return res.json({ status: 'unused', planName: v.planName, speed: v.speed, durationMinutes: v.durationMinutes, price: v.price });
  const expiry = new Date(new Date(v.usedAt).getTime() + v.durationMinutes * 60000);
  const remaining = Math.max(0, expiry - new Date());
  res.json({
    status: expiry > new Date() ? 'active' : 'expired',
    planName: v.planName,
    speed: v.speed,
    expiresAt: expiry.toISOString(),
    remainingMs: remaining
  });
});

module.exports = router;
