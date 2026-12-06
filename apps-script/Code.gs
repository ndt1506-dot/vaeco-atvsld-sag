/**
 * VAECO HAN – Checklist SAG & ATVSLĐ · Máy chủ Google Apps Script · v2.0
 * ---------------------------------------------------------------------------
 * - Đăng nhập VAECO ID + mật khẩu. Phân quyền:
 *     P1: Ban giám đốc / quản lý SAG & ATVSLĐ toàn trung tâm – xem và quản lý mọi đội.
 *     P2: Đội trưởng, đội phó, đầu mối SAG & ATVSLĐ của đội – phân công, quản trị trong đội mình.
 *     P3: Thành viên đội – chấm checklist được phân công, xem thông tin của đội mình.
 * - Lịch đi làm đọc trực tiếp từ bảng chấm công của từng đội (Google Sheet, tab "Bảng chấm công").
 * - Phân công theo ngày: mỗi người được phân công SAG hoặc ATVSLĐ có một phiếu checklist riêng.
 * - Ảnh finding (đã nén 30–60 KB tại máy) lưu trên Google Drive; Sheet chỉ lưu link.
 * - Mọi lệnh gọi POST JSON (Content-Type text/plain). Lệnh GET chỉ có ?action=ping.
 *
 * Nâng cấp từ v1: chạy nangCapV2() một lần. Cài mới: chạy setup().
 */

const VERSION = '2.0.3';
const TZ = 'Asia/Ho_Chi_Minh';
const CONFIG_ID_DEFAULT = '__CONFIG_SPREADSHEET_ID__'; // ID của Google Sheet cơ sở dữ liệu
const ROOT_FOLDER_NAME = 'VAECO_ATVSLD_SAG_Drive';
const TOKEN_DAYS = 30;          // phiên đăng nhập dùng được offline tối đa 30 ngày
const PW_ITER = 300;            // số vòng băm mật khẩu
const MAX_FAILED = 5;           // sai mật khẩu 5 lần → khóa tạm
const LOCK_MINUTES = 15;
const PHOTO_MAX_BYTES = 200 * 1024;
const DEFAULT_PASSWORD = '123456'; // mật khẩu mặc định cho mọi tài khoản (mới / đặt lại), không bắt buộc đổi

const ROLES = ['P1', 'P2', 'P3'];
const LEGACY_ROLE = { U1: 'P1', U2: 'P2', U3: 'P3' };
const BRANCH_LABEL = { SAG: 'SAG', ATVSLD: 'ATVSLĐ' };

/* Đội / phòng mặc định (sửa được trong tab TEAMS). sag/atvsld: đội có nhánh kiểm tra đó hay không. */
const DEFAULT_TEAMS = [
  ['Đội 1', 'Đội 1', 'doi', true, true, '128,34,567,AVI', 1],
  ['Đội 2', 'Đội 2', 'doi', true, true, '128,34,567,AVI', 2],
  ['Đội 3', 'Đội 3', 'doi', true, true, '128,34,567,AVI', 3],
  ['Đội 4', 'Đội 4', 'doi', true, true, '128,34,567,AVI', 4],
  ['Đội 5', 'Đội 5', 'doi', true, true, '128,34,567,AVI,FM-PPC,TC', 5],
  ['Đội 6', 'Đội 6', 'doi', true, true, '128,34,567,AVI', 6],
  ['SCCT', 'Đội SCCT', 'doi', false, true, '', 7],
  ['PVBD', 'Đội PVBD', 'doi', false, true, '', 8],
  ['PKT', 'Phòng Kỹ thuật', 'phong', false, false, '', 9],
  ['BGĐ', 'Ban Giám đốc', 'bgd', false, false, '', 10],
];
/* Zone trực SAG theo thứ (1 = Thứ 2 … 7 = Chủ nhật). Ghi đè được bằng SETTINGS key "sag_zone_days", ví dụ 128:1,7;34:2,3;567:4,5;AVI:6 */
const ZONE_DAYS_DEFAULT = { '128': [1, 7], '34': [2, 3], '567': [4, 5], 'AVI': [6] };
/* Lịch đi làm mặc định của Đội 5 (tháng 12/2026) */
const DEFAULT_ROSTERS = [['Đội 5', '2026-12', '__ROSTER_D5_ID__', 'Bảng chấm công']]; // ID bảng chấm công được điền khi cài trên máy chủ (không để trong repo công khai)

/* ---------- Cấu trúc bảng ---------- */
const CFG = {
  USERS: ['vaeco_id', 'full_name', 'team', 'to', 'job_title', 'role', 'active', 'phone', 'note',
    'must_change', 'temp_password', 'pw_salt', 'pw_hash', 'token_ver', 'failed', 'locked_until', 'last_login', 'updated_by', 'updated_at'],
  TEAMS: ['code', 'name', 'kind', 'sag', 'atvsld', 'to_list', 'sort', 'active'],
  ROSTERS: ['team', 'month', 'spreadsheet_id', 'sheet_name', 'note', 'updated_by', 'updated_at'],
  PHAN_CONG: ['asg_id', 'shift_date', 'team', 'branch', 'vaeco_id', 'full_name', 'to', 'zone', 'work_code', 'active',
    'created_by', 'created_at', 'updated_by', 'updated_at'],
  HANG_MUC: ['item_id', 'branch', 'team', 'stt', 'group', 'content', 'method', 'duration', 'section', 'sessions', 'photo_required',
    'sort', 'active', 'updated_by', 'updated_at'],
  SETTINGS: ['key', 'value', 'note'],
  AUDIT_LOG: ['time', 'actor', 'role', 'action', 'target', 'detail'],
  PUSH_SUBS: ['endpoint', 'vaeco_id', 'p256dh', 'auth', 'device', 'active', 'created_at', 'updated_at', 'last_ok', 'last_error'],
};
/* File dữ liệu theo năm */
const DATA = {
  KET_QUA: ['record_id', 'phieu_id', 'shift_date', 'team', 'branch', 'to', 'zone', 'item_id', 'item_group', 'buoi', 'status', 'note',
    'finding_id', 'vaeco_id', 'full_name', 'created_at', 'updated_at', 'synced_at', 'year', 'quarter'],
  PHAT_HIEN: ['finding_id', 'record_id', 'phieu_id', 'shift_date', 'team', 'branch', 'to', 'zone', 'buoi', 'item_id', 'item_group',
    'item_content', 'note', 'photo1_url', 'photo1_id', 'photo1_info', 'photo2_url', 'photo2_id', 'photo2_info',
    'fix_status', 'fix_note', 'closed_at', 'closed_by', 'reported_by', 'reported_name', 'reported_at', 'updated_by', 'updated_at', 'source'],
};
/* Sổ phiếu 5 năm (tra cứu nhanh) */
const PHIEU = ['phieu_id', 'year', 'shift_date', 'team', 'branch', 'vaeco_id', 'full_name', 'to', 'zone', 'status', 'total', 'done',
  'nil', 'finding', 'open_findings', 'first_finding_at', 'started_at', 'submitted_at', 'data_file_id', 'updated_by', 'updated_at'];

/* ============================ HTTP ============================ */

function doGet(e) {
  const a = (e && e.parameter && e.parameter.action) || 'ping';
  if (a === 'ping') return json_({ ok: true, version: VERSION, time: now_() });
  return json_({ ok: false, error: 'Dùng POST' });
}

function doPost(e) {
  let body;
  try { body = JSON.parse((e && e.postData && e.postData.contents) || '{}'); } catch (err) { return json_({ ok: false, error: 'JSON không hợp lệ' }); }
  try {
    const a = body.action;
    if (a === 'ping') return json_({ ok: true, version: VERSION, time: now_() });
    if (a === 'login') return json_(login_(body));
    const me = auth_(body, a === 'changePassword' || a === 'me');
    const R = ROUTES[a];
    if (!R) return json_({ ok: false, error: 'Lệnh không hỗ trợ: ' + a });
    if (R.roles && R.roles.indexOf(me.role) < 0) return json_({ ok: false, code: 'FORBIDDEN', error: 'Tài khoản ' + me.role + ' không có quyền thực hiện thao tác này' });
    return json_(R.fn(body, me));
  } catch (err) {
    const msg = String(err && err.message || err);
    const code = /^AUTH:/.test(msg) ? 'AUTH' : /^MUST_CHANGE/.test(msg) ? 'MUST_CHANGE' : /^FORBIDDEN:/.test(msg) ? 'FORBIDDEN' : '';
    return json_({ ok: false, code: code, error: msg.replace(/^(AUTH|FORBIDDEN|MUST_CHANGE):\s*/, '') });
  }
}

const ROUTES = {
  me: { fn: (b, me) => ({ ok: true, user: publicUser_(me) }) },
  changePassword: { fn: changePassword_ },
  master: { fn: master_ },
  board: { fn: board_ },
  week: { fn: week_, roles: ['P1', 'P2'] },
  saveDay: { fn: saveDay_, roles: ['P1', 'P2'] },
  phieuDetail: { fn: phieuDetail_ },
  saveBatch: { fn: saveBatch_ },
  saveQuick: { fn: saveQuick_ },
  reopenPhieu: { fn: reopenPhieu_, roles: ['P1', 'P2'] },
  uploadPhoto: { fn: uploadPhoto_ },
  getPhoto: { fn: getPhoto_ },
  updateFinding: { fn: updateFinding_ },
  lookup: { fn: lookup_ },
  stats: { fn: stats_ },
  exportData: { fn: exportData_ },
  listUsers: { fn: listUsers_, roles: ['P1', 'P2'] },
  saveUser: { fn: saveUser_, roles: ['P1', 'P2'] },
  resetPassword: { fn: resetPassword_, roles: ['P1', 'P2'] },
  unlockUser: { fn: unlockUser_, roles: ['P1', 'P2'] },
  syncRosterUsers: { fn: syncRosterUsers_, roles: ['P1', 'P2'] },
  listRosters: { fn: listRosters_, roles: ['P1', 'P2'] },
  saveRoster: { fn: saveRoster_, roles: ['P1', 'P2'] },
  saveItem: { fn: saveItem_, roles: ['P1', 'P2'] },
  auditLog: { fn: auditLog_, roles: ['P1'] },
  pushKey: { fn: pushKey_ },
  pushSubscribe: { fn: pushSubscribe_ },
  pushUnsubscribe: { fn: pushUnsubscribe_ },
  pushTest: { fn: pushTest_ },
};

function json_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }


/* ============================ TIỆN ÍCH ============================ */

function props_() { return PropertiesService.getScriptProperties(); }
function now_() { return Utilities.formatDate(new Date(), TZ, "yyyy-MM-dd'T'HH:mm:ssXXX"); }
function ymd_(d) { return Utilities.formatDate(d || new Date(), TZ, 'yyyy-MM-dd'); }
function truthy_(v) { return v === true || /^(true|1|x|yes|có|co)$/i.test(String(v === undefined || v === null ? '' : v).trim()); }
function normId_(v) { return String(v || '').replace(/\s+/g, '').toUpperCase(); }
function sanitize_(v) {
  if (v === null || v === undefined) return '';
  if (typeof v === 'string' && /^[=+\-@]/.test(v)) return "'" + v;
  // giữ nguyên dạng chữ: số có 0 ở đầu (điện thoại), giờ HH:MM
  if (typeof v === 'string' && (/^0\d+$/.test(v) || /^\d{1,2}:\d{2}$/.test(v) || /^\d{4}-\d{2}$/.test(v) || /^\d+$/.test(v))) return "'" + v;
  return v;
}
function hex_(bytes) { let s = ''; for (let i = 0; i < bytes.length; i++) { const b = (bytes[i] + 256) % 256; s += (b < 16 ? '0' : '') + b.toString(16); } return s; }
function randBytes_(n) {
  const out = [];
  while (out.length < n) {
    const d = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, Utilities.getUuid() + '|' + Math.random() + '|' + Date.now());
    for (let i = 0; i < d.length; i++) out.push((d[i] + 256) % 256);
  }
  return out.slice(0, n);
}
function tempPassword_() {
  const A = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';
  return randBytes_(8).map((b) => A.charAt(b % A.length)).join('');
}
function cellText_(v, key) {
  if (v instanceof Date) {
    if (key === 'start' || key === 'end') return Utilities.formatDate(v, TZ, 'HH:mm');
    const t = Utilities.formatDate(v, TZ, 'HH:mm:ss');
    if (/date$|_due$/.test(key || '') || t === '00:00:00') return Utilities.formatDate(v, TZ, 'yyyy-MM-dd');
    return Utilities.formatDate(v, TZ, "yyyy-MM-dd'T'HH:mm:ssXXX");
  }
  if (typeof v === 'number') return String(v);
  return v;
}

/* ---------- Bảng: đọc / ghi theo tên cột ---------- */
function ensureHeaders_(sh, required) {
  const lastCol = Math.max(sh.getLastColumn(), 1);
  let head = sh.getRange(1, 1, 1, lastCol).getValues()[0].map((h) => String(h).trim());
  while (head.length && !head[head.length - 1]) head.pop();
  const missing = required.filter((h) => head.indexOf(h) < 0);
  if (missing.length) {
    sh.getRange(1, head.length + 1, 1, missing.length).setValues([missing])
      .setFontWeight('bold').setBackground('#00566E').setFontColor('#ffffff');
    head = head.concat(missing);
  }
  return head;
}

/** Đọc cả bảng thành object, mỗi object có _row (số dòng). */
function table_(sh, required) {
  const head = ensureHeaders_(sh, required);
  const n = sh.getLastRow() - 1;
  const vals = n > 0 ? sh.getRange(2, 1, n, head.length).getValues() : [];
  const rows = [];
  vals.forEach((v, i) => {
    if (v.every((x) => x === '' || x === null)) return;
    const o = { _row: i + 2 };
    head.forEach((h, j) => { if (h) o[h] = cellText_(v[j], h); });
    rows.push(o);
  });
  return { sh: sh, head: head, rows: rows };
}

/** Ghi các object có _dirty; object mới (không có _row) được nối vào cuối trong 1 lần ghi. */
function save_(t) {
  const toVals = (o) => t.head.map((h) => (h && o[h] !== undefined ? sanitize_(o[h]) : ''));
  const fresh = [];
  t.rows.forEach((o) => {
    if (!o._dirty) return;
    if (o._row) t.sh.getRange(o._row, 1, 1, t.head.length).setValues([toVals(o)]);
    else fresh.push(o);
    o._dirty = false;
  });
  if (fresh.length) {
    const start = Math.max(t.sh.getLastRow(), 1) + 1;
    t.sh.getRange(start, 1, fresh.length, t.head.length).setValues(fresh.map(toVals));
    fresh.forEach((o, i) => { o._row = start + i; });
  }
}
const pub_ = (o) => { const r = {}; Object.keys(o).forEach((k) => { if (k.charAt(0) !== '_') r[k] = o[k]; }); return r; };

/* ---------- File & thư mục ---------- */
function configSS_() {
  let id = props_().getProperty('CONFIG_ID');
  if (!id && CONFIG_ID_DEFAULT.indexOf('__') !== 0) id = CONFIG_ID_DEFAULT;
  if (!id) {
    const act = SpreadsheetApp.getActiveSpreadsheet();
    if (!act) throw new Error('Chưa cấu hình CONFIG_ID – chạy setup()');
    id = act.getId();
  }
  return SpreadsheetApp.openById(id);
}
function cfgSheet_(name) {
  const ss = configSS_();
  const sh = ss.getSheetByName(name) || ss.insertSheet(name);
  return sh;
}
function cfg_(name) { return table_(cfgSheet_(name), CFG[name]); }

function rootFolder_() {
  const id = props_().getProperty('ROOT_FOLDER_ID');
  if (id) { try { return DriveApp.getFolderById(id); } catch (e) { /* tạo lại */ } }
  const f = DriveApp.createFolder(ROOT_FOLDER_NAME);
  props_().setProperty('ROOT_FOLDER_ID', f.getId());
  return f;
}
function child_(parent, name) { const it = parent.getFoldersByName(name); return it.hasNext() ? it.next() : parent.createFolder(name); }
function moveToRoot_(fileId) { try { DriveApp.getFileById(fileId).moveTo(rootFolder_()); } catch (e) { /* bỏ qua */ } }

function newBook_(title, tabs) {
  const ss = SpreadsheetApp.create(title);
  moveToRoot_(ss.getId());
  const first = ss.getSheets()[0];
  Object.keys(tabs).forEach((name, i) => {
    const sh = i === 0 ? first.setName(name) : ss.insertSheet(name);
    sh.getRange(1, 1, 1, tabs[name].length).setValues([tabs[name]]).setFontWeight('bold').setBackground('#00566E').setFontColor('#ffffff');
    sh.setFrozenRows(1);
  });
  return ss;
}

