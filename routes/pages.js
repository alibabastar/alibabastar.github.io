const express = require('express');
const { read } = require('../data/db');
const { requireAuth, requireAdmin } = require('../middleware/auth');
const { layout } = require('../views');

const router = express.Router();

// ── Dashboard ──────────────────────────────────────────────
router.get('/dashboard', requireAuth, (req, res) => {
  const body = `
<div id="alert-area"></div>
<div class="stats-grid" id="stats-grid">
  <div class="stat-card blue"><div class="stat-label">Total Vouchers</div><div class="stat-value" id="s-total">—</div></div>
  <div class="stat-card orange"><div class="stat-label">Sold (Pending Use)</div><div class="stat-value" id="s-sold">—</div></div>
  <div class="stat-card green"><div class="stat-label">Active Sessions</div><div class="stat-value" id="s-active">—</div></div>
  <div class="stat-card"><div class="stat-label">Unused</div><div class="stat-value" id="s-unused">—</div></div>
  <div class="stat-card red"><div class="stat-label">Expired</div><div class="stat-value" id="s-expired">—</div></div>
  <div class="stat-card green"><div class="stat-label">Today's Revenue</div><div class="stat-value" id="s-revenue-today" style="font-size:1.4rem">—</div></div>
  <div class="stat-card blue"><div class="stat-label">Today's Sales</div><div class="stat-value" id="s-sales-today">—</div></div>
  <div class="stat-card purple"><div class="stat-label">Total Revenue</div><div class="stat-value" id="s-revenue" style="font-size:1.4rem">—</div></div>
</div>

<div style="display:grid;grid-template-columns:1fr 1fr;gap:1rem">
  <div class="card">
    <div class="card-header"><h3>Recent Sales</h3><a href="/sales" class="btn btn-secondary btn-sm">View All</a></div>
    <div class="card-body">
      <div class="table-wrap"><table>
        <thead><tr><th>Code</th><th>Plan</th><th>Price</th><th>When</th></tr></thead>
        <tbody id="recent-sales"><tr><td colspan="4" style="text-align:center;color:#94a3b8">Loading...</td></tr></tbody>
      </table></div>
    </div>
  </div>
  <div class="card">
    <div class="card-header"><h3>Active Sessions</h3></div>
    <div class="card-body">
      <div class="table-wrap"><table>
        <thead><tr><th>Code</th><th>Plan</th><th>Expires</th><th>Data Used</th></tr></thead>
        <tbody id="active-sessions"><tr><td colspan="4" style="text-align:center;color:#94a3b8">Loading...</td></tr></tbody>
      </table></div>
    </div>
  </div>
</div>

<script>
async function loadDashboard() {
  const [stats, sales, vouchers] = await Promise.all([
    apiFetch('/api/vouchers/stats'),
    apiFetch('/api/sales?limit=10'),
    apiFetch('/api/vouchers/list?status=active'),
  ]);

  document.getElementById('s-total').textContent = stats.total;
  document.getElementById('s-sold').textContent = stats.sold;
  document.getElementById('s-active').textContent = stats.active;
  document.getElementById('s-unused').textContent = stats.unused;
  document.getElementById('s-expired').textContent = stats.expired;
  document.getElementById('s-revenue').textContent = 'KSh ' + stats.revenue.toLocaleString();
  document.getElementById('s-revenue-today').textContent = '';
  document.getElementById('s-sales-today').textContent = stats.salesToday;

  const rpt = await apiFetch('/api/sales/report');
  document.getElementById('s-revenue-today').textContent = 'KSh ' + rpt.todayRevenue.toLocaleString();

  const salesTbody = document.getElementById('recent-sales');
  if (!sales.length) {
    salesTbody.innerHTML = '<tr><td colspan="4" style="text-align:center;color:#94a3b8">No sales yet</td></tr>';
  } else {
    salesTbody.innerHTML = sales.slice(0,8).map(s => \`
      <tr>
        <td><span class="voucher-code" style="font-size:.85rem">\${s.code}</span></td>
        <td>\${s.planName}</td>
        <td>KSh \${s.price}</td>
        <td style="font-size:.8rem;color:#94a3b8">\${new Date(s.soldAt).toLocaleTimeString()}</td>
      </tr>\`).join('');
  }

  const sessTbody = document.getElementById('active-sessions');
  if (!vouchers.length) {
    sessTbody.innerHTML = '<tr><td colspan="4" style="text-align:center;color:#94a3b8">No active sessions</td></tr>';
  } else {
    sessTbody.innerHTML = vouchers.slice(0,8).map(v => {
      const mins = Math.max(0, Math.round((new Date(v.expiresAt) - Date.now()) / 60000));
      const timeLeft = mins >= 60 ? Math.floor(mins/60)+'h '+mins%60+'m' : mins+'m';
      return \`<tr>
        <td><span class="voucher-code" style="font-size:.85rem">\${v.code}</span></td>
        <td>\${v.planName}</td>
        <td style="color:\${mins < 10 ? '#ef4444' : '#10b981'}">\${timeLeft}</td>
        <td>\${formatMB(v.dataUsedMB)} / \${formatMB(v.dataLimitMB)}</td>
      </tr>\`;
    }).join('');
  }
}
loadDashboard();
setInterval(loadDashboard, 30000);
</script>`;
  res.send(layout('Dashboard', 'dashboard', req.user.role, req.user.username, body));
});

