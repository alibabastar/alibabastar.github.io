const express = require('express');
const { read, write } = require('../data/db');

const router = express.Router();

// Captive portal login page
router.get('/portal', (req, res) => {
  const { mac, ip, url } = req.query;
  res.send(portalPage({ mac, ip, url, error: '', success: false }));
});

// Voucher activation
router.post('/portal/activate', (req, res) => {
  const { code, mac, ip, redirectUrl } = req.body;
  const vouchers = read('vouchers');
  const v = vouchers.find(x => x.code === code.trim().toUpperCase());

  if (!v) {
    return res.send(portalPage({ mac, ip, url: redirectUrl, error: 'Invalid voucher code. Please try again.' }));
  }
  if (v.status === 'active') {
    // allow re-auth if same device
    if (v.deviceMac && v.deviceMac !== mac) {
      return res.send(portalPage({ mac, ip, url: redirectUrl, error: 'This voucher is already in use on another device.' }));
    }
    return res.send(portalPage({ mac, ip, url: redirectUrl, success: true, voucher: v, error: '' }));
  }
  if (v.status === 'expired' || v.status === 'depleted') {
    return res.send(portalPage({ mac, ip, url: redirectUrl, error: 'This voucher has expired or been fully used.' }));
  }
  if (v.status === 'unused') {
    return res.send(portalPage({ mac, ip, url: redirectUrl, error: 'This voucher has not been activated for sale yet.' }));
  }

  // Activate (status === 'sold')
  v.status = 'active';
  v.activatedAt = new Date().toISOString();
  v.expiresAt = new Date(Date.now() + v.duration * 60 * 1000).toISOString();
  v.deviceMac = mac || '';
  v.deviceIp = ip || '';
  write('vouchers', vouchers);

  res.send(portalPage({ mac, ip, url: redirectUrl, success: true, voucher: v, error: '' }));
});

// API: check voucher status (for router integration)
router.get('/api/check/:code', (req, res) => {
  const vouchers = read('vouchers');
  const v = vouchers.find(x => x.code === req.params.code.toUpperCase());
  if (!v) return res.json({ allowed: false, reason: 'not_found' });
  if (v.status !== 'active') return res.json({ allowed: false, reason: v.status });

  const now = new Date();
  if (new Date(v.expiresAt) < now) {
    v.status = 'expired';
    write('vouchers', read('vouchers').map(x => x.id === v.id ? v : x));
    return res.json({ allowed: false, reason: 'expired' });
  }
  res.json({ allowed: true, expiresAt: v.expiresAt, dataLimitMB: v.dataLimitMB, dataUsedMB: v.dataUsedMB });
});

// API: report data usage (called by router/NAS)
router.post('/api/usage/:code', (req, res) => {
  const { usedMB } = req.body;
  const vouchers = read('vouchers');
  const idx = vouchers.findIndex(x => x.code === req.params.code.toUpperCase());
  if (idx === -1) return res.json({ success: false });

  const v = vouchers[idx];
  v.dataUsedMB = (v.dataUsedMB || 0) + parseFloat(usedMB || 0);

  if (v.dataLimitMB && v.dataUsedMB >= v.dataLimitMB) {
    v.status = 'depleted';
  }
  write('vouchers', vouchers);
  res.json({ success: true, dataUsedMB: v.dataUsedMB, status: v.status });
});

function portalPage({ mac, ip, url, error, success, voucher }) {
  const remaining = voucher ? Math.max(0, Math.round((new Date(voucher.expiresAt) - Date.now()) / 60000)) : 0;
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>HotspotPro - WiFi Access</title>
<link rel="stylesheet" href="/css/main.css">
<meta http-equiv="refresh" content="${success ? '3;url=' + (url || 'http://google.com') : ''}">
</head>
<body class="portal-body">
<div class="portal-card">
  <div class="portal-logo">
    <svg width="56" height="56" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
      <path d="M5 12.55a11 11 0 0 1 14.08 0"/><path d="M1.42 9a16 16 0 0 1 21.16 0"/>
      <path d="M8.53 16.11a6 6 0 0 1 6.95 0"/><line x1="12" y1="20" x2="12.01" y2="20"/>
    </svg>
    <h1>WiFi Access Portal</h1>
  </div>

  ${success ? `
  <div class="portal-success">
    <div class="success-icon">✓</div>
    <h2>Connected!</h2>
    <p>Welcome! Your internet session is active.</p>
    <div class="session-info">
      <div class="info-row"><span>Plan</span><strong>${voucher.planName}</strong></div>
      <div class="info-row"><span>Time remaining</span><strong>${remaining >= 60 ? Math.floor(remaining/60)+'h '+remaining%60+'m' : remaining+' minutes'}</strong></div>
      ${voucher.dataLimitMB ? `<div class="info-row"><span>Data limit</span><strong>${(voucher.dataLimitMB/1024).toFixed(1)} GB</strong></div>` : '<div class="info-row"><span>Data</span><strong>Unlimited</strong></div>'}
    </div>
    <p class="redirect-note">Redirecting to the internet in 3 seconds...</p>
    <a href="${url || 'http://google.com'}" class="btn btn-primary btn-full">Go Online Now</a>
  </div>
  ` : `
  <p class="portal-desc">Enter your voucher code to access the internet.</p>
  ${error ? `<div class="alert alert-error">${error}</div>` : ''}
  <form method="POST" action="/portal/activate">
    <input type="hidden" name="mac" value="${mac || ''}">
    <input type="hidden" name="ip" value="${ip || ''}">
    <input type="hidden" name="redirectUrl" value="${url || ''}">
    <div class="form-group">
      <label>Voucher Code</label>
      <input type="text" name="code" placeholder="XXXX-XXXX-XXXX-XXXX"
             class="code-input" autocomplete="off" autocapitalize="characters"
             required autofocus>
    </div>
    <button type="submit" class="btn btn-primary btn-full">Connect to WiFi</button>
  </form>
  <p class="buy-hint">Don't have a voucher? Purchase one at the front desk.</p>
  `}
</div>
</body></html>`;
}

module.exports = router;
