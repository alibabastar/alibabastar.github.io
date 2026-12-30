const express = require('express');
const router = express.Router();
const { v4: uuidv4 } = require('uuid');
const { db } = require('../database');
const { requireAdmin } = require('../middleware/auth');

// Get all plans
router.get('/', requireAdmin, (req, res) => {
  res.json(db.get('plans').value());
});

// Create plan
router.post('/', requireAdmin, (req, res) => {
  const { name, duration, durationUnit, price, speed } = req.body;
  if (!name || !duration || !price) {
    return res.status(400).json({ error: 'Name, duration, and price are required' });
  }
  const plan = {
    id: uuidv4(),
    name,
    duration: parseInt(duration),
    durationUnit: durationUnit || 'minutes',
    price: parseFloat(price),
    speed: speed || 'Unlimited',
    createdAt: new Date().toISOString()
  };
  db.get('plans').push(plan).write();
  res.json(plan);
});

// Update plan
router.put('/:id', requireAdmin, (req, res) => {
  const { name, duration, durationUnit, price, speed } = req.body;
  const plan = db.get('plans').find({ id: req.params.id });
  if (!plan.value()) return res.status(404).json({ error: 'Plan not found' });
  plan.assign({ name, duration: parseInt(duration), durationUnit, price: parseFloat(price), speed }).write();
  res.json(plan.value());
});

// Delete plan
router.delete('/:id', requireAdmin, (req, res) => {
  db.get('plans').remove({ id: req.params.id }).write();
  res.json({ success: true });
});

module.exports = router;
