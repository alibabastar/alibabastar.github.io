/* ============================================================
   admin.js  –  Admin panel logic for WiFi Voucher System
   ============================================================ */

let currentSection = 'dashboard';

// ---- Navigation ----
function showSection(id) {
  document.querySelectorAll('.page-section').forEach(s => s.classList.remove('active'));
  document.querySelectorAll('.nav-item').forEach(n => n.classList.remove('active'));
  const section = document.getElementById('section-' + id);
  if (section) section.classList.add('active');
  const navItem = document.querySelector(`[data-section="${id}"]`);
  if (navItem) navItem.classList.add('active');
  currentSection = id;

  const titles = {
    dashboard: 'Dashboard',
    packages: 'Packages',
    generate: 'Generate Vouchers',
    vouchers: 'All Vouchers',
    sales: 'Sales & Revenue',
    print: 'Print Vouchers',
    settings: 'Settings',
  };
  document.getElementById('page-title').textContent = titles[id] || id;
  closeSidebar();

  if (id === 'dashboard') renderDashboard();
  if (id === 'packages') renderPackages();
  if (id === 'vouchers') renderVouchers();
  if (id === 'sales') renderSales();
  if (id === 'generate') renderGenerateForm();
  if (id === 'print') renderPrint();
  if (id === 'settings') renderSettings();
}

// ---- Mobile sidebar ----
function openSidebar() {
  document.getElementById('sidebar').classList.add('open');
  document.getElementById('sidebar-overlay').classList.add('show');
}
function closeSidebar() {
  document.getElementById('sidebar').classList.remove('open');
  document.getElementById('sidebar-overlay').classList.remove('show');
}

// ---- Dashboard ----
function renderDashboard() {
  const stats = getStats();
  const db = loadDB();
  const sym = db.settings.currencySymbol || 'KSh';

  document.getElementById('stat-total').textContent = stats.total;
  document.getElementById('stat-unused').textContent = stats.unused;
  document.getElementById('stat-active').textContent = stats.active;
  document.getElementById('stat-expired').textContent = stats.expired;
  document.getElementById('stat-revenue').textContent = `${sym} ${stats.revenue.toLocaleString()}`;
  document.getElementById('stat-today-rev').textContent = `${sym} ${stats.todayRevenue.toLocaleString()}`;
  document.getElementById('stat-today-sales').textContent = stats.todaySales;
  document.getElementById('stat-packages').textContent = stats.packages;

  // Recent sales
  const sales = [...db.sales].sort((a, b) => b.soldAt - a.soldAt).slice(0, 8);
  const tbody = document.getElementById('recent-sales-body');
  if (sales.length === 0) {
    tbody.innerHTML = `<tr><td colspan="5" class="text-center text-muted" style="padding:24px">No sales yet</td></tr>`;
    return;
  }
  tbody.innerHTML = sales.map(s => `
    <tr>
      <td class="code-cell">${s.code}</td>
      <td>${s.packageName}</td>
      <td><strong>${sym} ${s.price}</strong></td>
      <td>${s.deviceName || '<span class="text-muted">-</span>'}</td>
      <td class="text-muted">${formatDate(s.soldAt)}</td>
    </tr>
  `).join('');
}

// ---- Packages ----
function renderPackages() {
  const db = loadDB();
  const sym = db.settings.currencySymbol || 'KSh';
  const container = document.getElementById('packages-container');

  if (db.packages.length === 0) {
    container.innerHTML = `<div class="empty-state"><div class="empty-icon">📦</div><p>No packages yet. Create one!</p></div>`;
    return;
  }

  container.innerHTML = db.packages.map(pkg => `
    <div class="package-card" id="pkg-card-${pkg.id}">
      <div class="package-card-top">
        <div>
          <div class="package-name">${pkg.name}</div>
          <span class="badge ${pkg.active ? 'badge-success' : 'badge-muted'}">${pkg.active ? 'Active' : 'Inactive'}</span>
        </div>
        <button class="pkg-delete-btn" onclick="deletePackage('${pkg.id}')" title="Delete">🗑</button>
      </div>
      <div class="package-price">${sym} ${pkg.price}<span> / voucher</span></div>
      <div class="package-details">
        ⏱ ${formatDuration(pkg.duration)}<br>
        💾 ${formatData(pkg.data)}<br>
        ⚡ ${pkg.speed || 'Shared'}
      </div>
      <div class="package-actions">
        <button class="btn btn-primary btn-sm" onclick="quickGenerate('${pkg.id}')">+ Generate</button>
        <button class="btn btn-outline btn-sm" onclick="editPackage('${pkg.id}')">Edit</button>
      </div>
    </div>
  `).join('');
}

