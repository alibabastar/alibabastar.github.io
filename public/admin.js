'use strict';
const $ = id => document.getElementById(id);
let currentPage = 'dashboard';
let packages = [];
let editingPkgId = null;
let sellVoucherId = null;

// --- Utilities ---
function fmt(n, dec = 0) { return Number(n || 0).toFixed(dec); }
function fmtMoney(n) { return '$' + Number(n || 0).toFixed(2); }
function fmtDate(d) { if (!d) return '-'; return new Date(d).toLocaleString(); }
function fmtDuration(h) {
  if (h < 24) return h + 'h';
  if (h < 168) return (h / 24) + 'd';
  if (h < 720) return (h / 168).toFixed(1) + 'w';
  return (h / 720).toFixed(1) + 'mo';
}
function fmtData(mb) { if (!mb) return 'Unlimited'; if (mb < 1024) return mb + ' MB'; return (mb / 1024).toFixed(1) + ' GB'; }

async function api(url, options = {}) {
  const r = await fetch(url, {
    headers: { 'Content-Type': 'application/json' },
    ...options,
    body: options.body ? JSON.stringify(options.body) : undefined
  });
  return r.json();
}

function showAlert(id, msg, type = 'error') {
  const el = $(id);
  if (!el) return;
  el.textContent = msg;
  el.className = 'alert alert-' + type + ' show';
  setTimeout(() => { el.className = 'alert'; }, 4000);
}

// --- Auth ---
$('loginForm').addEventListener('submit', async e => {
  e.preventDefault();
  const r = await api('/api/login', { method: 'POST', body: { username: $('loginUser').value, password: $('loginPass').value } });
  if (r.error) { showAlert('loginAlert', r.error); return; }
  $('loginScreen').style.display = 'none';
  $('appShell').style.display = 'flex';
  $('sidebarUser').textContent = '👤 ' + r.username;
  loadPackages();
  navigate('dashboard');
});

$('logoutBtn').addEventListener('click', async () => {
  await api('/api/logout', { method: 'POST' });
  location.reload();
});

// Auto-check session
(async () => {
  const r = await api('/api/me');
  if (!r.error) {
    $('loginScreen').style.display = 'none';
    $('appShell').style.display = 'flex';
    $('sidebarUser').textContent = '👤 ' + r.username;
    loadPackages();
    navigate('dashboard');
  }
})();

// --- Navigation ---
document.querySelectorAll('.nav-item').forEach(el => {
  el.addEventListener('click', () => navigate(el.dataset.page));
});

function navigate(page) {
  currentPage = page;
  document.querySelectorAll('.nav-item').forEach(el => {
    el.classList.toggle('active', el.dataset.page === page);
  });
  const titles = { dashboard: 'Dashboard', vouchers: 'Vouchers', generate: 'Generate Vouchers', packages: 'Packages', print: 'Print Vouchers', settings: 'Settings' };
  $('pageTitle').textContent = titles[page] || page;
  $('topbarActions').innerHTML = '';
  const renders = { dashboard: renderDashboard, vouchers: renderVouchers, generate: renderGenerate, packages: renderPackages, print: renderPrint, settings: renderSettings };
  if (renders[page]) renders[page]();
}

// --- Packages loader ---
async function loadPackages() {
  const r = await api('/api/packages');
  if (Array.isArray(r)) packages = r;
}

// --- Dashboard ---
async function renderDashboard() {
  $('content').innerHTML = '<div style="color:var(--text-muted);text-align:center;padding:40px">Loading...</div>';
  const s = await api('/api/stats');
  $('content').innerHTML = `
    <div class="stats-grid">
      <div class="stat-card">
        <div class="stat-value">${s.totalVouchers}</div>
        <div class="stat-label">Total Vouchers</div>
        <div class="stat-icon">🎫</div>
      </div>
      <div class="stat-card green">
        <div class="stat-value">${s.unusedVouchers}</div>
        <div class="stat-label">Unused (Ready)</div>
        <div class="stat-icon">✅</div>
      </div>
      <div class="stat-card orange">
        <div class="stat-value">${s.soldVouchers}</div>
        <div class="stat-label">Sold</div>
        <div class="stat-icon">🛒</div>
      </div>
      <div class="stat-card red">
        <div class="stat-value">${fmtMoney(s.totalRevenue)}</div>
        <div class="stat-label">Total Revenue</div>
        <div class="stat-icon">💰</div>
      </div>
      <div class="stat-card">
        <div class="stat-value">${fmtMoney(s.todayRevenue)}</div>
        <div class="stat-label">Today's Revenue</div>
        <div class="stat-icon">📅</div>
      </div>
      <div class="stat-card green">
        <div class="stat-value">${s.activePackages}</div>
        <div class="stat-label">Active Packages</div>
        <div class="stat-icon">📦</div>
      </div>
    </div>
    <div class="card">
      <div class="card-header"><h2>Recent Sales</h2></div>
      ${s.recentSales.length === 0 ? '<p style="color:var(--text-muted);text-align:center;padding:20px">No sales yet</p>' : `
      <div class="table-wrap">
        <table>
          <thead><tr><th>Code</th><th>Package</th><th>Price</th><th>Buyer</th><th>Sold At</th></tr></thead>
          <tbody>${s.recentSales.map(r => `
            <tr>
              <td><code style="font-weight:700;color:var(--primary)">${r.code}</code></td>
              <td>${r.package_name}</td>
              <td>${fmtMoney(r.sale_price)}</td>
              <td>${r.buyer_name || '-'}</td>
              <td>${fmtDate(r.sold_at)}</td>
            </tr>`).join('')}
          </tbody>
        </table>
      </div>`}
    </div>`;
}