/** File dữ liệu theo năm: tab LOG (kết quả từng mục) + FINDINGS (phát hiện). */
function dataBook_(year, create) {
  const key = 'DATA_' + year;
  const id = props_().getProperty(key);
  if (id) return SpreadsheetApp.openById(id);
  if (!create) return null;
  const ss = newBook_('VAECO_ATVSLD_SAG_DATA_' + year, DATA);
  props_().setProperty(key, ss.getId());
  return ss;
}
function dataTab_(year, name, create) {
  const ss = dataBook_(year, create);
  if (!ss) return null;
  return ss.getSheetByName(name) || ss.insertSheet(name);
}
/** Sổ phiếu 5 năm (tra cứu nhanh) – tab PHIEU trong file VAECO_ATVSLD_SAG_HOSO_5NAM. */
function phieuSheet_() {
  let id = props_().getProperty('HOSO_ID');
  if (!id) {
    const ss = newBook_('VAECO_ATVSLD_SAG_HOSO_5NAM', { PHIEU: PHIEU });
    id = ss.getId();
    props_().setProperty('HOSO_ID', id);
  }
  const ss = SpreadsheetApp.openById(id);
  let sh = ss.getSheetByName('PHIEU');
  if (!sh) { sh = ss.insertSheet('PHIEU', 0); ensureHeaders_(sh, PHIEU); sh.setFrozenRows(1); }
  return sh;
}


function audit_(me, action, target, detail) {
  try {
    const sh = cfgSheet_('AUDIT_LOG');
    ensureHeaders_(sh, CFG.AUDIT_LOG);
    sh.appendRow([now_(), me ? me.vaeco_id : '', me ? me.role : '', action, sanitize_(target || ''), sanitize_(typeof detail === 'string' ? detail : JSON.stringify(detail || '')).toString().slice(0, 1000)]);
  } catch (e) { /* không chặn nghiệp vụ */ }
}


/* ============================ XÁC THỰC ============================ */

function secret_() {
  let s = props_().getProperty('TOKEN_SECRET');
  if (!s) { s = hex_(randBytes_(32)); props_().setProperty('TOKEN_SECRET', s); }
  return s;
}
function sign_(payload) { return Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(payload, secret_())).replace(/=+$/, ''); }
function makeToken_(u) {
  const p = [u.vaeco_id, Number(u.token_ver) || 0, Date.now() + TOKEN_DAYS * 864e5].join('.');
  return 'v1.' + p + '.' + sign_(p);
}
function hashPw_(pw, salt) {
  let h = String(pw);
  for (let i = 0; i < PW_ITER; i++) h = hex_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, salt + '|' + h + '|' + i, Utilities.Charset.UTF_8));
  return h;
}
function setPassword_(u, pw, mustChange) {
  u.pw_salt = hex_(randBytes_(16));
  u.pw_hash = hashPw_(pw, u.pw_salt);
  u.must_change = !!mustChange;
  u.temp_password = mustChange ? pw : '';
  u.token_ver = (Number(u.token_ver) || 0) + 1;
  u.failed = 0;
  u.locked_until = '';
  u._dirty = true;
}
function checkPolicy_(pw) {
  if (String(pw).length < 8) throw new Error('Mật khẩu tối thiểu 8 ký tự');
  if (!/[A-Za-z]/.test(pw) || !/[0-9]/.test(pw)) throw new Error('Mật khẩu phải có cả chữ và số');
}
function publicUser_(u) {
  return { vaeco_id: u.vaeco_id, full_name: u.full_name, team: u.team || '', to: u.to || '',
    job_title: u.job_title || '', role: roleOf_(u.role), must_change: truthy_(u.must_change) };
}
function userLite_(u) {
  return { vaeco_id: u.vaeco_id, full_name: u.full_name, team: u.team || '', to: u.to || '', job_title: u.job_title || '',
    role: roleOf_(u.role), active: truthy_(u.active), token_ver: Number(u.token_ver) || 0, must_change: truthy_(u.must_change) };
}
function cacheUser_(u) { CacheService.getScriptCache().put('u:' + u.vaeco_id, JSON.stringify(userLite_(u)), 180); }
function dropUserCache_(id) { CacheService.getScriptCache().remove('u:' + id); }

function findUser_(id) {
  const t = cfg_('USERS');
  return { t: t, u: t.rows.find((r) => normId_(r.vaeco_id) === normId_(id)) };
}

/** Kiểm tra token; trả về người dùng hiện tại. */
function auth_(body, allowMustChange) {
  const m = String(body.token || '').split('.');
  if (m.length !== 5 || m[0] !== 'v1') throw new Error('AUTH: Vui lòng đăng nhập');
  const payload = m.slice(1, 4).join('.');
  if (sign_(payload) !== m[4]) throw new Error('AUTH: Phiên đăng nhập không hợp lệ');
  if (Number(m[3]) < Date.now()) throw new Error('AUTH: Phiên đăng nhập đã hết hạn, vui lòng đăng nhập lại');
  const id = m[1];
  let u = null;
  const c = CacheService.getScriptCache().get('u:' + id);
  if (c) u = JSON.parse(c);
  else {
    const f = findUser_(id);
    if (f.u) { cacheUser_(f.u); u = userLite_(f.u); }
  }
  if (!u || !u.vaeco_id) throw new Error('AUTH: Tài khoản không tồn tại');
  if (!truthy_(u.active)) throw new Error('AUTH: Tài khoản đã bị vô hiệu hóa');
  if (Number(u.token_ver) !== Number(m[2])) throw new Error('AUTH: Mật khẩu đã thay đổi, vui lòng đăng nhập lại');
  if (u.must_change && !allowMustChange) throw new Error('MUST_CHANGE: Bạn cần đổi mật khẩu tạm trước khi sử dụng');
  u.role = roleOf_(u.role);
  return u;
}

function login_(b) {
  const id = normId_(b.vaeco_id);
  const pw = String(b.password || '');
  if (!id || !pw) return { ok: false, error: 'Nhập VAECO ID và mật khẩu' };
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const f = findUser_(id);
    const u = f.u;
    const bad = { ok: false, error: 'Sai VAECO ID hoặc mật khẩu' };
    if (!u || !truthy_(u.active)) return bad;
    if (u.locked_until && new Date(u.locked_until).getTime() > Date.now()) {
      return { ok: false, error: 'Tài khoản tạm khóa đến ' + Utilities.formatDate(new Date(u.locked_until), TZ, 'HH:mm') + ' do nhập sai nhiều lần. Liên hệ P1/P2 của đơn vị để mở khóa.' };
    }
    if (!u.pw_hash) return { ok: false, error: 'Tài khoản chưa được cấp mật khẩu. Liên hệ P1/P2 của đơn vị.' };
    if (hashPw_(pw, u.pw_salt) !== u.pw_hash) {
      u.failed = (Number(u.failed) || 0) + 1;
      if (u.failed >= MAX_FAILED) u.locked_until = Utilities.formatDate(new Date(Date.now() + LOCK_MINUTES * 6e4), TZ, "yyyy-MM-dd'T'HH:mm:ssXXX");
      u._dirty = true;
      save_(f.t);
      return u.failed >= MAX_FAILED ? { ok: false, error: 'Sai mật khẩu ' + MAX_FAILED + ' lần. Tài khoản bị khóa ' + LOCK_MINUTES + ' phút.' } : bad;
    }
    u.failed = 0; u.locked_until = ''; u.last_login = now_(); u._dirty = true;
    save_(f.t);
    cacheUser_(u);
    return { ok: true, token: makeToken_(u), user: publicUser_(u) };
  } finally { lock.releaseLock(); }
}

function changePassword_(b, me) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const f = findUser_(me.vaeco_id);
    const u = f.u;
    if (hashPw_(String(b.old_password || ''), u.pw_salt) !== u.pw_hash) throw new Error('Mật khẩu hiện tại không đúng');
    const np = String(b.new_password || '');
    checkPolicy_(np);
    if (np === String(b.old_password)) throw new Error('Mật khẩu mới phải khác mật khẩu cũ');
    setPassword_(u, np, false);
    u.updated_by = me.vaeco_id; u.updated_at = now_();
    save_(f.t);
    cacheUser_(u);
    audit_(me, 'changePassword', me.vaeco_id, 'Tự đổi mật khẩu');
    return { ok: true, token: makeToken_(u), user: publicUser_(u) };
  } finally { lock.releaseLock(); }
}

/* ============================ ĐỘI, TỔ, ZONE, LỊCH ĐI LÀM ============================ */

