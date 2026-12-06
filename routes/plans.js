const express = require('express');
const { v4: uuidv4 } = require('uuid');
const { read, write } = require('../data/db');
const { requireAdmin } = require('../middleware/auth');

const router = express.Router();

router.get('/', requireAdmin, (req, res) => {
  res.json(read('plans'));
});

router.post('/', requireAdmin, (req, res) => {
  const { name, duration, unit, price, dataLimitMB, color } = req.body;
  const plans = read('plans');
  const plan = {
    id: uuidv4(),
    name,
    duration: parseInt(duration),
    unit: unit || 'minutes',
    price: parseFloat(price),
    dataLimitMB: dataLimitMB ? parseInt(dataLimitMB) : null,
    color: color || '#3b82f6',
  };
  plans.push(plan);
  write('plans', plans);
  res.json({ success: true, plan });
});

router.put('/:id', requireAdmin, (req, res) => {
  const plans = read('plans');
  const idx = plans.findIndex(p => p.id === req.params.id);
  if (idx === -1) return res.json({ success: false });
  const { name, duration, unit, price, dataLimitMB, color } = req.body;
  plans[idx] = { ...plans[idx], name, duration: parseInt(duration), unit, price: parseFloat(price), dataLimitMB: dataLimitMB ? parseInt(dataLimitMB) : null, color };
  write('plans', plans);
  res.json({ success: true, plan: plans[idx] });
});

router.delete('/:id', requireAdmin, (req, res) => {
  let plans = read('plans');
  plans = plans.filter(p => p.id !== req.params.id);
  write('plans', plans);
  res.json({ success: true });
});

module.exports = router;
