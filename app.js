/* ======================================================
   HotspotPro - WiFi Voucher Business Manager
   All data stored in localStorage for offline use.
   ====================================================== */

// ── Storage Helpers ──────────────────────────────────────
const DB = {
  get: (k, def = null) => { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : def; } catch { return def; } },
  set: (k, v) => localStorage.setItem(k, JSON.stringify(v)),
};

// ── App State ────────────────────────────────────────────
let plans = DB.get('hp_plans', []);
let vouchers = DB.get('hp_vouchers', []);
let sales = DB.get('hp_sales', []);
let settings = DB.get('hp_settings', {
  businessName: 'My Hotspot',
  welcome: 'Welcome! Enter your voucher code to get online.',
  portalColor: '#3b82f6',
  adminUser: 'admin',
  adminPass: 'admin123',
});

function save() {
  DB.set('hp_plans', plans);
  DB.set('hp_vouchers', vouchers);
  DB.set('hp_sales', sales);
  DB.set('hp_settings', settings);
}

// ── Utilities ────────────────────────────────────────────
function uid() {
  return Math.random().toString(36).slice(2, 10).toUpperCase();
}
function genCode(prefix = '') {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = prefix.toUpperCase().slice(0, 4);
  while (code.length < 8) code += chars[Math.floor(Math.random() * chars.length)];
  return code;
}
function fmt$(n) { return '$' + Number(n).toFixed(2); }
function fmtDuration(val, unit) {
  const labels = { min: 'min', hour: 'hr', day: 'day', week: 'wk' };
  return `${val} ${labels[unit] || unit}${val > 1 ? 's' : ''}`;
}
function fmtDateTime(ts) {
  return new Date(ts).toLocaleString();
}
function planById(id) { return plans.find(p => p.id === id); }

// ── VOUCHER STATUS ────────────────────────────────────────
function voucherStatus(v) {
  if (!v.usedAt) return 'unused';
  if (v.expiresAt && Date.now() > v.expiresAt) return 'expired';
  return 'active';
}

// ── GENERATE VOUCHERS ─────────────────────────────────────
function generateBatch(planId, qty, prefix = '') {
  const p = planById(planId);
  if (!p) return;
  for (let i = 0; i < qty; i++) {
    let code;
    let attempts = 0;
    do { code = genCode(prefix); attempts++; } while (vouchers.find(v => v.code === code) && attempts < 50);
    vouchers.push({ id: uid(), code, planId, createdAt: Date.now(), usedAt: null, expiresAt: null, customer: '' });
  }
  save();
}

// ── MARK VOUCHER USED ─────────────────────────────────────
function useVoucher(code, customer = '') {
  const v = vouchers.find(x => x.code === code.toUpperCase().trim());
  if (!v) return { ok: false, msg: 'Invalid voucher code.' };
  if (v.usedAt) {
    const st = voucherStatus(v);
    if (st === 'active') return { ok: false, msg: 'This code is already in use.' };
    if (st === 'expired') return { ok: false, msg: 'This code has expired.' };
  }
  const p = planById(v.planId);
  if (!p) return { ok: false, msg: 'Plan not found.' };

  // Calculate expiry
  const ms = { min: 60000, hour: 3600000, day: 86400000, week: 604800000 };
  const duration = p.duration * (ms[p.durationUnit] || 3600000);
  v.usedAt = Date.now();
  v.expiresAt = Date.now() + duration;
  v.customer = customer;

  // Record sale
  sales.push({
    id: uid(), voucherCode: code.toUpperCase().trim(),
    planId: v.planId, planName: p.name,
    price: p.price, customer,
    soldAt: Date.now(), status: 'active',
  });
  save();
  return { ok: true, msg: `Connected! You have ${fmtDuration(p.duration, p.durationUnit)} of access.`, plan: p };
}