function roleOf_(r) { r = String(r || '').toUpperCase().trim(); return ROLES.indexOf(r) >= 0 ? r : (LEGACY_ROLE[r] || 'P3'); }
function addDays_(ymd, n) { const d = new Date(ymd + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
/** Thứ trong tuần theo lịch Việt Nam: 1 = Thứ 2 … 7 = Chủ nhật */
function isoDow_(ymd) { const d = new Date(String(ymd).slice(0, 10) + 'T00:00:00Z').getUTCDay(); return d === 0 ? 7 : d; }
const DOW_VN = ['', 'Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7', 'Chủ nhật'];
function fmtVn_(ymd) { const p = String(ymd).split('-'); return p[2] + '/' + p[1]; }
function yearOf_(d) { return Number(String(d || ymd_()).slice(0, 4)); }
function isYmd_(s) { return /^\d{4}-\d{2}-\d{2}$/.test(String(s || '')); }
/** Ngày (giờ Việt Nam) của một thời điểm ISO do máy gửi lên; không hợp lệ → hôm nay theo máy chủ. */
function dayOf_(iso) { const d = iso ? new Date(iso) : null; return d && !isNaN(d.getTime()) ? ymd_(d) : ymd_(); }
/** Quy tắc: phiếu chỉ điền trong đúng ngày được phân công. Trả về lỗi ('' = được). */
function dayRule_(shiftDate, whenIso) {
  if (ymd_() < shiftDate) return 'Chưa đến ngày ' + fmtVn_(shiftDate) + ' – chỉ điền check list trong đúng ngày được phân công';
  if (dayOf_(whenIso) !== shiftDate) return 'Đã qua ngày ' + fmtVn_(shiftDate) + ' – chỉ điền check list trong đúng ngày được phân công';
  return '';
}

function teamSlug_(team) {
  return String(team || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D')
    .replace(/^Doi\s*/i, 'D').replace(/[^A-Za-z0-9]/g, '').toUpperCase() || 'NA';
}
function teamsCfg_() {
  const rows = cfg_('TEAMS').rows.filter((t) => t.code && (t.active === '' || truthy_(t.active)));
  const list = rows.length ? rows : DEFAULT_TEAMS.map((d) => ({ code: d[0], name: d[1], kind: d[2], sag: d[3], atvsld: d[4], to_list: d[5], sort: d[6] }));
  return list.map((t) => ({ code: String(t.code), name: String(t.name || t.code), kind: t.kind || 'doi', sag: truthy_(t.sag), atvsld: truthy_(t.atvsld),
    to_list: String(t.to_list || '').split(/[,;]/).map((x) => x.trim()).filter(Boolean), sort: Number(t.sort) || 99 }))
    .sort((a, b) => a.sort - b.sort);
}
function teamInfo_(code) { return teamsCfg_().find((t) => t.code === code) || null; }

function zoneDays_() {
  const s = String(setting_('sag_zone_days') || '').trim();
  if (!s) return ZONE_DAYS_DEFAULT;
  const out = {};
  s.split(';').forEach((p) => { const m = p.split(':'); if (m.length === 2) out[m[0].trim()] = m[1].split(',').map(Number).filter((n) => n >= 1 && n <= 7); });
  return Object.keys(out).length ? out : ZONE_DAYS_DEFAULT;
}
/** Tổ trực SAG trong ngày (theo thứ) */
function dutyZone_(ymd) {
  const d = isoDow_(ymd), z = zoneDays_();
  return Object.keys(z).find((k) => z[k].indexOf(d) >= 0) || '';
}
function zoneLabel_(to) { return to ? 'Zone ' + to : ''; }

/** Mã công có nghĩa là có mặt làm việc (HC, HL, ca 1/2/3, ca 12h …). OFF, phép, học, dạy, công tác … = không đi làm. */
function isWorking_(code) {
  return String(code || '').toUpperCase().split('+')
    .some((t) => /^(HC|HL|DL|LT|C\d_\d+|CS_\d+|CC_\d+)(_?TC)?$/.test(t.trim()));
}

function rosterCfg_(team, month) {
  return cfg_('ROSTERS').rows.find((r) => r.team === team && String(r.month).slice(0, 7) === month && r.spreadsheet_id) || null;
}
/** Đọc bảng chấm công của đội trong tháng → [{id, name, to, codes[1..31]}]. Đệm 10 phút. */
function roster_(team, month, force) {
  const key = 'ros:' + teamSlug_(team) + ':' + month;
  const cache = CacheService.getScriptCache();
  if (!force) { const c = cache.get(key); if (c) return JSON.parse(c); }
  const cfg = rosterCfg_(team, month);
  if (!cfg) return { ok: false, team: team, month: month, error: 'Chưa khai báo lịch làm việc tháng ' + month.slice(5) + '/' + month.slice(0, 4), people: [] };
  let out;
  try {
    const sh = SpreadsheetApp.openById(String(cfg.spreadsheet_id).trim()).getSheetByName(String(cfg.sheet_name || 'Bảng chấm công'));
    if (!sh) throw new Error('Không có tab "' + (cfg.sheet_name || 'Bảng chấm công') + '"');
    out = parseRoster_(sh.getDataRange().getDisplayValues());
    out.ok = true;
  } catch (e) {
    out = { ok: false, error: 'Không đọc được lịch làm việc: ' + String(e.message || e), people: [] };
  }
  out.team = team; out.month = month; out.read_at = now_();
  if (out.ok) { try { cache.put(key, JSON.stringify(out), 600); } catch (e) { /* quá lớn: bỏ đệm */ } }
  return out;
}
function parseRoster_(vals) {
  const hr = vals.findIndex((r) => r.some((c) => /M[ãa] VAECO/i.test(String(c))));
  if (hr < 0) throw new Error('Không thấy dòng tiêu đề "Mã VAECO"');
  const H = vals[hr].map((c) => String(c).trim());
  const idCol = H.findIndex((c) => /M[ãa] VAECO/i.test(c));
  const nameCol = H.findIndex((c) => /H[ọo] v[àa] T[êe]n/i.test(c));
  let toCol = -1;
  for (let r = hr + 1; r <= hr + 3 && r < vals.length && toCol < 0; r++) toCol = vals[r].findIndex((c) => /^T[ổo]$/i.test(String(c).trim()));
  if (toCol < 0) toCol = nameCol + 1;
  const phoneCol = H.findIndex((c) => /đi[eệ]n tho[aạ]i/i.test(c));
  const dayCol = {};
  H.forEach((c, i) => { if (i > nameCol && /^\d{1,2}$/.test(c)) { const d = Number(c); if (d >= 1 && d <= 31 && dayCol[d] === undefined) dayCol[d] = i; } });
  const people = [];
  const seen = {};
  for (let r = hr + 1; r < vals.length; r++) {
    const id = normId_(vals[r][idCol]);
    if (!/^VAE\d+$/.test(id) || seen[id]) continue;
    seen[id] = 1;
    const codes = [''];
    for (let d = 1; d <= 31; d++) codes.push(dayCol[d] !== undefined ? String(vals[r][dayCol[d]] || '').trim() : '');
    people.push({ id: id, name: String(vals[r][nameCol] || '').replace(/\s+/g, ' ').trim(), to: String(vals[r][toCol] || '').trim(),
      phone: phoneCol >= 0 ? String(vals[r][phoneCol] || '').trim() : '', codes: codes });
  }
  return { people: people, days: Object.keys(dayCol).length };
}
/** Những người đi làm trong ngày (theo lịch). null = chưa có lịch. */
function workingOn_(team, ymd, rosters) {
  const m = String(ymd).slice(0, 7);
  const ro = rosters[m] || (rosters[m] = roster_(team, m, false));
  if (!ro.ok) return null;
  const d = Number(String(ymd).slice(8, 10));
  return ro.people.map((p) => ({ id: p.id, name: p.name, to: p.to, code: p.codes[d] || '' })).filter((p) => isWorking_(p.code));
}
function codeOn_(team, ymd, id, rosters) {
  const m = String(ymd).slice(0, 7);
  const ro = rosters[m] || (rosters[m] = roster_(team, m, false));
  if (!ro.ok) return '';
  const p = ro.people.find((x) => x.id === normId_(id));
  return p ? (p.codes[Number(String(ymd).slice(8, 10))] || '') : '';
}

/* ============================ PHẠM VI THEO VAI TRÒ ============================ */

function canManageTeam_(me, team) { return me.role === 'P1' || (me.role === 'P2' && me.team === team); }
/** Đội được xem: P1 → đội chọn (hoặc ALL); P2/P3 → đội mình. */
function viewTeams_(me, team) {
  if (me.role === 'P1') return team && team !== 'ALL' ? [team] : null; // null = mọi đội
  return [me.team];
}
function inTeams_(teams, t) { return !teams || teams.indexOf(t) >= 0; }
function assertTeam_(me, team) {
  if (me.role !== 'P1' && me.team !== team) throw new Error('FORBIDDEN: Chỉ được thao tác trong ' + (me.team || 'đội của mình'));
}

/* ============================ DANH MỤC ============================ */

function lightUser_(u) {
  return { vaeco_id: u.vaeco_id, full_name: u.full_name, team: u.team || '', to: u.to || '', job_title: u.job_title || '', role: roleOf_(u.role) };
}
function itemsFor_(me) {
  return cfg_('HANG_MUC').rows.filter((r) => r.item_id && (r.active === '' || truthy_(r.active)))
    .filter((r) => me.role === 'P1' || !r.team || r.team === '*' || r.team === me.team)
    .map((r) => ({ item_id: r.item_id, branch: r.branch, team: r.team || '*', stt: Number(r.stt) || 0, group: r.group, content: r.content,
      method: r.method, duration: r.duration, section: r.section || 'daily', sessions: String(r.sessions || ''),
      photo_required: truthy_(r.photo_required), sort: Number(r.sort) || Number(r.stt) || 0 }))
    .sort((a, b) => (a.branch < b.branch ? -1 : a.branch > b.branch ? 1 : a.sort - b.sort));
}

function phieuMap_(ids) {
  const want = {};
  (ids || []).forEach((i) => { want[i] = 1; });
  const out = {};
  table_(phieuSheet_(), PHIEU).rows.forEach((r) => { if (!ids || want[r.phieu_id]) out[r.phieu_id] = pub_(r); });
  return out;
}
function asgOut_(a, ph, co) {
  const p = ph || {};
  const st = Number(p.finding) > 0 ? 'finding' : p.status === 'submitted' ? 'good' : Number(p.done) > 0 ? 'doing' : 'todo';
  return { asg_id: a.asg_id, shift_date: a.shift_date, team: a.team, branch: a.branch, vaeco_id: a.vaeco_id, full_name: a.full_name,
    to: a.to, zone: a.zone, work_code: a.work_code || '', state: st, status: p.status || '', done: Number(p.done) || 0, total: Number(p.total) || 0,
    nil: Number(p.nil) || 0, finding: Number(p.finding) || 0, open_findings: Number(p.open_findings) || 0,
    first_finding_at: p.first_finding_at || '', submitted_at: p.submitted_at || '', started_at: p.started_at || '', co: co || [] };
}

function master_(b, me) {
  const today = ymd_();
  const users = cfg_('USERS').rows.filter((u) => u.vaeco_id && truthy_(u.active))
    .filter((u) => me.role === 'P1' || u.team === me.team || roleOf_(u.role) === 'P1').map(lightUser_);
  const settings = {};
  cfg_('SETTINGS').rows.forEach((r) => { if (r.key) settings[r.key] = r.value; });
  // Việc được phân công cho chính mình: 7 ngày trước → 30 ngày tới
  const from = addDays_(today, -7), to = addDays_(today, 30);
  const all = cfg_('PHAN_CONG').rows.filter((a) => truthy_(a.active) && a.shift_date >= from && a.shift_date <= to);
  const mine = all.filter((a) => normId_(a.vaeco_id) === normId_(me.vaeco_id));
  const ph = phieuMap_(mine.map((a) => a.asg_id));
  const my = mine.map((a) => asgOut_(a, ph[a.asg_id], all.filter((x) => x.shift_date === a.shift_date && x.team === a.team && x.branch === a.branch && x.asg_id !== a.asg_id)
    .map((x) => ({ vaeco_id: x.vaeco_id, full_name: x.full_name }))));
  const z = zoneDays_();
  return {
    ok: true, version: VERSION, user: publicUser_(me), teams: teamsCfg_(), zones: Object.keys(z).map((k) => ({ to: k, label: zoneLabel_(k), days: z[k] })),
    items: itemsFor_(me), users: users, settings: settings, my: my, today: today,
  };
}

/* ============================ THÔNG TIN CHUNG (bảng theo ngày) ============================ */

function board_(b, me) {
  const date = isYmd_(b.date) ? b.date : ymd_();
  const n = Math.min(Math.max(Number(b.days) || 4, 1), 7);
  const from = addDays_(date, -(n - 1));
  const teams = viewTeams_(me, b.team);
  const rows = cfg_('PHAN_CONG').rows.filter((a) => truthy_(a.active) && a.shift_date >= from && a.shift_date <= date && inTeams_(teams, a.team));
  const ph = phieuMap_(rows.map((a) => a.asg_id));
  const quick = findingsBetween_(from, date, teams).filter((f) => !f.phieu_id);
  const days = [];
  for (let i = 0; i < n; i++) {
    const d = addDays_(from, i);
    const list = rows.filter((a) => a.shift_date === d).map((a) => asgOut_(a, ph[a.asg_id]))
      .sort((x, y) => (x.team < y.team ? -1 : x.team > y.team ? 1 : x.branch < y.branch ? 1 : x.branch > y.branch ? -1 : x.full_name.localeCompare(y.full_name)));
    days.push({ date: d, dow: isoDow_(d), zone: dutyZone_(d), cards: list,
      quick: quick.filter((f) => f.shift_date === d).sort((x, y) => String(x.reported_at).localeCompare(String(y.reported_at))) });
  }
  return { ok: true, date: date, team: teams ? teams[0] : 'ALL', days: days };
}

/* ============================ PHÂN CÔNG (tuần T2 → CN) ============================ */

function asgId_(date, team, branch, vid) { return 'PC_' + String(date).replace(/-/g, '') + '_' + teamSlug_(team) + '_' + branch + '_' + normId_(vid); }
function phieuDate_(pid) { const m = String(pid).match(/^PC_(\d{4})(\d{2})(\d{2})_/); return m ? m[1] + '-' + m[2] + '-' + m[3] : ''; }

function week_(b, me) {
  const team = me.role === 'P1' ? (b.team || me.team) : me.team;
  const t = teamInfo_(team);
  if (!t) throw new Error('Không có đội ' + team);
  const date = isYmd_(b.date) ? b.date : ymd_();
  const monday = addDays_(date, 1 - isoDow_(date));
  const sunday = addDays_(monday, 6);
  if (b.refresh) [monday.slice(0, 7), sunday.slice(0, 7)].forEach((m) => roster_(team, m, true));
  const rows = cfg_('PHAN_CONG').rows.filter((a) => truthy_(a.active) && a.team === team && a.shift_date >= monday && a.shift_date <= sunday);
  const ph = phieuMap_(rows.map((a) => a.asg_id));
  const rosters = {};
  const users = cfg_('USERS').rows.filter((u) => u.team === team && truthy_(u.active));
  const days = [];
  for (let i = 0; i < 7; i++) days.push(dayView_(team, t, addDays_(monday, i), rows, ph, rosters, users));
  const rs = {};
  Object.keys(rosters).forEach((m) => { rs[m] = { ok: rosters[m].ok, error: rosters[m].error || '', read_at: rosters[m].read_at || '', people: (rosters[m].people || []).length }; });
  return { ok: true, team: team, team_info: t, monday: monday, date: date, days: days, rosters: rs };
}
function dayView_(team, t, d, rows, ph, rosters, users) {
  const work = workingOn_(team, d, rosters);
  const pick = (br) => rows.filter((a) => a.shift_date === d && a.branch === br).map((a) => asgOut_(a, ph[a.asg_id]));
  const known = {};
  users.forEach((u) => { known[normId_(u.vaeco_id)] = u; });
  const working = work === null ? null : work.map((p) => ({ id: p.id, name: (known[p.id] && known[p.id].full_name) || p.name, to: p.to || (known[p.id] && known[p.id].to) || '', code: p.code, user: !!known[p.id] }))
    .sort((a, b) => (a.to < b.to ? -1 : a.to > b.to ? 1 : a.name.localeCompare(b.name)));
  return { date: d, dow: isoDow_(d), zone: t.sag ? dutyZone_(d) : '', SAG: t.sag ? pick('SAG') : null, ATVSLD: t.atvsld ? pick('ATVSLD') : null, working: working };
}

function saveDay_(b, me) {
  const team = me.role === 'P1' ? b.team : me.team;
  assertTeam_(me, team);
  const t = teamInfo_(team);
  if (!t) throw new Error('Không có đội ' + team);
  const date = b.date;
  if (!isYmd_(date)) throw new Error('Ngày không hợp lệ');
  if (date < addDays_(ymd_(), -31)) throw new Error('Không sửa phân công quá 31 ngày trước');
  const want = { SAG: t.sag ? uniqIds_(b.SAG) : [], ATVSLD: t.atvsld ? uniqIds_(b.ATVSLD) : [] };
  if (!t.sag && (b.SAG || []).length) throw new Error(t.name + ' không có nhánh SAG');
  if (!t.atvsld && (b.ATVSLD || []).length) throw new Error(t.name + ' không có nhánh ATVSLĐ');
  const users = {};
  cfg_('USERS').rows.forEach((u) => { if (u.vaeco_id) users[normId_(u.vaeco_id)] = u; });
  [].concat(want.SAG, want.ATVSLD).forEach((id) => {
    const u = users[id];
    if (!u) throw new Error(id + ' chưa có tài khoản – vào Quản trị → Người dùng → Cập nhật từ lịch làm việc');
    if (!truthy_(u.active)) throw new Error(id + ' – tài khoản đang ngưng');
    if (u.team !== team) throw new Error(id + ' ' + u.full_name + ' không thuộc ' + team);
  });
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  const changes = [];
  try {
    const tb = cfg_('PHAN_CONG');
    const ph = phieuMap_(null);
    const rosters = {};
    ['SAG', 'ATVSLD'].forEach((br) => {
      const cur = tb.rows.filter((a) => a.shift_date === date && a.team === team && a.branch === br);
      // bỏ phân công
      cur.filter((a) => truthy_(a.active) && want[br].indexOf(normId_(a.vaeco_id)) < 0).forEach((a) => {
        const p = ph[a.asg_id];
        if (p && (p.status === 'submitted' || Number(p.done) > 0 || Number(p.finding) > 0)) {
          throw new Error(a.full_name + ' đã bắt đầu chấm ' + BRANCH_LABEL[br] + ' ngày ' + fmtVn_(date) + ' – không bỏ phân công được');
        }
        a.active = false; a.updated_by = me.vaeco_id; a.updated_at = now_(); a._dirty = true;
        changes.push({ a: pub_(a), removed: true });
      });
      // thêm phân công
      want[br].forEach((id) => {
        let a = cur.find((x) => normId_(x.vaeco_id) === id);
        if (a && truthy_(a.active)) return;
        const u = users[id];
        if (!a) { a = { asg_id: asgId_(date, team, br, id), created_by: me.vaeco_id, created_at: now_() }; tb.rows.push(a); }
        Object.assign(a, { shift_date: date, team: team, branch: br, vaeco_id: id, full_name: u.full_name, to: u.to || '',
          zone: br === 'SAG' ? dutyZone_(date) : '', work_code: codeOn_(team, date, id, rosters), active: true,
          updated_by: me.vaeco_id, updated_at: now_(), _dirty: true });
        changes.push({ a: pub_(a), removed: false });
      });
    });
    save_(tb);
    if (changes.length) audit_(me, 'saveDay', team + ' ' + date, changes.map((c) => (c.removed ? '-' : '+') + c.a.branch + ':' + c.a.vaeco_id).join(' '));
  } finally { lock.releaseLock(); }
  const push = changes.length ? notifyAssignments_(changes) : { sent: 0 };
  const rows = cfg_('PHAN_CONG').rows.filter((a) => truthy_(a.active) && a.team === team && a.shift_date === date);
  const users2 = cfg_('USERS').rows.filter((u) => u.team === team && truthy_(u.active));
  return { ok: true, day: dayView_(team, t, date, rows, phieuMap_(rows.map((a) => a.asg_id)), {}, users2), changed: changes.length, push: push };
}
function uniqIds_(a) { const o = []; (a || []).forEach((x) => { const id = normId_(x); if (id && o.indexOf(id) < 0) o.push(id); }); return o; }

/* ============================ PHIẾU: XEM CHI TIẾT ============================ */

function asgById_(id) { return cfg_('PHAN_CONG').rows.find((a) => a.asg_id === id) || null; }
function rowsByPhieu_(year, tab, cols, pid) {
  const sh = dataTab_(year, tab, false);
  if (!sh || sh.getLastRow() < 2) return [];
  const head = ensureHeaders_(sh, cols);
  const pc = head.indexOf('phieu_id') + 1;
  const hits = sh.getRange(2, pc, sh.getLastRow() - 1, 1).createTextFinder(pid).matchEntireCell(true).findAll();
  return hits.map((c) => {
    const v = sh.getRange(c.getRow(), 1, 1, head.length).getValues()[0];
    const o = {};
    head.forEach((h, j) => { if (h) o[h] = cellText_(v[j], h); });
    return o;
  });
}
function phieuDetail_(b, me) {
  const pid = String(b.phieu_id || '');
  const a = asgById_(pid);
  const p = phieuMap_([pid])[pid] || null;
  const base = a || p;
  if (!base) throw new Error('Không tìm thấy phiếu');
  if (me.role !== 'P1' && base.team !== me.team) throw new Error('FORBIDDEN: Phiếu của đội khác');
  const y = yearOf_(phieuDate_(pid));
  const recs = rowsByPhieu_(y, 'KET_QUA', DATA.KET_QUA, pid);
  const fins = rowsByPhieu_(y, 'PHAT_HIEN', DATA.PHAT_HIEN, pid).filter((f) => f.fix_status !== 'VOID');
  const co = a ? cfg_('PHAN_CONG').rows.filter((x) => truthy_(x.active) && x.shift_date === a.shift_date && x.team === a.team && x.branch === a.branch && x.asg_id !== a.asg_id)
    .map((x) => ({ vaeco_id: x.vaeco_id, full_name: x.full_name })) : [];
  return { ok: true, assignment: a ? asgOut_(a, p, co) : asgOut_(p, p, []), phieu: p, records: recs, findings: fins };
}

/* ============================ GHI KẾT QUẢ (đồng bộ từ máy) ============================ */

function saveBatch_(b, me) {
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const asg = {};
    cfg_('PHAN_CONG').rows.forEach((a) => { asg[a.asg_id] = a; });
    const ps = table_(phieuSheet_(), PHIEU);
    const pmap = {};
    ps.rows.forEach((r) => { pmap[r.phieu_id] = r; });
    const before = {};
    ps.rows.forEach((r) => { before[r.phieu_id] = r.status; });
    const saved = [], rejected = [];
    const canWrite = (pid) => {
      const a = asg[pid];
      if (!a || !truthy_(a.active)) return 'Phiếu không còn trong phân công';
      if (normId_(a.vaeco_id) !== normId_(me.vaeco_id)) return 'Chỉ người được phân công mới điền được phiếu này';
      if (before[pid] === 'submitted') return 'Phiếu đã nộp – nhờ P1/P2 mở lại nếu cần sửa';
      return '';
    };

    // 1) Kết quả từng mục → KET_QUA theo năm; finding → PHAT_HIEN
    const byYear = {};
    (b.records || []).forEach((rec) => {
      const err = canWrite(rec.phieu_id) || dayRule_(asg[rec.phieu_id].shift_date, rec.updated_at);
      if (err) { rejected.push({ id: rec.record_id, error: err }); return; }
      if (String(rec.record_id).indexOf(rec.phieu_id + '_') !== 0) { rejected.push({ id: rec.record_id, error: 'Mã kết quả không hợp lệ' }); return; }
      const y = yearOf_(phieuDate_(rec.phieu_id));
      (byYear[y] = byYear[y] || []).push(rec);
    });
    const touched = {};
    Object.keys(byYear).forEach((y) => {
      const sh = dataTab_(y, 'KET_QUA', true);
      const head = ensureHeaders_(sh, DATA.KET_QUA);
      const idCol = head.indexOf('record_id');
      const last = sh.getLastRow();
      const ids = last > 1 ? sh.getRange(2, idCol + 1, last - 1, 1).getValues().map((x) => String(x[0])) : [];
      const pos = {};
      ids.forEach((id, i) => { pos[id] = i + 2; });
      const fresh = [];
      const ft = table_(dataTab_(y, 'PHAT_HIEN', true), DATA.PHAT_HIEN);
      const fmap = {};
      ft.rows.forEach((f) => { fmap[f.finding_id] = f; });
      byYear[y].forEach((rec) => {
        const a = asg[rec.phieu_id];
        const st = rec.status === 'NIL' || rec.status === 'FINDING' ? rec.status : '';
        const fid = 'FD_' + rec.record_id;
        const o = { record_id: rec.record_id, phieu_id: rec.phieu_id, shift_date: a.shift_date, team: a.team, branch: a.branch, to: a.to, zone: a.zone,
          item_id: rec.item_id, item_group: rec.item_group || '', buoi: rec.buoi || '', status: st, note: String(rec.note || '').slice(0, 2000),
          finding_id: st === 'FINDING' ? fid : '', vaeco_id: a.vaeco_id, full_name: a.full_name, created_at: rec.created_at || now_(),
          updated_at: rec.updated_at || now_(), synced_at: now_(), year: Number(y), quarter: 'Q' + Math.ceil(Number(a.shift_date.slice(5, 7)) / 3) };
        const vals = head.map((h) => (h ? sanitize_(o[h] === undefined ? '' : o[h]) : ''));
        if (pos[rec.record_id]) sh.getRange(pos[rec.record_id], 1, 1, head.length).setValues([vals]);
        else { fresh.push(vals); pos[rec.record_id] = -1; }
        // finding
        let f = fmap[fid];
        if (st === 'FINDING') {
          if (!f) { f = { finding_id: fid, reported_by: me.vaeco_id, reported_name: me.full_name, reported_at: rec.found_at || now_(), fix_status: 'OPEN' }; ft.rows.push(f); fmap[fid] = f; }
          if (f.fix_status === 'VOID') f.fix_status = 'OPEN';
          Object.assign(f, { record_id: rec.record_id, phieu_id: rec.phieu_id, shift_date: a.shift_date, team: a.team, branch: a.branch, to: a.to, zone: a.zone,
            buoi: rec.buoi || '', item_id: rec.item_id, item_group: rec.item_group || '', item_content: String(rec.item_content || '').slice(0, 500), note: o.note });
          [1, 2].forEach((n) => {
            const p = (rec.photos || []).find((x) => Number(x.slot) === n);
            if (p && p.file_id) { f['photo' + n + '_id'] = p.file_id; f['photo' + n + '_url'] = driveUrl_(p.file_id); f['photo' + n + '_info'] = JSON.stringify(p.info || {}); }
            else if (rec.photos) { f['photo' + n + '_id'] = ''; f['photo' + n + '_url'] = ''; f['photo' + n + '_info'] = ''; }
          });
          f.updated_by = me.vaeco_id; f.updated_at = now_(); f._dirty = true;
        } else if (f && f.fix_status !== 'VOID' && f.fix_status !== 'CLOSED') {
          f.fix_status = 'VOID'; f.updated_by = me.vaeco_id; f.updated_at = now_(); f._dirty = true;
        }
        touched[rec.phieu_id] = 1;
        saved.push(rec.record_id);
      });
      if (fresh.length) sh.getRange(Math.max(sh.getLastRow(), 1) + 1, 1, fresh.length, head.length).setValues(fresh);
      save_(ft);
    });

    // 2) Phiếu (tổng hợp + trạng thái nộp)
    (b.phieus || []).forEach((h) => {
      let err = canWrite(h.phieu_id);
      if (!err && ymd_() < asg[h.phieu_id].shift_date) err = dayRule_(asg[h.phieu_id].shift_date, '');
      if (!err && h.status === 'submitted') err = dayRule_(asg[h.phieu_id].shift_date, h.submitted_at);
      if (err) { rejected.push({ id: h.phieu_id, error: err }); return; }
      const a = asg[h.phieu_id];
      let r = pmap[h.phieu_id];
      if (!r) { r = { phieu_id: h.phieu_id, status: 'draft', started_at: h.started_at || now_() }; ps.rows.push(r); pmap[h.phieu_id] = r; }
      Object.assign(r, { year: yearOf_(a.shift_date), shift_date: a.shift_date, team: a.team, branch: a.branch, vaeco_id: a.vaeco_id,
        full_name: a.full_name, to: a.to, zone: a.zone });
      if (h.total !== undefined) r.total = Number(h.total) || 0;
      if (h.done !== undefined) r.done = Number(h.done) || 0;
      if (h.status === 'submitted' && r.status !== 'submitted') { r.status = 'submitted'; r.submitted_at = h.submitted_at || now_(); }
      r.data_file_id = dataBook_(r.year, true).getId();
      r.updated_by = me.vaeco_id; r.updated_at = now_(); r._dirty = true;
      touched[h.phieu_id] = 1;
      saved.push(h.phieu_id);
    });

    // 3) Tính lại NIL / FINDING / finding còn mở của các phiếu liên quan
    Object.keys(touched).forEach((pid) => {
      let r = pmap[pid];
      const a = asg[pid];
      if (!r) {
        if (!a) return;
        r = { phieu_id: pid, status: 'draft', started_at: now_(), year: yearOf_(a.shift_date), shift_date: a.shift_date, team: a.team, branch: a.branch,
          vaeco_id: a.vaeco_id, full_name: a.full_name, to: a.to, zone: a.zone, data_file_id: dataBook_(yearOf_(a.shift_date), true).getId() };
        ps.rows.push(r); pmap[pid] = r;
      }
      recountPhieu_(r);
      r._dirty = true;
    });
    save_(ps);
    return { ok: true, saved: saved, rejected: rejected };
  } finally { lock.releaseLock(); }
}
function recountPhieu_(r) {
  const y = yearOf_(r.shift_date);
  const recs = rowsByPhieu_(y, 'KET_QUA', DATA.KET_QUA, r.phieu_id);
  r.nil = recs.filter((x) => x.status === 'NIL').length;
  r.finding = recs.filter((x) => x.status === 'FINDING').length;
  const fins = rowsByPhieu_(y, 'PHAT_HIEN', DATA.PHAT_HIEN, r.phieu_id).filter((f) => f.fix_status !== 'VOID');
  r.open_findings = fins.filter((f) => f.fix_status !== 'CLOSED').length;
  r.first_finding_at = fins.map((f) => String(f.reported_at || '')).filter(Boolean).sort()[0] || '';
}
function driveUrl_(id) { return 'https://drive.google.com/file/d/' + id + '/view'; }

function reopenPhieu_(b, me) {
  const t = table_(phieuSheet_(), PHIEU);
  const r = t.rows.find((x) => x.phieu_id === b.phieu_id);
  if (!r) throw new Error('Không tìm thấy phiếu');
  assertTeam_(me, r.team);
  if (r.shift_date !== ymd_()) throw new Error('Chỉ mở lại phiếu trong đúng ngày ' + fmtVn_(r.shift_date) + ' – check list chỉ điền được trong ngày được phân công');
  r.status = 'draft'; r.submitted_at = ''; r.updated_by = me.vaeco_id; r.updated_at = now_(); r._dirty = true;
  save_(t);
  audit_(me, 'reopenPhieu', b.phieu_id, '');
  return { ok: true, phieu: pub_(r) };
}

/* ============================ FINDING BÁO NHANH (ai cũng báo được) ============================ */

/** FA_<yyyymmdd>_<đội>_<VAE người báo>_<mã ngẫu nhiên> */
const QUICK_RE = /^FA_(\d{4})(\d{2})(\d{2})_([A-Z0-9]+)_(VAE\d+)_([A-Za-z0-9]{4,12})$/;
function saveQuick_(b, me) {
  const items = {};
  cfg_('HANG_MUC').rows.forEach((r) => { if (r.item_id) items[r.item_id] = r; });
  const saved = [], rejected = [], byYear = {};
  (b.findings || []).forEach((q) => {
    const id = String(q.finding_id || '');
    const m = id.match(QUICK_RE);
    let err = '';
    const d = m ? m[1] + '-' + m[2] + '-' + m[3] : '';
    const team = me.role === 'P1' ? String(q.team || me.team || '') : me.team;
    const it = items[q.item_id];
    if (!m) err = 'Mã finding không hợp lệ';
    else if (m[5] !== normId_(me.vaeco_id)) err = 'Chỉ người báo mới sửa được finding này';
    else if (d > ymd_()) err = 'Ngày không hợp lệ';
    else if (d < addDays_(ymd_(), -7)) err = 'Finding chưa gửi quá 7 ngày – báo P2 nhập lại';
    else if (!teamInfo_(team)) err = 'Không có đội ' + team;
    else if (!it) err = 'Loại finding không còn trong danh mục';
    else if (it.team && it.team !== '*' && it.team !== team) err = 'Loại finding không thuộc ' + team;
    if (err) { rejected.push({ id: id, error: err }); return; }
    (byYear[m[1]] = byYear[m[1]] || []).push({ q: q, d: d, team: team, it: it });
  });
  const fresh = [];
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    Object.keys(byYear).forEach((y) => {
      const ft = table_(dataTab_(Number(y), 'PHAT_HIEN', true), DATA.PHAT_HIEN);
      byYear[y].forEach((x) => {
        const q = x.q, it = x.it;
        let f = ft.rows.find((r) => r.finding_id === q.finding_id);
        if (!f) {
          f = { finding_id: q.finding_id, record_id: q.finding_id, phieu_id: '', reported_by: me.vaeco_id, reported_name: me.full_name,
            reported_at: q.found_at || now_(), fix_status: 'OPEN', source: 'Báo nhanh' };
          ft.rows.push(f); fresh.push(f);
        }
        Object.assign(f, { shift_date: x.d, team: x.team, branch: it.branch, to: me.to || '', zone: it.branch === 'SAG' ? dutyZone_(x.d) : '',
          buoi: it.branch === 'SAG' ? (q.buoi === 'C' ? 'C' : 'S') : '', item_id: it.item_id, item_group: it.group,
          item_content: String(it.content || '').replace(/\[\[|\]\]/g, '').slice(0, 500), note: String(q.note || '').slice(0, 2000) });
        [1, 2].forEach((n) => {
          const p = (q.photos || []).find((z) => Number(z.slot) === n);
          if (p && p.file_id) { f['photo' + n + '_id'] = p.file_id; f['photo' + n + '_url'] = driveUrl_(p.file_id); f['photo' + n + '_info'] = JSON.stringify(p.info || {}); }
          else { f['photo' + n + '_id'] = ''; f['photo' + n + '_url'] = ''; f['photo' + n + '_info'] = ''; }
        });
        f.updated_by = me.vaeco_id; f.updated_at = now_(); f._dirty = true;
        saved.push(q.finding_id);
      });
      save_(ft);
    });
    if (saved.length) audit_(me, 'saveQuick', saved.join(' '), '');
  } finally { lock.releaseLock(); }
  if (fresh.length) {
    try {
      const mgr = cfg_('USERS').rows.filter((u) => truthy_(u.active) && roleOf_(u.role) === 'P2' && normId_(u.vaeco_id) !== normId_(me.vaeco_id));
      const msgs = [];
      fresh.forEach((f) => mgr.filter((u) => u.team === f.team).forEach((u) => msgs.push({
        to: u.vaeco_id, tag: 'fa-' + f.finding_id, title: 'Finding mới – ' + BRANCH_LABEL[f.branch] + ' · ' + f.item_group,
        body: me.full_name + ' (' + me.vaeco_id + ')' + (f.zone ? ' · ' + zoneLabel_(f.zone) : '') + (f.note ? '\n' + String(f.note).slice(0, 120) : ''),
        url: './',
      })));
      pushSend_(msgs);
    } catch (e) { Logger.log('Lỗi gửi thông báo finding: ' + e); }
  }
  return { ok: true, saved: saved, rejected: rejected };
}

/* ============================ FINDING: KHẮC PHỤC ============================ */

function updateFinding_(b, me) {
  const fid = String(b.finding_id || '');
  const pid = (fid.match(/^FD_(PC_\d{8}_[A-Z0-9]+_(?:SAG|ATVSLD)_VAE\d+)_/) || [])[1] || '';
  const qa = fid.match(QUICK_RE);
  if (!pid && !qa) throw new Error('Mã finding không hợp lệ');
  const y = yearOf_(pid ? phieuDate_(pid) : qa[1] + '-' + qa[2] + '-' + qa[3]);
  const t = table_(dataTab_(y, 'PHAT_HIEN', true), DATA.PHAT_HIEN);
  const f = t.rows.find((x) => x.finding_id === fid);
  if (!f) throw new Error('Không tìm thấy finding');
  const mine = normId_(f.reported_by) === normId_(me.vaeco_id);
  if (!mine && !canManageTeam_(me, f.team)) throw new Error('FORBIDDEN: Chỉ người báo cáo hoặc P1/P2 của đội được cập nhật');
  const st = b.fix_status === 'CLOSED' ? 'CLOSED' : 'OPEN';
  if (st === 'CLOSED' && f.fix_status !== 'CLOSED') { f.closed_at = now_(); f.closed_by = me.vaeco_id; }
  if (st === 'OPEN') { f.closed_at = ''; f.closed_by = ''; }
  f.fix_status = st;
  if (b.fix_note !== undefined) f.fix_note = String(b.fix_note || '').slice(0, 1000);
  f.updated_by = me.vaeco_id; f.updated_at = now_(); f._dirty = true;
  save_(t);
  if (pid) {
    const ps = table_(phieuSheet_(), PHIEU);
    const r = ps.rows.find((x) => x.phieu_id === pid);
    if (r) { recountPhieu_(r); r._dirty = true; save_(ps); }
  }
  audit_(me, 'updateFinding', fid, st);
  return { ok: true, finding: pub_(f) };
}

/* ============================ TRA CỨU · THỐNG KÊ ============================ */

function phieuRows_(b, me) {
  const from = isYmd_(b.date_from) ? b.date_from : addDays_(ymd_(), -6);
  const to = isYmd_(b.date_to) ? b.date_to : ymd_();
  const teams = viewTeams_(me, b.team);
  // Phiếu = mọi phân công trong khoảng (kể cả chưa mở) + chỉ số từ sổ phiếu
  const asg = cfg_('PHAN_CONG').rows.filter((a) => truthy_(a.active) && a.shift_date >= from && a.shift_date <= to && inTeams_(teams, a.team));
  const ph = phieuMap_(null);
  const seen = {};
  let rows = asg.map((a) => { seen[a.asg_id] = 1; return asgOut_(a, ph[a.asg_id]); });
  // phiếu của năm cũ đã lưu trữ (không còn trong PHAN_CONG)
  Object.keys(ph).forEach((id) => {
    const p = ph[id];
    if (seen[id] || p.shift_date < from || p.shift_date > to || !inTeams_(teams, p.team)) return;
    rows.push(asgOut_(p, p));
  });
  if (b.to) rows = rows.filter((r) => r.to === b.to || r.zone === b.to);
  if (b.branch) rows = rows.filter((r) => r.branch === b.branch);
  if (b.vaeco_id) { const q = normId_(b.vaeco_id); rows = rows.filter((r) => normId_(r.vaeco_id).indexOf(q) >= 0 || String(r.full_name).toUpperCase().indexOf(String(b.vaeco_id).toUpperCase()) >= 0); }
  if (b.state) rows = rows.filter((r) => (b.state === 'submitted' ? r.status === 'submitted' : b.state === 'open' ? r.status !== 'submitted' : b.state === 'finding' ? r.finding > 0 : true));
  rows.sort((x, y) => (x.shift_date < y.shift_date ? 1 : x.shift_date > y.shift_date ? -1 : x.team.localeCompare(y.team) || x.branch.localeCompare(y.branch) || x.full_name.localeCompare(y.full_name)));
  return { from: from, to: to, teams: teams, rows: rows };
}
function lookup_(b, me) {
  const r = phieuRows_(b, me);
  return { ok: true, from: r.from, to: r.to, total: r.rows.length, rows: r.rows.slice(0, 800) };
}
function findingsBetween_(from, to, teams) {
  let out = [];
  for (let y = yearOf_(from); y <= yearOf_(to); y++) {
    const sh = dataTab_(y, 'PHAT_HIEN', false);
    if (!sh) continue;
    out = out.concat(table_(sh, DATA.PHAT_HIEN).rows.filter((f) => f.shift_date >= from && f.shift_date <= to && f.fix_status !== 'VOID' && inTeams_(teams, f.team)).map(pub_));
  }
  return out;
}
function stats_(b, me) {
  const r = phieuRows_(b, me);
  const P = r.rows;
  let F = findingsBetween_(r.from, r.to, r.teams);
  if (b.to) F = F.filter((f) => f.to === b.to || f.zone === b.to);
  if (b.branch) F = F.filter((f) => f.branch === b.branch);
  const sum = (a, k) => a.reduce((s, x) => s + (Number(x[k]) || 0), 0);
  const nil = sum(P, 'nil'), fin = sum(P, 'finding');
  const closed = F.filter((f) => f.fix_status === 'CLOSED').length;
  const kpi = {
    phieu: P.length, submitted: P.filter((p) => p.status === 'submitted').length, todo: P.filter((p) => p.state === 'todo').length,
    nil: nil, finding: fin, compliance: nil + fin ? nil / (nil + fin) : null,
    findings: F.length, open: F.length - closed, closed: closed, closure: F.length ? closed / F.length : null,
  };
  const group = (arr, keyFn) => { const m = {}; arr.forEach((x) => { const k = keyFn(x); (m[k] = m[k] || []).push(x); }); return m; };
  const byTo = group(P, (p) => (p.team || '') + '|' + (p.to || '—'));
  const tos = Object.keys(byTo).map((k) => { const a = byTo[k]; const [team, to] = k.split('|');
    return { team: team, to: to, phieu: a.length, submitted: a.filter((p) => p.status === 'submitted').length, nil: sum(a, 'nil'), finding: sum(a, 'finding') }; })
    .sort((a, b2) => a.team.localeCompare(b2.team) || a.to.localeCompare(b2.to));
  const byItem = group(F, (f) => f.branch + '|' + f.item_id + '|' + (f.item_group || ''));
  const items = Object.keys(byItem).map((k) => { const [branch, item_id, group2] = k.split('|'); const a = byItem[k];
    return { branch: branch, item_id: item_id, group: group2, findings: a.length, open: a.filter((f) => f.fix_status !== 'CLOSED').length }; })
    .sort((a, b2) => b2.findings - a.findings);
  const byDay = group(P, (p) => p.shift_date);
  const days = Object.keys(byDay).sort().map((d) => { const a = byDay[d];
    return { date: d, phieu: a.length, submitted: a.filter((p) => p.status === 'submitted').length, finding: sum(a, 'finding') }; });
  const byPerson = group(P, (p) => p.vaeco_id);
  const people = Object.keys(byPerson).map((id) => { const a = byPerson[id];
    return { vaeco_id: id, full_name: a[0].full_name, team: a[0].team, to: a[0].to, phieu: a.length, submitted: a.filter((p) => p.status === 'submitted').length, finding: sum(a, 'finding') }; })
    .sort((a, b2) => b2.phieu - a.phieu || a.full_name.localeCompare(b2.full_name));
  const open = F.filter((f) => f.fix_status !== 'CLOSED').sort((a, b2) => String(b2.reported_at).localeCompare(String(a.reported_at))).slice(0, 50);
  return { ok: true, from: r.from, to: r.to, kpi: kpi, tos: tos, items: items, days: days, people: people, open: open };
}
function exportData_(b, me) {
  const r = phieuRows_(b, me);
  const out = { ok: true, from: r.from, to: r.to };
  if (b.kind === 'phieu') out.rows = r.rows;
  else if (b.kind === 'findings') out.rows = findingsBetween_(r.from, r.to, r.teams);
  else {
    const want = {};
    r.rows.forEach((p) => { want[p.asg_id] = p; });
    let rows = [];
    for (let y = yearOf_(r.from); y <= yearOf_(r.to); y++) {
      const sh = dataTab_(y, 'KET_QUA', false);
      if (!sh) continue;
      rows = rows.concat(table_(sh, DATA.KET_QUA).rows.filter((x) => want[x.phieu_id]).map(pub_));
    }
    out.rows = rows; out.phieus = r.rows;
  }
  return out;
}

/* ============================ QUẢN TRỊ: NGƯỜI DÙNG ============================ */

function userPub_(u) {
  return { vaeco_id: u.vaeco_id, full_name: u.full_name, team: u.team, to: u.to, job_title: u.job_title, role: roleOf_(u.role),
    active: truthy_(u.active), phone: u.phone, note: u.note, last_login: u.last_login || '', locked: !!(u.locked_until && new Date(u.locked_until).getTime() > Date.now()),
    updated_at: u.updated_at || '' };
}
function listUsers_(b, me) {
  const rows = cfg_('USERS').rows.filter((u) => u.vaeco_id && (me.role === 'P1' || u.team === me.team)).map(userPub_);
  return { ok: true, users: rows, default_password: DEFAULT_PASSWORD };
}
/** Quyền đổi vai trò: P1 đổi được người khác thành P1/P2/P3 (không tự đổi mình). P2 chỉ nâng P3 → P2 trong đội mình. */
function checkRoleChange_(me, u, newRole) {
  const cur = roleOf_(u.role);
  if (newRole === cur) return;
  if (normId_(u.vaeco_id) === normId_(me.vaeco_id)) throw new Error('Không tự thay đổi quyền của chính mình');
  if (me.role === 'P1') return;
  if (me.role === 'P2' && cur === 'P3' && newRole === 'P2' && u.team === me.team) return;
  throw new Error('FORBIDDEN: P2 chỉ được nâng P3 lên P2 trong đội mình');
}
function canEditUser_(me, u) {
  if (me.role === 'P1') return true;
  return me.role === 'P2' && u.team === me.team && roleOf_(u.role) !== 'P1';
}
function saveUser_(b, me) {
  const x = b.user || {};
  const id = normId_(x.vaeco_id);
  if (!/^VAE\d{3,}$/.test(id)) throw new Error('VAECO ID dạng VAE + số, ví dụ VAE01234');
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const t = cfg_('USERS');
    let u = t.rows.find((r) => normId_(r.vaeco_id) === id);
    const isNew = !u;
    if (b.mode === 'add' && u) throw new Error(id + ' đã có tài khoản (' + u.full_name + ' · ' + (u.team || '') + ')');
    if (!isNew && !canEditUser_(me, u)) throw new Error('FORBIDDEN: Không có quyền sửa tài khoản này');
    const team = me.role === 'P1' ? (x.team || (u && u.team) || '') : me.team;
    if (!team) throw new Error('Chọn đội / phòng');
    if (!teamInfo_(team)) throw new Error('Không có đội ' + team);
    const newRole = roleOf_(x.role || (u && u.role) || 'P3');
    if (isNew) {
      if (me.role === 'P2' && newRole !== 'P3') throw new Error('FORBIDDEN: P2 chỉ tạo tài khoản P3 (nâng lên P2 sau khi tạo)');
      if (!x.full_name) throw new Error('Nhập họ tên');
      u = { vaeco_id: id, role: newRole, active: true }; t.rows.push(u);
    } else checkRoleChange_(me, u, newRole);
    const roleChanged = !isNew && roleOf_(u.role) !== newRole;
    const wasActive = truthy_(u.active);
    ['full_name', 'to', 'job_title', 'phone', 'note'].forEach((k) => { if (x[k] !== undefined) u[k] = String(x[k] || '').trim(); });
    u.team = team;
    u.role = newRole;
    if (x.active !== undefined) {
      if (!truthy_(x.active) && id === normId_(me.vaeco_id)) throw new Error('Không tự ngưng tài khoản của mình');
      u.active = truthy_(x.active);
    }
    let temp = '';
    if (isNew || !u.pw_hash) { temp = DEFAULT_PASSWORD; setPassword_(u, temp, false); }
    if (roleChanged || (wasActive && !truthy_(u.active))) u.token_ver = (Number(u.token_ver) || 0) + 1;
    u.updated_by = me.vaeco_id; u.updated_at = now_(); u._dirty = true;
    save_(t);
    dropUserCache_(id);
    audit_(me, isNew ? 'addUser' : 'editUser', id, { team: u.team, role: u.role, active: u.active });
    return { ok: true, user: userPub_(u), temp_password: temp };
  } finally { lock.releaseLock(); }
}
function targetUser_(me, id) {
  const f = findUser_(id);
  if (!f.u) throw new Error('Không tìm thấy ' + id);
  if (normId_(f.u.vaeco_id) === normId_(me.vaeco_id)) throw new Error('Dùng mục Tài khoản để đổi mật khẩu của chính mình');
  if (!canEditUser_(me, f.u)) throw new Error('FORBIDDEN: Không có quyền với tài khoản này');
  return f;
}
function resetPassword_(b, me) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const f = targetUser_(me, b.vaeco_id);
    setPassword_(f.u, DEFAULT_PASSWORD, false);
    f.u.updated_by = me.vaeco_id; f.u.updated_at = now_();
    save_(f.t);
    dropUserCache_(f.u.vaeco_id);
    audit_(me, 'resetPassword', f.u.vaeco_id, 'Đặt lại mật khẩu mặc định');
    return { ok: true, temp_password: DEFAULT_PASSWORD };
  } finally { lock.releaseLock(); }
}
function unlockUser_(b, me) {
  const f = targetUser_(me, b.vaeco_id);
  f.u.failed = 0; f.u.locked_until = ''; f.u._dirty = true;
  save_(f.t);
  audit_(me, 'unlockUser', f.u.vaeco_id, '');
  return { ok: true };
}
/** Thêm / cập nhật người dùng của đội từ bảng chấm công (không xóa ai). */
function syncRosterUsers_(b, me) {
  const team = me.role === 'P1' ? (b.team || me.team) : me.team;
  assertTeam_(me, team);
  const month = /^\d{4}-\d{2}$/.test(String(b.month || '')) ? b.month : ymd_().slice(0, 7);
  const ro = roster_(team, month, true);
  if (!ro.ok) throw new Error(ro.error);
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const t = cfg_('USERS');
    const map = {};
    t.rows.forEach((u) => { if (u.vaeco_id) map[normId_(u.vaeco_id)] = u; });
    let added = 0, moved = 0, updated = 0;
    const other = [];
    ro.people.forEach((p) => {
      let u = map[p.id];
      if (!u) {
        u = { vaeco_id: p.id, full_name: p.name, team: team, to: p.to, phone: p.phone, role: 'P3', active: true, updated_by: me.vaeco_id, updated_at: now_() };
        setPassword_(u, DEFAULT_PASSWORD, false); t.rows.push(u); added++; return;
      }
      if (u.team !== team) {
        if (roleOf_(u.role) === 'P1') return;
        if (u.team && me.role !== 'P1') { other.push(p.id + ' ' + p.name + ' (' + u.team + ')'); return; }
        u.team = team; u.role = 'P3'; u.token_ver = (Number(u.token_ver) || 0) + 1; moved++;
      }
      if (p.to && u.to !== p.to) { u.to = p.to; updated++; }
      if (!u.full_name) u.full_name = p.name;
      if (!truthy_(u.active)) { u.active = true; }
      u.updated_by = me.vaeco_id; u.updated_at = now_(); u._dirty = true;
    });
    save_(t);
    t.rows.forEach((u) => dropUserCache_(u.vaeco_id));
    const ids = {};
    ro.people.forEach((p) => { ids[p.id] = 1; });
    const notIn = t.rows.filter((u) => u.team === team && truthy_(u.active) && roleOf_(u.role) !== 'P1' && !ids[normId_(u.vaeco_id)]).map((u) => u.vaeco_id + ' ' + u.full_name);
    audit_(me, 'syncRosterUsers', team + ' ' + month, { added: added, moved: moved, updated: updated });
    return { ok: true, people: ro.people.length, added: added, moved: moved, updated: updated, other_team: other, not_in_roster: notIn };
  } finally { lock.releaseLock(); }
}