// ── Sell Voucher ───────────────────────────────────────────
router.get('/sell', requireAuth, (req, res) => {
  const plans = read('plans');
  const planCards = plans.map(p => `
    <div class="plan-card" data-plan-id="${p.id}" data-plan-name="${p.name}" data-plan-price="${p.price}"
         style="border-top:4px solid ${p.color}" onclick="selectPlan(this)">
      <div class="plan-name">${p.name}</div>
      <div class="plan-price" style="color:${p.color}">KSh ${p.price}</div>
      <div class="plan-detail">${p.duration >= 1440 ? Math.floor(p.duration/1440)+'d' : p.duration >= 60 ? Math.floor(p.duration/60)+'h' : p.duration+'min'} · ${p.dataLimitMB ? (p.dataLimitMB>=1024?(p.dataLimitMB/1024).toFixed(0)+'GB':p.dataLimitMB+'MB') : 'Unlimited data'}</div>
    </div>`).join('');

  const body = `
<div id="alert-area"></div>
<div style="display:grid;grid-template-columns:1.2fr 1fr;gap:1.5rem;align-items:start">
  <div>
    <div class="card" style="margin-bottom:1rem">
      <div class="card-header"><h3>Select Plan</h3></div>
      <div class="card-body">
        <div class="plans-grid">${planCards}</div>
      </div>
    </div>
    <div class="card">
      <div class="card-header"><h3>Buyer Info (Optional)</h3></div>
      <div class="card-body">
        <div class="form-row">
          <div class="form-group"><label>Buyer Name</label><input type="text" id="buyer-name" placeholder="e.g. John Doe"></div>
          <div class="form-group"><label>Phone</label><input type="text" id="buyer-phone" placeholder="e.g. 0712345678"></div>
        </div>
        <div class="form-group">
          <label>Payment Method</label>
          <select id="payment-method">
            <option value="cash">Cash</option>
            <option value="mpesa">M-Pesa</option>
            <option value="card">Card</option>
            <option value="airtel">Airtel Money</option>
          </select>
        </div>
      </div>
    </div>
  </div>

  <div class="card" style="position:sticky;top:1rem">
    <div class="card-header"><h3>Sale Summary</h3></div>
    <div class="card-body">
      <div id="no-plan-msg" style="color:#94a3b8;text-align:center;padding:2rem 0">Select a plan to continue</div>
      <div id="sale-summary" style="display:none">
        <div class="info-row"><span>Plan</span><strong id="sum-plan">—</strong></div>
        <div class="info-row"><span>Price</span><strong id="sum-price">—</strong></div>
        <div class="info-row" style="margin-bottom:1rem"><span>Voucher</span><strong id="sum-code" class="voucher-code">—</strong></div>
        <button class="btn btn-success btn-full" onclick="completeSale()" id="sell-btn">
          💳 Complete Sale
        </button>
        <button class="btn btn-secondary btn-full" style="margin-top:.5rem" onclick="printReceipt()" id="print-btn" disabled>
          🖨️ Print Receipt
        </button>
      </div>
    </div>
  </div>
</div>

<!-- Receipt Modal -->
<div class="modal-overlay" id="receipt-modal">
  <div class="modal">
    <h2 style="text-align:center">🖨️ Receipt</h2>
    <div id="receipt-content" class="receipt"></div>
    <div class="modal-actions">
      <button class="btn btn-secondary" onclick="closeModal('receipt-modal')">Close</button>
      <button class="btn btn-primary" onclick="window.print()">Print</button>
    </div>
  </div>
</div>

<script>
let selectedPlanId = null;
let selectedVoucherId = null;
let lastVoucher = null;

function selectPlan(el) {
  document.querySelectorAll('.plan-card').forEach(c => c.classList.remove('selected'));
  el.classList.add('selected');
  selectedPlanId = el.dataset.planId;
  selectedVoucherId = null;
  lastVoucher = null;

  document.getElementById('no-plan-msg').style.display = 'none';
  document.getElementById('sale-summary').style.display = 'block';
  document.getElementById('sum-plan').textContent = el.dataset.planName;
  document.getElementById('sum-price').textContent = 'KSh ' + el.dataset.planPrice;
  document.getElementById('sum-code').textContent = '—';
  document.getElementById('print-btn').disabled = true;
}

async function completeSale() {
  if (!selectedPlanId) return;
  const btn = document.getElementById('sell-btn');
  btn.disabled = true;
  btn.textContent = 'Processing...';

  // Find an unused voucher for this plan or generate one on-the-fly
  const vouchers = await apiFetch('/api/vouchers/list?status=unused&planId=' + selectedPlanId);
  if (!vouchers.length) {
    showAlert('No unused vouchers available for this plan. Please generate more first.', 'error');
    btn.disabled = false; btn.textContent = '💳 Complete Sale'; return;
  }

  const v = vouchers[0];
  const result = await apiFetch('/api/vouchers/sell', {
    method: 'POST',
    body: JSON.stringify({
      voucherId: v.id,
      buyerName: document.getElementById('buyer-name').value,
      buyerPhone: document.getElementById('buyer-phone').value,
      paymentMethod: document.getElementById('payment-method').value,
    }),
  });

  if (result.success) {
    lastVoucher = result.voucher;
    document.getElementById('sum-code').textContent = result.voucher.code;
    document.getElementById('print-btn').disabled = false;
    showAlert('Sale completed! Code: ' + result.voucher.code, 'success');
    selectedVoucherId = result.voucher.id;
  } else {
    showAlert(result.message || 'Sale failed', 'error');
  }
  btn.disabled = false; btn.textContent = '💳 Complete Sale';
}

function printReceipt() {
  if (!lastVoucher) return;
  const v = lastVoucher;
  const html = \`
    <div style="text-align:center;border-bottom:1px dashed #000;padding-bottom:8px;margin-bottom:8px">
      <div style="font-size:18px;font-weight:900">HotspotPro</div>
      <div style="font-size:11px">WiFi Voucher Receipt</div>
      <div style="font-size:10px;color:#666">\${new Date().toLocaleString()}</div>
    </div>
    <div>Plan: <strong>\${v.planName}</strong></div>
    <div>Price: <strong>KSh \${v.price}</strong></div>
    <div>Payment: \${v.paymentMethod}</div>
    <div style="border:2px dashed #000;padding:10px;text-align:center;margin:10px 0">
      <div style="font-size:11px;margin-bottom:4px">YOUR VOUCHER CODE</div>
      <div style="font-size:22px;font-weight:900;letter-spacing:2px">\${v.code}</div>
    </div>
    <div style="font-size:10px;text-align:center">Valid for \${v.duration >= 1440 ? Math.floor(v.duration/1440)+' day(s)' : v.duration >= 60 ? Math.floor(v.duration/60)+' hour(s)' : v.duration+' minutes'}</div>
    <div style="font-size:10px;text-align:center;margin-top:4px">Connect to WiFi and enter this code</div>
    <div style="font-size:10px;text-align:center;margin-top:12px;color:#666">Thank you for your purchase!</div>
  \`;
  document.getElementById('receipt-content').innerHTML = html;
  openModal('receipt-modal');
}
</script>`;
  res.send(layout('Sell Voucher', 'sell', req.user.role, req.user.username, body));
});

