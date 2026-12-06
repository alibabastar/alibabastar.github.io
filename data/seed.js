// Run once: node data/seed.js
const fs = require('fs');
const path = require('path');
const bcrypt = require('bcryptjs');

const dataDir = __dirname;

const admin = {
  id: 'admin-1',
  username: 'admin',
  password: bcrypt.hashSync('admin123', 10),
  role: 'admin',
  createdAt: new Date().toISOString(),
};

const cashier = {
  id: 'cashier-1',
  username: 'cashier',
  password: bcrypt.hashSync('cashier123', 10),
  role: 'cashier',
  createdAt: new Date().toISOString(),
};

const plans = [
  { id: 'plan-1', name: '1 Hour',    duration: 60,    unit: 'minutes', price: 10,  dataLimitMB: 500,  color: '#3b82f6' },
  { id: 'plan-2', name: '3 Hours',   duration: 180,   unit: 'minutes', price: 25,  dataLimitMB: 1500, color: '#10b981' },
  { id: 'plan-3', name: '1 Day',     duration: 1440,  unit: 'minutes', price: 50,  dataLimitMB: 5000, color: '#f59e0b' },
  { id: 'plan-4', name: '1 Week',    duration: 10080, unit: 'minutes', price: 200, dataLimitMB: 20000, color: '#8b5cf6' },
  { id: 'plan-5', name: 'Unlimited', duration: 1440,  unit: 'minutes', price: 100, dataLimitMB: null,  color: '#ef4444' },
];

fs.writeFileSync(path.join(dataDir, 'users.json'),    JSON.stringify([admin, cashier], null, 2));
fs.writeFileSync(path.join(dataDir, 'plans.json'),    JSON.stringify(plans, null, 2));
fs.writeFileSync(path.join(dataDir, 'vouchers.json'), JSON.stringify([], null, 2));
fs.writeFileSync(path.join(dataDir, 'sessions.json'), JSON.stringify([], null, 2));
fs.writeFileSync(path.join(dataDir, 'sales.json'),    JSON.stringify([], null, 2));

console.log('Database seeded successfully.');
console.log('Admin login:   admin / admin123');
console.log('Cashier login: cashier / cashier123');
