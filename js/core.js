/* Lõi ứng dụng: tiện ích, trạng thái, API, đăng nhập, điều hướng theo P1/P2/P3, đồng bộ, tài khoản */
'use strict';

const APP_VERSION = '3.1.5-preview';
const BR = { SAG: 'SAG', ATVSLD: 'ATVSLĐ' };
const ROLE_LABEL = { P1: 'P1 · Quản lý trung tâm', P2: 'P2 · Quản lý đội', P3: 'P3 · Thành viên' };
const ROLE_DESC = {
  P1: 'Ban giám đốc, phó giám đốc, quản lý SAG & ATVSLĐ toàn trung tâm – xem và quản lý mọi đội.',
  P2: 'Đội trưởng, đội phó, đầu mối SAG & ATVSLĐ của đội – phân công và quản trị trong đội mình.',
  P3: 'Thành viên đội – điền checklist khi được phân công, xem thông tin của đội mình.',
};
const DOW = ['', 'Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7', 'Chủ nhật'];
const DOW_S = ['', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];
const BUOI = { S: 'Buổi sáng', C: 'Buổi chiều', X: '' };

/* ---------- tiện ích ---------- */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
/** [[chữ]] → nhấn mạnh đỏ đậm (theo mẫu checklist) */
const rich = (s) => esc(s).replace(/\[\[(.+?)\]\]/g, '<em class="hl">$1</em>');
const plain = (s) => String(s ?? '').replace(/\[\[(.+?)\]\]/g, '$1');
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
const pct = (v) => (v === null || v === undefined || isNaN(v) ? '—' : `${Math.round(v * 1000) / 10}%`);
const nowIso = () => new Date().toISOString();
const uniq = (a) => [...new Set(a.filter((x) => x !== undefined && x !== null && x !== ''))];
/** Mã nhân viên: chỉ cần nhập số, bỏ qua VAE và số 0 ở đầu → 'VAE' + 5 chữ số */
const vaeId = (v) => { const s = String(v || '').replace(/\s+/g, '').toUpperCase(); const m = s.match(/^(?:VAE)?0*(\d+)$/); return m ? 'VAE' + m[1].padStart(5, '0') : s; };
const isP1 = () => S.user && S.user.role === 'P1';
const isMgr = () => S.user && (S.user.role === 'P1' || S.user.role === 'P2');
/** Nhãn trực: máy chủ v3 trả sẵn 'Zone 128' / 'Tổ 2' */
const zoneLabel = (to) => (!to ? '' : /^(Zone|Tổ)\s/.test(to) ? to : `Zone ${to}`);
const zoneKey = (z) => String(z || '').replace(/^(Zone|Tổ)\s+/, '');
const zoneDays = (to) => { const k = zoneKey(to); if (/^Tổ/.test(to || '')) return ''; const z = (S.master.zones || []).find((x) => x.to === k); return z ? z.days.map((d) => DOW[d]).join(' & ') : ''; };
const TO_LIST = { zone: ['128', '34', '567', 'AVI'], to2: ['1', '2'], to7: ['1', '2', '3', '4', '5', '6', '7'], all: [] };
/** Tổ trực theo quy tắc: Đội 5 theo zone; Đội khác tổ 1 (T2, T7, CN) / tổ 2 (T3–T6); SCCT tổ n (CN = tổ 1, T2 = tổ 2 …); PVBD không chia tổ */
function dutyOf(rule, date) { const d = isoDow(date); if (rule === 'zone') return dutyZone(date); if (rule === 'to2') return d === 1 || d === 6 || d === 7 ? '1' : '2'; if (rule === 'to7') return d === 7 ? '1' : String(d + 1); return ''; }
const dutyText = (rule, date) => { const k = dutyOf(rule, date); return !k ? '' : rule === 'zone' ? 'Zone ' + k : 'Tổ ' + k; };
const dutyZone = (date) => { const d = isoDow(date); const z = (S.master.zones || []).find((x) => x.days.includes(d)); return z ? z.to : ''; };
const teamInfo = (code) => (S.master.teams || []).find((t) => t.code === code) || { code, name: code, sag: false, atvsld: false, to_rule: 'all', to_list: [] };
const teamName = (code) => teamInfo(code).name || code;
const firstName = (n) => String(n || '?').trim().split(/\s+/).pop();

/* ---------- trạng thái ---------- */
const S = {
  token: null, user: null,
  master: { teams: [], zones: [], items: [], users: [], settings: {}, my: [] },
  meta: {}, view: 'info', syncing: false, pending: 0, errors: 0, installEvt: null,
  dep: { date: null, branch: 'SAG', auto: true },
};
const setting = (k, d) => (S.master.settings && S.master.settings[k] !== undefined && S.master.settings[k] !== '' ? S.master.settings[k] : d);

/* ---------- API ---------- */
class ApiError extends Error { constructor(msg, kind, code) { super(msg); this.kind = kind; this.code = code; } }
const apiUrl = () => (window.APP_CONFIG.API_URL || S.meta.api_url || '').trim();