/* ---------- Nguồn lịch làm việc ---------- */
function listRosters_(b, me) {
  const rows = cfg_('ROSTERS').rows.filter((r) => r.team && (me.role === 'P1' || r.team === me.team))
    .map((r) => ({ team: r.team, month: String(r.month).slice(0, 7), spreadsheet_id: r.spreadsheet_id, sheet_name: r.sheet_name || 'Bảng chấm công',
      updated_at: r.updated_at || '', url: 'https://docs.google.com/spreadsheets/d/' + r.spreadsheet_id + '/edit' }))
    .sort((a, b2) => a.team.localeCompare(b2.team) || b2.month.localeCompare(a.month));
  return { ok: true, rosters: rows };
}
function saveRoster_(b, me) {
  const team = me.role === 'P1' ? b.team : me.team;
  assertTeam_(me, team);
  const month = String(b.month || '').slice(0, 7);
  if (!/^\d{4}-\d{2}$/.test(month)) throw new Error('Chọn tháng');
  const sid = (String(b.link || b.spreadsheet_id || '').match(/[-\w]{25,}/) || [])[0];
  if (!sid) throw new Error('Dán link Google Sheet bảng chấm công');
  const name = String(b.sheet_name || 'Bảng chấm công').trim();
  const t = cfg_('ROSTERS');
  let r = t.rows.find((x) => x.team === team && String(x.month).slice(0, 7) === month);
  if (!r) { r = { team: team }; t.rows.push(r); }
  Object.assign(r, { month: month, spreadsheet_id: sid, sheet_name: name, updated_by: me.vaeco_id, updated_at: now_(), _dirty: true });
  save_(t);
  r.month = month;
  const ro = roster_(team, month, true);
  audit_(me, 'saveRoster', team + ' ' + month, sid);
  return { ok: true, test: { ok: ro.ok, error: ro.error || '', people: (ro.people || []).length, days: ro.days || 0 } };
}

