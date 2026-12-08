// ===== State & Storage =====

const DB = {
  load(key, def) {
    try { return JSON.parse(localStorage.getItem('hotspot_' + key)) ?? def; }
    catch { return def; }
  },
  save(key, val) { localStorage.setItem('hotspot_' + key, JSON.stringify(val)); }
};

let state = {
  vouchers: DB.load('vouchers', []),
  plans: DB.load('plans', defaultPlans()),
  settings: DB.load('settings', { username: 'admin', password: 'admin123' }),
  biz: DB.load('biz', { name: 'My Hotspot', currency: '$' }),
  portal: DB.load('portal', { title: 'Free WiFi Access', subtitle: 'Enter your voucher code to connect', bg: '#ffffff', btn: '#2563eb', biz: 'My Hotspot' }),
  lastGenerated: [],
  editingPlanId: null,
  currentPage: 1,
  pageSize: 20,
};

function defaultPlans() {
  return [
    { id: uid(), name: '30 Minutes', duration: 30, data: 100, speed: 5, price: 0.50, color: '#16a34a', desc: 'Quick 30 min access' },
    { id: uid(), name: '1 Hour',    duration: 60, data: 250, speed: 10, price: 1.00, color: '#2563eb', desc: '1 hour standard access' },
    { id: uid(), name: '3 Hours',   duration: 180, data: 750, speed: 10, price: 2.50, color: '#7c3aed', desc: 'Extended 3 hour access' },
    { id: uid(), name: 'Daily',     duration: 1440, data: 2048, speed: 20, price: 5.00, color: '#ea580c', desc: 'Full day unlimited' },
    { id: uid(), name: 'Weekly',    duration: 10080, data: 10240, speed: 20, price: 20.00, color: '#dc2626', desc: '7 day access pass' },
  ];
}

function uid() {
  return Math.random().toString(36).slice(2, 10).toUpperCase();
}

function persist() {
  DB.save('vouchers', state.vouchers);
  DB.save('plans', state.plans);
  DB.save('settings', state.settings);
  DB.save('biz', state.biz);
  DB.save('portal', state.portal);
}

// ===== Auth =====

function doLogin() {
  const user = document.getElementById('login-user').value.trim();
  const pass = document.getElementById('login-pass').value;
  const err = document.getElementById('login-error');
  if (user === state.settings.username && pass === state.settings.password) {
    document.getElementById('login-screen').classList.remove('active');
    document.getElementById('login-screen').classList.add('hidden');
    document.getElementById('app-screen').classList.remove('hidden');
    document.getElementById('app-screen').classList.add('active');
    err.classList.add('hidden');
    initApp();
  } else {
    err.classList.remove('hidden');
  }
}

document.getElementById('login-pass').addEventListener('keydown', e => { if (e.key === 'Enter') doLogin(); });
document.getElementById('login-user').addEventListener('keydown', e => { if (e.key === 'Enter') doLogin(); });

function doLogout() {
  document.getElementById('app-screen').classList.remove('active');
  document.getElementById('app-screen').classList.add('hidden');
  document.getElementById('login-screen').classList.remove('hidden');
  document.getElementById('login-screen').classList.add('active');
  document.getElementById('login-pass').value = '';
}

// ===== Navigation =====

function showPage(name, el) {
  document.querySelectorAll('.page').forEach(p => { p.classList.remove('active'); p.classList.add('hidden'); });
  document.querySelectorAll('.nav-item').forEach(n => n.classList.remove('active'));
  const pg = document.getElementById('page-' + name);
  if (pg) { pg.classList.add('active'); pg.classList.remove('hidden'); }
  if (el) el.classList.add('active');
  if (name === 'dashboard') renderDashboard();
  if (name === 'vouchers') { state.currentPage = 1; renderVoucherList(); populateFilterPlanSelect(); }
  if (name === 'sales') initSales();
  if (name === 'plans') renderPlans();
  if (name === 'portal') initPortal();
  if (name === 'settings') initSettings();
  if (name === 'generate') populateGenPlan();
  return false;
}

// ===== Init =====

function initApp() {
  renderDashboard();
}

// ===== Dashboard =====

