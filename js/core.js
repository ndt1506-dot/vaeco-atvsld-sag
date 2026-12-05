/* Lõi ứng dụng: tiện ích, trạng thái, API, đăng nhập, điều hướng, đồng bộ */
'use strict';

const APP_VERSION = '1.4.0';
const PHASES = ['Đầu ca', 'Trong ca', 'Cuối ca', 'Phát sinh'];
const PARTS = { SAG: 'SAG', ATVSLD: 'ATVSLĐ' };
const RISKS = ['Thấp', 'Trung bình', 'Cao', 'Nghiêm trọng'];
const FIX = { OPEN: 'Đang mở', IN_PROGRESS: 'Đang xử lý', CLOSED: 'Đã đóng' };
const ROLE_LABEL = { U1: 'U1 · Quản trị', U2: 'U2 · Quản lý dữ liệu', U3: 'U3 · Kiểm tra & báo cáo' };
const ROLE_DESC = {
  U1: 'Thêm người dùng, cấp lại mật khẩu U2/U3, sửa dữ liệu, xem nhật ký',
  U2: 'Phân công ca, sửa dữ liệu checklist/zone/ca/thiết bị, xử lý mọi phát hiện',
  U3: 'Chấm checklist được phân công và báo cáo phát hiện',
};

/* ---------- tiện ích ---------- */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = (n) => String(n).padStart(2, '0');
const ymd = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const addDays = (s, n) => { const d = new Date(s + 'T12:00:00'); d.setDate(d.getDate() + n); return ymd(d); };
const fold = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase();
const slug = (s) => fold(s).replace(/[^a-z0-9]+/g, '').toUpperCase();
const truthy = (v) => v === true || /^(true|1|x|yes|có|co)$/i.test(String(v ?? '').trim());
const isActive = (r) => r.active === undefined || r.active === '' || truthy(r.active);
const uuid = () => (crypto.randomUUID ? crypto.randomUUID()
  : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => { const r = (Math.random() * 16) | 0; return (c === 'x' ? r : (r & 3) | 8).toString(16); }));
const shortId = () => Array.from(crypto.getRandomValues(new Uint8Array(4)), (b) => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[b % 32]).join('');
const fmtDate = (s) => { if (!s) return ''; const [y, m, d] = String(s).slice(0, 10).split('-'); return d ? `${d}/${m}/${y}` : s; };
const fmtTime = (iso) => { if (!iso) return ''; const d = new Date(iso); if (isNaN(d)) return String(iso); return `${pad(d.getHours())}:${pad(d.getMinutes())} ${pad(d.getDate())}/${pad(d.getMonth() + 1)}`; };
const pct = (v) => (v === null || v === undefined || isNaN(v) ? '—' : `${Math.round(v * 1000) / 10}%`);
const nowIso = () => new Date().toISOString();
const teamGroup = (t) => (/^Đội\s*\d/.test(t || '') ? 'TAUBAY' : String(t || '').toUpperCase());
const listMatch = (rule, vals) => {
  const t = String(rule ?? 'ALL').trim();
  if (!t || t.toUpperCase() === 'ALL') return true;
  const want = vals.map((v) => String(v).toUpperCase());
  return t.split(/[,;|]/).map((x) => x.trim().toUpperCase()).some((x) => want.includes(x));
};
const isMgr = () => S.user && (S.user.role === 'U1' || S.user.role === 'U2');
const isU1 = () => S.user && S.user.role === 'U1';