/* ============================ QUẢN TRỊ: HẠNG MỤC CHECKLIST ============================ */

function saveItem_(b, me) {
  const x = b.item || {};
  const t = cfg_('HANG_MUC');
  let r = x.item_id ? t.rows.find((i) => i.item_id === x.item_id) : null;
  const team = me.role === 'P1' ? (x.team || (r && r.team) || '*') : me.team;
  if (r && me.role !== 'P1' && r.team !== me.team) throw new Error('FORBIDDEN: Hạng mục dùng chung chỉ P1 sửa được; P2 thêm hạng mục riêng cho đội mình');
  const branch = x.branch === 'ATVSLD' ? 'ATVSLD' : 'SAG';
  if (!String(x.group || '').trim() || !String(x.content || '').trim()) throw new Error('Nhập nhóm hạng mục và nội dung kiểm tra');
  if (!r) {
    r = { item_id: (branch === 'SAG' ? 'SAG' : 'AT') + Utilities.getUuid().replace(/-/g, '').slice(0, 6).toUpperCase() };
    t.rows.push(r);
  }
  Object.assign(r, { branch: branch, team: team, stt: Number(x.stt) || 0, group: String(x.group).trim(), content: String(x.content).trim(),
    method: String(x.method || '').trim(), duration: String(x.duration || '').trim(), section: x.section === 'extra' ? 'extra' : 'daily',
    sessions: branch === 'SAG' ? 'S,C' : '', photo_required: truthy_(x.photo_required), sort: Number(x.sort) || Number(x.stt) || 0,
    active: x.active === undefined ? true : truthy_(x.active), updated_by: me.vaeco_id, updated_at: now_(), _dirty: true });
  save_(t);
  audit_(me, 'saveItem', r.item_id, { branch: branch, team: team, active: r.active });
  return { ok: true, item: pub_(r), items: itemsFor_(me) };
}

function auditLog_(b) {
  const sh = cfgSheet_('AUDIT_LOG');
  const n = sh.getLastRow() - 1;
  if (n < 1) return { ok: true, rows: [] };
  const k = Math.min(n, 300);
  const v = sh.getRange(n - k + 2, 1, k, CFG.AUDIT_LOG.length).getValues().reverse();
  return { ok: true, rows: v.map((r) => ({ time: cellText_(r[0], 'time'), actor: r[1], role: r[2], action: r[3], target: r[4], detail: r[5] })) };
}


/* ============================ ẢNH FINDING (Google Drive) ============================ */

function uploadPhoto_(b, me) {
  const fid = String(b.finding_id || '');
  const fd = fid.match(/^FD_PC_(\d{4})(\d{2})(\d{2})_([A-Z0-9]+)_(SAG|ATVSLD)_(VAE\d+)_[A-Za-z0-9_]+$/);
  const fq = fd ? null : fid.match(QUICK_RE);
  if (!fd && !fq) throw new Error('Mã finding không hợp lệ');
  // m: [_, năm, tháng, ngày, đội, thư mục nhánh, người]
  const m = fd || [fq[0], fq[1], fq[2], fq[3], fq[4], 'Bao_nhanh', fq[5]];
  if (m[6] !== normId_(me.vaeco_id)) throw new Error(fd ? 'Chỉ người được phân công mới tải ảnh cho phiếu này' : 'Chỉ người báo finding mới tải ảnh');
  if (m[1] + '-' + m[2] + '-' + m[3] > ymd_()) throw new Error('Chưa đến ngày ' + m[3] + '/' + m[2] + ' – chỉ điền check list trong đúng ngày được phân công');
  const bytes = Utilities.base64Decode(String(b.data || ''));
  if (!bytes.length) throw new Error('Ảnh rỗng');
  if (bytes.length > PHOTO_MAX_BYTES) throw new Error('Ảnh quá lớn (' + Math.round(bytes.length / 1024) + ' KB)');
  const mime = /^image\/(jpeg|webp|png)$/.test(b.mime) ? b.mime : 'image/jpeg';
  const ext = mime.split('/')[1].replace('jpeg', 'jpg');
  const folder = child_(child_(child_(child_(child_(rootFolder_(), 'Anh_Phat_Hien'), 'Nam_' + m[1]), 'Thang_' + m[2]),
    String(b.team || m[4]).replace(/[\\/:*?"<>|]/g, '')), m[5]);
  const name = fid + '_' + (Number(b.slot) || 1) + '.' + ext;
  const it = folder.getFilesByName(name);
  let file;
  if (it.hasNext()) {
    file = it.next();
    if (b.replace) { file.setTrashed(true); file = null; }
  }
  if (!file) {
    file = folder.createFile(Utilities.newBlob(bytes, mime, name));
    file.setDescription(JSON.stringify(Object.assign({ by: me.vaeco_id, at: now_() }, b.info || {})).slice(0, 900));
  }
  return { ok: true, file_id: file.getId(), url: driveUrl_(file.getId()), kb: Math.round(bytes.length / 1024) };
}

function getPhoto_(b) {
  const f = DriveApp.getFileById(String(b.file_id || ''));
  // chỉ trả ảnh nằm trong thư mục của hệ thống
  let p = f.getParents(), ok = false, depth = 0;
  const root = rootFolder_().getId();
  while (p.hasNext() && depth < 8) { const fo = p.next(); if (fo.getId() === root) { ok = true; break; } p = fo.getParents(); depth++; }
  if (!ok) throw new Error('Không có quyền xem ảnh này');
  const blob = f.getBlob();
  let info = {};
  try { info = JSON.parse(f.getDescription() || '{}'); } catch (e) { /* bỏ qua */ }
  return { ok: true, mime: blob.getContentType(), data: Utilities.base64Encode(blob.getBytes()), info: info, name: f.getName() };
}


/* ============================ THÔNG BÁO ĐẨY (Web Push · RFC 8291 + VAPID RFC 8292) ============================ */
/* Máy chủ tự mã hóa và ký thông báo bằng JavaScript thuần (không cần dịch vụ ngoài).
 * Khóa VAPID tạo 1 lần, cất trong Script Properties (không nằm trong mã nguồn). */

const PUSH_HOSTS = /^https:\/\/([a-z0-9-]+\.)*(googleapis\.com|mozilla\.com|mozilla\.org|push\.apple\.com|notify\.windows\.com)\//i;
const PUSH_TTL = 24 * 3600;
const PUSH_MORNING_HOUR = 7;

/* ---------- byte, base64url, UTF-8 ---------- */
function u8_(a) { return Array.prototype.map.call(a, (b) => (b + 256) % 256); }
function s8_(a) { return a.map((b) => (b > 127 ? b - 256 : b)); }
function b64u_(bytes) { return Utilities.base64EncodeWebSafe(s8_(bytes)).replace(/=+$/, ''); }
function unb64u_(s) { s = String(s || '').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); while (s.length % 4) s += '='; return u8_(Utilities.base64DecodeWebSafe(s)); }
function utf8_(str) {
  const out = [];
  for (const ch of String(str)) {
    let c = ch.codePointAt(0);
    if (c < 0x80) out.push(c);
    else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 63));
    else if (c < 0x10000) out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
    else out.push(0xf0 | (c >> 18), 0x80 | ((c >> 12) & 63), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
  }
  return out;
}
function sha256_(bytes) { return u8_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, s8_(bytes))); }
function hmac_(key, data) { return u8_(Utilities.computeHmacSha256Signature(s8_(data), s8_(key))); }
function bytesToBig_(b) { let h = '0x'; b.forEach((x) => { h += (x < 16 ? '0' : '') + x.toString(16); }); return BigInt(b.length ? h : '0x0'); }
function bigToBytes_(n, len) { let h = n.toString(16); while (h.length < len * 2) h = '0' + h; const o = []; for (let i = 0; i < len; i++) o.push(parseInt(h.substr(i * 2, 2), 16)); return o; }