function renderDashboard() {
  const total = state.vouchers.length;
  const active = state.vouchers.filter(v => v.status === 'active').length;
  const unused = state.vouchers.filter(v => v.status === 'unused').length;
  const revenue = state.vouchers
    .filter(v => v.status === 'active' || v.status === 'expired')
    .reduce((s, v) => s + (v.price || 0), 0);

  document.getElementById('stat-total').textContent = total;
  document.getElementById('stat-active').textContent = active;
  document.getElementById('stat-unused').textContent = unused;
  document.getElementById('stat-revenue').textContent = currency(revenue);

  // Recent table
  const tbody = document.getElementById('recent-tbody');
  const recent = [...state.vouchers].sort((a, b) => b.createdAt - a.createdAt).slice(0, 8);
  tbody.innerHTML = recent.map(v => `
    <tr>
      <td><code style="font-size:.82rem;">${v.code}</code></td>
      <td>${v.planName}</td>
      <td><span class="badge badge-${v.status}">${v.status}</span></td>
      <td>${fmtDate(v.createdAt)}</td>
    </tr>
  `).join('') || '<tr><td colspan="4" style="text-align:center;color:#94a3b8;">No vouchers yet</td></tr>';

  // Plan chart
  const chartEl = document.getElementById('plan-chart');
  const planCounts = {};
  state.vouchers.forEach(v => { planCounts[v.planName] = (planCounts[v.planName] || 0) + 1; });
  const max = Math.max(...Object.values(planCounts), 1);
  const planMap = {};
  state.plans.forEach(p => { planMap[p.name] = p.color; });
  chartEl.innerHTML = Object.entries(planCounts).map(([name, count]) => `
    <div class="chart-bar-row">
      <div class="chart-bar-label">${name}</div>
      <div class="chart-bar-track">
        <div class="chart-bar-fill" style="width:${(count/max)*100}%;background:${planMap[name]||'#2563eb'};"></div>
      </div>
      <div class="chart-bar-val">${count}</div>
    </div>
  `).join('') || '<p style="color:#94a3b8;font-size:.85rem;">No data yet</p>';
}

// ===== Generate Vouchers =====

function populateGenPlan() {
  const sel = document.getElementById('gen-plan');
  sel.innerHTML = state.plans.map(p => `<option value="${p.id}">${p.name} — ${currency(p.price)}</option>`).join('');
}

function generateVouchers() {
  const planId = document.getElementById('gen-plan').value;
  const qty = parseInt(document.getElementById('gen-qty').value) || 1;
  const prefix = document.getElementById('gen-prefix').value.trim().toUpperCase();
  const expiry = parseInt(document.getElementById('gen-expiry').value) || 0;
  const batch = document.getElementById('gen-batch').value.trim();
  const plan = state.plans.find(p => p.id === planId);
  if (!plan) return toast('No plan selected');
  if (qty < 1 || qty > 500) return toast('Quantity must be between 1 and 500');

  const newVouchers = [];
  for (let i = 0; i < qty; i++) {
    const code = (prefix ? prefix + '-' : '') + 'HS-' + uid() + uid().slice(0, 4);
    newVouchers.push({
      id: uid() + uid(),
      code,
      planId: plan.id,
      planName: plan.name,
      price: plan.price,
      duration: plan.duration,
      data: plan.data,
      speed: plan.speed,
      color: plan.color,
      status: 'unused',
      createdAt: Date.now(),
      usedAt: null,
      expiresAt: null,
      expiryDays: expiry,
      batch: batch || null,
    });
  }

  state.vouchers.push(...newVouchers);
  state.lastGenerated = newVouchers;
  persist();

  document.getElementById('gen-result-title').textContent = `Generated ${qty} Voucher${qty > 1 ? 's' : ''} — ${plan.name}`;
  renderVoucherTickets(newVouchers);
  document.getElementById('gen-result').classList.remove('hidden');
  toast(`${qty} voucher${qty > 1 ? 's' : ''} generated!`);
}

