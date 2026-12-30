const express = require('express');
const session = require('express-session');
const path = require('path');
const { initDb } = require('./database');

// Ensure data directory exists
const fs = require('fs');
if (!fs.existsSync(path.join(__dirname, 'data'))) {
  fs.mkdirSync(path.join(__dirname, 'data'));
}

initDb();

const app = express();
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

app.use(session({
  secret: process.env.SESSION_SECRET || 'hotspot-secret-change-me-in-production',
  resave: false,
  saveUninitialized: false,
  cookie: { maxAge: 8 * 60 * 60 * 1000 } // 8 hours
}));

// Static files
app.use(express.static(path.join(__dirname, 'public')));

// Routes
app.use('/admin', require('./routes/admin'));
app.use('/api/plans', require('./routes/plans'));
app.use('/api/vouchers', require('./routes/vouchers'));

// Root → captive portal
app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'portal.html'));
});

// 404
app.use((req, res) => {
  res.status(404).send('Not found');
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`HotSpot Voucher Manager running on http://localhost:${PORT}`);
  console.log(`Admin panel: http://localhost:${PORT}/admin`);
  console.log(`Default login: admin / admin123`);
});