// ── Vouchers List ──────────────────────────────────────────
router.get('/vouchers', requireAuth, (req, res) => {
  const plans = read('plans');
  const planOptions = plans.map(p => `<option value="${p.id}">${p.name}</option>`).join('');
  const isAdmin = req.user.role === 'admin';

  const body = `
<div id="alert-area"></div>
<div class="card">
  <div class="card-header">
    <h3>Voucher Inventory</h3>
    <div class="btn-group no-print">
      <select id="filter-status" class="btn btn-secondary" onchange="loadVouchers()">
        <option value="">All Status</option>
        <option value="unused">Unused</option>
        <option value="sold">Sold</option>
        <option value="active">Active</option>
        <option value="expired">Expired</option>
        <option value="depleted">Depleted</option>
      </select>
      <select id="filter-plan" class="btn btn-secondary" onchange="loadVouchers()">
        <option value="">All Plans</option>
        ${planOptions}
      </select>
      <input type="text" id="search-code" placeholder="Search code..." class="btn btn-secondary" oninput="loadVouchers()" style="width:160px">
      <button class="btn btn-primary" onclick="loadVouchers()">🔄 Refresh</button>
    </div>
  </div>
  <div class="card-body">
    <div class="table-wrap">
      <table>
        <thead>
          <tr>
            <th>Code</th><th>Plan</th><th>Status</th><th>Price</th>
            <th>Generated</th><th>Sold</th><th>Activated</th><th>Expires</th>
            <th>Data Used</th>${isAdmin ? '<th>Actions</th>' : ''}
          </tr>
        </thead>
        <tbody id="voucher-tbody">
          <tr><td colspan="10" style="text-align:center;color:#94a3b8">Loading...</td></tr>
        </tbody>
      </table>
    </div>
    <div id="voucher-count" style="color:#94a3b8;font-size:.85rem;margin-top:.75rem"></div>
  </div>
</div>

<script>
const isAdmin = ${isAdmin};
async function loadVouchers() {
  const status = document.getElementById('filter-status').value;
  const planId = document.getElementById('filter-plan').value;
  const search = document.getElementById('search-code').value;
  let url = '/api/vouchers/list?';
  if (status) url += 'status=' + status + '&';
  if (planId) url += 'planId=' + planId + '&';
  if (search) url += 'search=' + encodeURIComponent(search);

  const vouchers = await apiFetch(url);
  const tbody = document.getElementById('voucher-tbody');
  document.getElementById('voucher-count').textContent = vouchers.length + ' voucher(s) found';

  if (!vouchers.length) {
    tbody.innerHTML = '<tr><td colspan="10" style="text-align:center;color:#94a3b8">No vouchers found</td></tr>';
    return;
  }

  tbody.innerHTML = vouchers.map(v => \`
    <tr>
      <td><span class="voucher-code" style="font-size:.85rem;cursor:pointer" onclick="copyText('\${v.code}')" title="Click to copy">\${v.code}</span></td>
      <td>\${v.planName}</td>
      <td>\${statusBadge(v.status)}</td>
      <td>KSh \${v.price}</td>
      <td style="font-size:.78rem;color:#94a3b8">\${formatDate(v.generatedAt).split(',')[0]}</td>
      <td style="font-size:.78rem;color:#94a3b8">\${v.soldAt ? formatDate(v.soldAt).split(',')[1] || formatDate(v.soldAt) : '—'}</td>
      <td style="font-size:.78rem;color:#94a3b8">\${v.activatedAt ? '✓' : '—'}</td>
      <td style="font-size:.78rem;\${v.expiresAt && new Date(v.expiresAt) < Date.now() ? 'color:#ef4444' : 'color:#10b981'}">\${v.expiresAt ? formatDate(v.expiresAt) : '—'}</td>
      <td>\${formatMB(v.dataUsedMB)} / \${formatMB(v.dataLimitMB)}</td>
      \${isAdmin && v.status === 'unused' ? \`<td><button class="btn btn-danger btn-sm" onclick="deleteVoucher('\${v.id}')">Delete</button></td>\` : isAdmin ? '<td>—</td>' : ''}
    </tr>
  \`).join('');
}

async function deleteVoucher(id) {
  if (!confirm('Delete this unused voucher?')) return;
  const r = await apiFetch('/api/vouchers/' + id, { method: 'DELETE' });
  if (r.success) { showAlert('Voucher deleted'); loadVouchers(); }
  else showAlert(r.message, 'error');
}

loadVouchers();
</script>`;
  res.send(layout('Vouchers', 'vouchers', req.user.role, req.user.username, body));
});