function openPackageModal(editId) {
  const db = loadDB();
  const sym = db.settings.currencySymbol || 'KSh';
  const pkg = editId ? db.packages.find(p => p.id === editId) : null;
  document.getElementById('pkg-modal-title').textContent = pkg ? 'Edit Package' : 'New Package';
  document.getElementById('pkg-edit-id').value = editId || '';
  document.getElementById('pkg-name').value = pkg ? pkg.name : '';
  document.getElementById('pkg-duration').value = pkg ? pkg.duration : 3600;
  document.getElementById('pkg-data').value = pkg ? (pkg.data || '') : '';
  document.getElementById('pkg-speed').value = pkg ? (pkg.speed || '') : '';
  document.getElementById('pkg-price').value = pkg ? pkg.price : '';
  document.getElementById('pkg-currency-label').textContent = sym;
  document.getElementById('pkg-modal').classList.remove('hidden');
}

function editPackage(id) { openPackageModal(id); }
function quickGenerate(packageId) {
  document.getElementById('gen-package').value = packageId;
  showSection('generate');
}

function savePackage() {
  const name = document.getElementById('pkg-name').value.trim();
  const duration = parseInt(document.getElementById('pkg-duration').value, 10);
  const data = parseInt(document.getElementById('pkg-data').value, 10) || null;
  const speed = document.getElementById('pkg-speed').value.trim();
  const price = parseFloat(document.getElementById('pkg-price').value);
  const editId = document.getElementById('pkg-edit-id').value;

  if (!name || !duration || isNaN(price)) { showToast('Please fill all required fields', 'error'); return; }

  const db = loadDB();
  if (editId) {
    const pkg = db.packages.find(p => p.id === editId);
    if (pkg) { pkg.name = name; pkg.duration = duration; pkg.data = data; pkg.speed = speed; pkg.price = price; }
  } else {
    db.packages.push({ id: 'pkg_' + Date.now(), name, duration, data, speed, price, active: true });
  }
  saveDB(db);
  document.getElementById('pkg-modal').classList.add('hidden');
  renderPackages();
  showToast(editId ? 'Package updated!' : 'Package created!', 'success');
}

function deletePackage(id) {
  if (!confirm('Delete this package? Existing vouchers will not be affected.')) return;
  const db = loadDB();
  db.packages = db.packages.filter(p => p.id !== id);
  saveDB(db);
  renderPackages();
  showToast('Package deleted', 'info');
}

// ---- Generate Vouchers ----
function renderGenerateForm() {
  const db = loadDB();
  const sym = db.settings.currencySymbol || 'KSh';
  const sel = document.getElementById('gen-package');
  sel.innerHTML = db.packages.map(p => `<option value="${p.id}">${p.name} – ${sym} ${p.price}</option>`).join('');
  document.getElementById('gen-result').classList.add('hidden');
}