function renderVoucherTickets(vouchers) {
  const area = document.getElementById('voucher-print-area');
  area.innerHTML = vouchers.map(v => {
    const durationStr = v.duration === 0 ? 'Unlimited time' : fmtMinutes(v.duration);
    const dataStr = v.data === 0 ? 'Unlimited data' : v.data + ' MB';
    const speedStr = v.speed === 0 ? '' : ' · ' + v.speed + ' Mbps';
    return `
      <div class="voucher-ticket" style="--plan-color:${v.color};">
        <div class="voucher-biz">${state.biz.name}</div>
        <div class="voucher-plan-name">${v.planName}</div>
        <div class="voucher-plan-details">${durationStr} · ${dataStr}${speedStr}</div>
        <div class="voucher-code">${v.code}</div>
        <div class="voucher-price">${currency(v.price)}</div>
        <div class="voucher-footer-note">Valid for single use · ${state.biz.name}</div>
      </div>
    `;
  }).join('');
}

function printVouchers() { window.print(); }

function copyVouchers() {
  const codes = state.lastGenerated.map(v => v.code).join('\n');
  navigator.clipboard.writeText(codes).then(() => toast('Codes copied!')).catch(() => toast('Copy failed'));
}

function exportCSV() {
  const rows = [['Code', 'Plan', 'Price', 'Duration', 'Data(MB)', 'Speed(Mbps)', 'Batch', 'Status']];
  state.lastGenerated.forEach(v => {
    rows.push([v.code, v.planName, v.price, v.duration, v.data, v.speed, v.batch || '', v.status]);
  });
  downloadCSV('vouchers.csv', rows);
}

// ===== Voucher List =====

function populateFilterPlanSelect() {
  const sel = document.getElementById('voucher-filter-plan');
  const names = [...new Set(state.vouchers.map(v => v.planName))];
  sel.innerHTML = '<option value="">All Plans</option>' + names.map(n => `<option value="${n}">${n}</option>`).join('');
}

function renderVoucherList() {
  const search = document.getElementById('voucher-search').value.toLowerCase();
  const statusF = document.getElementById('voucher-filter-status').value;
  const planF = document.getElementById('voucher-filter-plan').value;

  let filtered = state.vouchers.filter(v => {
    if (search && !v.code.toLowerCase().includes(search) && !(v.batch || '').toLowerCase().includes(search)) return false;
    if (statusF && v.status !== statusF) return false;
    if (planF && v.planName !== planF) return false;
    return true;
  });

  filtered.sort((a, b) => b.createdAt - a.createdAt);

  const total = filtered.length;
  const pages = Math.max(1, Math.ceil(total / state.pageSize));
  if (state.currentPage > pages) state.currentPage = pages;
  const start = (state.currentPage - 1) * state.pageSize;
  const page = filtered.slice(start, start + state.pageSize);

  const tbody = document.getElementById('voucher-tbody');
  tbody.innerHTML = page.map(v => `
    <tr>
      <td><input type="checkbox" class="voucher-cb" data-id="${v.id}" /></td>
      <td><code style="font-size:.82rem;">${v.code}</code></td>
      <td><span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:${v.color};margin-right:5px;"></span>${v.planName}</td>
      <td><span class="badge badge-${v.status}">${v.status}</span></td>
      <td style="color:#94a3b8;font-size:.8rem;">${v.batch || '—'}</td>
      <td>${fmtDate(v.createdAt)}</td>
      <td>${v.usedAt ? fmtDate(v.usedAt) : '—'}</td>
      <td>${v.expiresAt ? fmtDate(v.expiresAt) : '—'}</td>
      <td>
        <button class="btn btn-danger-outline" style="font-size:.75rem;padding:.3rem .6rem;" onclick="deleteVoucher('${v.id}')">Delete</button>
      </td>
    </tr>
  `).join('') || '<tr><td colspan="9" style="text-align:center;color:#94a3b8;padding:1.5rem;">No vouchers found</td></tr>';

  // Pagination
  const pg = document.getElementById('voucher-pagination');
  pg.innerHTML = '';
  for (let i = 1; i <= pages; i++) {
    const btn = document.createElement('button');
    btn.className = 'page-btn' + (i === state.currentPage ? ' active' : '');
    btn.textContent = i;
    btn.onclick = () => { state.currentPage = i; renderVoucherList(); };
    pg.appendChild(btn);
  }
}

function toggleSelectAll(cb) {
  document.querySelectorAll('.voucher-cb').forEach(c => { c.checked = cb.checked; });
}