// --- Vouchers ---
let voucherFilter = { status: '', package_id: '', search: '' };
async function renderVouchers() {
  $('content').innerHTML = `
    <div class="filter-bar no-print">
      <input type="text" id="vSearch" placeholder="Search code..." value="${voucherFilter.search}" style="flex:1;min-width:140px">
      <select id="vStatus">
        <option value="">All Status</option>
        <option value="unused">Unused</option>
        <option value="sold">Sold</option>
        <option value="used">Used</option>
      </select>
      <select id="vPackage"><option value="">All Packages</option>${packages.map(p => `<option value="${p.id}">${p.name}</option>`).join('')}</select>
      <button class="btn btn-primary btn-sm" onclick="loadVouchers()">🔍 Filter</button>
    </div>
    <div class="card">
      <div class="card-header">
        <h2>Vouchers</h2>
        <button class="btn btn-primary btn-sm" onclick="navigate('generate')">⚡ Generate More</button>
      </div>
      <div id="voucherTableWrap"><div style="text-align:center;padding:40px;color:var(--text-muted)">Loading...</div></div>
    </div>`;
  $('vStatus').value = voucherFilter.status;
  $('vPackage').value = voucherFilter.package_id;
  $('vSearch').addEventListener('keydown', e => { if (e.key === 'Enter') loadVouchers(); });
  loadVouchers();
}

async function loadVouchers() {
  if ($('vSearch')) voucherFilter.search = $('vSearch').value;
  if ($('vStatus')) voucherFilter.status = $('vStatus').value;
  if ($('vPackage')) voucherFilter.package_id = $('vPackage').value;
  const params = new URLSearchParams({ limit: 100, ...voucherFilter });
  const r = await api('/api/vouchers?' + params);
  const wrap = $('voucherTableWrap');
  if (!wrap) return;
  if (!r.vouchers || r.vouchers.length === 0) { wrap.innerHTML = '<p style="color:var(--text-muted);text-align:center;padding:40px">No vouchers found</p>'; return; }
  wrap.innerHTML = `
    <div class="table-wrap">
      <table>
        <thead><tr><th>Code</th><th>Package</th><th>Status</th><th>Price</th><th>Buyer</th><th>Created</th><th>Actions</th></tr></thead>
        <tbody>${r.vouchers.map(v => `
          <tr>
            <td><code style="font-weight:700;color:var(--primary);font-size:13px">${v.code}</code></td>
            <td>${v.package_name}<br><small style="color:var(--text-muted)">${fmtDuration(v.duration_hours)}</small></td>
            <td><span class="badge badge-${v.status}">${v.status.toUpperCase()}</span></td>
            <td>${v.sale_price ? fmtMoney(v.sale_price) : fmtMoney(v.price)}</td>
            <td>${v.buyer_name || '-'}</td>
            <td style="font-size:12px">${fmtDate(v.created_at)}</td>
            <td>
              ${v.status === 'unused' ? `<button class="btn btn-success btn-sm" onclick="openSellModal(${v.id},'${v.code}',${v.package_price})">💰 Sell</button> ` : ''}
              ${v.status === 'unused' ? `<button class="btn btn-danger btn-sm" onclick="deleteVoucher(${v.id})">🗑</button>` : ''}
            </td>
          </tr>`).join('')}
        </tbody>
      </table>
      <div style="padding:12px 16px;color:var(--text-muted);font-size:13px">Showing ${r.vouchers.length} of ${r.total} vouchers</div>
    </div>`;
}