/* ---------- Đường cong P-256 (BigInt, tọa độ Jacobian) ---------- */
let EC_ = null;
function ec_() {
  if (EC_) return EC_;
  if (typeof BigInt !== 'function') throw new Error('Máy chủ không hỗ trợ BigInt – không gửi được thông báo');
  const B = (h) => BigInt('0x' + h);
  EC_ = {
    p: B('ffffffff00000001000000000000000000000000ffffffffffffffffffffffff'),
    n: B('ffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551'),
    b: B('5ac635d8aa3a93e7b3ebbd55769886bc651d06b0cc53b0f63bce3c3e27d2604b'),
    gx: B('6b17d1f2e12c4247f8bce6e563a440f277037d812deb33a0f4a13945d898c296'),
    gy: B('4fe342e2fe1a7f9b8ee7eb4a7c0f9e162bce33576b315ececbb6406837bf51f5'),
    Z: BigInt(0), O: BigInt(1), T2: BigInt(2), T3: BigInt(3), T4: BigInt(4), T8: BigInt(8),
  };
  return EC_;
}
function mod_(a, m) { const r = a % m; return r < ec_().Z ? r + m : r; }
function powMod_(b, e, m) {
  const E = ec_(); let r = E.O; b = mod_(b, m);
  while (e > E.Z) { if (e & E.O) r = (r * b) % m; b = (b * b) % m; e >>= E.O; }
  return r;
}
function invMod_(a, m) { return powMod_(a, m - ec_().T2, m); }
function jDouble_(P) {
  const E = ec_(), p = E.p;
  if (!P || P[1] === E.Z) return null;
  const [X, Y, Zc] = P;
  const delta = (Zc * Zc) % p, gamma = (Y * Y) % p, beta = (X * gamma) % p;
  const alpha = (E.T3 * mod_(X - delta, p) * ((X + delta) % p)) % p;
  const X3 = mod_(alpha * alpha - E.T8 * beta, p);
  const Z3 = mod_((Y + Zc) * (Y + Zc) - gamma - delta, p);
  const Y3 = mod_(alpha * mod_(E.T4 * beta - X3, p) - E.T8 * ((gamma * gamma) % p), p);
  return [X3, Y3, Z3];
}
function jAdd_(P, Q) {
  const E = ec_(), p = E.p;
  if (!P) return Q; if (!Q) return P;
  const [X1, Y1, Z1] = P, [X2, Y2, Z2] = Q;
  const Z1Z1 = (Z1 * Z1) % p, Z2Z2 = (Z2 * Z2) % p;
  const U1 = (X1 * Z2Z2) % p, U2 = (X2 * Z1Z1) % p;
  const S1 = (Y1 * Z2 % p) * Z2Z2 % p, S2 = (Y2 * Z1 % p) * Z1Z1 % p;
  const H = mod_(U2 - U1, p), r = mod_(E.T2 * (S2 - S1), p);
  if (H === E.Z) return r === E.Z ? jDouble_(P) : null;
  const I = (E.T4 * H * H) % p, J = (H * I) % p, V = (U1 * I) % p;
  const X3 = mod_(r * r - J - E.T2 * V, p);
  const Y3 = mod_(r * mod_(V - X3, p) - E.T2 * S1 * J, p);
  const Z3 = mod_(((Z1 + Z2) * (Z1 + Z2) - Z1Z1 - Z2Z2) * H, p);
  return [X3, Y3, Z3];
}
function ecMul_(k, P) {
  const E = ec_();
  let R = null; const bits = k.toString(2);
  const J = [P[0], P[1], E.O];
  for (let i = 0; i < bits.length; i++) { R = jDouble_(R); if (bits.charAt(i) === '1') R = jAdd_(R, J); }
  if (!R) throw new Error('Điểm vô cực');
  const zi = invMod_(R[2], E.p), zi2 = (zi * zi) % E.p;
  return [(R[0] * zi2) % E.p, (R[1] * ((zi2 * zi) % E.p)) % E.p];
}
function ecPoint_(bytes) {
  const E = ec_();
  if (bytes.length !== 65 || bytes[0] !== 4) throw new Error('Khóa thiết bị không hợp lệ');
  const x = bytesToBig_(bytes.slice(1, 33)), y = bytesToBig_(bytes.slice(33));
  const lhs = (y * y) % E.p, rhs = mod_(x * x % E.p * x - E.T3 * x + E.b, E.p);
  if (lhs !== rhs) throw new Error('Khóa thiết bị không nằm trên đường cong P-256');
  return [x, y];
}
function ecEncode_(P) { return [4].concat(bigToBytes_(P[0], 32), bigToBytes_(P[1], 32)); }
function ecKeygen_() {
  const E = ec_();
  let d = E.Z;
  while (d === E.Z || d >= E.n) d = bytesToBig_(randBytes_(32));
  return { d: d, pub: ecEncode_(ecMul_(d, [E.gx, E.gy])) };
}
/** ECDSA P-256 + SHA-256, k tất định theo RFC 6979. Trả về r||s (64 byte). */
function ecdsaSign_(msg, d) {
  const E = ec_(), n = E.n;
  const h = sha256_(msg), e = mod_(bytesToBig_(h), n);
  const x = bigToBytes_(d, 32), h1 = bigToBytes_(e, 32);
  let V = new Array(32).fill(1), K = new Array(32).fill(0);
  K = hmac_(K, V.concat([0], x, h1)); V = hmac_(K, V);
  K = hmac_(K, V.concat([1], x, h1)); V = hmac_(K, V);
  for (;;) {
    V = hmac_(K, V);
    const k = bytesToBig_(V);
    if (k > E.Z && k < n) {
      const r = mod_(ecMul_(k, [E.gx, E.gy])[0], n);
      if (r !== E.Z) {
        const s = (invMod_(k, n) * ((e + r * d) % n)) % n;
        if (s !== E.Z) return bigToBytes_(r, 32).concat(bigToBytes_(s, 32));
      }
    }
    K = hmac_(K, V.concat([0])); V = hmac_(K, V);
  }
}

/* ---------- AES-128-GCM (chỉ mã hóa) ---------- */
let AES_ = null;
function aesTables_() {
  if (AES_) return AES_;
  const sbox = new Array(256), x2 = (a) => ((a << 1) ^ (a & 0x80 ? 0x1b : 0)) & 0xff;
  let p = 1, q = 1;
  do {
    p = p ^ ((p << 1) & 0xff) ^ (p & 0x80 ? 0x1b : 0);
    q ^= q << 1; q ^= q << 2; q ^= q << 4; q &= 0xff; if (q & 0x80) q ^= 0x09;
    const s = q ^ ((q << 1) | (q >> 7)) & 0xff ^ ((q << 2) | (q >> 6)) & 0xff ^ ((q << 3) | (q >> 5)) & 0xff ^ ((q << 4) | (q >> 4)) & 0xff;
    sbox[p] = (s ^ 0x63) & 0xff;
  } while (p !== 1);
  sbox[0] = 0x63;
  AES_ = { sbox: sbox, x2: x2 };
  return AES_;
}
function aesExpand_(key) {
  const { sbox } = aesTables_();
  const w = key.slice(); let rcon = 1;
  for (let i = 16; i < 176; i += 4) {
    let t = w.slice(i - 4, i);
    if (i % 16 === 0) { t = [sbox[t[1]] ^ rcon, sbox[t[2]], sbox[t[3]], sbox[t[0]]]; rcon = ((rcon << 1) ^ (rcon & 0x80 ? 0x1b : 0)) & 0xff; }
    for (let j = 0; j < 4; j++) w.push(w[i - 16 + j] ^ t[j]);
  }
  return w;
}
function aesBlock_(w, inp) {
  const { sbox, x2 } = aesTables_();
  let s = inp.map((b, i) => b ^ w[i]);
  for (let r = 1; r <= 10; r++) {
    s = s.map((b) => sbox[b]);
    s = [s[0], s[5], s[10], s[15], s[4], s[9], s[14], s[3], s[8], s[13], s[2], s[7], s[12], s[1], s[6], s[11]];
    if (r < 10) {
      const m = [];
      for (let c = 0; c < 4; c++) {
        const a0 = s[4 * c], a1 = s[4 * c + 1], a2 = s[4 * c + 2], a3 = s[4 * c + 3];
        m.push(x2(a0) ^ x2(a1) ^ a1 ^ a2 ^ a3, a0 ^ x2(a1) ^ x2(a2) ^ a2 ^ a3, a0 ^ a1 ^ x2(a2) ^ x2(a3) ^ a3, x2(a0) ^ a0 ^ a1 ^ a2 ^ x2(a3));
      }
      s = m;
    }
    s = s.map((b, i) => b ^ w[16 * r + i]);
  }
  return s;
}
function gfMul_(X, Y) {
  const E = ec_();
  const R = BigInt('0xe1000000000000000000000000000000');
  let Z = E.Z, V = Y;
  for (let i = 127; i >= 0; i--) {
    if ((X >> BigInt(i)) & E.O) Z ^= V;
    V = (V & E.O) ? (V >> E.O) ^ R : V >> E.O;
  }
  return Z;
}
function aesGcm_(key, iv, plain) {
  const w = aesExpand_(key);
  const H = bytesToBig_(aesBlock_(w, new Array(16).fill(0)));
  const ctr = (i) => iv.concat(bigToBytes_(BigInt(i), 4));
  const out = [];
  for (let off = 0, i = 2; off < plain.length; off += 16, i++) {
    const ks = aesBlock_(w, ctr(i));
    plain.slice(off, off + 16).forEach((b, j) => out.push(b ^ ks[j]));
  }
  let S = ec_().Z;
  for (let off = 0; off < out.length; off += 16) {
    const blk = out.slice(off, off + 16); while (blk.length < 16) blk.push(0);
    S = gfMul_(S ^ bytesToBig_(blk), H);
  }
  S = gfMul_(S ^ bytesToBig_(bigToBytes_(ec_().Z, 8).concat(bigToBytes_(BigInt(out.length * 8), 8))), H);
  const ek0 = aesBlock_(w, ctr(1));
  const tag = bigToBytes_(S, 16).map((b, j) => b ^ ek0[j]);
  return out.concat(tag);
}

/* ---------- Mã hóa nội dung thông báo (aes128gcm, RFC 8291) ---------- */
function hkdf_(salt, ikm, info, len) { const prk = hmac_(salt, ikm); return hmac_(prk, info.concat([1])).slice(0, len); }
function pushEncrypt_(sub, plainBytes) {
  const ua = unb64u_(sub.p256dh), auth = unb64u_(sub.auth);
  const uaPt = ecPoint_(ua);
  const as = ecKeygen_();
  const shared = bigToBytes_(ecMul_(as.d, uaPt)[0], 32);
  const ikm = hkdf_(auth, shared, utf8_('WebPush: info').concat([0], ua, as.pub), 32);
  const salt = randBytes_(16);
  const cek = hkdf_(salt, ikm, utf8_('Content-Encoding: aes128gcm').concat([0]), 16);
  const nonce = hkdf_(salt, ikm, utf8_('Content-Encoding: nonce').concat([0]), 12);
  const body = aesGcm_(cek, nonce, plainBytes.concat([2]));
  return salt.concat([0, 0, 16, 0], [65], as.pub, body);
}

/* ---------- Khóa VAPID ---------- */
function vapid_() {
  const P = props_();
  let d = P.getProperty('PUSH_VAPID_D'), pub = P.getProperty('PUSH_VAPID_PUB');
  if (!d || !pub) {
    const k = ecKeygen_();
    d = k.d.toString(16); pub = b64u_(k.pub);
    P.setProperty('PUSH_VAPID_D', d); P.setProperty('PUSH_VAPID_PUB', pub);
  }
  return { d: BigInt('0x' + d), pub: pub };
}
function vapidHeader_(endpoint, keys, cache) {
  const aud = endpoint.match(/^https:\/\/[^/]+/)[0];
  if (cache[aud]) return cache[aud];
  const enc = (o) => b64u_(utf8_(JSON.stringify(o)));
  const sub = String(setting_('push_contact') || 'https://vaeco-atvsld-sag.netlify.app');
  const unsigned = enc({ typ: 'JWT', alg: 'ES256' }) + '.' + enc({ aud: aud, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: sub });
  const jwt = unsigned + '.' + b64u_(ecdsaSign_(utf8_(unsigned), keys.d));
  cache[aud] = 'vapid t=' + jwt + ', k=' + keys.pub;
  return cache[aud];
}
function setting_(key) {
  const r = cfg_('SETTINGS').rows.find((x) => x.key === key);
  return r ? r.value : '';
}

/* ---------- Gửi ---------- */
/** msgs: [{to: vaeco_id, title, body, url, tag}] → gửi tới mọi thiết bị đang bật của từng người. */
function pushSend_(msgs) {
  if (!msgs || !msgs.length) return { sent: 0, failed: 0, devices: 0 };
  const t = cfg_('PUSH_SUBS');
  const keys = vapid_(), cache = {};
  const reqs = [], meta = [];
  msgs.forEach((m) => {
    t.rows.filter((s) => truthy_(s.active) && normId_(s.vaeco_id) === normId_(m.to)).forEach((s) => {
      try {
        const payload = utf8_(JSON.stringify({ title: m.title, body: m.body, url: m.url || './', tag: m.tag || '' }));
        reqs.push({
          url: s.endpoint, method: 'post', contentType: 'application/octet-stream', muteHttpExceptions: true,
          payload: s8_(pushEncrypt_({ p256dh: s.p256dh, auth: s.auth }, payload)),
          headers: { TTL: String(PUSH_TTL), 'Content-Encoding': 'aes128gcm', Urgency: 'high', Authorization: vapidHeader_(s.endpoint, keys, cache) },
        });
        meta.push(s);
      } catch (e) { s.last_error = now_() + ' ' + String(e.message || e).slice(0, 150); s._dirty = true; }
    });
  });
  let sent = 0, failed = 0;
  if (reqs.length) {
    const res = UrlFetchApp.fetchAll(reqs);
    res.forEach((r, i) => {
      const s = meta[i], code = r.getResponseCode();
      if (code >= 200 && code < 300) { sent++; s.last_ok = now_(); s.last_error = ''; }
      else {
        failed++;
        s.last_error = now_() + ' HTTP ' + code + ' ' + String(r.getContentText() || '').slice(0, 150);
        if (code === 404 || code === 410) s.active = false; // thiết bị đã hủy đăng ký
      }
      s._dirty = true;
    });
  }
  save_(t);
  return { sent: sent, failed: failed, devices: reqs.length };
}


/* ---------- Nội dung thông báo ---------- */
function asgLine_(a) {
  return DOW_VN[isoDow_(a.shift_date)] + ' ' + fmtVn_(a.shift_date) + ' · ' + BRANCH_LABEL[a.branch] + (a.zone ? ' · ' + zoneLabel_(a.zone) : '') + ' · ' + a.team;
}
/** Gom thông báo phân công theo người. changes: [{a: phân công, removed: bool}] */
function assignmentPushes_(changes) {
  const today = ymd_();
  const by = {};
  changes.forEach((c) => {
    if (!c.a || String(c.a.shift_date) < today) return;
    const p = normId_(c.a.vaeco_id);
    (by[p] = by[p] || { add: [], del: [] })[c.removed ? 'del' : 'add'].push(c.a);
  });
  const msgs = [];
  Object.keys(by).forEach((p) => {
    const g = by[p];
    if (g.add.length) {
      const a0 = g.add[0];
      const one = g.add.length === 1;
      const brs = g.add.map((a) => BRANCH_LABEL[a.branch]).filter((v, i, arr) => arr.indexOf(v) === i).join(' và ');
      msgs.push({
        to: p, tag: 'asg-' + p + '-' + a0.shift_date,
        title: one ? 'Bạn được phân công kiểm tra ' + brs : 'Bạn được phân công ' + g.add.length + ' lượt kiểm tra',
        body: g.add.map(asgLine_).join('\n') + '\nNgày đó app sẽ nhắc lại lúc 7:00.',
        url: './?date=' + a0.shift_date,
      });
    }
    if (g.del.length) {
      msgs.push({
        to: p, tag: 'asg-del-' + p + '-' + g.del[0].shift_date,
        title: 'Đã hủy phân công',
        body: g.del.map(asgLine_).join('\n'),
        url: './?date=' + g.del[0].shift_date,
      });
    }
  });
  return msgs;
}
function notifyAssignments_(changes) {
  try { return pushSend_(assignmentPushes_(changes)); } catch (e) { Logger.log('Lỗi gửi thông báo phân công: ' + e); return { error: String(e.message || e) }; }
}

