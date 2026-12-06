const express = require('express');
const cookieParser = require('cookie-parser');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());
app.use(express.static(path.join(__dirname, 'public')));

// Routes
app.use('/', require('./routes/auth'));
app.use('/', require('./routes/portal'));
app.use('/api/vouchers', require('./routes/vouchers'));
app.use('/api/plans', require('./routes/plans'));
app.use('/api/sales', require('./routes/sales'));
app.use('/', require('./routes/pages'));

app.listen(PORT, () => {
  console.log(`HotspotPro running at http://localhost:${PORT}`);
  console.log('Admin: admin / admin123');
  console.log('Cashier: cashier / cashier123');
});