function openSellModal(id, code, price) {
  sellVoucherId = id;
  $('sellVoucherCode').textContent = code;
  $('sellPrice').value = price || '';
  $('sellBuyer').value = '';
  $('sellNote').value = '';
  $('sellModal').classList.add('open');
}
$('sellModalCancel').onclick = () => $('sellModal').classList.remove('open');
$('sellModalSave').onclick = async () => {
  const r = await api('/api/vouchers/' + sellVoucherId + '/sell', { method: 'POST', body: { buyer_name: $('sellBuyer').value, sale_price: $('sellPrice').value, buyer_note: $('sellNote').value } });
  $('sellModal').classList.remove('open');
  if (r.success) loadVouchers();
};

async function deleteVoucher(id) {
  if (!confirm('Delete this unused voucher?')) return;
  await api('/api/vouchers/' + id + '/delete', { method: 'POST' });
  loadVouchers();
}

// --- Generate ---
async function renderGenerate() {
  $('content').innerHTML = `
    <div class="card" style="max-width:520px;margin:0 auto">
      <div class="card-header"><h2>⚡ Generate Vouchers</h2></div>
      <div id="genAlert" class="alert"></div>
      <div class="form-group">
        <label>Package</label>
        <select id="genPkg">${packages.filter(p=>p.active).map(p=>`<option value="${p.id}">${p.name} — ${fmtMoney(p.price)} / ${fmtDuration(p.duration_hours)}</option>`).join('')}</select>
      </div>
      <div class="form-group">
        <label>Quantity (max 500)</label>
        <input type="number" id="genQty" value="10" min="1" max="500">
      </div>
      <button class="btn btn-primary btn-block" id="genBtn" onclick="doGenerate()">⚡ Generate Vouchers</button>
      <div id="genResult" style="margin-top:20px"></div>
    </div>`;
}

async function doGenerate() {
  const pkg_id = $('genPkg').value;
  const qty = parseInt($('genQty').value) || 1;
  $('genBtn').disabled = true;
  $('genBtn').textContent = 'Generating...';
  const r = await api('/api/vouchers/generate', { method: 'POST', body: { package_id: pkg_id, quantity: qty } });
  $('genBtn').disabled = false;
  $('genBtn').textContent = '⚡ Generate Vouchers';
  if (r.error) { showAlert('genAlert', r.error); return; }
  showAlert('genAlert', `✅ Generated ${r.generated} vouchers successfully!`, 'success');
  $('genResult').innerHTML = `<div class="card" style="background:var(--bg)">
    <div style="font-weight:600;margin-bottom:12px">Generated Codes:</div>
    <div style="display:flex;flex-wrap:wrap;gap:8px">
      ${r.codes.map(c=>`<code style="background:white;border:1px solid var(--border);padding:4px 10px;border-radius:6px;font-weight:700;color:var(--primary)">${c}</code>`).join('')}
    </div>
  </div>`;
}

// --- Packages ---
function renderPackages() {
  $('content').innerHTML = `
    <div style="text-align:right;margin-bottom:16px">
      <button class="btn btn-primary" onclick="openPackageModal()">➕ Add Package</button>
    </div>
    <div id="pkgsWrap"><div style="text-align:center;padding:40px;color:var(--text-muted)">Loading...</div></div>`;
  loadPackagesList();
}

async function loadPackagesList() {
  await loadPackages();
  const wrap = $('pkgsWrap');
  if (!wrap) return;
  wrap.innerHTML = `
    <div class="card">
      <div class="table-wrap">
        <table>
          <thead><tr><th>Name</th><th>Duration</th><th>Data</th><th>Price</th><th>Status</th><th>Actions</th></tr></thead>
          <tbody>${packages.map(p=>`
            <tr>
              <td><strong>${p.name}</strong><br><small style="color:var(--text-muted)">${p.description||''}</small></td>
              <td>${fmtDuration(p.duration_hours)}</td>
              <td>${fmtData(p.data_limit_mb)}</td>
              <td><strong>${fmtMoney(p.price)}</strong></td>
              <td><span class="badge badge-${p.active?'active':'inactive'}">${p.active?'Active':'Inactive'}</span></td>
              <td><button class="btn btn-outline btn-sm" onclick="editPackage(${p.id})">✏️ Edit</button></td>
            </tr>`).join('')}
          </tbody>
        </table>
      </div>
    </div>`;
}

function openPackageModal(id) {
  editingPkgId = id || null;
  $('packageModalTitle').textContent = id ? 'Edit Package' : 'Add Package';
  $('pkgActiveGroup').style.display = id ? 'block' : 'none';
  if (id) {
    const p = packages.find(x => x.id == id);
    $('pkgName').value = p.name; $('pkgDuration').value = p.duration_hours;
    $('pkgData').value = p.data_limit_mb; $('pkgPrice').value = p.price;
    $('pkgDesc').value = p.description || ''; $('pkgActive').checked = !!p.active;
  } else {
    $('pkgName').value = ''; $('pkgDuration').value = ''; $('pkgData').value = '0';
    $('pkgPrice').value = ''; $('pkgDesc').value = '';
  }
  $('packageModal').classList.add('open');
}