/* ---------- Lệnh từ app ---------- */
function pushKey_() { return { ok: true, key: vapid_().pub }; }
function pushSubscribe_(b, me) {
  const s = b.subscription || {};
  const k = s.keys || {};
  if (!PUSH_HOSTS.test(String(s.endpoint || ''))) throw new Error('Địa chỉ nhận thông báo không hợp lệ');
  ecPoint_(unb64u_(k.p256dh));
  if (unb64u_(k.auth).length < 16) throw new Error('Khóa xác thực thông báo không hợp lệ');
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const t = cfg_('PUSH_SUBS');
    let r = t.rows.find((x) => x.endpoint === s.endpoint);
    if (!r) { r = { endpoint: s.endpoint, created_at: now_() }; t.rows.push(r); }
    r.vaeco_id = me.vaeco_id; r.p256dh = k.p256dh; r.auth = k.auth;
    r.device = String(b.device || '').slice(0, 80); r.active = true; r.updated_at = now_(); r._dirty = true;
    save_(t);
  } finally { lock.releaseLock(); }
  return { ok: true };
}
function pushUnsubscribe_(b, me) {
  const t = cfg_('PUSH_SUBS');
  const r = t.rows.find((x) => x.endpoint === b.endpoint && normId_(x.vaeco_id) === normId_(me.vaeco_id));
  if (r) { r.active = false; r.updated_at = now_(); r._dirty = true; save_(t); }
  return { ok: true };
}
function pushTest_(b, me) {
  const res = pushSend_([{ to: me.vaeco_id, title: 'Thông báo thử', body: 'Máy này sẽ nhận lịch kiểm tra SAG/ATVSLĐ của ' + me.full_name + '.', url: './', tag: 'test' }]);
  return { ok: true, sent: res.sent, failed: res.failed, devices: res.devices };
}

/* ---------- Nhắc lịch 7:00 sáng ---------- */
/** Chạy bởi trigger đúng 7:00: nhắc mọi người được phân công SAG/ATVSLĐ trong ngày. */
function pushMorning() {
  const today = ymd_();
  const P = props_();
  try {
    if (P.getProperty('PUSH_MORNING_DONE') === today) return;
    P.setProperty('PUSH_MORNING_DONE', today);
    const by = {};
    cfg_('PHAN_CONG').rows.filter((a) => truthy_(a.active) && a.shift_date === today)
      .forEach((a) => { const p = normId_(a.vaeco_id); (by[p] = by[p] || []).push(a); });
    const msgs = Object.keys(by).map((p) => {
      const brs = by[p].map((a) => BRANCH_LABEL[a.branch]).filter((v, i, arr) => arr.indexOf(v) === i).join(' và ');
      const z = by[p].find((a) => a.zone);
      return {
        to: p, tag: 'morning-' + today, url: './?date=' + today,
        title: 'Hôm nay bạn kiểm tra ' + brs,
        body: DOW_VN[isoDow_(today)] + ' ' + fmtVn_(today) + (z ? ' · ' + zoneLabel_(z.zone) : '') + ' · ' + by[p][0].team + '\nMở app để điền checklist.',
      };
    });
    const r = pushSend_(msgs);
    Logger.log('Nhắc lịch ' + today + ': ' + msgs.length + ' người, ' + r.sent + ' thiết bị nhận, ' + r.failed + ' lỗi');
  } finally { pushSchedule(); }
}
/** Hẹn giờ chính xác lần nhắc kế tiếp (trigger theo giờ của Google lệch tới 1 tiếng, nên dùng trigger một lần đúng 7:00). */
function pushSchedule() {
  ScriptApp.getProjectTriggers().filter((t) => t.getHandlerFunction() === 'pushMorning').forEach((t) => ScriptApp.deleteTrigger(t));
  const today = ymd_();
  let at = new Date(today + 'T' + (PUSH_MORNING_HOUR < 10 ? '0' : '') + PUSH_MORNING_HOUR + ':00:00+07:00');
  if (at.getTime() <= Date.now() || props_().getProperty('PUSH_MORNING_DONE') === today) at = new Date(at.getTime() + 864e5);
  ScriptApp.newTrigger('pushMorning').timeBased().at(at).create();
  return at;
}


/* ============================ DỮ LIỆU MẪU: HẠNG MỤC CHECKLIST ============================ */
/* [[...]] = chữ nhấn mạnh (đỏ đậm) khi hiển thị */
const SEED_ITEMS = [
  ['SAG01', 'SAG', 1, 'Dụng cụ cá nhân (Tool Control)', '[[Kiểm tra việc chụp ảnh]] đảm bảo tính đúng, đủ của hòm dụng cụ cá nhân trước khi lên tàu; chụp ảnh gửi báo cáo lên nhóm Viber theo quy định.', 'Nhóm viber Chụp ảnh đối chiếu đầu ca, [[nhắc nhở nếu chưa chụp]]', '', 'daily'],
  ['SAG02', 'SAG', 2, 'Hiện trạng & An toàn khu vực tàu', 'Kiểm tra nhanh quanh tàu (Walk-around) & khu vực Zone phụ trách: nối đất tàu bay, rào chắn/dây an toàn tại cửa mở không thang hoặc vị trí kích tàu.', 'Quan sát thực tế trước khi thi công, [[Report khi có finding]]', '', 'daily'],
  ['SAG03', 'SAG', 3, 'Quản lý Hóa chất & Vật tư', 'Hóa chất sử dụng có nhãn nhận diện, đặt trên khay chống tràn; giẻ lau thấm dầu/hóa chất bỏ vào thùng chuyên dụng có nắp đậy.', 'Giám sát tại vị trí làm việc', '', 'daily'],
  ['SAG04', 'SAG', 4, 'Kiểm soát FOD trên & quanh tàu', '[[Đảm bảo]] Thu gom sạch phoi kim loại, dây hãm (lockwire), giẻ lau, ốc vít thừa và vật dụng cá nhân ngay sau khi hoàn thành từng hạng mục trên tàu.', 'Kiểm tra sau mỗi task/hạng mục, [[Report khi có finding]]', '', 'daily'],
  ['SAG05', 'SAG', 5, 'Thẻ cảnh báo & Khóa an toàn (Tag-out)', 'Kiểm tra đầy đủ thẻ cảnh báo "DO NOT OPERATE", băng cầu chì (CB collar/tag), lưới bảo vệ cửa tàu bay và dây chắn an toàn.', 'Rà soát buồng lái & khu vực thi công, [[Report khi có finding]]', '', 'daily'],
  ['SAG06', 'SAG', 6, 'Cấu hình & An toàn tàu bay cuối ca', 'Đảm bảo tàu bay đã tắt nguồn điện (Power down), ngắt kết nối ắc quy (nếu yêu cầu), đóng các cửa/nắp khoang theo cấu hình bàn giao và duy trì nối đất an toàn.', 'Kiểm tra vòng quanh & trên tàu', '', 'daily'],
  ['SAG07', 'SAG', 7, 'Kiểm soát Dụng cụ cuối ca', '[[Kiểm tra việc chụp ảnh]] đảm bảo tính đúng đủ của hòm dụng cụ cá nhân & dụng cụ mượn kho (Tool Crib) cuối ca; chụp ảnh gửi báo cáo lên nhóm Viber.', 'Nhóm viber Chụp ảnh đối chiếu cuối ca, [[nhắc nhở nếu chưa chụp]]', '', 'daily'],
  ['SAG08', 'SAG', 8, 'Cách ly năng lượng & Hóa chất thừa', 'Kiểm tra việc xả hết áp suất khí nén/thủy lực thiết bị hỗ trợ, ngắt nguồn khí/điện thi công; thu hồi toàn bộ hóa chất, vật tư thừa về đúng vị trí.', 'Kiểm tra khu vực quanh tàu/dock', '', 'daily'],
  ['SAG09', 'SAG', 9, '5S & Cố định thiết bị hỗ trợ', 'Kiểm tra công việc thu dọn sạch rác, [[khu vực tàu làm việc trên tàu bay.]]', 'Kiểm tra lần cuối trước khi rời vị trí, [[nhắc nhở nếu chưa chụp]]', '', 'daily'],
  ['AT01', 'ATVSLD', 1, 'Con người & PTBVCN (Sức khỏe & Trang phục)', 'Quan sát thể trạng, tinh thần NLĐ (NLĐ không ổn tự báo cáo); kiểm tra mặc đúng đồng phục, đeo thẻ KSAN, giày bảo hộ cơ bản.', 'Kết hợp họp giao ban đầu ca & nhân viên tự báo cáo', '3 phút', 'daily'],
  ['AT02', 'ATVSLD', 2, 'Việc nguy hiểm & Chứng chỉ an toàn', 'Rà soát việc phân công công việc đặc thù trong ngày (làm trên cao, không gian hạn chế, vận hành thiết bị...): đúng người có thẻ an toàn, sử dụng đủ PPE chuyên dụng (nhân viên được phân công có trách nhiệm báo cáo).', 'Đối chiếu bảng phân công công việc đầu ca [[→ nhân viên được phân công có trách nhiệm báo cáo. → report FINDING khi có sai lệch]]', '4 phút', 'daily'],
  ['AT03', 'ATVSLD', 3, 'Hành vi & Thao tác an toàn', 'Quan sát thao tác làm việc tại khu vực Tổ: nhắc nhở ngay tại chỗ nếu sai tư thế, không đeo dây an toàn trên cao, chưa rào chắn khu vực nguy hiểm.', 'Đi lướt (Walk-through) khu vực Tổ phụ trách', '8 phút', 'daily'],
  ['AT04', 'ATVSLD', 4, 'Môi trường 5S, Điện & PCCC tại Tổ', 'Kiểm tra lối đi thông thoáng, sàn không dầu mỡ trơn trượt; dây điện/ống khí không vắt ngang lối đi ẩm ướt; bình chữa cháy không bị che khuất.', 'Đi lướt (Walk-through) khu vực Tổ phụ trách', '7 phút', 'daily'],
  ['AT05', 'ATVSLD', 5, '5S & Thu gom rác thải, tài liệu', '[[Kiểm tra việc]] thu dọn sạch rác thải, giẻ lau, form mẫu biểu tại bàn giá của Tổ; cất gọn hóa chất/vật tư thừa đúng nơi quy định.', 'Kiểm tra nhanh trước khi bàn giao ca, [[report nếu có FINDING]]', '5 phút', 'daily'],
  ['AT06', 'ATVSLD', 6, 'Ngắt nguồn năng lượng & Chốt thiết bị', '[[Kiểm tra việc]] Tắt điện máy tính, quạt, điều hòa, thiết bị không sử dụng; kiểm tra cài chốt hãm bánh xe bàn giá, thang thuộc phạm vi Tổ quản lý.', 'Kiểm tra nhanh trước khi ra về, [[report nếu có FINDING]]', '3 phút', 'daily'],
  ['AT07', 'ATVSLD', 7, 'Hướng dẫn an toàn đầu vào', 'Hướng dẫn trực tiếp biện pháp làm việc an toàn, chỉ dẫn khu vực nguy hiểm và cách dùng PPE cho NLĐ mới/thực tập sinh đến Tổ (Điểm c, Khoản 4, Điều 74).', 'Hướng dẫn trực tiếp tại hiện trường', 'Theo thực tế', 'extra'],
  ['AT08', 'ATVSLD', 8, 'Bảo vệ hiện trường & Điều tra', 'Yêu cầu NLĐ ngừng việc nếu có nguy cơ trực tiếp; có mặt bảo vệ hiện trường và tham gia điều tra nguyên nhân sự cố/TNLĐ tại Tổ (Điểm c, Khoản 4 & Điểm c, Khoản 5, Điều 74).', 'Xử lý & phối hợp tại hiện trường', 'Theo thực tế', 'extra'],
  ['AT09', 'ATVSLD', 9, 'Đóng góp Kế hoạch & Kiến nghị ATVSLĐ', 'Đóng góp ý kiến vào kế hoạch ATVSLĐ của Đội/Trung tâm; kiến nghị khắc phục các điểm mất an toàn chưa được giải quyết triệt để (Điểm c, d, đ, Khoản 4, Điều 74).', 'Tổng hợp ý kiến gửi Đội/Trung tâm', 'Theo định kỳ', 'extra'],
];

/* ============================ CÀI ĐẶT (chạy từ trình soạn thảo) ============================ */

const SYS = { vaeco_id: 'HE_THONG', full_name: 'Hệ thống', role: 'P1', team: '' };

function ensureTabs_() {
  const ss = configSS_();
  props_().setProperty('CONFIG_ID', ss.getId());
  Object.keys(CFG).forEach((name) => {
    const sh = ss.getSheetByName(name) || ss.insertSheet(name);
    ensureHeaders_(sh, CFG[name]);
    sh.setFrozenRows(1);
  });
  const tt = cfg_('TEAMS');
  if (!tt.rows.length) {
    DEFAULT_TEAMS.forEach((d) => tt.rows.push({ code: d[0], name: d[1], kind: d[2], sag: d[3], atvsld: d[4], to_list: d[5], sort: d[6], active: true, _dirty: true }));
    save_(tt);
  }
  const rt = cfg_('ROSTERS');
  DEFAULT_ROSTERS.filter((d) => d[2].indexOf('__') !== 0).forEach((d) => {
    if (!rt.rows.some((r) => r.team === d[0] && String(r.month).slice(0, 7) === d[1])) {
      rt.rows.push({ team: d[0], month: d[1], spreadsheet_id: d[2], sheet_name: d[3], updated_by: 'HE_THONG', updated_at: now_(), _dirty: true });
    }
  });
  save_(rt);
  const it = cfg_('HANG_MUC');
  if (!it.rows.length) {
    SEED_ITEMS.forEach((d) => it.rows.push({ item_id: d[0], branch: d[1], team: '*', stt: d[2], group: d[3], content: d[4], method: d[5], duration: d[6],
      section: d[7], sessions: d[1] === 'SAG' ? 'S,C' : '', photo_required: false, sort: d[2], active: true, updated_by: 'HE_THONG', updated_at: now_(), _dirty: true }));
    save_(it);
  }
  secret_();
  rootFolder_();
  phieuSheet_();
  dataTab_(yearOf_(ymd_()), 'KET_QUA', true);
  dataTab_(yearOf_(ymd_()), 'PHAT_HIEN', true);
}

/** Cài mới: tạo các tab, dữ liệu mẫu, mật khẩu mặc định cho người chưa có mật khẩu, hẹn giờ tự động. */
function setup() {
  ensureTabs_();
  const t = cfg_('USERS');
  let n = 0;
  t.rows.forEach((u) => {
    u.vaeco_id = normId_(u.vaeco_id);
    u.role = roleOf_(u.role); u._dirty = true;
    if (u.active === '' || u.active === undefined) u.active = true;
    if (!u.pw_hash && u.vaeco_id) { setPassword_(u, DEFAULT_PASSWORD, false); n++; }
  });
  save_(t);
  installTriggers();
  Logger.log('Đã cấp mật khẩu mặc định ' + DEFAULT_PASSWORD + ' cho ' + n + ' tài khoản.');
  Logger.log('Tiếp theo: Triển khai → Tùy chọn triển khai mới → Ứng dụng web (Thực thi: Tôi · Ai có quyền: Bất kỳ ai).');
}

/**
 * Nâng cấp từ v1 → v2 (chạy 1 lần):
 *  - Chép bảng người dùng cũ sang tab USERS_CU_v1 (không xóa gì).
 *  - Dựng lại USERS: P1 = U1 cũ; Đội 5 = toàn bộ người trong bảng chấm công tháng 12/2026 (P2 = U2 cũ của Đội 5, còn lại P3).
 *    Giữ nguyên mật khẩu của người đã có tài khoản; người mới nhận mật khẩu mặc định. Mọi phiên đăng nhập cũ phải đăng nhập lại.
 *  - Tạo các tab TEAMS, ROSTERS, PHAN_CONG, HANG_MUC (checklist mẫu), sổ PHIEU, KET_QUA/PHAT_HIEN; cài hẹn giờ.
 */
