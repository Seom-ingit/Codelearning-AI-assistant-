// ═══ utils.js — 通用工具 ═══

export const $ = (id) => document.getElementById(id);

export function escapeHtml(v) {
  const d = document.createElement('div');
  d.textContent = v == null ? '' : String(v);
  return d.innerHTML;
}

export function escapeAttr(v) {
  const s = v == null ? '' : String(v);
  return s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/'/g, '&#39;').replace(/</g, '&lt;');
}

let _toastTimer = null;
export function showToast(msg, type) {
  type = type || 'info';
  const t = $('toast');
  if (!t) return;
  t.textContent = msg;
  t.className = 'toast ' + type;
  t.classList.remove('hidden');
  clearTimeout(_toastTimer);
  _toastTimer = setTimeout(function () { t.classList.add('hidden'); }, 3000);
}