// ── MARK VOUCHER SOLD (manual sell from admin) ────────────
function sellVoucher(voucherId, customer = '') {
  const v = vouchers.find(x => x.id === voucherId);
  if (!v || v.usedAt) return false;
  return useVoucher(v.code, customer || 'Walk-in');
}

// ══════════════════════════════════════════════════════════
//  UI
// ══════════════════════════════════════════════════════════

// ── LOGIN ─────────────────────────────────────────────────
document.getElementById('loginForm').addEventListener('submit', e => {
  e.preventDefault();
  const u = document.getElementById('loginUser').value.trim();
  const p = document.getElementById('loginPass').value;
  if (u === settings.adminUser && p === settings.adminPass) {
    showScreen('dashboard');
    updateAll();
  } else {
    alert('Invalid username or password.');
  }
});

document.getElementById('logoutBtn').addEventListener('click', () => {
  showScreen('loginScreen');
});

function showScreen(id) {
  document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
  document.getElementById(id).classList.add('active');
}

// ── TABS ──────────────────────────────────────────────────
document.querySelectorAll('.nav-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.nav-btn').forEach(b => b.classList.remove('active'));
    document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
    btn.classList.add('active');
    document.getElementById('tab-' + btn.dataset.tab).classList.add('active');
    if (btn.dataset.tab === 'overview') renderOverview();
    if (btn.dataset.tab === 'vouchers') renderVouchers();
    if (btn.dataset.tab === 'sales') renderSales();
    if (btn.dataset.tab === 'portal') renderPortalPreview();
  });
});

function updateAll() {
  document.getElementById('businessName').textContent = settings.businessName;
  renderOverview();
  renderPlans();
  renderVouchers();
  renderSales();
  renderPortalPreview();
  populatePlanSelects();
  loadPortalSettings();
}

// ── OVERVIEW ──────────────────────────────────────────────
function renderOverview() {
  const totalSales = sales.length;
  const revenue = sales.reduce((s, x) => s + Number(x.price), 0);
  const active = vouchers.filter(v => voucherStatus(v) === 'active').length;
  const unused = vouchers.filter(v => voucherStatus(v) === 'unused').length;

  document.getElementById('stat-totalSales').textContent = totalSales;
  document.getElementById('stat-revenue').textContent = fmt$(revenue);
  document.getElementById('stat-activeVouchers').textContent = active;
  document.getElementById('stat-unusedVouchers').textContent = unused;

  // Recent sales
  const tbody = document.querySelector('#recentSalesTable tbody');
  const recent = [...sales].sort((a, b) => b.soldAt - a.soldAt).slice(0, 8);
  tbody.innerHTML = recent.map(s => `
    <tr>
      <td><code>${s.voucherCode}</code></td>
      <td>${s.planName}</td>
      <td>${fmt$(s.price)}</td>
      <td>${new Date(s.soldAt).toLocaleTimeString()}</td>
    </tr>
  `).join('') || '<tr><td colspan="4" style="color:#94a3b8;text-align:center">No sales yet</td></tr>';

  populatePlanSelects();
}

document.getElementById('quickGenBtn').addEventListener('click', () => {
  const planId = document.getElementById('quickPlan').value;
  const qty = parseInt(document.getElementById('quickQty').value) || 1;
  if (!planId) return alert('Please select a plan first. Create plans in the Plans tab.');
  generateBatch(planId, Math.min(qty, 100));
  renderOverview();
  renderVouchers();
  alert(`Generated ${qty} voucher(s) successfully!`);
});

// ── PLANS ─────────────────────────────────────────────────
let editingPlanId = null;

