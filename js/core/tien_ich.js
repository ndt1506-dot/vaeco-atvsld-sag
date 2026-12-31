/* core/tien_ich.js – Tiện ích dùng chung: esc, ngày giờ, định dạng, rút gọn quyền isP1/isMgr. (tách từ core.js, v4.2) */
'use strict';

/* ---------- tiện ích ---------- */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
/** Nội dung checklist: chữ trong [[ ]] là chữ nhấn (màu đỏ, đậm). rich: ra HTML; plain: bỏ dấu */
const rich = (s) => esc(s).replace(/\[\[([\s\S]+?)\]\]/g, '<em class="hl">$1</em>');
const plain = (s) => String(s ?? '').replace(/\[\[([\s\S]+?)\]\]/g, '$1');
const pad = (n) => String(n).padStart(2, '0');
const ymd = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const addDays = (s, n) => { const d = new Date(s + 'T12:00:00'); d.setDate(d.getDate() + n); return ymd(d); };
const isoDow = (s) => { const d = new Date(s + 'T12:00:00').getDay(); return d === 0 ? 7 : d; };
const fold = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase();
const truthy = (v) => v === true || /^(true|1|x|yes|có|co)$/i.test(String(v ?? '').trim());
/** dd/mm/yy */
const fmtDate = (s) => { if (!s) return ''; const [y, m, d] = String(s).slice(0, 10).split('-'); return d ? `${d}/${m}/${y.slice(2)}` : s; };
const fmtDM = (s) => { if (!s) return ''; const [, m, d] = String(s).slice(0, 10).split('-'); return `${d}/${m}`; };
const fmtTime = (iso) => { if (!iso) return ''; const d = new Date(iso); if (isNaN(d)) return String(iso); return `${pad(d.getHours())}:${pad(d.getMinutes())} ${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${String(d.getFullYear()).slice(2)}`; };
const fmtHM = (iso) => { if (!iso) return ''; const d = new Date(iso); return isNaN(d) ? '' : `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
/** Ô chọn ngày (date) / tháng (month): ô của trình duyệt ghi ngày theo ngôn ngữ của máy (máy tiếng Anh ra mm/dd/yyyy), nên che chữ đó và tự ghi dd/mm/yy, mm/yyyy.
 *  value của ô vẫn là yyyy-mm-dd. Đặt value bằng code thì dùng setDt() để chữ đổi theo. Sự kiện ở giao_dien.js. */
const dtText = (type, v) => (type === 'month' ? (v ? `${v.slice(5, 7)}/${v.slice(0, 4)}` : 'mm/yyyy') : fmtDate(v) || 'dd/mm/yy');
const dtIn = (type, id, v, cls = '', attr = '') => {
  const t = document.createElement('input'); t.type = type; // Firefox, Safari máy tính không có ô chọn tháng: giữ ô gõ chữ như cũ
  const inp = `<input class="input ${cls}" type="${type}" id="${id}" value="${esc(v || '')}" ${attr}>`;
  return t.type === type ? `<div class="dt">${inp}<b class="dt-v" aria-hidden="true">${dtText(type, v)}</b></div>` : inp;
};
const setDt = (el, v) => { el.value = v; const b = el.parentElement.querySelector('.dt-v'); if (b) b.textContent = dtText(el.type, el.value); };
const pct = (v) => (v === null || v === undefined || isNaN(v) ? '—' : `${Math.round(v * 1000) / 10}%`);
const nowIso = () => new Date().toISOString();
const uniq = (a) => [...new Set(a.filter((x) => x !== undefined && x !== null && x !== ''))];
/** Mã nhân viên: chỉ cần nhập số, bỏ qua VAE và số 0 ở đầu → 'VAE' + 5 chữ số */
const vaeId = (v) => { const s = String(v || '').replace(/\s+/g, '').toUpperCase(); const m = s.match(/^(?:VAE)?0*(\d+)$/); return m ? 'VAE' + m[1].padStart(5, '0') : s; };
const isP1 = () => S.user && S.user.role === 'P1';
const isMgr = () => S.user && (S.user.role === 'P1' || S.user.role === 'P2' || S.user.role === 'P3');
const isP4 = () => S.user && S.user.role === 'P4_SAG';
const isAdmin = () => S.user && (S.user.role === 'P1' || S.user.role === 'P2');
