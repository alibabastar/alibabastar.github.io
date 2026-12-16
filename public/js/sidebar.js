function renderSidebar(active) {
  const links = [
    { href: '/admin/dashboard', icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/></svg>`, label: 'Dashboard' },
    { href: '/admin/packages', icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 2l9 4.5v9L12 20 3 15.5v-9L12 2z"/><path d="M12 20v-7.5M3 6.5l9 5 9-5"/></svg>`, label: 'Packages' },
    { href: '/admin/vouchers', icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="1" y="4" width="22" height="16" rx="2"/><path d="M1 10h22"/></svg>`, label: 'Vouchers' },
    { href: '/admin/sales',    icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 2v20M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></svg>`, label: 'Sales' },
    { href: '/portal',         icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M5 12.55a11 11 0 0 1 14.08 0M1.42 9a16 16 0 0 1 21.16 0M8.53 16.11a6 6 0 0 1 6.95 0M12 20h.01"/></svg>`, label: 'User Portal' },
  ];
  return `
  <aside class="sidebar">
    <div class="sidebar-logo">
      <h2>📶 WiFi Manager</h2>
      <span>Hotspot Admin</span>
    </div>
    <nav class="sidebar-nav">
      ${links.map(l => `<a href="${l.href}" class="${l.href.includes(active) ? 'active' : ''}">${l.icon}<span>${l.label}</span></a>`).join('')}
    </nav>
    <div class="sidebar-footer">
      <a href="#" onclick="logout();return false;"><span>⬅ Logout</span></a>
    </div>
  </aside>`;
}