function renderPlans() {
  const list = document.getElementById('plansList');
  if (!plans.length) {
    list.innerHTML = '<p style="color:#94a3b8;font-size:14px">No plans yet. Create your first plan.</p>';
    return;
  }
  list.innerHTML = plans.map(p => {
    const vCount = vouchers.filter(v => v.planId === p.id).length;
    return `
      <div class="plan-item">
        <div class="plan-color-dot" style="background:${p.color}"></div>
        <div class="plan-info">
          <strong>${p.name}</strong>
          <span>${fmtDuration(p.duration, p.durationUnit)} · ${p.dataLimit ? p.dataLimit + 'MB' : 'Unlimited'} · ${p.speedLimit ? p.speedLimit + 'Mbps' : 'Full speed'} · ${vCount} vouchers</span>
        </div>
        <span class="plan-price-tag">${fmt$(p.price)}</span>
        <div class="plan-actions">
          <button class="btn-secondary btn-sm" onclick="editPlan('${p.id}')">Edit</button>
          <button class="btn-danger btn-sm" onclick="deletePlan('${p.id}')">Del</button>
        </div>
      </div>`;
  }).join('');
}

document.getElementById('savePlanBtn').addEventListener('click', () => {
  const name = document.getElementById('planName').value.trim();
  const duration = parseInt(document.getElementById('planDuration').value) || 1;
  const durationUnit = document.getElementById('planDurationUnit').value;
  const dataLimit = parseInt(document.getElementById('planData').value) || 0;
  const speedLimit = parseFloat(document.getElementById('planSpeed').value) || 0;
  const price = parseFloat(document.getElementById('planPrice').value) || 0;
  const color = document.getElementById('planColor').value;

  if (!name) return alert('Plan name is required.');

  if (editingPlanId) {
    const p = planById(editingPlanId);
    if (p) Object.assign(p, { name, duration, durationUnit, dataLimit, speedLimit, price, color });
    editingPlanId = null;
    document.getElementById('planFormTitle').textContent = 'Add New Plan';
    document.getElementById('cancelPlanBtn').style.display = 'none';
  } else {
    plans.push({ id: uid(), name, duration, durationUnit, dataLimit, speedLimit, price, color });
  }
  save();
  clearPlanForm();
  renderPlans();
  populatePlanSelects();
});

document.getElementById('cancelPlanBtn').addEventListener('click', () => {
  editingPlanId = null;
  document.getElementById('planFormTitle').textContent = 'Add New Plan';
  document.getElementById('cancelPlanBtn').style.display = 'none';
  clearPlanForm();
});

function clearPlanForm() {
  document.getElementById('planName').value = '';
  document.getElementById('planDuration').value = 1;
  document.getElementById('planDurationUnit').value = 'hour';
  document.getElementById('planData').value = 0;
  document.getElementById('planSpeed').value = 0;
  document.getElementById('planPrice').value = '1.00';
  document.getElementById('planColor').value = '#3b82f6';
}

window.editPlan = (id) => {
  const p = planById(id);
  if (!p) return;
  editingPlanId = id;
  document.getElementById('planFormTitle').textContent = 'Edit Plan';
  document.getElementById('cancelPlanBtn').style.display = '';
  document.getElementById('planName').value = p.name;
  document.getElementById('planDuration').value = p.duration;
  document.getElementById('planDurationUnit').value = p.durationUnit;
  document.getElementById('planData').value = p.dataLimit;
  document.getElementById('planSpeed').value = p.speedLimit;
  document.getElementById('planPrice').value = p.price;
  document.getElementById('planColor').value = p.color;
};

window.deletePlan = (id) => {
  const inUse = vouchers.some(v => v.planId === id);
  if (inUse && !confirm('This plan has vouchers. Delete anyway? Existing vouchers will keep the plan data.')) return;
  plans = plans.filter(p => p.id !== id);
  save();
  renderPlans();
  populatePlanSelects();
};