// ── Sales History ──────────────────────────────────────────
router.get('/sales', requireAuth, (req, res) => {
  const body = `
<div id="alert-area"></div>
<div class="stats-grid" style="grid-template-columns:repeat(3,1fr);margin-bottom:1.5rem" id="sale-stats">
  <div class="stat-card green"><div class="stat-label">Today's Revenue</div><div class="stat-value" id="rs-today">—</div></div>
  <div class="stat-card blue"><div class="stat-label">Month Revenue</div><div class="stat-value" id="rs-month">—</div></div>
  <div class="stat-card purple"><div class="stat-label">Total Revenue</div><div class="stat-value" id="rs-total">—</div></div>
</div>
<div class="card">
  <div class="card-header">
    <h3>Sales History</h3>
    <div class="btn-group">
      <input type="date" id="filter-date" class="btn btn-secondary" onchange="loadSales()">
      <button class="btn btn-primary" onclick="loadSales()">🔄 Refresh</button>
    </div>
  </div>
  <div class="card-body">
    <div class="table-wrap">
      <table>
        <thead><tr><th>Code</th><th>Plan</th><th>Price</th><th>Payment</th><th>Buyer</th><th>Sold By</th><th>Date/Time</th></tr></thead>
        <tbody id="sales-tbody"><tr><td colspan="7" style="text-align:center;color:#94a3b8">Loading...</td></tr></tbody>
      </table>
    </div>
  </div>
</div>

<script>
async function loadSales() {
  const date = document.getElementById('filter-date').value;
  const [report, sales] = await Promise.all([
    apiFetch('/api/sales/report'),
    apiFetch('/api/sales' + (date ? '?date=' + date : '')),
  ]);
  document.getElementById('rs-today').textContent = 'KSh ' + report.todayRevenue.toLocaleString();
  document.getElementById('rs-month').textContent = 'KSh ' + report.monthRevenue.toLocaleString();
  document.getElementById('rs-total').textContent = 'KSh ' + report.totalRevenue.toLocaleString();

  const tbody = document.getElementById('sales-tbody');
  if (!sales.length) {
    tbody.innerHTML = '<tr><td colspan="7" style="text-align:center;color:#94a3b8">No sales found</td></tr>';
    return;
  }
  tbody.innerHTML = sales.map(s => \`<tr>
    <td><span class="voucher-code" style="font-size:.85rem">\${s.code}</span></td>
    <td>\${s.planName}</td>
    <td>KSh \${s.price}</td>
    <td>\${s.paymentMethod || 'cash'}</td>
    <td>\${s.buyerName || '—'}\${s.buyerPhone ? '<br><small style="color:#94a3b8">'+s.buyerPhone+'</small>' : ''}</td>
    <td>\${s.soldBy}</td>
    <td style="font-size:.82rem">\${formatDate(s.soldAt)}</td>
  </tr>\`).join('');
}
loadSales();
</script>`;
  res.send(layout('Sales History', 'sales', req.user.role, req.user.username, body));
});