function editPackage(id) { openPackageModal(id); }

$('packageModalCancel').onclick = () => $('packageModal').classList.remove('open');
$('packageModalSave').onclick = async () => {
  const body = { name: $('pkgName').value, duration_hours: $('pkgDuration').value, data_limit_mb: $('pkgData').value, price: $('pkgPrice').value, description: $('pkgDesc').value, active: $('pkgActive').checked };
  if (!body.name || !body.duration_hours || !body.price) { alert('Name, duration, and price are required'); return; }
  let r;
  if (editingPkgId) r = await api('/api/packages/' + editingPkgId, { method: 'PUT', body });
  else r = await api('/api/packages', { method: 'POST', body });
  $('packageModal').classList.remove('open');
  if (r.success || r.id) { await loadPackages(); loadPackagesList(); }
};

// --- Print ---
async function renderPrint() {
  $('topbarActions').innerHTML = '<button class="btn btn-primary btn-sm" onclick="window.print()">🖨️ Print</button>';
  $('content').innerHTML = `
    <div class="filter-bar no-print">
      <select id="printPkg"><option value="">All Packages</option>${packages.map(p=>`<option value="${p.id}">${p.name}</option>`).join('')}</select>
      <select id="printStatus"><option value="unused">Unused Only</option><option value="">All</option></select>
      <input type="number" id="printLimit" value="20" min="1" max="200" style="width:80px" placeholder="Max">
      <button class="btn btn-primary btn-sm" onclick="loadPrintVouchers()">Load</button>
    </div>
    <div id="printArea"></div>`;
  loadPrintVouchers();
}

async function loadPrintVouchers() {
  const params = new URLSearchParams({ limit: $('printLimit').value || 20, status: $('printStatus').value, package_id: $('printPkg').value });
  const r = await api('/api/vouchers?' + params);
  if (!r.vouchers) return;
  $('printArea').innerHTML = `<div class="voucher-print-grid">${r.vouchers.map(v=>`
    <div class="voucher-ticket">
      <div class="pkg-name">📡 WiFi Voucher</div>
      <div class="pkg-name" style="margin-top:4px">${v.package_name}</div>
      <div class="code">${v.code}</div>
      <div class="details">
        ⏱ ${fmtDuration(v.duration_hours)} Access<br>
        📶 ${fmtData(v.data_limit_mb)}<br>
        📅 ${new Date(v.created_at).toLocaleDateString()}
      </div>
      <div class="price-tag">${fmtMoney(v.price || v.package_price)}</div>
    </div>`).join('')}
  </div>`;
}

// --- Settings ---
function renderSettings() {
  $('content').innerHTML = `
    <div class="card" style="max-width:420px;margin:0 auto">
      <div class="card-header"><h2>⚙️ Settings</h2></div>
      <p style="color:var(--text-muted);margin-bottom:20px;font-size:14px">Change your admin password below.</p>
      <button class="btn btn-primary btn-block" onclick="document.getElementById('changePwModal').classList.add('open')">🔑 Change Password</button>
      <hr style="margin:24px 0;border:none;border-top:1px solid var(--border)">
      <h3 style="font-size:14px;margin-bottom:8px">Customer Portal</h3>
      <p style="font-size:13px;color:var(--text-muted);margin-bottom:12px">Share this URL with your customers to let them activate their voucher:</p>
      <code style="display:block;background:var(--bg);padding:12px;border-radius:8px;word-break:break-all;font-size:13px">${location.origin}/</code>
    </div>`;
}

$('pwModalCancel').onclick = () => $('changePwModal').classList.remove('open');
$('pwModalSave').onclick = async () => {
  if ($('pwNew').value !== $('pwConfirm').value) { showAlert('pwAlert', 'Passwords do not match'); return; }
  const r = await api('/api/change-password', { method: 'POST', body: { current: $('pwCurrent').value, newPassword: $('pwNew').value } });
  if (r.error) { showAlert('pwAlert', r.error); return; }
  showAlert('pwAlert', 'Password changed successfully!', 'success');
  setTimeout(() => $('changePwModal').classList.remove('open'), 1500);
};

// Close modals on overlay click
document.querySelectorAll('.modal-overlay').forEach(el => {
  el.addEventListener('click', e => { if (e.target === el) el.classList.remove('open'); });
});