function nangCapV2() {
  ensureTabs_();
  const P = props_();
  const log = [];
  if (P.getProperty('V2_MIGRATED')) {
    log.push('Người dùng đã chuyển sang v2 lúc ' + P.getProperty('V2_MIGRATED') + ' – bỏ qua bước dựng lại người dùng.');
  } else {
    const ss = configSS_();
    const sh = ss.getSheetByName('USERS');
    if (!ss.getSheetByName('USERS_CU_v1')) sh.copyTo(ss).setName('USERS_CU_v1');
    const old = table_(ss.getSheetByName('USERS_CU_v1'), ['vaeco_id']).rows.filter((u) => u.vaeco_id);
    const byId = {};
    old.forEach((u) => { byId[normId_(u.vaeco_id)] = u; });
    const keep = (o, base) => {
      ['pw_salt', 'pw_hash', 'failed', 'locked_until', 'last_login', 'phone', 'job_title', 'note'].forEach((k) => { if (base && base[k] !== undefined && base[k] !== '' && !o[k]) o[k] = base[k]; });
      o.token_ver = (Number(base && base.token_ver) || 0) + 1;
      o.must_change = false; o.temp_password = '';
      o.updated_by = 'NANG_CAP_V2'; o.updated_at = now_();
      if (!o.pw_hash) setPassword_(o, DEFAULT_PASSWORD, false);
      return o;
    };
    const rows = [];
    const seen = {};
    old.filter((u) => roleOf_(u.role) === 'P1').forEach((u) => {
      const id = normId_(u.vaeco_id);
      seen[id] = 1;
      rows.push(keep({ vaeco_id: id, full_name: u.full_name, team: u.team || 'BGĐ', to: '', role: 'P1', active: true }, u));
    });
    const ro = roster_('Đội 5', '2026-12', true);
    if (!ro.ok) throw new Error('Không đọc được bảng chấm công Đội 5: ' + ro.error);
    ro.people.forEach((p) => {
      if (seen[p.id]) return;
      seen[p.id] = 1;
      const o = byId[p.id];
      const role = o && roleOf_(o.role) === 'P2' && o.team === 'Đội 5' ? 'P2' : 'P3';
      rows.push(keep({ vaeco_id: p.id, full_name: p.name, team: 'Đội 5', to: p.to, phone: p.phone, role: role, active: true }, o));
    });
    const head = CFG.USERS;
    sh.getRange(1, 1, Math.max(sh.getLastRow(), 1), Math.max(sh.getLastColumn(), head.length)).clearContent();
    sh.getRange(1, 1, 1, head.length).setValues([head]).setFontWeight('bold').setBackground('#00566E').setFontColor('#ffffff');
    sh.getRange(2, 1, rows.length, head.length).setValues(rows.map((o) => head.map((h) => (o[h] === undefined ? '' : sanitize_(o[h])))));
    sh.setFrozenRows(1);
    const cache = CacheService.getScriptCache();
    const keys = old.map((u) => 'u:' + normId_(u.vaeco_id));
    for (let i = 0; i < keys.length; i += 100) cache.removeAll(keys.slice(i, i + 100));
    P.setProperty('V2_MIGRATED', now_());
    const cnt = (r) => rows.filter((x) => x.role === r).length;
    log.push('Người dùng v2: ' + rows.length + ' (P1 ' + cnt('P1') + ', P2 ' + cnt('P2') + ', P3 ' + cnt('P3') + '). Bảng cũ (' + old.length + ' dòng) lưu ở tab USERS_CU_v1.');
    log.push('P2 Đội 5: ' + rows.filter((x) => x.role === 'P2').map((x) => x.vaeco_id + ' ' + x.full_name).join(', '));
    audit_(SYS, 'nangCapV2', 'USERS', log.join(' | '));
  }
  installTriggers();
  log.push('Checklist mẫu: ' + cfg_('HANG_MUC').rows.length + ' hạng mục. Lịch làm việc: ' + cfg_('ROSTERS').rows.length + ' nguồn.');
  Logger.log(log.join('\n'));
  return log;
}

/** Chủ sở hữu Sheet dùng khi P1 quên mật khẩu: sửa ID rồi bấm Run → mật khẩu về DEFAULT_PASSWORD. */
function adminResetPassword() {
  const ID = 'VAE00000'; // ← sửa thành VAECO ID cần đặt lại
  const f = findUser_(ID);
  if (!f.u) throw new Error('Không tìm thấy ' + ID);
  setPassword_(f.u, DEFAULT_PASSWORD, false);
  save_(f.t);
  dropUserCache_(f.u.vaeco_id);
  Logger.log('Đã đặt mật khẩu của ' + f.u.vaeco_id + ' về ' + DEFAULT_PASSWORD);
}

/** Đưa mật khẩu của MỌI tài khoản về DEFAULT_PASSWORD (mọi phiên đăng nhập cũ bị hủy). */
function datMatKhauMacDinhTatCa() {
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const t = cfg_('USERS');
    let n = 0;
    t.rows.forEach((u) => { if (!u.vaeco_id) return; setPassword_(u, DEFAULT_PASSWORD, false); n++; });
    save_(t);
    const keys = t.rows.filter((u) => u.vaeco_id).map((u) => 'u:' + u.vaeco_id);
    const cache = CacheService.getScriptCache();
    for (let i = 0; i < keys.length; i += 100) cache.removeAll(keys.slice(i, i + 100));
    audit_({ vaeco_id: 'CHU_SO_HUU', role: 'OWNER' }, 'resetAllPasswords', 'ALL', 'Đặt mật khẩu mặc định cho ' + n + ' tài khoản');
    Logger.log('Đã đặt mật khẩu ' + DEFAULT_PASSWORD + ' cho ' + n + ' tài khoản, không bắt buộc đổi.');
  } finally { lock.releaseLock(); }
}

function installTriggers() {
  const names = ['periodClose', 'yearClose', 'checkEquipment', 'pushSchedule', 'pushMorning'];
  ScriptApp.getProjectTriggers().filter((t) => names.indexOf(t.getHandlerFunction()) >= 0).forEach((t) => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('periodClose').timeBased().onMonthDay(1).atHour(2).inTimezone(TZ).create();
  ScriptApp.newTrigger('yearClose').timeBased().onMonthDay(15).atHour(3).inTimezone(TZ).create();
  ScriptApp.newTrigger('pushSchedule').timeBased().everyDays(1).atHour(4).inTimezone(TZ).create(); // bảo đảm luôn có lịch nhắc 7:00
  vapid_();
  Logger.log('Đã hẹn nhắc lịch lúc ' + Utilities.formatDate(pushSchedule(), TZ, 'HH:mm dd/MM/yyyy'));
}

/* ============================ BÁO CÁO THÁNG (Form 2100) ============================ */

function periodClose() {
  const now = new Date();
  const m = Number(Utilities.formatDate(now, TZ, 'M'));
  const y = Number(Utilities.formatDate(now, TZ, 'yyyy'));
  monthlyReport_(m === 1 ? y - 1 : y, m === 1 ? 12 : m - 1);
  if (m === 1) dataBook_(y, true); // tháng 1: mở sẵn file dữ liệu năm mới; năm cũ được đóng gói ngày 15/01 (yearClose)
}

function runMonthlyReportNow() {
  const now = new Date();
  monthlyReport_(Number(Utilities.formatDate(now, TZ, 'yyyy')), Number(Utilities.formatDate(now, TZ, 'M')));
}

function monthlyReport_(year, month) {
  const ym = year + '-' + ('0' + month).slice(-2);
  const s = stats_({ date_from: ym + '-01', date_to: ym + '-31', team: 'ALL' }, SYS);
  const F = findingsBetween_(ym + '-01', ym + '-31', null);
  let repId = props_().getProperty('REPORT_ID');
  if (!repId) {
    const r = SpreadsheetApp.create('VAECO_ATVSLD_SAG_BAO_CAO_THANG_Form2100');
    repId = r.getId(); moveToRoot_(repId);
    props_().setProperty('REPORT_ID', repId);
  }
  const rep = SpreadsheetApp.openById(repId);
  const sh = rep.getSheetByName(ym) || rep.insertSheet(ym, 0);
  sh.clear();
  const k = s.kpi;
  const pc = (v) => (v === null ? '' : v);
  const rows = [
    ['Tổng hợp checklist SAG & ATVSLĐ tháng ' + ym + ' (số liệu lập báo cáo an toàn tháng – Form 2100)'],
    ['Cập nhật ' + now_()],
    [],
    ['Chỉ số', 'Giá trị'],
    ['Số phiếu được phân công', k.phieu], ['Phiếu đã nộp', k.submitted], ['Lượt NIL FINDING (đạt)', k.nil], ['Lượt FINDING', k.finding],
    ['Tỷ lệ tuân thủ', pc(k.compliance)], ['Tổng finding', k.findings], ['Finding đã khắc phục', k.closed], ['Tỷ lệ khắc phục', pc(k.closure)],
    [],
    ['Đội', 'Tổ', 'Phiếu', 'Đã nộp', 'NIL', 'FINDING'],
  ].concat(s.tos.map((z) => [z.team, z.to, z.phieu, z.submitted, z.nil, z.finding]));
  rows.forEach((r, i) => { if (r.length) sh.getRange(i + 1, 1, 1, r.length).setValues([r]); });
  sh.getRange(1, 1).setFontWeight('bold').setFontSize(13);
  sh.getRange('B9').setNumberFormat('0.0%'); sh.getRange('B12').setNumberFormat('0.0%');
  const start = rows.length + 2;
  const fh = ['Mã finding', 'Ngày', 'Đội', 'Tổ/Zone', 'Loại', 'Buổi', 'Hạng mục', 'Mô tả', 'Trạng thái', 'Khắc phục', 'Người báo cáo', 'Ảnh 1', 'Ảnh 2'];
  sh.getRange(start, 1, 1, fh.length).setValues([fh]).setFontWeight('bold');
  if (F.length) sh.getRange(start + 1, 1, F.length, fh.length).setValues(F.map((r) => [r.finding_id, r.shift_date, r.team, r.zone || r.to, BRANCH_LABEL[r.branch] || r.branch,
    r.buoi === 'S' ? 'Sáng' : r.buoi === 'C' ? 'Chiều' : '', r.item_group, r.note, r.fix_status === 'CLOSED' ? 'Đã khắc phục' : 'Đang mở', r.fix_note,
    r.reported_name || r.reported_by, r.photo1_url, r.photo2_url]));
}


/* ============================ ĐÓNG GÓI DỮ LIỆU THEO NĂM ============================ */

/* ---------- ĐÓNG GÓI DỮ LIỆU THEO NĂM ----------
 * Mỗi năm một file dữ liệu riêng (VAECO_ATVSLD_SAG_DATA_<năm>), tự tạo khi có kết quả đầu tiên của năm.
 * Ngày 15/01 (chờ máy offline gửi nốt dữ liệu cuối năm), năm cũ được đóng gói vào Drive:
 *   VAECO_ATVSLD_SAG_Drive / Luu_tru / Nam_<năm> /
 *     ├─ VAECO_ATVSLD_SAG_DATA_<năm> (Lưu trữ – chỉ đọc): KET_QUA, PHAT_HIEN, PHAN_CONG, AUDIT_LOG, BC_<tháng>, TONG_KET
 *     └─ Anh_Phat_Hien_<năm> (ảnh của năm)
 * Phân công (PHAN_CONG) và nhật ký của năm cũ được chuyển khỏi file cấu hình để file nhẹ lại. Link ảnh và tra cứu vẫn dùng được. */
function archiveYear_(year) {
  year = Number(year);
  if (!(year > 2000) || year >= yearOf_(ymd_())) throw new Error('Chỉ đóng gói được năm đã kết thúc');
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  const log = [];
  try {
    const pkg = child_(child_(rootFolder_(), 'Luu_tru'), 'Nam_' + year);
    const ss = dataBook_(year, true);
    const inYear = (v) => String(v || '').slice(0, 4) === String(year);
    log.push('Phân công chuyển sang lưu trữ: ' + moveRows_('PHAN_CONG', (r) => inYear(r.shift_date), ss));
    log.push('Nhật ký chuyển sang lưu trữ: ' + moveRows_('AUDIT_LOG', (r) => inYear(r.time), ss));
    log.push('Báo cáo tháng chép vào: ' + copyMonthlyReports_(year, ss) + ' tháng');
    yearSummary_(year, ss);
    // khóa chỉ đọc (chỉ chủ sở hữu / máy chủ được ghi, để vẫn cập nhật được phát hiện còn mở)
    const me = Session.getEffectiveUser();
    ss.getSheets().forEach((sh) => {
      sh.getProtections(SpreadsheetApp.ProtectionType.SHEET).forEach((p) => p.remove());
      const p = sh.protect().setDescription('Lưu trữ ' + year + ' – chỉ đọc');
      p.addEditor(me);
      p.removeEditors(p.getEditors().filter((u) => u.getEmail() !== me.getEmail()));
      if (p.canDomainEdit()) p.setDomainEdit(false);
    });
    ss.rename('VAECO_ATVSLD_SAG_DATA_' + year + ' (Lưu trữ – chỉ đọc)');
    DriveApp.getFileById(ss.getId()).moveTo(pkg);
    const photos = rootFolder_().getFoldersByName('Anh_Phat_Hien');
    if (photos.hasNext()) {
      const it = photos.next().getFoldersByName('Nam_' + year);
      if (it.hasNext()) { const f = it.next(); f.setName('Anh_Phat_Hien_' + year); f.moveTo(pkg); log.push('Ảnh: đã chuyển thư mục ảnh năm ' + year); }
    }
    props_().setProperty('ARCHIVED_' + year, now_());
    log.push('Gói lưu trữ: ' + pkg.getUrl());
  } finally { lock.releaseLock(); }
  dataBook_(year + 1, true); // bảo đảm đã có file của năm mới
  Logger.log('Đóng gói năm ' + year + ':\n' + log.join('\n'));
  try {
    MailApp.sendEmail({ to: Session.getEffectiveUser().getEmail(), subject: '[ATVSLĐ & SAG] Đã đóng gói dữ liệu năm ' + year, body: log.join('\n') });
  } catch (e) { /* bỏ qua */ }
  return log;
}

/** Chuyển các dòng thỏa điều kiện từ một tab cấu hình sang file lưu trữ, rồi ghi lại tab cấu hình chỉ với dòng còn lại. */
function moveRows_(name, match, ss) {
  const t = cfg_(name);
  const moved = t.rows.filter(match);
  if (!moved.length) return 0;
  const keep = t.rows.filter((r) => !match(r));
  const sh = ss.getSheetByName(name) || ss.insertSheet(name);
  const at = table_(sh, CFG[name]);
  moved.forEach((r) => { const c = pub_(r); c._dirty = true; at.rows.push(c); });
  save_(at);
  const last = t.sh.getLastRow();
  if (last > 1) t.sh.getRange(2, 1, last - 1, t.head.length).clearContent();
  if (keep.length) {
    t.sh.getRange(2, 1, keep.length, t.head.length).setValues(keep.map((o) => t.head.map((h) => (h && o[h] !== undefined ? sanitize_(o[h]) : ''))));
  }
  return moved.length;
}

function copyMonthlyReports_(year, ss) {
  const id = props_().getProperty('REPORT_ID');
  if (!id) return 0;
  const rep = SpreadsheetApp.openById(id);
  let n = 0;
  rep.getSheets().filter((sh) => sh.getName().indexOf(year + '-') === 0).forEach((sh) => {
    const name = 'BC_' + sh.getName();
    const old = ss.getSheetByName(name); if (old) ss.deleteSheet(old);
    sh.copyTo(ss).setName(name); n++;
  });
  return n;
}

/** Tab TONG_KET: chỉ số cả năm và từng tháng. */
function yearSummary_(year, ss) {
  const sh = ss.getSheetByName('TONG_KET') || ss.insertSheet('TONG_KET', 0);
  sh.clear();
  const rows = [['Tổng kết kiểm tra SAG & ATVSLĐ năm ' + year], ['Đóng gói lúc ' + now_()], [],
    ['Kỳ', 'Phiếu', 'Đã nộp', 'NIL (đạt)', 'FINDING', 'Tỷ lệ tuân thủ', 'Finding', 'Đã khắc phục', 'Tỷ lệ khắc phục']];
  const line = (label, from, to) => {
    const k = stats_({ date_from: from, date_to: to, team: 'ALL' }, SYS).kpi;
    return [label, k.phieu, k.submitted, k.nil, k.finding, k.compliance === null ? '' : k.compliance, k.findings, k.closed, k.closure === null ? '' : k.closure];
  };
  rows.push(line('Cả năm', year + '-01-01', year + '-12-31'));
  for (let m = 1; m <= 12; m++) { const mm = ('0' + m).slice(-2); rows.push(line('Tháng ' + mm, year + '-' + mm + '-01', year + '-' + mm + '-31')); }
  rows.forEach((r, i) => { if (r.length) sh.getRange(i + 1, 1, 1, r.length).setValues([r]); });
  sh.getRange(1, 1).setFontWeight('bold').setFontSize(13);
  sh.getRange(4, 1, 1, 9).setFontWeight('bold').setBackground('#00566E').setFontColor('#ffffff');
  sh.getRange(5, 6, 13, 1).setNumberFormat('0.0%'); sh.getRange(5, 9, 13, 1).setNumberFormat('0.0%');
  sh.setFrozenRows(4);
}

/** Trigger ngày 15 hằng tháng: chỉ làm việc vào tháng 1 – đóng gói năm vừa qua (nếu chưa). */
function yearClose() {
  const now = new Date();
  if (Number(Utilities.formatDate(now, TZ, 'M')) !== 1) return;
  const y = Number(Utilities.formatDate(now, TZ, 'yyyy')) - 1;
  if (props_().getProperty('ARCHIVED_' + y)) return;
  archiveYear_(y);
}

/** Chủ sở hữu chạy tay khi cần: sửa NAM rồi bấm Chạy. */
function dongGoiNam() {
  const NAM = yearOf_(ymd_()) - 1; // ← năm cần đóng gói
  archiveYear_(NAM);
}

