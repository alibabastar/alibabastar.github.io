/* ============================================================
   app.js  –  Core data layer for WiFi Voucher System
   ============================================================ */

const DB_KEY = 'wvs_data';

const DEFAULT_DATA = {
  settings: {
    businessName: 'QuickWifi Hotspot',
    tagline: 'Fast & Reliable Internet Access',
    currency: 'KES',
    currencySymbol: 'KSh',
    adminPassword: 'admin123',
    portalMessage: 'Enter your voucher code to connect',
    contactInfo: '',
    logoEmoji: '📶',
  },
  packages: [
    { id: 'pkg_1', name: '30 Minutes', duration: 1800, data: null, speed: '2 Mbps', price: 10, color: '#0ea5e9', active: true },
    { id: 'pkg_2', name: '1 Hour',     duration: 3600, data: null, speed: '5 Mbps', price: 20, color: '#8b5cf6', active: true },
    { id: 'pkg_3', name: '3 Hours',    duration: 10800, data: null, speed: '5 Mbps', price: 50, color: '#f59e0b', active: true },
    { id: 'pkg_4', name: '1 Day',      duration: 86400, data: 1024, speed: '10 Mbps', price: 100, color: '#22c55e', active: true },
    { id: 'pkg_5', name: '1 Week',     duration: 604800, data: 5120, speed: '10 Mbps', price: 500, color: '#ef4444', active: true },
  ],
  vouchers: [],
  sales: [],
};

// ---- Storage ----
function loadDB() {
  try {
    const raw = localStorage.getItem(DB_KEY);
    if (!raw) return JSON.parse(JSON.stringify(DEFAULT_DATA));
    const db = JSON.parse(raw);
    // Merge new default keys if they don't exist
    if (!db.settings) db.settings = DEFAULT_DATA.settings;
    if (!db.sales) db.sales = [];
    return db;
  } catch {
    return JSON.parse(JSON.stringify(DEFAULT_DATA));
  }
}

function saveDB(db) {
  localStorage.setItem(DB_KEY, JSON.stringify(db));
}

// ---- Voucher Code Generator ----
function generateCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const seg = () => Array.from({ length: 4 }, () => chars[Math.floor(Math.random() * chars.length)]).join('');
  return `${seg()}-${seg()}-${seg()}`;
}

function generateBatch(packageId, count) {
  const db = loadDB();
  const pkg = db.packages.find(p => p.id === packageId);
  if (!pkg) return [];

  const existing = new Set(db.vouchers.map(v => v.code));
  const batch = [];
  let attempts = 0;

  while (batch.length < count && attempts < count * 10) {
    attempts++;
    const code = generateCode();
    if (!existing.has(code)) {
      existing.add(code);
      const voucher = {
        id: 'v_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7),
        code,
        packageId,
        status: 'unused',   // unused | active | expired
        createdAt: Date.now(),
        activatedAt: null,
        expiresAt: null,
        soldAt: null,
        deviceName: null,
        note: '',
      };
      db.vouchers.push(voucher);
      batch.push(voucher);
    }
  }

  saveDB(db);
  return batch;
}

// ---- Voucher Lookup ----
function findVoucher(code) {
  const db = loadDB();
  code = code.trim().toUpperCase();
  return db.vouchers.find(v => v.code === code) || null;
}

// ---- Voucher Activation ----
function activateVoucher(code, deviceName) {
  const db = loadDB();
  code = code.trim().toUpperCase();
  const v = db.vouchers.find(v => v.code === code);
  if (!v) return { ok: false, msg: 'Voucher not found. Please check the code and try again.' };
  if (v.status === 'active') {
    const pkg = db.packages.find(p => p.id === v.packageId);
    return { ok: true, reused: true, voucher: v, package: pkg };
  }
  if (v.status === 'expired') return { ok: false, msg: 'This voucher has already been used and has expired.' };

  const pkg = db.packages.find(p => p.id === v.packageId);
  if (!pkg) return { ok: false, msg: 'Invalid voucher package.' };

  const now = Date.now();
  v.status = 'active';
  v.activatedAt = now;
  v.expiresAt = now + pkg.duration * 1000;
  v.soldAt = v.soldAt || now;
  v.deviceName = deviceName || null;

  // log sale if first activation
  db.sales.push({
    id: 's_' + now,
    voucherId: v.id,
    code: v.code,
    packageId: pkg.id,
    packageName: pkg.name,
    price: pkg.price,
    soldAt: now,
    deviceName: v.deviceName,
  });

  saveDB(db);
  return { ok: true, reused: false, voucher: v, package: pkg };
}

// ---- Check & expire vouchers ----
function refreshExpired() {
  const db = loadDB();
  const now = Date.now();
  let changed = false;
  for (const v of db.vouchers) {
    if (v.status === 'active' && v.expiresAt && now > v.expiresAt) {
      v.status = 'expired';
      changed = true;
    }
  }
  if (changed) saveDB(db);
  return db;
}

// ---- Helpers ----
function formatDuration(seconds) {
  if (seconds < 60) return `${seconds}s`;
  if (seconds < 3600) return `${Math.floor(seconds / 60)} min`;
  if (seconds < 86400) return `${seconds / 3600} hr${seconds / 3600 !== 1 ? 's' : ''}`;
  const d = seconds / 86400;
  return `${d} day${d !== 1 ? 's' : ''}`;
}

function formatData(mb) {
  if (!mb) return 'Unlimited';
  if (mb >= 1024) return `${(mb / 1024).toFixed(1)} GB`;
  return `${mb} MB`;
}

function formatDate(ts) {
  if (!ts) return '-';
  return new Date(ts).toLocaleString();
}

function formatTimeLeft(expiresAt) {
  if (!expiresAt) return '-';
  const diff = expiresAt - Date.now();
  if (diff <= 0) return 'Expired';
  const h = Math.floor(diff / 3600000);
  const m = Math.floor((diff % 3600000) / 60000);
  const s = Math.floor((diff % 60000) / 1000);
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}m ${s}s`;
  return `${s}s`;
}

function getCurrency() {
  return loadDB().settings.currencySymbol || 'KSh';
}

// ---- Toast ----
function showToast(msg, type = 'info') {
  let container = document.getElementById('toast-container');
  if (!container) {
    container = document.createElement('div');
    container.id = 'toast-container';
    document.body.appendChild(container);
  }
  const icons = { success: '✅', error: '❌', info: 'ℹ️' };
  const toast = document.createElement('div');
  toast.className = `toast toast-${type}`;
  toast.innerHTML = `<span>${icons[type] || ''}</span> ${msg}`;
  container.appendChild(toast);
  setTimeout(() => {
    toast.classList.add('out');
    setTimeout(() => toast.remove(), 400);
  }, 3200);
}

// ---- Statistics ----
function getStats() {
  const db = refreshExpired();
  const vs = db.vouchers;
  const total = vs.length;
  const unused = vs.filter(v => v.status === 'unused').length;
  const active = vs.filter(v => v.status === 'active').length;
  const expired = vs.filter(v => v.status === 'expired').length;
  const revenue = db.sales.reduce((sum, s) => sum + (s.price || 0), 0);
  const todayStart = new Date(); todayStart.setHours(0, 0, 0, 0);
  const todayRevenue = db.sales.filter(s => s.soldAt >= todayStart.getTime()).reduce((sum, s) => sum + (s.price || 0), 0);
  const todaySales = db.sales.filter(s => s.soldAt >= todayStart.getTime()).length;
  return { total, unused, active, expired, revenue, todayRevenue, todaySales, packages: db.packages.length };
}