/* ---------- trạng thái ---------- */
const S = {
  token: null, user: null,
  master: { users: [], locations: [], checklist: [], shifts: [], settings: {}, equipment: [], assignments: [] },
  meta: {}, view: 'check', syncing: false, pending: 0, errors: 0,
  hoso: null, part: 'SAG', phase: 'Đầu ca', scope: 'ALL',
  installEvt: null,
};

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
function openSheet({ title, meta = '', body = '', foot = '', wide = false, onClose = null }) {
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
const userById = (id) => S.master.users.find((u) => u.vaeco_id === String(id || '').toUpperCase());
const userName = (id) => (userById(id) || {}).full_name || id || '—';
const shiftLabel = (c) => { const s = S.master.shifts.find((x) => x.code === c); return s ? `${s.label}${s.start ? ` · ${s.start}–${s.end}` : ''}` : (c || ''); };
const shiftShort = (c) => { const s = S.master.shifts.find((x) => x.code === c); return s ? s.label : c; };
const uniq = (a) => [...new Set(a.filter((x) => x !== undefined && x !== null && x !== ''))];
const teams = () => uniq([...S.master.locations.filter(isActive).map((l) => l.team), ...S.master.users.map((u) => u.team)]).sort((a, b) => a.localeCompare(b, 'vi', { numeric: true }));
const zonesOf = (team) => S.master.locations.filter((l) => isActive(l) && l.team === team);
const zoneLabel = (z) => `${z.zone_code}${z.sub_group ? ' · ' + z.sub_group : ''}${z.zone_label ? ' (' + z.zone_label + ')' : ''}`;
const setting = (k, d) => (S.master.settings && S.master.settings[k] !== undefined && S.master.settings[k] !== '' ? S.master.settings[k] : d);
const backupLevels = () => String(setting('backup_levels', 'Cấp 1: Cùng Đội|Cấp 2: Đội khác hỗ trợ|Cấp 3: Phòng Kỹ thuật hỗ trợ|Cấp 4: PVBD hỗ trợ')).split('|').map((x) => x.trim()).filter(Boolean);

async function loadMasterLocal() {
  const m = await DB.kvGet('master');
  if (m) S.master = Object.assign(S.master, m);
}
async function pullMaster(manual) {
  if (!S.token || !navigator.onLine || !apiUrl()) return false;
  try {
    const j = await api('master', { date: ymd() });
    ['users', 'locations', 'checklist', 'shifts', 'settings', 'equipment', 'assignments'].forEach((k) => { S.master[k] = j[k] || (k === 'settings' ? {} : []); });
    S.master.pulled_at = nowIso();
    await DB.kvSet('master', S.master);
    if (j.user) { S.user = Object.assign(S.user || {}, j.user); await saveSession(); }
    rerender();
    if (manual) toast('Đã cập nhật danh mục và phân công', 'ok');
    return true;
  } catch (e) {
    if (manual) toast('Không tải được danh mục: ' + e.message, 'err');
    return false;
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
  if (S.user && S.user.vaeco_id) $('#loginId').value = S.user.vaeco_id;
  setTimeout(() => ($('#loginId').value ? $('#loginPw') : $('#loginId')).focus(), 50);
}

function onAuthLost(msg) {
  S.token = null;
  saveSession();
  showLogin(msg || 'Phiên đăng nhập đã hết hạn. Dữ liệu chưa gửi vẫn được giữ trên máy.');
}

async function doLogin(e) {
  e.preventDefault();
  const id = $('#loginId').value.trim().toUpperCase();
  const pw = $('#loginPw').value;
  if (!window.APP_CONFIG.API_URL) {
    const u = $('#loginApi').value.trim();
    if (!/^https:\/\/script\.google(usercontent)?\.com\/|^http:\/\/(127\.0\.0\.1|localhost)/.test(u)) { showLoginMsg('Nhập địa chỉ máy chủ (URL Apps Script kết thúc bằng /exec)'); return; }
    S.meta.api_url = u;
    await DB.kvSet('meta', S.meta);
  }
  if (!id || !pw) { showLoginMsg('Nhập VAECO ID và mật khẩu'); return; }
  const btn = $('#loginBtn');
  btn.disabled = true; btn.textContent = 'Đang đăng nhập…';
  try {
    const prev = S.user && S.user.vaeco_id;
    const j = await api('login', { vaeco_id: id, password: pw });
    S.token = j.token; S.user = j.user;
    await saveSession();
    $('#loginPw').value = '';
    if (prev && prev !== S.user.vaeco_id) { S.hoso = null; await DB.kvSet('open_hoso', null); }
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
  S.hoso = null;
  showLogin('');
}

/* ---------- điều hướng theo vai trò ---------- */
const NAV = [
  { v: 'check', label: 'Kiểm tra', icon: 'check', roles: ['U1', 'U2', 'U3'] },
  { v: 'assign', label: 'Phân công', icon: 'users', roles: ['U1', 'U2'] },
  { v: 'findings', label: 'Phát hiện', icon: 'alert', roles: ['U1', 'U2', 'U3'] },
  { v: 'lookup', label: 'Tra cứu', icon: 'search', roles: ['U1', 'U2', 'U3'] },
  { v: 'overview', label: 'Tổng quan', icon: 'chart', roles: ['U1', 'U2'] },
  { v: 'admin', label: 'Quản trị', icon: 'gear', roles: ['U1', 'U2'] },
  { v: 'account', label: 'Tài khoản', icon: 'user', roles: ['U1', 'U2', 'U3'] },
];
const ICONS = {
  check: '<rect x="4" y="3" width="16" height="18" rx="3"/><path d="m8 12 2.5 2.5L16 9"/>',
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.8-3.6 3.4-5.5 6.5-5.5s5.7 1.9 6.5 5.5"/><path d="M16 4.5a3.5 3.5 0 0 1 0 7M18 14.8c1.8.7 3 2.4 3.5 5.2"/>',
  alert: '<path d="M12 3 2.5 20h19L12 3Z"/><path d="M12 10v4.5M12 17.3v.2"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>',
  chart: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1 7 17M17 7l2.1-2.1"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c1-4 4.2-6 8-6s7 2 8 6"/>',
  more: '<circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/>',
};
const icon = (n) => `<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${ICONS[n]}</svg>`;

function navItems() { return NAV.filter((n) => n.roles.includes(S.user.role)); }
function renderNav() {
  const items = navItems();
  $('#sideNav').innerHTML = items.map((n) => `<button class="sn ${S.view === n.v ? 'active' : ''}" data-view="${n.v}" type="button">${icon(n.icon)}<span>${n.label}</span>${n.v === 'findings' ? '<i class="dot" id="fDot"></i>' : ''}</button>`).join('')
    + `<div class="sn-foot">v${APP_VERSION}</div>`;
  // thanh dưới: tối đa 5 ô; phần còn lại vào "Thêm"
  const main = items.filter((n) => ['check', 'assign', 'findings', 'lookup'].includes(n.v));
  const rest = items.filter((n) => !main.includes(n));
  const restActive = rest.some((n) => n.v === S.view);
  $('#tabBar').innerHTML = main.map((n) => `<button class="tab ${S.view === n.v ? 'active' : ''}" data-view="${n.v}" type="button">${icon(n.icon)}<span>${n.label}</span></button>`).join('')
    + (rest.length === 1 ? `<button class="tab ${S.view === rest[0].v ? 'active' : ''}" data-view="${rest[0].v}" type="button">${icon(rest[0].icon)}<span>${rest[0].label}</span></button>`
      : `<button class="tab ${restActive ? 'active' : ''}" data-more="1" type="button">${icon('more')}<span>Thêm</span></button>`);
  $('#tabBar').style.setProperty('--tabs', main.length + 1);
  const u = S.user;
  $('#meBtn').textContent = (u.full_name || u.vaeco_id).trim().split(/\s+/).pop().charAt(0).toUpperCase();
  $('#meBtn').title = `${u.full_name} · ${u.role}`;
}
function openMoreMenu() {
  const rest = navItems().filter((n) => !['check', 'assign', 'findings', 'lookup'].includes(n.v));
  openSheet({
    title: 'Thêm', body: `<div class="menu-list">${rest.map((n) => `<button class="menu-item" data-view="${n.v}" type="button">${icon(n.icon)}<span>${n.label}</span></button>`).join('')}
      <button class="menu-item" id="menuSync" type="button">${icon('check')}<span>Đồng bộ ngay</span></button>
      <button class="menu-item danger" id="menuLogout" type="button">${icon('user')}<span>Đăng xuất</span></button></div>`,
  });
  $$('#sheetBody [data-view]').forEach((b) => b.addEventListener('click', () => { closeSheet(); go(b.dataset.view); }));
  $('#menuSync').addEventListener('click', () => { closeSheet(); syncNow(true); });
  $('#menuLogout').addEventListener('click', () => { closeSheet(); logout(); });
}

const RENDER = {};
function go(view) {
  if (!navItems().some((n) => n.v === view)) view = 'check';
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
  const [r, f, h] = await Promise.all([DB.all('records'), DB.all('findings'), DB.all('hosos')]);
  const dirty = [...r, ...f, ...h].filter((x) => mine(x) && x.sync !== 'synced');
  S.pending = dirty.length;
  S.errors = dirty.filter((x) => x.sync === 'error').length;
  renderSyncBtn();
}

let syncTimer = null;
function scheduleSync() { clearTimeout(syncTimer); syncTimer = setTimeout(() => syncNow(false), 1500); }

const stripLocal = (o) => { const c = { ...o }; ['sync', 'error', 'local_by', 'synced_at'].forEach((k) => delete c[k]); return c; };

async function syncNow(manual) {
  if (S.syncing || !S.user) return;
  if (!S.token) { if (manual) showLogin('Đăng nhập lại để gửi dữ liệu'); return; }
  if (!navigator.onLine || !apiUrl()) { if (manual) toast('Đang offline – dữ liệu được giữ trên máy và tự gửi khi có mạng', 'warn'); return; }
  S.syncing = true; renderSyncBtn();
  let sent = 0, bad = 0, lastErr = '';
  try {
    // 1) ảnh của phát hiện → Google Drive
    const fins = (await DB.all('findings')).filter((f) => mine(f) && f.sync !== 'synced');
    for (const f of fins) {
      for (const p of (f.photos || [])) {
        if (!p.data || (p.file_id && !p.replace)) continue;
        const r = await api('uploadPhoto', {
          finding_id: f.finding_id, slot: p.slot, data: p.data.slice(p.data.indexOf(',') + 1), mime: p.mime, info: p.info,
          shift_date: f.shift_date, team: f.team, zone_code: f.zone_code, replace: !!p.replace,
        });
        const cur = await DB.get('findings', f.finding_id);
        const cp = cur && (cur.photos || []).find((x) => x.slot === p.slot && x.data === p.data);
        if (cp) { cp.file_id = r.file_id; cp.url = r.url; cp.replace = false; await DB.put('findings', cur); }
        await DB.put('cache', { key: r.file_id, data: p.data, info: p.info, t: Date.now() });
      }
    }
    // 2) hồ sơ + kết quả + phát hiện (theo lô)
    const recs = (await DB.all('records')).filter((x) => mine(x) && x.sync !== 'synced');
    const fs = (await DB.all('findings')).filter((x) => mine(x) && x.sync !== 'synced' && !(x.photos || []).some((p) => p.data && (!p.file_id || p.replace)));
    const hs = (await DB.all('hosos')).filter((x) => mine(x) && x.sync !== 'synced');
    const chunks = [];
    for (let i = 0; i < Math.max(recs.length, 1); i += 80) chunks.push(recs.slice(i, i + 80));
    for (let ci = 0; ci < chunks.length; ci++) {
      const hosos = ci === 0 ? hs : [];
      const findings = ci === 0 ? fs : [];
      const records = chunks[ci];
      if (!hosos.length && !findings.length && !records.length) continue;
      const snap = new Map([...hosos.map((x) => ['h' + x.hoso_id, x.updated_at]), ...records.map((x) => ['r' + x.record_id, x.updated_at]), ...findings.map((x) => ['f' + x.finding_id, x.updated_at])]);
      const j = await api('saveBatch', {
        hosos: hosos.map(stripLocal), records: records.map(stripLocal),
        findings: findings.map((f) => { const c = stripLocal(f); c.photos = (f.photos || []).map((p) => ({ slot: p.slot, file_id: p.file_id || '', info: p.info || {} })); return c; }),
      });
      const rej = new Map((j.rejected || []).map((x) => [x.id, x.error]));
      const mark = async (store, key, id, pfx) => {
        const cur = await DB.get(store, id);
        if (!cur) return;
        if (rej.has(id)) { cur.sync = 'error'; cur.error = rej.get(id); bad++; lastErr = rej.get(id); }
        else if (cur.updated_at === snap.get(pfx + id)) { cur.sync = 'synced'; cur.error = ''; cur.synced_at = nowIso(); sent++; }
        else cur.sync = 'pending';
        await DB.put(store, cur);
      };
      for (const h of hosos) await mark('hosos', 'hoso_id', h.hoso_id, 'h');
      for (const r of records) await mark('records', 'record_id', r.record_id, 'r');
      for (const f of findings) await mark('findings', 'finding_id', f.finding_id, 'f');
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
    if (S.view === 'check' || S.view === 'account') rerender();
  }
}

async function cleanupLocal() {
  const days = Number(setting('retention_days_device', 14)) || 14;
  const cut = Date.now() - days * 864e5;
  const old = (x) => x.sync === 'synced' && new Date(x.synced_at || x.updated_at).getTime() < cut;
  const hs = (await DB.all('hosos')).filter(old);
  let n = 0;
  for (const h of hs) {
    if (S.hoso && S.hoso.hoso_id === h.hoso_id) continue;
    const recs = await DB.byIndex('records', 'hoso', h.hoso_id);
    const fins = await DB.byIndex('findings', 'hoso', h.hoso_id);
    if ([...recs, ...fins].some((x) => x.sync !== 'synced')) continue;
    for (const r of recs) await DB.del('records', r.record_id);
    for (const f of fins) await DB.del('findings', f.finding_id);
    await DB.del('hosos', h.hoso_id);
    n++;
  }
  const cache = await DB.all('cache');
  for (const c of cache) if (c.t < Date.now() - 30 * 864e5) await DB.del('cache', c.key);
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
      <div class="card profile">
        <div class="avatar lg">${esc((u.full_name || '?').trim().split(/\s+/).pop().charAt(0))}</div>
        <div><h3>${esc(u.full_name)}</h3>
          <div class="muted">${esc(u.vaeco_id)} · ${esc(u.team || u.dept || '')}${u.job_title ? ' · ' + esc(u.job_title) : ''}</div>
          <span class="role-pill r-${esc(u.role)}">${esc(ROLE_LABEL[u.role] || u.role)}</span>
          <p class="small muted">${esc(ROLE_DESC[u.role] || '')}</p></div>
      </div>
      <div class="card">
        <h3>Đổi mật khẩu</h3>
        <form id="accPw" novalidate>
          <label class="field"><span>Mật khẩu hiện tại</span><input class="input" type="password" id="apOld" autocomplete="current-password"></label>
          <label class="field"><span>Mật khẩu mới (≥ 8 ký tự, có chữ và số)</span><input class="input" type="password" id="apNew" autocomplete="new-password"></label>
          <label class="field"><span>Nhập lại mật khẩu mới</span><input class="input" type="password" id="apNew2" autocomplete="new-password"></label>
          <button class="btn primary" type="submit">Lưu mật khẩu</button>
        </form>
      </div>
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
      <div class="card" id="pushCard"></div>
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
  $('#accPw').addEventListener('submit', async (e) => {
    e.preventDefault();
    try { await changePassword($('#apOld').value, $('#apNew').value, $('#apNew2').value); toast('Đã đổi mật khẩu', 'ok'); RENDER.account(); } catch (err) { toast(err.message, 'err'); }
  });
  $('#accSync').addEventListener('click', () => syncNow(true));
  $('#accPull').addEventListener('click', () => pullMaster(true));
  $('#accClean').addEventListener('click', async () => { const n = await cleanupLocal(); toast(`Đã dọn ${n} hồ sơ cũ đã đồng bộ`, 'ok'); RENDER.account(); });
  $('#accLogout').addEventListener('click', logout);
  const ib = $('#accInstall');
  if (ib) ib.addEventListener('click', () => { S.installEvt.prompt(); S.installEvt = null; });
};

/* ---------- ô chọn người (tìm theo tên / VAECO ID) ---------- */
function personPicker(id, value, placeholder = 'Gõ tên hoặc VAECO ID…', filter = null) {
  const u = userById(value);
  return `<div class="picker" data-picker="${id}">
    <input type="hidden" id="${id}" value="${esc(value || '')}">
    <div class="pk-sel ${value ? '' : 'hidden'}"><span>${value ? `<b>${esc(value)}</b> · ${esc(u ? u.full_name : 'không có trong danh sách')}${u && u.team ? ' · ' + esc(u.team) : ''}` : ''}</span><button type="button" class="link pk-clear">Đổi</button></div>
    <input class="input pk-q ${value ? 'hidden' : ''}" type="search" autocomplete="off" placeholder="${esc(placeholder)}" data-filter="${esc(filter || '')}">
    <div class="pick-list pk-list"></div></div>`;
}
function bindPickers(root, onPick) {
  $$('.picker', root).forEach((pk) => {
    const hid = pk.querySelector('input[type=hidden]');
    const q = pk.querySelector('.pk-q');
    const list = pk.querySelector('.pk-list');
    const sel = pk.querySelector('.pk-sel');
    q.addEventListener('input', () => {
      const f = fold(q.value.trim());
      if (!f) { list.innerHTML = ''; return; }
      const flt = q.dataset.filter;
      const res = S.master.users.filter((u) => (fold(u.vaeco_id).includes(f) || fold(u.full_name).includes(f)))
        .sort((a, b) => (flt ? (b.team === flt) - (a.team === flt) : 0)).slice(0, 8);
      list.innerHTML = res.map((u) => `<button type="button" class="pick" data-vid="${esc(u.vaeco_id)}"><b>${esc(u.vaeco_id)}</b><span>${esc(u.full_name)}</span><small>${esc(u.team || u.dept || '')}${u.job_title ? ' · ' + esc(u.job_title) : ''}</small></button>`).join('')
        || '<p class="muted small pad">Không tìm thấy</p>';
    });
    list.addEventListener('click', (e) => {
      const b = e.target.closest('[data-vid]');
      if (!b) return;
      const u = userById(b.dataset.vid);
      hid.value = u.vaeco_id;
      sel.querySelector('span').innerHTML = `<b>${esc(u.vaeco_id)}</b> · ${esc(u.full_name)}${u.team ? ' · ' + esc(u.team) : ''}`;
      sel.classList.remove('hidden'); q.classList.add('hidden'); list.innerHTML = ''; q.value = '';
      if (onPick) onPick(pk.dataset.picker, u);
    });
    pk.querySelector('.pk-clear').addEventListener('click', () => {
      hid.value = ''; sel.classList.add('hidden'); q.classList.remove('hidden'); q.focus();
      if (onPick) onPick(pk.dataset.picker, null);
    });
  });
}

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