// ── VOUCHERS ──────────────────────────────────────────────
function renderVouchers() {
  const filterPlan = document.getElementById('filterPlan').value;
  const filterStatus = document.getElementById('filterStatus').value;

  let list = [...vouchers];
  if (filterPlan) list = list.filter(v => v.planId === filterPlan);
  if (filterStatus) list = list.filter(v => voucherStatus(v) === filterStatus);
  list.sort((a, b) => b.createdAt - a.createdAt);

  const grid = document.getElementById('voucherGrid');
  if (!list.length) {
    grid.innerHTML = '<p style="color:#94a3b8;padding:20px">No vouchers found. Generate some in the Vouchers tab or Overview.</p>';
    return;
  }
  grid.innerHTML = list.map(v => {
    const p = planById(v.planId);
    const st = voucherStatus(v);
    return `
      <div class="voucher-card ${st === 'expired' ? 'expired' : st === 'active' ? '' : ''}">
        <span class="voucher-status ${st}">${st}</span>
        <div class="voucher-code">${v.code}</div>
        <div class="voucher-plan">${p ? p.name : 'Unknown Plan'}</div>
        <div class="voucher-price">${p ? fmt$(p.price) : ''}</div>
        ${v.usedAt ? `<div style="font-size:11px;color:#94a3b8;margin-top:4px">Used: ${new Date(v.usedAt).toLocaleDateString()}</div>` : ''}
        <div class="voucher-actions">
          ${st === 'unused' ? `<button class="btn-primary btn-sm" onclick="quickSell('${v.id}')">Sell</button>` : ''}
          <button class="btn-secondary btn-sm" onclick="printSingle('${v.id}')">Print</button>
          <button class="btn-danger btn-sm" onclick="deleteVoucher('${v.id}')">Del</button>
        </div>
      </div>`;
  }).join('');
}

window.quickSell = (id) => {
  const customer = prompt('Customer name (optional):') || 'Walk-in';
  const result = sellVoucher(id, customer);
  if (result && result.ok) {
    alert(`Sold! ${result.msg}`);
  } else {
    alert(result ? result.msg : 'Could not sell voucher.');
  }
  renderVouchers();
  renderOverview();
};

window.deleteVoucher = (id) => {
  if (!confirm('Delete this voucher?')) return;
  vouchers = vouchers.filter(v => v.id !== id);
  save();
  renderVouchers();
};

window.printSingle = (id) => {
  const v = vouchers.find(x => x.id === id);
  if (!v) return;
  printVouchers([v]);
};

document.getElementById('filterPlan').addEventListener('change', renderVouchers);
document.getElementById('filterStatus').addEventListener('change', renderVouchers);

// Generate Modal
document.getElementById('generateVouchersBtn').addEventListener('click', () => {
  document.getElementById('generateModal').style.display = 'flex';
});
document.getElementById('closeGenerateModal').addEventListener('click', () => {
  document.getElementById('generateModal').style.display = 'none';
});
document.getElementById('confirmGenerateBtn').addEventListener('click', () => {
  const planId = document.getElementById('genPlan').value;
  const qty = Math.min(parseInt(document.getElementById('genQty').value) || 1, 500);
  const prefix = document.getElementById('genPrefix').value.trim();
  if (!planId) return alert('Select a plan.');
  generateBatch(planId, qty, prefix);
  document.getElementById('generateModal').style.display = 'none';
  renderVouchers();
  renderOverview();
  alert(`Generated ${qty} voucher(s)!`);
});

// Print selected (all unused)
document.getElementById('printVouchersBtn').addEventListener('click', () => {
  const unused = vouchers.filter(v => voucherStatus(v) === 'unused');
  if (!unused.length) return alert('No unused vouchers to print.');
  printVouchers(unused);
});

// Delete expired
document.getElementById('deleteUsedBtn').addEventListener('click', () => {
  const count = vouchers.filter(v => voucherStatus(v) === 'expired').length;
  if (!count) return alert('No expired vouchers.');
  if (!confirm(`Delete ${count} expired voucher(s)?`)) return;
  vouchers = vouchers.filter(v => voucherStatus(v) !== 'expired');
  save();
  renderVouchers();
});