function deleteVoucher(id) {
  state.vouchers = state.vouchers.filter(v => v.id !== id);
  persist();
  renderVoucherList();
  toast('Voucher deleted');
}

function deleteSelected() {
  const ids = [...document.querySelectorAll('.voucher-cb:checked')].map(c => c.dataset.id);
  if (!ids.length) return toast('No vouchers selected');
  if (!confirm(`Delete ${ids.length} voucher(s)?`)) return;
  state.vouchers = state.vouchers.filter(v => !ids.includes(v.id));
  persist();
  renderVoucherList();
  toast(`${ids.length} voucher(s) deleted`);
}

// ===== Sales Report =====

function initSales() {
  const now = new Date();
  const firstDay = new Date(now.getFullYear(), now.getMonth(), 1);
  document.getElementById('sales-from').value = toDateInput(firstDay);
  document.getElementById('sales-to').value = toDateInput(now);
  renderSales();
}

function renderSales() {
  const from = new Date(document.getElementById('sales-from').value).getTime();
  const to = new Date(document.getElementById('sales-to').value).getTime() + 86400000;

  const sold = state.vouchers.filter(v => (v.status === 'active' || v.status === 'expired') && v.usedAt >= from && v.usedAt <= to);
  const totalRev = sold.reduce((s, v) => s + (v.price || 0), 0);
  const avg = sold.length ? totalRev / sold.length : 0;

  document.getElementById('s-sold').textContent = sold.length;
  document.getElementById('s-revenue').textContent = currency(totalRev);
  document.getElementById('s-avg').textContent = currency(avg);

  // By plan
  const planMap = {};
  sold.forEach(v => {
    if (!planMap[v.planName]) planMap[v.planName] = { qty: 0, price: v.price, revenue: 0, color: v.color };
    planMap[v.planName].qty++;
    planMap[v.planName].revenue += v.price || 0;
  });

  document.getElementById('sales-plan-tbody').innerHTML = Object.entries(planMap)
    .sort((a, b) => b[1].revenue - a[1].revenue)
    .map(([name, d]) => `
      <tr>
        <td><span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:${d.color};margin-right:5px;"></span>${name}</td>
        <td>${d.qty}</td>
        <td>${currency(d.price)}</td>
        <td style="font-weight:600;">${currency(d.revenue)}</td>
      </tr>
    `).join('') || '<tr><td colspan="4" style="text-align:center;color:#94a3b8;">No sales in this period</td></tr>';

  // Transaction log
  document.getElementById('sales-log-tbody').innerHTML = [...sold]
    .sort((a, b) => b.usedAt - a.usedAt)
    .map(v => `
      <tr>
        <td><code style="font-size:.82rem;">${v.code}</code></td>
        <td>${v.planName}</td>
        <td>${currency(v.price)}</td>
        <td>${fmtDate(v.usedAt)}</td>
        <td><span class="badge badge-${v.status}">${v.status}</span></td>
      </tr>
    `).join('') || '<tr><td colspan="5" style="text-align:center;color:#94a3b8;">No transactions</td></tr>';
}

function exportSalesCSV() {
  const from = new Date(document.getElementById('sales-from').value).getTime();
  const to = new Date(document.getElementById('sales-to').value).getTime() + 86400000;
  const sold = state.vouchers.filter(v => (v.status === 'active' || v.status === 'expired') && v.usedAt >= from && v.usedAt <= to);
  const rows = [['Code', 'Plan', 'Price', 'Used On', 'Status']];
  sold.forEach(v => rows.push([v.code, v.planName, v.price, new Date(v.usedAt).toLocaleString(), v.status]));
  downloadCSV('sales-report.csv', rows);
}

// ===== Plans =====

