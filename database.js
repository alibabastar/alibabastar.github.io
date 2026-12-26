const fs = require('fs');
const path = require('path');

const DB_FILE = path.join(__dirname, 'data.json');

const DEFAULT_DB = {
  settings: {
    businessName: 'My HotSpot',
    currency: 'USD',
    adminPassword: 'admin123',
    contactInfo: ''
  },
  packages: [
    { id: 'pkg_1', name: '1 Hour', duration: 60, price: 1.00, speed: '2 Mbps', active: true, createdAt: Date.now() },
    { id: 'pkg_2', name: '3 Hours', duration: 180, price: 2.50, speed: '2 Mbps', active: true, createdAt: Date.now() },
    { id: 'pkg_3', name: '1 Day', duration: 1440, price: 5.00, speed: '5 Mbps', active: true, createdAt: Date.now() },
    { id: 'pkg_4', name: '1 Week', duration: 10080, price: 20.00, speed: '5 Mbps', active: true, createdAt: Date.now() }
  ],
  vouchers: [],
  sales: []
};

function load() {
  if (!fs.existsSync(DB_FILE)) {
    fs.writeFileSync(DB_FILE, JSON.stringify(DEFAULT_DB, null, 2));
  }
  return JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
}

function save(db) {
  fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 2));
}

function getDb() {
  return load();
}

// Packages
function getPackages() {
  return load().packages;
}

function getPackage(id) {
  return load().packages.find(p => p.id === id);
}

function createPackage(pkg) {
  const db = load();
  db.packages.push(pkg);
  save(db);
  return pkg;
}

function updatePackage(id, updates) {
  const db = load();
  const idx = db.packages.findIndex(p => p.id === id);
  if (idx === -1) return null;
  db.packages[idx] = { ...db.packages[idx], ...updates };
  save(db);
  return db.packages[idx];
}

function deletePackage(id) {
  const db = load();
  const idx = db.packages.findIndex(p => p.id === id);
  if (idx === -1) return false;
  db.packages.splice(idx, 1);
  save(db);
  return true;
}

// Vouchers
function getVouchers(filter = {}) {
  const db = load();
  let vouchers = db.vouchers;
  if (filter.packageId) vouchers = vouchers.filter(v => v.packageId === filter.packageId);
  if (filter.status) vouchers = vouchers.filter(v => v.status === filter.status);
  return vouchers;
}

function getVoucher(code) {
  return load().vouchers.find(v => v.code === code);
}

function createVouchers(vouchers) {
  const db = load();
  db.vouchers.push(...vouchers);
  save(db);
  return vouchers;
}

function updateVoucher(code, updates) {
  const db = load();
  const idx = db.vouchers.findIndex(v => v.code === code);
  if (idx === -1) return null;
  db.vouchers[idx] = { ...db.vouchers[idx], ...updates };
  save(db);
  return db.vouchers[idx];
}

function deleteVouchers(ids) {
  const db = load();
  db.vouchers = db.vouchers.filter(v => !ids.includes(v.id));
  save(db);
}

// Sales / Redemptions
function recordSale(sale) {
  const db = load();
  db.sales.push(sale);
  save(db);
  return sale;
}

function getSales() {
  return load().sales;
}

// Settings
function getSettings() {
  return load().settings;
}

function updateSettings(updates) {
  const db = load();
  db.settings = { ...db.settings, ...updates };
  save(db);
  return db.settings;
}

module.exports = {
  getDb, getPackages, getPackage, createPackage, updatePackage, deletePackage,
  getVouchers, getVoucher, createVouchers, updateVoucher, deleteVouchers,
  recordSale, getSales, getSettings, updateSettings
};
