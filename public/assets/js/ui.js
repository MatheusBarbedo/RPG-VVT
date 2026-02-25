function escapeHtml(str) {
  return String(str ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');
}

function formatDateTime(iso) {
  if (!iso) return '—';
  try {
    const d = new Date(iso);
    return d.toLocaleString();
  } catch {
    return iso;
  }
}

function qs(name) {
  return new URLSearchParams(location.search).get(name);
}

let toastTimer;
function toast(msg) {
  const el = document.getElementById('toast');
  if (!el) return alert(msg);
  el.textContent = msg;
  el.style.display='flex';
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.style.display = 'none', 2400);
}

function openModal(id) {
  const back = document.getElementById(id);
  if (!back) return;
  back.style.display = 'flex';
}
function closeModal(id) {
  const back = document.getElementById(id);
  if (!back) return;
  back.style.display = 'none';
}