async function api(action, payload = {}) {
  const url = apiUrl();
  if (!url) throw new ApiError('Chưa cấu hình địa chỉ máy chủ', 'CONFIG');
  if (!navigator.onLine) throw new ApiError('Đang offline – không có mạng', 'OFFLINE');
  let r;
  try {
    r = await fetch(url, {
      method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, redirect: 'follow',
      body: JSON.stringify({ ...payload, action, token: S.token || '' }),
    });
  } catch (e) { throw new ApiError('Không kết nối được máy chủ', 'NETWORK'); }
  if (!r.ok) throw new ApiError('Máy chủ lỗi HTTP ' + r.status, 'HTTP');
  let j;
  try { j = await r.json(); } catch (e) { throw new ApiError('Phản hồi không hợp lệ – kiểm tra triển khai Web App (Ai có quyền: Bất kỳ ai)', 'HTTP'); }
  if (!j.ok) {
    if (j.code === 'AUTH') onAuthLost(j.error);
    if (j.code === 'MUST_CHANGE') showPwScreen();
    throw new ApiError(j.error || 'Lỗi máy chủ', 'SERVER', j.code);
  }
  return j;
}

/* ---------- dữ liệu lưu trên máy: hiện ngay bản đã lưu, cập nhật ngầm từ máy chủ ----------
 * draw(data, {stale}) được gọi 1–2 lần: ngay với bản lưu trên máy (nếu có), rồi với bản mới nếu khác.
 * Mất mạng / máy chủ lỗi mà có bản lưu → giữ bản lưu, ghi chú giờ lưu. Lệnh mới hơn cùng "slot" làm lệnh cũ bỏ qua. */
const SWR = { seq: {} };
function staleMark(box, on, t, err) {
  if (!box) return;
  box.classList.toggle('is-stale', !!on && !err);
  let n = box.querySelector(':scope > .stale-note');
  if (err && t) {
    if (!n) { n = document.createElement('p'); n.className = 'stale-note small warn-text'; box.prepend(n); }
    n.textContent = `${err.kind === 'OFFLINE' ? 'Đang offline' : 'Chưa cập nhật được'} – dữ liệu lưu trên máy lúc ${fmtTime(new Date(t).toISOString())}`;
  } else if (n) n.remove();
}
async function cached(action, payload, draw, opt = {}) {
  const slot = opt.slot || action;
  const seq = (SWR.seq[slot] = (SWR.seq[slot] || 0) + 1);
  const live = () => SWR.seq[slot] === seq;
  const key = 'api:' + ((S.user && S.user.vaeco_id) || '') + ':' + action + ':' + JSON.stringify(payload);
  const box = () => (typeof opt.box === 'function' ? opt.box() : opt.box ? $(opt.box) : null);
  let c = null;
  if (!opt.fresh) { try { c = await DB.get('cache', key); } catch (e) { /* bỏ qua */ } }
  if (c && live()) { draw(c.data, { stale: true, t: c.t }); staleMark(box(), true); }
  try {
    const j = await api(action, payload);
    if (!live()) return j;
    const same = c && JSON.stringify(c.data) === JSON.stringify(j);
    DB.put('cache', { key, data: j, t: Date.now(), api: 1 }).catch(() => {});
    if (!same) draw(j, { stale: false });
    staleMark(box(), false);
    return j;
  } catch (e) {
    if (!live()) return null;
    if (!c && !opt.fresh) throw e;
    if (!c) { try { c = await DB.get('cache', key); } catch (x) { /* bỏ qua */ } if (!c) throw e; draw(c.data, { stale: true, t: c.t }); }
    staleMark(box(), true, c.t, e);
    return c.data;
  }
}

/* ---------- toast / sheet ---------- */
let toastT;
function toast(msg, kind = '') {
  const t = $('#toast');
  t.textContent = msg;
  t.className = 'toast show ' + kind;
  clearTimeout(toastT);
  toastT = setTimeout(() => t.classList.remove('show'), kind === 'err' ? 5000 : 2800);
}