// ── Generate Vouchers (Admin) ──────────────────────────────
router.get('/generate', requireAdmin, (req, res) => {
  const plans = read('plans');
  const planOptions = plans.map(p =>
    `<option value="${p.id}">${p.name} — KSh ${p.price}</option>`
  ).join('');

  const body = `
<div id="alert-area"></div>
<div style="display:grid;grid-template-columns:1fr 1fr;gap:1.5rem;align-items:start">
  <div class="card">
    <div class="card-header"><h3>Generate Vouchers</h3></div>
    <div class="card-body">
      <div class="form-group">
        <label>Plan</label>
        <select id="gen-plan">${planOptions}</select>
      </div>
      <div class="form-row">
        <div class="form-group">
          <label>Quantity (max 500)</label>
          <input type="number" id="gen-qty" value="10" min="1" max="500">
        </div>
        <div class="form-group">
          <label>Code Prefix (optional)</label>
          <input type="text" id="gen-prefix" placeholder="e.g. VIP" maxlength="4">
        </div>
      </div>
      <div class="form-group">
        <label>Notes (optional)</label>
        <input type="text" id="gen-notes" placeholder="e.g. Batch for July event">
      </div>
      <button class="btn btn-primary btn-full" onclick="generateVouchers()">⚡ Generate Vouchers</button>
    </div>
  </div>

  <div class="card">
    <div class="card-header">
      <h3>Generated Codes</h3>
      <div class="btn-group" id="gen-actions" style="display:none">
        <button class="btn btn-secondary btn-sm" onclick="copyAll()">📋 Copy All</button>
        <button class="btn btn-secondary btn-sm" onclick="printCodes()">🖨️ Print</button>
      </div>
    </div>
    <div class="card-body">
      <div id="gen-result" style="color:#94a3b8;text-align:center;padding:2rem">
        Generated codes will appear here
      </div>
    </div>
  </div>
</div>

<script>
let generatedVouchers = [];

async function generateVouchers() {
  const planId = document.getElementById('gen-plan').value;
  const qty = document.getElementById('gen-qty').value;
  const prefix = document.getElementById('gen-prefix').value;
  const notes = document.getElementById('gen-notes').value;

  const result = await apiFetch('/api/vouchers/generate', {
    method: 'POST',
    body: JSON.stringify({ planId, quantity: qty, prefix, notes }),
  });

  if (!result.success) { showAlert(result.message, 'error'); return; }
  generatedVouchers = result.vouchers;
  showAlert(result.count + ' vouchers generated!', 'success');
  document.getElementById('gen-actions').style.display = 'flex';

  const html = \`<div class="voucher-print-grid">\${result.vouchers.map(v =>
    \`<div class="voucher-ticket">
      <div style="font-size:.7rem;color:#64748b">\${v.planName} · KSh \${v.price}</div>
      <div class="vc">\${v.code}</div>
    </div>\`
  ).join('')}</div>\`;
  document.getElementById('gen-result').innerHTML = html;
}

function copyAll() {
  const codes = generatedVouchers.map(v => v.code).join('\\n');
  copyText(codes);
}

function printCodes() {
  window.print();
}
</script>`;
  res.send(layout('Generate Vouchers', 'generate', req.user.role, req.user.username, body));
});