// Print
function printVouchers(list) {
  const area = document.getElementById('printArea');
  area.innerHTML = list.map(v => {
    const p = planById(v.planId);
    return `
      <div class="print-voucher">
        <h4>${settings.businessName}</h4>
        <div class="pcode">${v.code}</div>
        <div class="pplan">${p ? p.name : ''} · ${p ? fmtDuration(p.duration, p.durationUnit) : ''}</div>
        <div class="pprice">${p ? fmt$(p.price) : ''}</div>
      </div>`;
  }).join('');
  window.print();
  area.innerHTML = '';
}

// ── SALES ─────────────────────────────────────────────────
function renderSales() {
  const dateFilter = document.getElementById('filterDate').value;
  const planFilter = document.getElementById('filterSalesPlan').value;

  let list = [...sales];
  if (dateFilter) {
    const d = new Date(dateFilter);
    list = list.filter(s => {
      const sd = new Date(s.soldAt);
      return sd.getFullYear() === d.getFullYear() && sd.getMonth() === d.getMonth() && sd.getDate() === d.getDate();
    });
  }
  if (planFilter) list = list.filter(s => s.planId === planFilter);
  list.sort((a, b) => b.soldAt - a.soldAt);

  const totalRev = list.reduce((s, x) => s + Number(x.price), 0);
  document.getElementById('salesSummaryRow').innerHTML = `
    <span class="summary-pill">Total: ${list.length} sales</span>
    <span class="summary-pill">Revenue: ${fmt$(totalRev)}</span>
  `;

  const tbody = document.querySelector('#salesTable tbody');
  tbody.innerHTML = list.map(s => {
    const v = vouchers.find(x => x.code === s.voucherCode);
    const st = v ? voucherStatus(v) : 'expired';
    const badgeClass = st === 'active' ? 'badge-info' : st === 'unused' ? 'badge-success' : 'badge-gray';
    return `
      <tr>
        <td>${fmtDateTime(s.soldAt)}</td>
        <td><code>${s.voucherCode}</code></td>
        <td>${s.planName}</td>
        <td>${fmt$(s.price)}</td>
        <td>${s.customer || '—'}</td>
        <td><span class="badge ${badgeClass}">${st}</span></td>
      </tr>`;
  }).join('') || '<tr><td colspan="6" style="color:#94a3b8;text-align:center;padding:20px">No sales yet</td></tr>';
}

document.getElementById('filterDate').addEventListener('change', renderSales);
document.getElementById('filterSalesPlan').addEventListener('change', renderSales);