function generateVouchers() {
  const packageId = document.getElementById('gen-package').value;
  const count = parseInt(document.getElementById('gen-count').value, 10);
  if (!packageId || !count || count < 1 || count > 500) {
    showToast('Enter a count between 1 and 500', 'error'); return;
  }
  const btn = document.getElementById('gen-btn');
  btn.disabled = true; btn.textContent = 'Generating…';
  setTimeout(() => {
    const batch = generateBatch(packageId, count);
    btn.disabled = false; btn.textContent = '⚡ Generate Vouchers';
    if (!batch.length) { showToast('Failed to generate vouchers', 'error'); return; }
    const db = loadDB();
    const sym = db.settings.currencySymbol || 'KSh';
    const pkg = db.packages.find(p => p.id === packageId);
    document.getElementById('gen-result').classList.remove('hidden');
    document.getElementById('gen-summary').innerHTML = `
      <div class="alert alert-success">
        ✅ Generated <strong>${batch.length}</strong> vouchers for <strong>${pkg.name}</strong> package (${sym} ${pkg.price} each)
      </div>`;
    const pre = document.getElementById('gen-code-list');
    pre.textContent = batch.map(v => v.code).join('\n');
    showToast(`${batch.length} vouchers generated!`, 'success');
  }, 100);
}

function copyGeneratedCodes() {
  const text = document.getElementById('gen-code-list').textContent;
  navigator.clipboard.writeText(text).then(() => showToast('Codes copied to clipboard!', 'success'));
}

function printGeneratedVouchers() {
  const packageId = document.getElementById('gen-package').value;
  const codes = document.getElementById('gen-code-list').textContent.trim().split('\n');
  if (!codes.length) return;
  const db = loadDB();
  const sym = db.settings.currencySymbol || 'KSh';
  const pkg = db.packages.find(p => p.id === packageId);
  const win = window.open('', '_blank');
  win.document.write(`
    <!DOCTYPE html><html><head><title>Vouchers</title>
    <style>
      body { font-family: Arial, sans-serif; padding: 20px; }
      .grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; }
      .ticket { border: 2px dashed #ccc; border-radius: 10px; padding: 14px; text-align: center; page-break-inside: avoid; }
      .biz { font-size: 11px; color: #666; text-transform: uppercase; letter-spacing: 1px; margin-bottom: 4px; }
      .pkg { font-size: 13px; font-weight: bold; margin-bottom: 2px; }
      .code { font-family: 'Courier New', monospace; font-size: 18px; font-weight: 900; letter-spacing: 2px; margin: 8px 0; }
      .info { font-size: 11px; color: #555; line-height: 1.6; }
      .price { font-size: 20px; font-weight: 900; color: #0369a1; }
      @media print { .no-print { display: none; } }
    </style></head><body>
    <div class="no-print" style="margin-bottom:16px">
      <button onclick="window.print()">🖨 Print</button>
      <button onclick="window.close()">Close</button>
    </div>
    <div class="grid">
    ${codes.map(code => `
      <div class="ticket">
        <div class="biz">${db.settings.businessName}</div>
        <div class="pkg">${pkg.name}</div>
        <div class="code">${code}</div>
        <div class="info">
          ⏱ ${formatDuration(pkg.duration)} &nbsp;|&nbsp; 💾 ${formatData(pkg.data)}<br>
          ⚡ ${pkg.speed || 'Shared bandwidth'}
        </div>
        <div class="price">${sym} ${pkg.price}</div>
      </div>`).join('')}
    </div></body></html>`);
  win.document.close();
}

// ---- Vouchers List ----
let voucherFilter = { status: '', package: '', search: '' };

function renderVouchers() {
  const db = refreshExpired();
  const sym = db.settings.currencySymbol || 'KSh';

  // populate package filter
  const pkgFilter = document.getElementById('filter-pkg');
  pkgFilter.innerHTML = `<option value="">All Packages</option>` +
    db.packages.map(p => `<option value="${p.id}">${p.name}</option>`).join('');

  applyVoucherFilter();
}