function renderPlans() {
  const tbody = document.getElementById('plans-tbody');
  tbody.innerHTML = state.plans.map(p => `
    <tr>
      <td style="font-weight:600;">${p.name}</td>
      <td>${p.duration === 0 ? 'Unlimited' : fmtMinutes(p.duration)}</td>
      <td>${p.data === 0 ? 'Unlimited' : p.data + ' MB'}</td>
      <td>${p.speed === 0 ? 'Unlimited' : p.speed + ' Mbps'}</td>
      <td style="font-weight:600;">${currency(p.price)}</td>
      <td><span style="display:inline-block;width:20px;height:20px;border-radius:4px;background:${p.color};border:1px solid rgba(0,0,0,.1);"></span></td>
      <td>
        <div class="btn-row">
          <button class="btn btn-outline" style="font-size:.75rem;padding:.3rem .6rem;" onclick="openPlanModal('${p.id}')">Edit</button>
          <button class="btn btn-danger-outline" style="font-size:.75rem;padding:.3rem .6rem;" onclick="deletePlan('${p.id}')">Delete</button>
        </div>
      </td>
    </tr>
  `).join('') || '<tr><td colspan="7" style="text-align:center;color:#94a3b8;">No plans yet</td></tr>';
}

function openPlanModal(id) {
  state.editingPlanId = id || null;
  const plan = id ? state.plans.find(p => p.id === id) : null;
  document.getElementById('plan-modal-title').textContent = plan ? 'Edit Plan' : 'Add Plan';
  document.getElementById('plan-name').value = plan ? plan.name : '';
  document.getElementById('plan-price').value = plan ? plan.price : '';
  document.getElementById('plan-duration').value = plan ? plan.duration : '';
  document.getElementById('plan-data').value = plan ? plan.data : '';
  document.getElementById('plan-speed').value = plan ? plan.speed : '';
  document.getElementById('plan-color').value = plan ? plan.color : '#2563eb';
  document.getElementById('plan-desc').value = plan ? (plan.desc || '') : '';
  document.getElementById('plan-modal').classList.remove('hidden');
}

function closePlanModal() {
  document.getElementById('plan-modal').classList.add('hidden');
  state.editingPlanId = null;
}

function savePlan() {
  const name = document.getElementById('plan-name').value.trim();
  const price = parseFloat(document.getElementById('plan-price').value) || 0;
  const duration = parseInt(document.getElementById('plan-duration').value) || 0;
  const data = parseInt(document.getElementById('plan-data').value) || 0;
  const speed = parseInt(document.getElementById('plan-speed').value) || 0;
  const color = document.getElementById('plan-color').value;
  const desc = document.getElementById('plan-desc').value.trim();
  if (!name) return toast('Plan name is required');
  if (state.editingPlanId) {
    const p = state.plans.find(p => p.id === state.editingPlanId);
    if (p) Object.assign(p, { name, price, duration, data, speed, color, desc });
  } else {
    state.plans.push({ id: uid(), name, price, duration, data, speed, color, desc });
  }
  persist();
  closePlanModal();
  renderPlans();
  toast('Plan saved!');
}

function deletePlan(id) {
  if (!confirm('Delete this plan?')) return;
  state.plans = state.plans.filter(p => p.id !== id);
  persist();
  renderPlans();
  toast('Plan deleted');
}

// ===== Portal =====

function initPortal() {
  document.getElementById('cust-title').value = state.portal.title;
  document.getElementById('cust-subtitle').value = state.portal.subtitle;
  document.getElementById('cust-bg').value = state.portal.bg;
  document.getElementById('cust-btn').value = state.portal.btn;
  document.getElementById('cust-biz').value = state.portal.biz;
  updatePortalPreview();
}

function updatePortalPreview() {
  const title = document.getElementById('cust-title').value;
  const subtitle = document.getElementById('cust-subtitle').value;
  const bg = document.getElementById('cust-bg').value;
  const btn = document.getElementById('cust-btn').value;
  const biz = document.getElementById('cust-biz').value;
  document.getElementById('portal-title-preview').textContent = title;
  document.getElementById('portal-subtitle-preview').textContent = subtitle;
  document.getElementById('portal-box').style.background = bg;
  document.getElementById('portal-logo-preview').textContent = biz;
  const portalBtn = document.getElementById('portal-btn');
  if (portalBtn) portalBtn.style.background = btn;
}

function savePortalSettings() {
  state.portal.title = document.getElementById('cust-title').value;
  state.portal.subtitle = document.getElementById('cust-subtitle').value;
  state.portal.bg = document.getElementById('cust-bg').value;
  state.portal.btn = document.getElementById('cust-btn').value;
  state.portal.biz = document.getElementById('cust-biz').value;
  persist();
  toast('Portal settings saved!');
}