document.getElementById('exportCSVBtn').addEventListener('click', () => {
  const rows = [['Date', 'Code', 'Plan', 'Price', 'Customer', 'Status']];
  sales.forEach(s => {
    const v = vouchers.find(x => x.code === s.voucherCode);
    rows.push([fmtDateTime(s.soldAt), s.voucherCode, s.planName, s.price, s.customer || '', v ? voucherStatus(v) : 'expired']);
  });
  const csv = rows.map(r => r.map(c => `"${c}"`).join(',')).join('\n');
  const blob = new Blob([csv], { type: 'text/csv' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `hotspot-sales-${Date.now()}.csv`;
  a.click();
});

document.getElementById('clearSalesBtn').addEventListener('click', () => {
  if (!confirm('Clear all sales records? This cannot be undone.')) return;
  sales = [];
  save();
  renderSales();
  renderOverview();
});

// ── PORTAL PREVIEW ────────────────────────────────────────
function loadPortalSettings() {
  document.getElementById('portalBizName').value = settings.businessName;
  document.getElementById('portalWelcome').value = settings.welcome;
  document.getElementById('portalColor').value = settings.portalColor;
}

document.getElementById('savePortalSettings').addEventListener('click', () => {
  settings.businessName = document.getElementById('portalBizName').value.trim() || 'My Hotspot';
  settings.welcome = document.getElementById('portalWelcome').value.trim() || 'Welcome! Enter your voucher code.';
  settings.portalColor = document.getElementById('portalColor').value;
  save();
  document.getElementById('businessName').textContent = settings.businessName;
  renderPortalPreview();
  alert('Settings saved!');
});

function renderPortalPreview() {
  document.getElementById('pvBizName').textContent = settings.businessName;
  document.getElementById('pvWelcome').textContent = settings.welcome;

  const frame = document.getElementById('portalFrame');
  frame.style.background = `linear-gradient(135deg, ${settings.portalColor}, #7c3aed)`;

  const pvBtn = document.getElementById('pvConnectBtn');
  pvBtn.style.color = settings.portalColor;

  // Plans list in portal
  const pvPlans = document.getElementById('pvPlansList');
  pvPlans.innerHTML = plans.map(p => `
    <div class="pv-plan-card" style="border-left:3px solid ${p.color}">
      <span class="pv-plan-price">${fmt$(p.price)}</span>
      <strong>${p.name}</strong>
      <span>${fmtDuration(p.duration, p.durationUnit)} · ${p.dataLimit ? p.dataLimit + 'MB' : 'Unlimited data'} · ${p.speedLimit ? p.speedLimit + 'Mbps' : 'Full speed'}</span>
    </div>`).join('') || '<p style="opacity:.7;font-size:13px">No plans configured yet.</p>';
}

// Portal voucher validation (preview simulation)
document.getElementById('pvConnectBtn').addEventListener('click', () => {
  const code = document.getElementById('pvCodeInput').value.trim().toUpperCase();
  const msg = document.getElementById('pvMessage');
  if (!code) { msg.innerHTML = '<span class="pv-error">Please enter a voucher code.</span>'; return; }
  const result = useVoucher(code, 'Portal');
  if (result.ok) {
    msg.innerHTML = `<span class="pv-success">✓ ${result.msg}</span>`;
    document.getElementById('pvCodeInput').value = '';
    renderOverview();
    renderSales();
    renderVouchers();
  } else {
    msg.innerHTML = `<span class="pv-error">✗ ${result.msg}</span>`;
  }
});

// ── POPULATE PLAN SELECTS ─────────────────────────────────
function populatePlanSelects() {
  const selects = ['quickPlan', 'genPlan', 'filterPlan', 'filterSalesPlan'];
  selects.forEach(id => {
    const sel = document.getElementById(id);
    const val = sel.value;
    const isFilter = id.startsWith('filter');
    sel.innerHTML = isFilter ? '<option value="">All Plans</option>' : '<option value="">Select plan...</option>';
    plans.forEach(p => {
      const opt = document.createElement('option');
      opt.value = p.id;
      opt.textContent = `${p.name} — ${fmt$(p.price)}`;
      sel.appendChild(opt);
    });
    if (val) sel.value = val;
  });
}

// ── SEED DEFAULT DATA (first run) ─────────────────────────
function seedDefaultData() {
  if (plans.length) return; // Already initialized
  plans = [
    { id: uid(), name: '1 Hour', duration: 1, durationUnit: 'hour', dataLimit: 0, speedLimit: 0, price: 0.50, color: '#3b82f6' },
    { id: uid(), name: '3 Hours', duration: 3, durationUnit: 'hour', dataLimit: 0, speedLimit: 0, price: 1.00, color: '#22c55e' },
    { id: uid(), name: '1 Day', duration: 1, durationUnit: 'day', dataLimit: 500, speedLimit: 5, price: 2.00, color: '#f97316' },
    { id: uid(), name: '1 Week', duration: 1, durationUnit: 'week', dataLimit: 2000, speedLimit: 10, price: 5.00, color: '#a855f7' },
  ];
  save();
}

// ── BOOT ──────────────────────────────────────────────────
seedDefaultData();
// Pre-fill login for demo
document.getElementById('loginUser').value = settings.adminUser;
document.getElementById('loginPass').value = settings.adminPass;