// ── Plans Management (Admin) ───────────────────────────────
router.get('/plans', requireAdmin, (req, res) => {
  const body = `
<div id="alert-area"></div>
<div style="display:grid;grid-template-columns:1fr 1.5fr;gap:1.5rem;align-items:start">
  <div class="card">
    <div class="card-header"><h3 id="plan-form-title">Add New Plan</h3></div>
    <div class="card-body">
      <input type="hidden" id="edit-plan-id">
      <div class="form-group"><label>Plan Name</label><input type="text" id="pf-name" placeholder="e.g. 1 Hour"></div>
      <div class="form-row">
        <div class="form-group"><label>Duration (minutes)</label><input type="number" id="pf-duration" placeholder="60"></div>
        <div class="form-group"><label>Price (KSh)</label><input type="number" id="pf-price" placeholder="10"></div>
      </div>
      <div class="form-group"><label>Data Limit (MB, leave blank = unlimited)</label><input type="number" id="pf-data" placeholder="500"></div>
      <div class="form-group"><label>Color</label><input type="color" id="pf-color" value="#3b82f6"></div>
      <div class="btn-group">
        <button class="btn btn-primary" onclick="savePlan()">Save Plan</button>
        <button class="btn btn-secondary" onclick="clearPlanForm()">Clear</button>
      </div>
    </div>
  </div>

  <div class="card">
    <div class="card-header"><h3>Plans</h3></div>
    <div class="card-body">
      <div class="table-wrap">
        <table>
          <thead><tr><th>Name</th><th>Duration</th><th>Price</th><th>Data</th><th>Actions</th></tr></thead>
          <tbody id="plans-tbody"></tbody>
        </table>
      </div>
    </div>
  </div>
</div>

<script>
async function loadPlans() {
  const plans = await apiFetch('/api/plans');
  const tbody = document.getElementById('plans-tbody');
  tbody.innerHTML = plans.map(p => {
    const dur = p.duration >= 1440 ? Math.floor(p.duration/1440)+'d' : p.duration >= 60 ? Math.floor(p.duration/60)+'h' : p.duration+'min';
    return \`<tr>
      <td><span style="display:inline-block;width:10px;height:10px;border-radius:50%;background:\${p.color};margin-right:6px"></span>\${p.name}</td>
      <td>\${dur}</td>
      <td>KSh \${p.price}</td>
      <td>\${p.dataLimitMB ? (p.dataLimitMB>=1024?(p.dataLimitMB/1024).toFixed(1)+'GB':p.dataLimitMB+'MB') : 'Unlimited'}</td>
      <td>
        <button class="btn btn-secondary btn-sm" onclick='editPlan(\${JSON.stringify(p)})'>Edit</button>
        <button class="btn btn-danger btn-sm" onclick="deletePlan('\${p.id}')">Delete</button>
      </td>
    </tr>\`;
  }).join('');
}

async function savePlan() {
  const id = document.getElementById('edit-plan-id').value;
  const data = {
    name: document.getElementById('pf-name').value,
    duration: document.getElementById('pf-duration').value,
    price: document.getElementById('pf-price').value,
    dataLimitMB: document.getElementById('pf-data').value || null,
    color: document.getElementById('pf-color').value,
    unit: 'minutes',
  };
  const url = id ? '/api/plans/' + id : '/api/plans';
  const r = await apiFetch(url, { method: id ? 'PUT' : 'POST', body: JSON.stringify(data) });
  if (r.success) { showAlert('Plan saved!'); clearPlanForm(); loadPlans(); }
  else showAlert('Error saving plan', 'error');
}

function editPlan(p) {
  document.getElementById('edit-plan-id').value = p.id;
  document.getElementById('pf-name').value = p.name;
  document.getElementById('pf-duration').value = p.duration;
  document.getElementById('pf-price').value = p.price;
  document.getElementById('pf-data').value = p.dataLimitMB || '';
  document.getElementById('pf-color').value = p.color || '#3b82f6';
  document.getElementById('plan-form-title').textContent = 'Edit Plan';
}

function clearPlanForm() {
  document.getElementById('edit-plan-id').value = '';
  document.getElementById('pf-name').value = '';
  document.getElementById('pf-duration').value = '';
  document.getElementById('pf-price').value = '';
  document.getElementById('pf-data').value = '';
  document.getElementById('pf-color').value = '#3b82f6';
  document.getElementById('plan-form-title').textContent = 'Add New Plan';
}

async function deletePlan(id) {
  if (!confirm('Delete this plan?')) return;
  const r = await apiFetch('/api/plans/' + id, { method: 'DELETE' });
  if (r.success) { showAlert('Plan deleted'); loadPlans(); }
}

loadPlans();
</script>`;
  res.send(layout('Plans', 'plans', req.user.role, req.user.username, body));
});

