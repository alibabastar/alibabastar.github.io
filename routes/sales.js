const express = require('express');
const { read } = require('../data/db');
const { requireAuth } = require('../middleware/auth');

const router = express.Router();

router.get('/', requireAuth, (req, res) => {
  const sales = read('sales');
  const { date, soldBy } = req.query;
  let list = sales;
  if (date) list = list.filter(s => s.soldAt.startsWith(date));
  if (soldBy) list = list.filter(s => s.soldBy === soldBy);
  list = list.sort((a, b) => new Date(b.soldAt) - new Date(a.soldAt));
  res.json(list);
});

router.get('/report', requireAuth, (req, res) => {
  const sales = read('sales');
  const today = new Date().toISOString().slice(0, 10);
  const thisMonth = new Date().toISOString().slice(0, 7);

  const byPlan = {};
  for (const s of sales) {
    if (!byPlan[s.planName]) byPlan[s.planName] = { count: 0, revenue: 0 };
    byPlan[s.planName].count++;
    byPlan[s.planName].revenue += s.price;
  }

  res.json({
    totalSales: sales.length,
    totalRevenue: sales.reduce((s, x) => s + x.price, 0),
    todaySales: sales.filter(s => s.soldAt.startsWith(today)).length,
    todayRevenue: sales.filter(s => s.soldAt.startsWith(today)).reduce((s, x) => s + x.price, 0),
    monthSales: sales.filter(s => s.soldAt.startsWith(thisMonth)).length,
    monthRevenue: sales.filter(s => s.soldAt.startsWith(thisMonth)).reduce((s, x) => s + x.price, 0),
    byPlan,
  });
});

module.exports = router;