let sheetOnClose = null;
let sheetN = 0; // tăng mỗi lần mở bảng – dữ liệu về muộn chỉ vẽ vào đúng bảng đã yêu cầu
function openSheet({ title, meta = '', body = '', foot = '', wide = false, onClose = null }) {
  sheetN++;
  $('#sheetTitle').textContent = title;
  $('#sheetMeta').textContent = meta;
  $('#sheetBody').innerHTML = body;
  $('#sheetFoot').innerHTML = foot;
  $('#sheetFoot').classList.toggle('hidden', !foot);
  $('#sheet').classList.toggle('wide', wide);
  $('#sheet').classList.add('open');
  $('#backdrop').classList.add('open');
  document.body.classList.add('locked');
  $('#sheetBody').scrollTop = 0;
  $('#sheetBody').classList.remove('is-stale');
  sheetOnClose = onClose;
}
function closeSheet() {
  $('#sheet').classList.remove('open');
  $('#backdrop').classList.remove('open');
  document.body.classList.remove('locked');
  const f = sheetOnClose; sheetOnClose = null;
  if (f) f();
}
async function confirmBox(msg, okLabel = 'Đồng ý', danger = false) {
  return new Promise((res) => {
    openSheet({
      title: 'Xác nhận', body: `<p class="confirm-text">${esc(msg)}</p>`,
      foot: `<button class="btn ghost" data-c="0" type="button">Hủy</button><button class="btn ${danger ? 'danger-solid' : 'primary'}" data-c="1" type="button">${esc(okLabel)}</button>`,
      onClose: () => res(false),
    });
    $$('#sheetFoot [data-c]').forEach((b) => b.addEventListener('click', () => {
      sheetOnClose = null; closeSheet(); res(b.dataset.c === '1');
    }, { once: true }));
  });
}

/* ---------- danh mục ---------- */
const userById = (id) => (S.master.users || []).find((u) => u.vaeco_id === String(id || '').toUpperCase());
const userName = (id) => (userById(id) || {}).full_name || id || '—';
const itemsOf = (branch, team) => (S.master.items || []).filter((i) => i.branch === branch && (!i.team || i.team === '*' || i.team === team))
  .sort((a, b) => (a.section === b.section ? 0 : a.section === 'daily' ? -1 : 1) || a.sort - b.sort || a.stt - b.stt);