// ── Portal Preview (Admin) ─────────────────────────────────
router.get('/portal-preview', requireAdmin, (req, res) => {
  const body = `
<div class="card">
  <div class="card-header"><h3>Captive Portal Preview</h3></div>
  <div class="card-body">
    <p style="margin-bottom:1rem;color:#64748b">This is what customers see when they connect to your WiFi. Configure your router to redirect unauthenticated users to your server's <code>/portal</code> URL.</p>
    <div style="border:1px solid var(--border);border-radius:8px;overflow:hidden">
      <div style="background:#e2e8f0;padding:.5rem 1rem;font-size:.8rem;color:#64748b">
        📶 Captive Portal — /portal
      </div>
      <iframe src="/portal" style="width:100%;height:600px;border:none"></iframe>
    </div>
    <div class="card" style="margin-top:1rem">
      <div class="card-header"><h3>Router Integration Guide</h3></div>
      <div class="card-body">
        <p><strong>MikroTik Hotspot</strong> — Set the login page URL to:</p>
        <code style="display:block;background:#f8fafc;padding:.75rem;border-radius:6px;margin:.5rem 0">http://YOUR_SERVER_IP:3000/portal?mac=\$(mac)&ip=\$(ip)&url=\$(link-orig)</code>
        <p style="margin-top:.75rem"><strong>OpenWRT (nodogsplash)</strong> — Set <code>redirecturl</code> to your portal URL.</p>
        <p style="margin-top:.75rem"><strong>Voucher check API</strong> — Your router/NAS can call:</p>
        <code style="display:block;background:#f8fafc;padding:.75rem;border-radius:6px;margin:.5rem 0">GET http://YOUR_SERVER_IP:3000/api/check/VOUCHER-CODE</code>
        <p style="margin-top:.75rem"><strong>Report data usage</strong>:</p>
        <code style="display:block;background:#f8fafc;padding:.75rem;border-radius:6px;margin:.5rem 0">POST http://YOUR_SERVER_IP:3000/api/usage/VOUCHER-CODE  {"usedMB": 10}</code>
      </div>
    </div>
  </div>
</div>`;
  res.send(layout('Portal Preview', 'portal', req.user.role, req.user.username, body));
});

// Redirect root
router.get('/', (req, res) => res.redirect('/dashboard'));

module.exports = router;