function redeemVoucher() {
  const code = document.getElementById('portal-code-input').value.trim().toUpperCase();
  const result = document.getElementById('portal-result');
  result.className = '';
  result.classList.remove('hidden');
  if (!code) { result.className = 'error'; result.textContent = 'Please enter a voucher code.'; return; }

  const voucher = state.vouchers.find(v => v.code === code);
  if (!voucher) { result.className = 'error'; result.textContent = 'Invalid voucher code. Please check and try again.'; return; }
  if (voucher.status === 'expired') { result.className = 'error'; result.textContent = 'This voucher has expired.'; return; }
  if (voucher.status === 'active') { result.className = 'error'; result.textContent = 'This voucher is already in use.'; return; }

  voucher.status = 'active';
  voucher.usedAt = Date.now();
  if (voucher.expiryDays > 0) {
    voucher.expiresAt = Date.now() + voucher.expiryDays * 86400000;
  }
  persist();

  const durationStr = voucher.duration === 0 ? 'unlimited time' : fmtMinutes(voucher.duration);
  const dataStr = voucher.data === 0 ? 'unlimited data' : voucher.data + ' MB';
  result.className = 'success';
  result.innerHTML = `Connected! Enjoy your ${durationStr} of WiFi access.<br><small style="color:#64748b;">${dataStr} included. Plan: ${voucher.planName}</small>`;
  document.getElementById('portal-code-input').value = '';
  toast('Voucher redeemed successfully!');
}

// ===== Settings =====

function initSettings() {
  document.getElementById('set-username').value = state.settings.username;
  document.getElementById('set-password').value = '';
  document.getElementById('set-biz-name').value = state.biz.name;
  document.getElementById('set-currency').value = state.biz.currency;
}

function saveSettings() {
  const user = document.getElementById('set-username').value.trim();
  const pass = document.getElementById('set-password').value;
  if (!user) return toast('Username cannot be empty');
  state.settings.username = user;
  if (pass) state.settings.password = pass;
  persist();
  toast('Account settings saved!');
}

function saveBizSettings() {
  const name = document.getElementById('set-biz-name').value.trim() || 'My Hotspot';
  const curr = document.getElementById('set-currency').value.trim() || '$';
  state.biz.name = name;
  state.biz.currency = curr;
  persist();
  toast('Business info saved!');
}

function exportAllData() {
  const data = JSON.stringify({ vouchers: state.vouchers, plans: state.plans, biz: state.biz, portal: state.portal, settings: { username: state.settings.username } }, null, 2);
  const blob = new Blob([data], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'hotspot-backup.json';
  a.click();
  toast('Data exported!');
}

function clearAllVouchers() {
  if (!confirm('Delete ALL vouchers? This cannot be undone.')) return;
  state.vouchers = [];
  persist();
  toast('All vouchers cleared');
}

function factoryReset() {
  if (!confirm('Factory reset will delete ALL data including plans and settings. Continue?')) return;
  if (!confirm('Are you absolutely sure?')) return;
  localStorage.clear();
  location.reload();
}

// ===== Helpers =====

function currency(val) {
  return (state.biz.currency || '$') + Number(val).toFixed(2);
}

function fmtDate(ts) {
  if (!ts) return '—';
  return new Date(ts).toLocaleString(undefined, { month: 'short', day: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

function fmtMinutes(mins) {
  if (mins < 60) return mins + ' min';
  if (mins < 1440) return (mins / 60).toFixed(0) + ' hr' + (mins >= 120 ? 's' : '');
  if (mins < 10080) return (mins / 1440).toFixed(0) + ' day' + (mins >= 2880 ? 's' : '');
  return (mins / 10080).toFixed(0) + ' week' + (mins >= 20160 ? 's' : '');
}

function toDateInput(d) {
  return d.toISOString().split('T')[0];
}

function downloadCSV(filename, rows) {
  const csv = rows.map(r => r.map(c => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n');
  const blob = new Blob([csv], { type: 'text/csv' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
}

let toastTimer;
function toast(msg) {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.add('hidden'), 2800);
}