/** Đội người dùng được chọn xem: P1 có "Tất cả đội" */
function teamSelect(id, value, withAll = true) {
  if (!isP1()) return `<div class="input ro-input">${esc(teamName(S.user.team))}</div><input type="hidden" id="${id}" value="${esc(S.user.team)}">`;
  return `<select class="input" id="${id}">${withAll ? `<option value="ALL" ${value === 'ALL' ? 'selected' : ''}>Tất cả đội</option>` : ''}
    ${(S.master.teams || []).map((t) => `<option value="${esc(t.code)}" ${value === t.code ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}</select>`;
}

async function loadMasterLocal() {
  const m = await DB.kvGet('master');
  if (m) S.master = Object.assign(S.master, m);
}
async function pullMaster(manual) {
  if (!S.token || !navigator.onLine || !apiUrl()) return false;
  try {
    const j = await api('master', {});
    ['teams', 'zones', 'items', 'users', 'settings', 'my'].forEach((k) => { S.master[k] = j[k] || (k === 'settings' ? {} : []); });
    S.master.zones.sort((a, b) => Math.min(...a.days) - Math.min(...b.days));
    S.master.teams.forEach((t) => { t.to_list = TO_LIST[t.to_rule] || []; });
    S.master.pulled_at = nowIso();
    S.pulledOnce = true;
    await DB.kvSet('master', S.master);
    if (j.user) { S.user = Object.assign(S.user || {}, j.user); await saveSession(); renderNav(); }
    await mergeMyAssignments();
    rerender();
    if (manual) toast('Đã cập nhật danh mục và phân công', 'ok');
    return true;
  } catch (e) {
    if (manual) toast('Không tải được danh mục: ' + e.message, 'err');
    return false;
  }
}
/** Ghi phân công của mình vào bộ nhớ máy để điền checklist khi mất mạng */
async function mergeMyAssignments() {
  for (const a of S.master.my || []) {
    const cur = await DB.get('phieus', a.asg_id);
    if (!cur) {
      await DB.put('phieus', { phieu_id: a.asg_id, asg: a, status: a.status === 'submitted' ? 'submitted' : 'draft', submitted_at: a.submitted_at || '', started_at: a.started_at || '', total: a.total, done: a.done, sync: 'synced', local_by: S.user.vaeco_id, updated_at: nowIso() });
    } else {
      cur.asg = a;
      if (a.status === 'submitted' && cur.status !== 'submitted' && cur.sync === 'synced') { cur.status = 'submitted'; cur.submitted_at = a.submitted_at; }
      if (a.status !== 'submitted' && cur.status === 'submitted' && cur.sync === 'synced') { cur.status = 'draft'; cur.submitted_at = ''; } // P1/P2 mở lại
      await DB.put('phieus', cur);
    }
  }
}

/* ---------- phiên đăng nhập ---------- */
async function saveSession() { await DB.kvSet('session', { token: S.token, user: S.user, at: nowIso() }); }

function showScreen(name) {
  $('#loginScreen').classList.toggle('hidden', name !== 'login');
  $('#pwScreen').classList.toggle('hidden', name !== 'pw');
  $('#app').classList.toggle('hidden', name !== 'app');
}
function showLogin(msg) {
  showScreen('login');
  const m = $('#loginMsg');
  m.textContent = msg || '';
  m.classList.toggle('hidden', !msg);
  $('#apiField').classList.toggle('hidden', !!window.APP_CONFIG.API_URL);
  $('#loginApi').value = S.meta.api_url || '';
  $('#loginOrg').textContent = window.APP_CONFIG.ORG || '';
  if (S.user && S.user.vaeco_id) $('#loginId').value = String(S.user.vaeco_id).replace(/^VAE/i, '');
  setTimeout(() => ($('#loginId').value ? $('#loginPw') : $('#loginId')).focus(), 50);
}
function onAuthLost(msg) {
  S.token = null;
  saveSession();
  showLogin(msg || 'Phiên đăng nhập đã hết hạn. Dữ liệu chưa gửi vẫn được giữ trên máy.');
}
async function doLogin(e) {
  e.preventDefault();
  const id = vaeId($('#loginId').value);
  const pw = $('#loginPw').value;
  if (!window.APP_CONFIG.API_URL) {
    const u = $('#loginApi').value.trim();
    if (!/^https:\/\/script\.google(usercontent)?\.com\/|^http:\/\/(127\.0\.0\.1|localhost)/.test(u)) { showLoginMsg('Nhập địa chỉ máy chủ (URL Apps Script kết thúc bằng /exec)'); return; }
    S.meta.api_url = u;
    await DB.kvSet('meta', S.meta);
  }
  if (!/^VAE\d+$/.test(id) || !pw) { showLoginMsg('Nhập số mã nhân viên và mật khẩu'); return; }
  const btn = $('#loginBtn');
  btn.disabled = true; btn.textContent = 'Đang đăng nhập…';
  try {
    const prev = S.user && S.user.vaeco_id;
    const j = await api('login', { vaeco_id: id, password: pw });
    S.token = j.token; S.user = j.user;
    await saveSession();
    $('#loginPw').value = '';
    if (prev && prev !== S.user.vaeco_id) { S.dep = { date: null, branch: 'SAG', auto: true }; S.view = ''; }
    if (S.user.must_change) { showPwScreen(); return; }
    await enterApp(true);
    PUSH.resync();
  } catch (err) {
    showLoginMsg(err.kind === 'NETWORK' || err.kind === 'OFFLINE' ? 'Không kết nối được máy chủ. Lần đăng nhập đầu tiên cần có mạng.' : err.message);
  } finally { btn.disabled = false; btn.textContent = 'Đăng nhập'; }
}
function showLoginMsg(m) { const el = $('#loginMsg'); el.textContent = m; el.classList.remove('hidden'); }

function showPwScreen() {
  showScreen('pw');
  $('#pwWho').textContent = S.user ? `${S.user.vaeco_id} · ${S.user.full_name}` : '';
  $('#pwMsg').classList.add('hidden');
  ['#pwOld', '#pwNew', '#pwNew2'].forEach((s) => { $(s).value = ''; });
  setTimeout(() => $('#pwOld').focus(), 50);
}
function pwPolicy(p) {
  if (p.length < 8) return 'Mật khẩu tối thiểu 8 ký tự';
  if (!/[A-Za-z]/.test(p) || !/[0-9]/.test(p)) return 'Mật khẩu phải có cả chữ và số';
  return '';
}
async function changePassword(oldPw, newPw, newPw2) {
  if (newPw !== newPw2) throw new Error('Hai lần nhập mật khẩu mới không khớp');
  const p = pwPolicy(newPw);
  if (p) throw new Error(p);
  const j = await api('changePassword', { old_password: oldPw, new_password: newPw });
  S.token = j.token; S.user = j.user;
  await saveSession();
}
async function doPwForm(e) {
  e.preventDefault();
  const m = $('#pwMsg');
  try {
    await changePassword($('#pwOld').value, $('#pwNew').value, $('#pwNew2').value);
    toast('Đã đổi mật khẩu', 'ok');
    await enterApp(true);
    PUSH.resync();
  } catch (err) { m.textContent = err.message; m.classList.remove('hidden'); }
}
async function logout() {
  await refreshCounts();
  if (S.pending > 0) {
    const ok = await confirmBox(`Còn ${S.pending} mục chưa đồng bộ. Dữ liệu vẫn được giữ trên máy và sẽ gửi khi bạn đăng nhập lại. Đăng xuất?`, 'Đăng xuất', true);
    if (!ok) return;
  }
  await PUSH.detach();
  S.token = null;
  await saveSession();
  showLogin('');
}

/* ---------- điều hướng theo vai trò ---------- */
const NAV = [
  { v: 'info', label: 'Thông tin chung', short: 'Thông tin', icon: 'home', roles: ['P1', 'P2', 'P3'] },
  { v: 'assign', label: 'Phân công', short: 'Phân công', icon: 'users', roles: ['P1', 'P2'] },
  { v: 'deploy', label: 'Triển khai', short: 'Triển khai', icon: 'check', roles: ['P1', 'P2', 'P3'] },
  { v: 'lookup', label: 'Tra cứu', short: 'Tra cứu', icon: 'search', roles: ['P1', 'P2', 'P3'] },
  { v: 'stats', label: 'Thống kê', short: 'Thống kê', icon: 'chart', roles: ['P1', 'P2', 'P3'] },
  { v: 'admin', label: 'Quản trị', short: 'Quản trị', icon: 'gear', roles: ['P1', 'P2'] },
  { v: 'account', label: 'Tài khoản', short: 'Tài khoản', icon: 'user', roles: ['P1', 'P2', 'P3'] },
];
const ICONS = {
  home: '<path d="M3 11 12 4l9 7"/><path d="M5 10v10h14V10"/><path d="M10 20v-6h4v6"/>',
  check: '<rect x="4" y="3" width="16" height="18" rx="3"/><path d="m8 12 2.5 2.5L16 9"/>',
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.8-3.6 3.4-5.5 6.5-5.5s5.7 1.9 6.5 5.5"/><path d="M16 4.5a3.5 3.5 0 0 1 0 7M18 14.8c1.8.7 3 2.4 3.5 5.2"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>',
  chart: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1 7 17M17 7l2.1-2.1"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c1-4 4.2-6 8-6s7 2 8 6"/>',
  more: '<circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/>',
  sync: '<path d="M20 12a8 8 0 0 1-14.3 4.9M4 12A8 8 0 0 1 18.3 7.1"/><path d="M18.5 3v4.5H14M5.5 21v-4.5H10"/>',
  out: '<path d="M15 4h4v16h-4M10 8l-4 4 4 4M6 12h10"/>',
};
const icon = (n) => `<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${ICONS[n]}</svg>`;

function navItems() { return S.user ? NAV.filter((n) => n.roles.includes(S.user.role)) : []; }
const defaultView = () => (S.user && S.user.role === 'P3' ? 'deploy' : 'info');
function renderNav() {
  if (!S.user) return;
  const items = navItems();
  $('#sideNav').innerHTML = items.map((n) => `<button class="sn ${S.view === n.v ? 'active' : ''}" data-view="${n.v}" type="button">${icon(n.icon)}<span>${n.label}</span></button>`).join('')
    + `<div class="sn-foot">${esc(S.user.vaeco_id)} · ${esc(S.user.role)}<br>Phiên bản ${APP_VERSION}</div>`;
  const main = items.length <= 5 ? items : items.filter((n) => ['info', 'assign', 'deploy', 'lookup'].includes(n.v));
  const rest = items.filter((n) => !main.includes(n));
  const restActive = rest.some((n) => n.v === S.view);
  $('#tabBar').innerHTML = main.map((n) => `<button class="tab ${S.view === n.v ? 'active' : ''}" data-view="${n.v}" type="button">${icon(n.icon)}<span>${n.short}</span></button>`).join('')
    + (rest.length ? `<button class="tab ${restActive ? 'active' : ''}" data-more="1" type="button">${icon('more')}<span>Thêm</span></button>` : '');
  $('#tabBar').style.setProperty('--tabs', main.length + (rest.length ? 1 : 0));
  const u = S.user;
  $('#meBtn').textContent = firstName(u.full_name || u.vaeco_id).charAt(0).toUpperCase();
  $('#meBtn').title = `${u.full_name} · ${u.role}`;
  $('#tbTeam').textContent = `${teamName(u.team)}${u.to ? ' · Tổ ' + u.to : ''}`;
  if (typeof renderCamFab === 'function') renderCamFab();
}
function openMoreMenu() {
  const items = navItems();
  const rest = items.length <= 5 ? [] : items.filter((n) => !['info', 'assign', 'deploy', 'lookup'].includes(n.v));
  openSheet({
    title: 'Thêm', body: `<div class="menu-list">${rest.map((n) => `<button class="menu-item" data-view="${n.v}" type="button">${icon(n.icon)}<span>${n.label}</span></button>`).join('')}
      <button class="menu-item" id="menuSync" type="button">${icon('sync')}<span>Đồng bộ ngay</span></button>
      <button class="menu-item danger" id="menuLogout" type="button">${icon('out')}<span>Đăng xuất</span></button></div>`,
  });
  $$('#sheetBody [data-view]').forEach((b) => b.addEventListener('click', () => { closeSheet(); go(b.dataset.view); }));
  $('#menuSync').addEventListener('click', () => { closeSheet(); syncNow(true); });
  $('#menuLogout').addEventListener('click', () => { closeSheet(); logout(); });
}

const RENDER = {};
function go(view) {
  if (!navItems().some((n) => n.v === view)) view = defaultView();
  S.view = view;
  $$('.view').forEach((v) => v.classList.toggle('active', v.id === 'view-' + view));
  renderNav();
  window.scrollTo({ top: 0 });
  if (RENDER[view]) RENDER[view]();
}
function rerender() { if (S.user && RENDER[S.view]) RENDER[S.view](true); }

/* ---------- mạng / đồng bộ ---------- */
function renderNet() {
  const b = $('#netBadge');
  const on = navigator.onLine;
  b.className = 'net ' + (on ? 'on' : 'off');
  b.textContent = on ? 'Online' : 'Offline';
}
function renderSyncBtn() {
  const b = $('#syncBtn');
  b.classList.toggle('spin', S.syncing);
  b.classList.toggle('has', S.pending > 0);
  b.classList.toggle('err', S.errors > 0);
  $('#syncCnt').textContent = S.pending;
  b.setAttribute('aria-label', `Đồng bộ (${S.pending} mục chờ)`);
}
const mine = (o) => S.user && o.local_by === S.user.vaeco_id;
async function refreshCounts() {
  if (!S.user) return;
  const [r, p] = await Promise.all([DB.all('records'), DB.all('phieus')]);
  const dirty = [...r, ...p].filter((x) => mine(x) && x.sync !== 'synced');
  S.pending = dirty.length;
  S.errors = dirty.filter((x) => x.sync === 'error').length;
  renderSyncBtn();
  if (typeof renderCamFab === 'function') renderCamFab();
}
let syncTimer = null;
function scheduleSync() { clearTimeout(syncTimer); syncTimer = setTimeout(() => syncNow(false), 1500); }
const needsUpload = (r) => (r.photos || []).some((p) => p.data && (!p.file_id || p.replace));

async function syncNow(manual) {
  if (S.syncing || !S.user) return;
  if (!S.token) { if (manual) showLogin('Đăng nhập lại để gửi dữ liệu'); return; }
  if (!navigator.onLine || !apiUrl()) { if (manual) toast('Đang offline – dữ liệu được giữ trên máy và tự gửi khi có mạng', 'warn'); return; }
  S.syncing = true; renderSyncBtn();
  let sent = 0, bad = 0, lastErr = '';
  try {
    // 1) ảnh finding → Google Drive
    const withPhotos = (await DB.all('records')).filter((r) => mine(r) && r.sync !== 'synced' && r.status === 'FINDING' && needsUpload(r));
    for (const r of withPhotos) {
      for (const p of (r.photos || [])) {
        if (!p.data || (p.file_id && !p.replace)) continue;
        const quick = r.kind === 'quick';
        const ph = quick ? null : await DB.get('phieus', r.phieu_id);
        const up = await api('uploadPhoto', {
          finding_id: quick ? r.record_id : 'FD_' + r.record_id, slot: p.slot, data: p.data.slice(p.data.indexOf(',') + 1), mime: p.mime, info: p.info,
          team: quick ? r.team : ph && ph.asg ? ph.asg.team : '', replace: !!p.replace,
        });
        const cur = await DB.get('records', r.record_id);
        const cp = cur && (cur.photos || []).find((x) => x.slot === p.slot && x.data === p.data);
        if (cp) { cp.file_id = up.file_id; cp.url = up.url; cp.replace = false; await DB.put('records', cur); }
        await DB.put('cache', { key: up.file_id, data: p.data, info: p.info, t: Date.now() });
      }
    }
    // 2) kết quả + phiếu (theo lô 80 mục)
    const ready = (await DB.all('records')).filter((x) => mine(x) && x.sync !== 'synced' && !(x.status === 'FINDING' && needsUpload(x)));
    // 2a) finding báo nhanh (không gắn phiếu)
    const qs = ready.filter((x) => x.kind === 'quick');
    if (qs.length) {
      const qsnap = new Map(qs.map((x) => [x.record_id, x.updated_at]));
      const j = await api('saveQuick', { findings: qs.map((r) => ({ finding_id: r.record_id, team: r.team, item_id: r.item_id, buoi: r.buoi, note: r.note || '',
        found_at: r.found_at, photos: (r.photos || []).map((p) => ({ slot: p.slot, file_id: p.file_id || '', info: p.info || {} })) })) });
      const rej = new Map((j.rejected || []).map((x) => [x.id, x.error]));
      for (const r of qs) {
        const cur = await DB.get('records', r.record_id);
        if (!cur) continue;
        if (rej.has(r.record_id)) { cur.sync = 'error'; cur.error = rej.get(r.record_id); bad++; lastErr = cur.error; }
        else if (cur.updated_at === qsnap.get(r.record_id)) { cur.sync = 'synced'; cur.error = ''; cur.synced_at = nowIso(); sent++; }
        await DB.put('records', cur);
      }
    }
    // 2b) kết quả check list
    const recs = ready.filter((x) => x.kind !== 'quick');
    const phs = (await DB.all('phieus')).filter((x) => mine(x) && x.sync !== 'synced');
    const chunks = [];
    for (let i = 0; i < Math.max(recs.length, 1); i += 80) chunks.push(recs.slice(i, i + 80));
    const stripRec = (r) => ({ record_id: r.record_id, phieu_id: r.phieu_id, item_id: r.item_id, item_group: r.item_group, item_content: r.item_content, buoi: r.buoi,
      status: r.status || '', note: r.note || '', found_at: r.found_at || '', created_at: r.created_at, updated_at: r.updated_at,
      photos: (r.photos || []).map((p) => ({ slot: p.slot, file_id: p.file_id || '', info: p.info || {} })) });
    for (let ci = 0; ci < chunks.length; ci++) {
      const records = chunks[ci];
      // phiếu chỉ gửi ở lô cuối, sau khi kết quả đã lên (để "đã nộp" không chặn kết quả của chính lần nộp)
      const phieus = ci === chunks.length - 1 ? phs : [];
      if (!phieus.length && !records.length) continue;
      const snap = new Map([...phieus.map((x) => ['p' + x.phieu_id, x.updated_at]), ...records.map((x) => ['r' + x.record_id, x.updated_at])]);
      const j = await api('saveBatch', {
        records: records.map(stripRec),
        phieus: phieus.map((p) => ({ phieu_id: p.phieu_id, status: p.status, total: p.total, done: p.done, started_at: p.started_at, submitted_at: p.submitted_at })),
      });
      const rej = new Map((j.rejected || []).map((x) => [x.id, x.error]));
      const mark = async (store, id, pfx) => {
        const cur = await DB.get(store, id);
        if (!cur) return;
        if (rej.has(id)) { cur.sync = 'error'; cur.error = rej.get(id); bad++; lastErr = rej.get(id); }
        else if (cur.updated_at === snap.get(pfx + id)) { cur.sync = 'synced'; cur.error = ''; cur.synced_at = nowIso(); sent++; }
        else cur.sync = 'pending';
        await DB.put(store, cur);
      };
      for (const r of records) await mark('records', r.record_id, 'r');
      for (const p of phieus) await mark('phieus', p.phieu_id, 'p');
    }
    S.meta.last_sync = nowIso();
    await DB.kvSet('meta', S.meta);
    if (manual) toast(bad ? `Đã gửi ${sent}, bị từ chối ${bad}: ${lastErr}` : `Đã đồng bộ ${sent} mục lên Google Sheets`, bad ? 'err' : 'ok');
    else if (bad) toast(`Có ${bad} mục bị máy chủ từ chối: ${lastErr}`, 'err');
  } catch (e) {
    if (manual || (e.kind !== 'NETWORK' && e.kind !== 'OFFLINE' && e.code !== 'AUTH')) toast('Đồng bộ chưa xong: ' + e.message, 'err');
  } finally {
    S.syncing = false;
    await refreshCounts();
    if (S.view === 'deploy' || S.view === 'account') rerender();
  }
}

async function cleanupLocal() {
  const days = Number(setting('retention_days_device', 14)) || 14;
  const cut = ymd(new Date(Date.now() - days * 864e5));
  let n = 0;
  for (const p of await DB.all('phieus')) {
    if (!p.asg || p.asg.shift_date >= cut || p.sync !== 'synced') continue;
    const recs = await DB.byIndex('records', 'phieu', p.phieu_id);
    if (recs.some((x) => x.sync !== 'synced')) continue;
    for (const r of recs) await DB.del('records', r.record_id);
    await DB.del('phieus', p.phieu_id);
    n++;
  }
  const qcut = cut.replace(/-/g, '');
  for (const r of await DB.byIndex('records', 'phieu', 'QUICK')) {
    if (r.sync === 'synced' && r.record_id.slice(3, 11) < qcut) { await DB.del('records', r.record_id); n++; }
  }
  for (const c of await DB.all('cache')) if (c.t < Date.now() - 30 * 864e5) await DB.del('cache', c.key);
  return n;
}

/* ---------- TÀI KHOẢN ---------- */
RENDER.account = async function () {
  const u = S.user;
  let usage = '';
  try { if (navigator.storage && navigator.storage.estimate) { const e = await navigator.storage.estimate(); usage = `${(e.usage / 1048576).toFixed(1)} MB`; } } catch (e) { /* bỏ qua */ }
  const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const standalone = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  $('#view-account').innerHTML = `
    <div class="page-head"><h1>Tài khoản</h1></div>
    <div class="grid-2">
      <div class="card">
        <div class="profile">
          <div class="avatar lg">${esc(firstName(u.full_name).charAt(0))}</div>
          <div><h3>${esc(u.full_name)}</h3>
            <div class="muted">${esc(u.vaeco_id)} · ${esc(teamName(u.team))}${u.to ? ' · Tổ ' + esc(u.to) : ''}${u.job_title ? ' · ' + esc(u.job_title) : ''}</div>
            <span class="role-pill r-${esc(u.role)}">${esc(ROLE_LABEL[u.role] || u.role)}</span>
            <p class="small muted">${esc(ROLE_DESC[u.role] || '')}</p></div>
        </div>
        <button class="btn ghost block" id="accPwToggle" type="button" aria-expanded="false">Đổi mật khẩu</button>
        <form id="accPw" class="hidden pw-box" novalidate>
          <label class="field"><span>Mật khẩu hiện tại</span><input class="input" type="password" id="apOld" autocomplete="current-password"></label>
          <label class="field"><span>Mật khẩu mới (≥ 8 ký tự, có chữ và số)</span><input class="input" type="password" id="apNew" autocomplete="new-password"></label>
          <label class="field"><span>Nhập lại mật khẩu mới</span><input class="input" type="password" id="apNew2" autocomplete="new-password"></label>
          <button class="btn primary block" type="submit">Lưu mật khẩu</button>
        </form>
      </div>
      <div class="card" id="pushCard"></div>
      <div class="card">
        <h3>Đồng bộ</h3>
        <div class="kv">
          <div><span>Chờ gửi</span><b>${S.pending}</b></div>
          <div><span>Lỗi</span><b class="${S.errors ? 'bad' : ''}">${S.errors}</b></div>
          <div><span>Lần gửi cuối</span><b>${S.meta.last_sync ? fmtTime(S.meta.last_sync) : '—'}</b></div>
          <div><span>Danh mục</span><b>${S.master.pulled_at ? fmtTime(S.master.pulled_at) : '—'}</b></div>
          <div><span>Bộ nhớ app</span><b>${usage || '—'}</b></div>
          <div><span>Máy chủ</span><b>${apiUrl() ? 'Đã cấu hình' : 'Chưa có'}</b></div>
        </div>
        <div class="row-btns">
          <button class="btn primary" id="accSync" type="button">Đồng bộ ngay</button>
          <button class="btn outline" id="accPull" type="button">Tải lại danh mục</button>
          <button class="btn ghost" id="accClean" type="button">Dọn dữ liệu cũ đã gửi</button>
        </div>
      </div>
      <div class="card">
        <h3>Cài như ứng dụng</h3>
        ${standalone ? '<p class="ok-text">✓ Đang chạy ở chế độ ứng dụng.</p>'
    : isIOS ? '<p>iPhone/iPad (Safari): bấm <b>Chia sẻ</b> → <b>Thêm vào MH chính</b>.</p>'
      : S.installEvt ? '<button class="btn primary" id="accInstall" type="button">Cài đặt ứng dụng</button>'
        : '<p>Android (Chrome): menu <b>⋮</b> → <b>Cài đặt ứng dụng</b>.</p>'}
        <p class="small muted">Sau khi cài, app mở được cả khi mất mạng. Đăng nhập lần đầu cần có mạng; phiên đăng nhập dùng offline tối đa 30 ngày.</p>
        <button class="btn danger-outline block" id="accLogout" type="button">Đăng xuất</button>
        <p class="small muted center">Phiên bản ${APP_VERSION}</p>
      </div>
    </div>`;
  renderPushCard($('#pushCard'));
  $('#accPwToggle').addEventListener('click', (e) => {
    const f = $('#accPw'); const open = f.classList.toggle('hidden') === false;
    e.currentTarget.setAttribute('aria-expanded', open); e.currentTarget.textContent = open ? 'Ẩn đổi mật khẩu' : 'Đổi mật khẩu';
    if (open) $('#apOld').focus();
  });
  $('#accPw').addEventListener('submit', async (e) => {
    e.preventDefault();
    try { await changePassword($('#apOld').value, $('#apNew').value, $('#apNew2').value); toast('Đã đổi mật khẩu', 'ok'); RENDER.account(); } catch (err) { toast(err.message, 'err'); }
  });
  $('#accSync').addEventListener('click', () => syncNow(true));
  $('#accPull').addEventListener('click', () => pullMaster(true));
  $('#accClean').addEventListener('click', async () => { const n = await cleanupLocal(); toast(`Đã dọn ${n} phiếu cũ đã đồng bộ`, 'ok'); RENDER.account(); });
  $('#accLogout').addEventListener('click', logout);
  const ib = $('#accInstall');
  if (ib) ib.addEventListener('click', () => { S.installEvt.prompt(); S.installEvt = null; });
};

/* ---------- CSV ---------- */
function downloadCsv(name, cols, rows) {
  const q = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const csv = '﻿' + [cols.map((c) => q(c[1])).join(','), ...rows.map((r) => cols.map((c) => q(typeof c[0] === 'function' ? c[0](r) : r[c[0]])).join(','))].join('\r\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 3000);
}

/* ---------- thẻ trạng thái phiếu (dùng chung) ---------- */
const STATE = {
  todo: { cls: 'st-todo', label: 'Chưa làm' },
  doing: { cls: 'st-doing', label: 'Đang làm' },
  good: { cls: 'st-good', label: 'All good' },
  finding: { cls: 'st-finding', label: 'Finding' },
};
function stateText(a) {
  if (a.state === 'good') return 'All good';
  if (a.state === 'finding') return `${a.finding} finding${a.open_findings ? ` · ${a.open_findings} đang mở` : ' · đã khắc phục'}${a.status === 'submitted' ? '' : ' · chưa nộp'}`;
  if (a.state === 'doing') return `Đang làm ${a.done}/${a.total || '?'}${a.finding ? ` · ${a.finding} finding` : ''}`;
  return 'Chưa làm';
}