function applyVoucherFilter() {
  const db = loadDB();
  const sym = db.settings.currencySymbol || 'KSh';
  const statusF = document.getElementById('filter-status').value;
  const pkgF = document.getElementById('filter-pkg').value;
  const searchF = document.getElementById('filter-search').value.trim().toUpperCase();

  let vs = [...db.vouchers];
  if (statusF) vs = vs.filter(v => v.status === statusF);
  if (pkgF) vs = vs.filter(v => v.packageId === pkgF);
  if (searchF) vs = vs.filter(v => v.code.includes(searchF));

  vs.sort((a, b) => b.createdAt - a.createdAt);

  document.getElementById('voucher-count').textContent = `${vs.length} voucher${vs.length !== 1 ? 's' : ''}`;

  const tbody = document.getElementById('vouchers-tbody');
  if (!vs.length) {
    tbody.innerHTML = `<tr><td colspan="6" class="text-center text-muted" style="padding:32px">No vouchers found</td></tr>`;
    return;
  }

  tbody.innerHTML = vs.slice(0, 200).map(v => {
    const pkg = db.packages.find(p => p.id === v.packageId);
    const statusBadge = {
      unused: '<span class="badge badge-primary">Unused</span>',
      active: '<span class="badge badge-success">Active</span>',
      expired: '<span class="badge badge-muted">Expired</span>',
    }[v.status] || '';
    const timeLeft = v.status === 'active' ? `<br><small style="color:var(--success)">${formatTimeLeft(v.expiresAt)} left</small>` : '';
    return `
      <tr>
        <td class="code-cell">${v.code}</td>
        <td>${pkg ? pkg.name : '<em>Deleted</em>'}</td>
        <td>${pkg ? `${sym} ${pkg.price}` : '-'}</td>
        <td>${statusBadge}${timeLeft}</td>
        <td class="text-muted">${formatDate(v.createdAt)}</td>
        <td>
          <button class="btn btn-sm btn-danger" onclick="deleteVoucher('${v.id}')">Delete</button>
        </td>
      </tr>`;
  }).join('');
}

function deleteVoucher(id) {
  if (!confirm('Delete this voucher?')) return;
  const db = loadDB();
  db.vouchers = db.vouchers.filter(v => v.id !== id);
  saveDB(db);
  renderVouchers();
  showToast('Voucher deleted', 'info');
}

function deleteAllExpired() {
  if (!confirm('Delete all expired vouchers? This cannot be undone.')) return;
  const db = loadDB();
  const before = db.vouchers.length;
  db.vouchers = db.vouchers.filter(v => v.status !== 'expired');
  saveDB(db);
  const removed = before - db.vouchers.length;
  renderVouchers();
  showToast(`Removed ${removed} expired vouchers`, 'success');
}

// ---- Sales ----
function renderSales() {
  const db = loadDB();
  const sym = db.settings.currencySymbol || 'KSh';
  const sales = [...db.sales].sort((a, b) => b.soldAt - a.soldAt);

  // stats
  const total = sales.reduce((sum, s) => sum + (s.price || 0), 0);
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const todayRev = sales.filter(s => s.soldAt >= today.getTime()).reduce((sum, s) => sum + (s.price || 0), 0);
  const thisMonth = new Date(); thisMonth.setDate(1); thisMonth.setHours(0, 0, 0, 0);
  const monthRev = sales.filter(s => s.soldAt >= thisMonth.getTime()).reduce((sum, s) => sum + (s.price || 0), 0);

  document.getElementById('sales-total-rev').textContent = `${sym} ${total.toLocaleString()}`;
  document.getElementById('sales-today-rev').textContent = `${sym} ${todayRev.toLocaleString()}`;
  document.getElementById('sales-month-rev').textContent = `${sym} ${monthRev.toLocaleString()}`;
  document.getElementById('sales-total-count').textContent = sales.length;

  // per-package breakdown
  const pkgTotals = {};
  for (const s of sales) {
    if (!pkgTotals[s.packageName]) pkgTotals[s.packageName] = { count: 0, rev: 0 };
    pkgTotals[s.packageName].count++;
    pkgTotals[s.packageName].rev += s.price || 0;
  }
  const breakdownEl = document.getElementById('pkg-breakdown');
  if (Object.keys(pkgTotals).length === 0) {
    breakdownEl.innerHTML = '<div class="text-muted text-center" style="padding:16px">No sales yet</div>';
  } else {
    const maxRev = Math.max(...Object.values(pkgTotals).map(v => v.rev));
    breakdownEl.innerHTML = Object.entries(pkgTotals).map(([name, data]) => `
      <div style="margin-bottom:14px">
        <div class="flex justify-between" style="margin-bottom:4px; font-size:13px">
          <span style="font-weight:600">${name}</span>
          <span>${sym} ${data.rev.toLocaleString()} <span class="text-muted">(${data.count} sold)</span></span>
        </div>
        <div class="progress-bar-wrap"><div class="progress-bar" style="width:${maxRev ? (data.rev/maxRev*100) : 0}%"></div></div>
      </div>`).join('');
  }

  // table
  const tbody = document.getElementById('sales-tbody');
  if (!sales.length) {
    tbody.innerHTML = `<tr><td colspan="5" class="text-center text-muted" style="padding:24px">No sales recorded</td></tr>`;
    return;
  }
  tbody.innerHTML = sales.slice(0, 100).map(s => `
    <tr>
      <td class="code-cell">${s.code}</td>
      <td>${s.packageName}</td>
      <td><strong>${sym} ${s.price}</strong></td>
      <td>${s.deviceName || '<span class="text-muted">-</span>'}</td>
      <td class="text-muted">${formatDate(s.soldAt)}</td>
    </tr>`).join('');
}

