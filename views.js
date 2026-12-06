// Server-rendered HTML layout helper

function layout(title, activePage, role, username, body) {
  const isAdmin = role === 'admin';
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title} - HotspotPro</title>
<link rel="stylesheet" href="/css/main.css">
</head>
<body>
<div class="app-layout">
  <aside class="sidebar">
    <div class="sidebar-brand">
      <h2>
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <path d="M5 12.55a11 11 0 0 1 14.08 0"/><path d="M1.42 9a16 16 0 0 1 21.16 0"/>
          <path d="M8.53 16.11a6 6 0 0 1 6.95 0"/><line x1="12" y1="20" x2="12.01" y2="20"/>
        </svg>
        HotspotPro
      </h2>
      <p>WiFi Voucher System</p>
    </div>
    <nav class="sidebar-nav">
      <div class="nav-section">Main</div>
      <a href="/dashboard" class="${activePage === 'dashboard' ? 'active' : ''}"><span class="nav-icon">📊</span> Dashboard</a>
      <a href="/sell" class="${activePage === 'sell' ? 'active' : ''}"><span class="nav-icon">💳</span> Sell Voucher</a>
      <a href="/vouchers" class="${activePage === 'vouchers' ? 'active' : ''}"><span class="nav-icon">🎫</span> Vouchers</a>
      <a href="/sales" class="${activePage === 'sales' ? 'active' : ''}"><span class="nav-icon">📋</span> Sales History</a>
      ${isAdmin ? `
      <div class="nav-section">Admin</div>
      <a href="/generate" class="${activePage === 'generate' ? 'active' : ''}"><span class="nav-icon">⚡</span> Generate</a>
      <a href="/plans" class="${activePage === 'plans' ? 'active' : ''}"><span class="nav-icon">📦</span> Plans</a>
      <a href="/portal-preview" class="${activePage === 'portal' ? 'active' : ''}"><span class="nav-icon">🌐</span> Portal Preview</a>
      ` : ''}
    </nav>
    <div class="sidebar-footer">
      <div class="sidebar-user">
        <div class="user-avatar">${username[0].toUpperCase()}</div>
        <div class="user-info">
          <span>${username}</span>
          <small>${role}</small>
        </div>
      </div>
      <a href="/logout" class="btn btn-secondary btn-sm" style="margin-top:.75rem;width:100%;justify-content:center;">Sign Out</a>
    </div>
  </aside>
  <div class="main-content">
    <div class="top-bar">
      <h1>${title}</h1>
      <div>${new Date().toLocaleDateString('en-US', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}</div>
    </div>
    <div class="page-content">
      ${body}
    </div>
  </div>
</div>
<script src="/js/app.js"></script>
</body>
</html>`;
}

module.exports = { layout };
