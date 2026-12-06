// Shared utilities for HotspotPro admin

function formatDate(iso) {
  if (!iso) return '—';
  return new Date(iso).toLocaleString();
}

function formatMB(mb) {
  if (mb === null || mb === undefined) return 'Unlimited';
  if (mb >= 1024) return (mb / 1024).toFixed(1) + ' GB';
  return mb + ' MB';
}

function statusBadge(status) {
  return `<span class="badge badge-${status}">${status}</span>`;
}

function showAlert(msg, type = 'success', containerId = 'alert-area') {
  const el = document.getElementById(containerId);
  if (!el) return;
  el.innerHTML = `<div class="alert alert-${type}">${msg}</div>`;
  setTimeout(() => { if (el) el.innerHTML = ''; }, 4000);
}

function openModal(id) { document.getElementById(id).classList.add('open'); }
function closeModal(id) { document.getElementById(id).classList.remove('open'); }

// Close modal on overlay click
document.addEventListener('click', e => {
  if (e.target.classList.contains('modal-overlay')) {
    e.target.classList.remove('open');
  }
});

async function apiFetch(url, opts = {}) {
  const r = await fetch(url, {
    headers: { 'Content-Type': 'application/json', ...opts.headers },
    ...opts,
  });
  return r.json();
}

function copyText(text) {
  navigator.clipboard.writeText(text).then(() => showAlert('Copied to clipboard!'));
}