// ---- Print Section ----
function renderPrint() {
  const db = loadDB();
  const sel = document.getElementById('print-pkg-filter');
  sel.innerHTML = `<option value="">All Packages</option>` +
    db.packages.map(p => `<option value="${p.id}">${p.name}</option>`).join('');
  applyPrintFilter();
}

function applyPrintFilter() {
  const db = loadDB();
  const sym = db.settings.currencySymbol || 'KSh';
  const pkgF = document.getElementById('print-pkg-filter').value;
  const statusF = document.getElementById('print-status-filter').value;

  let vs = db.vouchers.filter(v => {
    if (pkgF && v.packageId !== pkgF) return false;
    if (statusF && v.status !== statusF) return false;
    return true;
  }).slice(0, 50);

  const grid = document.getElementById('print-grid');
  if (!vs.length) {
    grid.innerHTML = '<div class="empty-state"><div class="empty-icon">🎫</div><p>No vouchers to show</p></div>';
    return;
  }
  grid.innerHTML = vs.map(v => {
    const pkg = db.packages.find(p => p.id === v.packageId);
    if (!pkg) return '';
    return `
      <div class="voucher-ticket">
        <div class="pkg-name">${db.settings.businessName}</div>
        <div style="font-size:12px; color:var(--text-muted); margin-bottom:4px">${pkg.name}</div>
        <div class="vcode">${v.code}</div>
        <div class="pkg-info">
          ⏱ ${formatDuration(pkg.duration)} &nbsp;|&nbsp; 💾 ${formatData(pkg.data)}<br>
          ⚡ ${pkg.speed || 'Shared bandwidth'}
        </div>
        <div class="price-tag">${sym} ${pkg.price}</div>
      </div>`;
  }).join('');
}

function printVouchers() {
  window.print();
}

// ---- Settings ----
function renderSettings() {
  const db = loadDB();
  const s = db.settings;
  document.getElementById('set-biz-name').value = s.businessName || '';
  document.getElementById('set-tagline').value = s.tagline || '';
  document.getElementById('set-portal-msg').value = s.portalMessage || '';
  document.getElementById('set-currency').value = s.currency || 'KES';
  document.getElementById('set-currency-sym').value = s.currencySymbol || 'KSh';
  document.getElementById('set-contact').value = s.contactInfo || '';
  document.getElementById('set-logo-emoji').value = s.logoEmoji || '📶';
}

function saveSettings() {
  const db = loadDB();
  db.settings.businessName = document.getElementById('set-biz-name').value.trim() || db.settings.businessName;
  db.settings.tagline = document.getElementById('set-tagline').value.trim();
  db.settings.portalMessage = document.getElementById('set-portal-msg').value.trim();
  db.settings.currency = document.getElementById('set-currency').value.trim();
  db.settings.currencySymbol = document.getElementById('set-currency-sym').value.trim();
  db.settings.contactInfo = document.getElementById('set-contact').value.trim();
  db.settings.logoEmoji = document.getElementById('set-logo-emoji').value.trim() || '📶';
  saveDB(db);
  showToast('Settings saved!', 'success');
}

function changeAdminPassword() {
  const current = document.getElementById('set-current-pwd').value;
  const newPwd = document.getElementById('set-new-pwd').value;
  const confirm = document.getElementById('set-confirm-pwd').value;
  const db = loadDB();
  if (current !== db.settings.adminPassword) { showToast('Current password is wrong', 'error'); return; }
  if (!newPwd || newPwd.length < 4) { showToast('New password must be at least 4 characters', 'error'); return; }
  if (newPwd !== confirm) { showToast('Passwords do not match', 'error'); return; }
  db.settings.adminPassword = newPwd;
  saveDB(db);
  document.getElementById('set-current-pwd').value = '';
  document.getElementById('set-new-pwd').value = '';
  document.getElementById('set-confirm-pwd').value = '';
  showToast('Password changed!', 'success');
}

function exportData() {
  const db = loadDB();
  const json = JSON.stringify(db, null, 2);
  const blob = new Blob([json], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `wvs-backup-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
}

function importData(e) {
  const file = e.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = (ev) => {
    try {
      const data = JSON.parse(ev.target.result);
      if (!data.vouchers || !data.settings) throw new Error('Invalid file');
      if (!confirm(`Import will replace all data. ${data.vouchers.length} vouchers found. Continue?`)) return;
      saveDB(data);
      showToast('Data imported successfully!', 'success');
      showSection('dashboard');
    } catch {
      showToast('Invalid backup file', 'error');
    }
  };
  reader.readAsText(file);
  e.target.value = '';
}

function resetAllData() {
  if (!confirm('⚠️ This will delete ALL vouchers, sales, and reset settings. This cannot be undone.\n\nType "RESET" to confirm.')) return;
  const word = prompt('Type RESET to confirm:');
  if (word !== 'RESET') { showToast('Reset cancelled', 'info'); return; }
  localStorage.removeItem(DB_KEY);
  showToast('All data has been reset', 'info');
  setTimeout(() => location.reload(), 1000);
}

// ---- Login ----
function checkLogin() {
  if (sessionStorage.getItem('wvs_admin_auth') === '1') return true;
  document.getElementById('admin-app').classList.add('hidden');
  document.getElementById('login-screen').classList.remove('hidden');
  return false;
}

function doLogin() {
  const pwd = document.getElementById('login-pwd').value;
  const db = loadDB();
  const err = document.getElementById('login-error');
  if (pwd === db.settings.adminPassword) {
    sessionStorage.setItem('wvs_admin_auth', '1');
    document.getElementById('login-screen').classList.add('hidden');
    document.getElementById('admin-app').classList.remove('hidden');
    showSection('dashboard');
  } else {
    err.textContent = 'Incorrect password. Try again.';
    err.classList.remove('hidden');
    document.getElementById('login-pwd').value = '';
  }
}

function doLogout() {
  if (!confirm('Logout from admin panel?')) return;
  sessionStorage.removeItem('wvs_admin_auth');
  document.getElementById('admin-app').classList.add('hidden');
  document.getElementById('login-screen').classList.remove('hidden');
  document.getElementById('login-pwd').value = '';
  document.getElementById('login-error').classList.add('hidden');
}

// ---- Init ----
document.addEventListener('DOMContentLoaded', () => {
  checkLogin();
  document.getElementById('login-pwd').addEventListener('keydown', e => {
    if (e.key === 'Enter') doLogin();
  });
  // Auto-refresh active voucher timers every 60s
  setInterval(() => {
    if (currentSection === 'vouchers') applyVoucherFilter();
    if (currentSection === 'dashboard') renderDashboard();
  }, 60000);
});
