/**
 * VAECO HAN – Checklist ATVSLĐ & SAG · Máy chủ Google Apps Script · v1.3
 * ---------------------------------------------------------------------------
 * - Đăng nhập bằng VAECO ID + mật khẩu; phân quyền U1 / U2 / U3.
 *     U1: quản lý người dùng (thêm người, cấp lại mật khẩu U2/U3), sửa dữ liệu, xem nhật ký.
 *     U2: sửa dữ liệu (checklist, zone, ca, thiết bị, phân công), xử lý mọi phát hiện.
 *     U3: chỉ chấm checklist được phân công và báo cáo phát hiện.
 * - Ảnh phát hiện (đã nén 30–60 KB tại máy) lưu trên Google Drive; Sheet chỉ lưu link.
 * - Mọi lệnh gọi POST JSON (Content-Type text/plain). Lệnh GET chỉ có ?action=ping.
 *
 * Cài đặt: Run ▶ setup() → cấp quyền → Deploy → Web app (Execute as: Me · Who has access: Anyone).
 */

const VERSION = '1.5.0';
const TZ = 'Asia/Ho_Chi_Minh';
const CONFIG_ID_DEFAULT = '__CONFIG_SPREADSHEET_ID__'; // ID của Google Sheet cơ sở dữ liệu
const ROOT_FOLDER_NAME = 'VAECO_ATVSLD_SAG_Drive';
const TOKEN_DAYS = 30;          // phiên đăng nhập dùng được offline tối đa 30 ngày
const PW_ITER = 300;            // số vòng băm mật khẩu
const MAX_FAILED = 5;           // sai mật khẩu 5 lần → khóa tạm
const LOCK_MINUTES = 15;
const PHOTO_MAX_BYTES = 200 * 1024;
const DEFAULT_PASSWORD = '123456'; // mật khẩu mặc định cho mọi tài khoản (mới / cấp lại), không bắt buộc đổi

/* ---------- Cấu trúc bảng ---------- */
const CFG = {
  USERS: ['vaeco_id', 'full_name', 'dept', 'team', 'sub_group', 'job_title', 'role', 'active', 'phone', 'note',
    'must_change', 'temp_password', 'pw_salt', 'pw_hash', 'token_ver', 'failed', 'locked_until', 'last_login', 'updated_by', 'updated_at'],
  LOCATIONS: ['team', 'sub_group', 'zone_code', 'zone_label', 'active'],
  CHECKLIST: ['item_id', 'part', 'target_team', 'target_zone', 'phase', 'trigger', 'group', 'content', 'location_hint',
    'method', 'duration_min', 'requires_photo_on_fail', 'legal_ref', 'sort', 'active'],
  SHIFTS: ['code', 'label', 'start', 'end', 'active'],
  ASSIGNMENTS: ['asg_id', 'shift_date', 'shift_code', 'team', 'sub_group', 'zone_code', 'aircraft', 'mode',
    'atvsl_vaeco_id', 'sag_vaeco_id', 'backup_level', 'duration_min', 'note', 'active', 'created_by', 'created_at', 'updated_by', 'updated_at'],
  EQUIPMENT: ['equip_id', 'name', 'team', 'zone_code', 'serial', 'inspection_due', 'owner_email', 'active', 'last_alert'],
  SETTINGS: ['key', 'value', 'note'],
  AUDIT_LOG: ['time', 'actor', 'role', 'action', 'target', 'detail'],
  PUSH_SUBS: ['endpoint', 'vaeco_id', 'p256dh', 'auth', 'device', 'active', 'created_at', 'updated_at', 'last_ok', 'last_error'],
};
const DATA = {
  LOG: ['record_id', 'hoso_id', 'shift_date', 'shift_code', 'team', 'zone_code', 'aircraft', 'part', 'phase', 'item_id',
    'item_group', 'status', 'no_plan', 'finding_id', 'inspector_vaeco_id', 'inspector_name', 'created_at', 'updated_at', 'synced_at', 'year', 'quarter'],
  FINDINGS: ['finding_id', 'record_id', 'hoso_id', 'shift_date', 'shift_code', 'team', 'zone_code', 'aircraft', 'part', 'item_id',
    'item_content', 'title', 'description', 'location', 'risk_level', 'stop_work', 'form2101_ref', 'performed_by',
    'photo1_url', 'photo1_id', 'photo1_info', 'photo2_url', 'photo2_id', 'photo2_info',
    'fix_status', 'corrective_action', 'fix_owner', 'closed_at', 'closed_by',
    'reported_by', 'reported_name', 'reported_at', 'updated_by', 'updated_at'],
};
const HOSO = ['hoso_id', 'year', 'shift_date', 'shift_code', 'team', 'sub_group', 'zone_code', 'aircraft', 'atvsl_vaeco_id', 'sag_vaeco_id',
  'atvsl_status', 'atvsl_submitted_at', 'atvsl_total', 'atvsl_done', 'sag_status', 'sag_submitted_at', 'sag_total', 'sag_done',
  'pass', 'fail', 'nil', 'status', 'data_file_id', 'updated_by', 'updated_at'];

/* Bảng dữ liệu U1/U2 được sửa trong app: khóa chính + cột được phép */
const EDITABLE = {
  CHECKLIST: { key: ['item_id'], roles: ['U1', 'U2'] },
  LOCATIONS: { key: ['team', 'zone_code'], roles: ['U1', 'U2'] },
  SHIFTS: { key: ['code'], roles: ['U1', 'U2'] },
  EQUIPMENT: { key: ['equip_id'], roles: ['U1', 'U2'] },
  SETTINGS: { key: ['key'], roles: ['U1'] },
};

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
  listAssignments: { fn: listAssignments_ },
  saveAssignment: { fn: saveAssignment_, roles: ['U1', 'U2'] },
  copyAssignments: { fn: copyAssignments_, roles: ['U1', 'U2'] },
  saveBatch: { fn: saveBatch_ },
  uploadPhoto: { fn: uploadPhoto_ },
  getPhoto: { fn: getPhoto_ },
  listFindings: { fn: listFindings_ },
  updateFinding: { fn: updateFinding_ },
  lookup: { fn: lookup_ },
  hosoDetail: { fn: hosoDetail_ },
  reopenPart: { fn: reopenPart_, roles: ['U1', 'U2'] },
  dashboard: { fn: dashboard_, roles: ['U1', 'U2'] },
  exportData: { fn: exportData_, roles: ['U1', 'U2'] },
  saveRow: { fn: saveRow_, roles: ['U1', 'U2'] },
  listUsers: { fn: listUsers_, roles: ['U1'] },
  saveUser: { fn: saveUser_, roles: ['U1'] },
  resetPassword: { fn: resetPassword_, roles: ['U1'] },
  unlockUser: { fn: unlockUser_, roles: ['U1'] },
  auditLog: { fn: auditLog_, roles: ['U1'] },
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
  if (typeof v === 'string' && (/^0\d+$/.test(v) || /^\d{1,2}:\d{2}$/.test(v))) return "'" + v;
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
/** Sổ hồ sơ ca 5 năm (tra cứu nhanh). */
function hosoSheet_() {
  let id = props_().getProperty('HOSO_ID');
  if (!id) {
    const ss = newBook_('VAECO_ATVSLD_SAG_HOSO_5NAM', { HOSO: HOSO });
    id = ss.getId();
    props_().setProperty('HOSO_ID', id);
  }
  return SpreadsheetApp.openById(id).getSheetByName('HOSO');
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
  return { vaeco_id: u.vaeco_id, full_name: u.full_name, dept: u.dept || '', team: u.team || '', sub_group: u.sub_group || '',
    job_title: u.job_title || '', role: u.role, must_change: truthy_(u.must_change) };
}
function userLite_(u) {
  return { vaeco_id: u.vaeco_id, full_name: u.full_name, dept: u.dept, team: u.team, sub_group: u.sub_group, job_title: u.job_title,
    role: u.role, active: truthy_(u.active), token_ver: Number(u.token_ver) || 0, must_change: truthy_(u.must_change) };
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
  if (['U1', 'U2', 'U3'].indexOf(u.role) < 0) u.role = 'U3';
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
      return { ok: false, error: 'Tài khoản tạm khóa đến ' + Utilities.formatDate(new Date(u.locked_until), TZ, 'HH:mm') + ' do nhập sai nhiều lần. Liên hệ U1 để mở khóa.' };
    }
    if (!u.pw_hash) return { ok: false, error: 'Tài khoản chưa được cấp mật khẩu. Liên hệ U1 của đơn vị.' };
    if (hashPw_(pw, u.pw_salt) !== u.pw_hash) {
      u.failed = (Number(u.failed) || 0) + 1;
      if (u.failed >= MAX_FAILED) u.locked_until = Utilities.formatDate(new Date(Date.now() + LOCK_MINUTES * 6e4), TZ, "yyyy-MM-dd'T'HH:mm:ssXXX");
      u._dirty = true;
      save_(f.t);
      return u.failed >= MAX_FAILED ? { ok: false, error: 'Sai mật khẩu ' + MAX_FAILED + ' lần. Tài khoản bị khóa ' + LOCK_MINUTES + ' phút.' } : bad;
    }
    u.failed = 0; u.locked_until = ''; u.last_login = now_(); u._dirty = true;
    if (!u.role) u.role = 'U3';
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

/* ============================ DANH MỤC ============================ */

function master_(b, me) {
  const date = b.date || ymd_();
  const users = cfg_('USERS').rows.filter((u) => truthy_(u.active)).map((u) => ({
    vaeco_id: u.vaeco_id, full_name: u.full_name, team: u.team, sub_group: u.sub_group, job_title: u.job_title, role: u.role, dept: u.dept,
  }));
  const settings = {};
  cfg_('SETTINGS').rows.forEach((r) => { if (r.key) settings[r.key] = r.value; });
  return {
    ok: true, time: now_(), version: VERSION, user: publicUser_(me),
    users: users,
    locations: cfg_('LOCATIONS').rows.map(pub_),
    checklist: cfg_('CHECKLIST').rows.map(pub_),
    shifts: cfg_('SHIFTS').rows.map(pub_),
    equipment: cfg_('EQUIPMENT').rows.map((r) => { const o = pub_(r); if (me.role === 'U3') delete o.owner_email; delete o.last_alert; return o; }),
    settings: settings,
    assignments: assignmentsBetween_(addDays_(date, -1), addDays_(date, 2)),
  };
}
function addDays_(ymd, n) { const d = new Date(ymd + 'T12:00:00+07:00'); d.setDate(d.getDate() + n); return ymd_(d); }
function assignmentsBetween_(from, to) {
  return cfg_('ASSIGNMENTS').rows.filter((r) => truthy_(r.active) && r.shift_date >= from && r.shift_date <= to).map(pub_);
}

function listAssignments_(b) {
  return { ok: true, assignments: assignmentsBetween_(b.date_from || ymd_(), b.date_to || b.date_from || ymd_()) };
}

function asgId_(a) {
  const slug = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[đĐ]/g, 'D').replace(/[^A-Za-z0-9]+/g, '').toUpperCase();
  return ['ASG', String(a.shift_date).replace(/-/g, ''), slug(a.team), slug(a.zone_code), slug(a.shift_code)].join('_') + (a.aircraft ? '_' + slug(a.aircraft) : '');
}

function saveAssignment_(b, me) {
  const a = b.assignment || {};
  ['shift_date', 'shift_code', 'team', 'zone_code'].forEach((k) => { if (!a[k]) throw new Error('Thiếu ' + k); });
  if (!a.atvsl_vaeco_id && !a.sag_vaeco_id) throw new Error('Chưa chọn người phụ trách');
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  let before = [], out;
  try {
    const users = cfg_('USERS').rows;
    [a.atvsl_vaeco_id, a.sag_vaeco_id].filter(String).forEach((id) => {
      if (!users.some((u) => normId_(u.vaeco_id) === normId_(id) && truthy_(u.active))) throw new Error('VAECO ID không có trong danh sách: ' + id);
    });
    const t = cfg_('ASSIGNMENTS');
    const id = a.asg_id || asgId_(a);
    let row = t.rows.find((r) => r.asg_id === id);
    const isNew = !row;
    before = row && truthy_(row.active) ? peopleOf_(row) : [];
    if (!row) { row = { asg_id: id, created_by: me.vaeco_id, created_at: now_() }; t.rows.push(row); }
    ['shift_date', 'shift_code', 'team', 'sub_group', 'zone_code', 'aircraft', 'mode', 'atvsl_vaeco_id', 'sag_vaeco_id', 'backup_level', 'duration_min', 'note']
      .forEach((k) => { if (a[k] !== undefined) row[k] = k.indexOf('vaeco_id') > 0 ? normId_(a[k]) : a[k]; });
    row.active = a.active === false ? false : true;
    row.updated_by = me.vaeco_id; row.updated_at = now_(); row._dirty = true;
    save_(t);
    audit_(me, isNew ? 'addAssignment' : (row.active ? 'editAssignment' : 'removeAssignment'), id, { atvsl: row.atvsl_vaeco_id, sag: row.sag_vaeco_id });
    out = { ok: true, assignment: pub_(row) };
  } finally { lock.releaseLock(); }
  out.push = notifyAssignments_([{ a: out.assignment, before: before, removed: !truthy_(out.assignment.active) }]);
  return out;
}

function copyAssignments_(b, me) {
  if (!b.from_date || !b.to_date) throw new Error('Thiếu ngày');
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  let copied = [];
  try {
    const t = cfg_('ASSIGNMENTS');
    const src = t.rows.filter((r) => truthy_(r.active) && r.shift_date === b.from_date);
    let n = 0;
    copied = [];
    src.forEach((r) => {
      const c = pub_(r);
      c.shift_date = b.to_date;
      c.asg_id = asgId_(c);
      if (t.rows.some((x) => x.asg_id === c.asg_id)) return;
      c.created_by = me.vaeco_id; c.created_at = now_(); c.updated_by = me.vaeco_id; c.updated_at = now_(); c._dirty = true;
      t.rows.push(c); n++; copied.push({ a: pub_(c), before: [] });
    });
    save_(t);
    audit_(me, 'copyAssignments', b.from_date + ' → ' + b.to_date, n + ' phân công');
  } finally { lock.releaseLock(); }
  return { ok: true, copied: copied.length, push: notifyAssignments_(copied) };
}

/* ============================ GHI KẾT QUẢ (đồng bộ từ máy) ============================ */

function yearOf_(d) { return Number(String(d || ymd_()).slice(0, 4)); }

function saveBatch_(b, me) {
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const asg = {};
    cfg_('ASSIGNMENTS').rows.forEach((r) => { asg[r.asg_id] = r; });
    const hs = table_(hosoSheet_(), HOSO);
    const hmap = {};
    hs.rows.forEach((r) => { hmap[r.hoso_id] = r; });
    const isMgr = me.role === 'U1' || me.role === 'U2';
    const owns = (hosoId, part) => {
      const a = asg[hosoId] || hmap[hosoId];
      if (!a) return false;
      return normId_(part === 'ATVSLD' ? a.atvsl_vaeco_id : a.sag_vaeco_id) === normId_(me.vaeco_id);
    };
    // trạng thái "đã nộp" TRƯỚC lô này: kết quả gửi cùng lần nộp vẫn được ghi
    const before = {};
    hs.rows.forEach((r) => { before[r.hoso_id] = { ATVSLD: r.atvsl_status, SAG: r.sag_status }; });
    const submitted = (hosoId, part) => !!before[hosoId] && before[hosoId][part] === 'submitted';
    const saved = [], rejected = [];
    const canWrite = (hosoId, part) => {
      if (isMgr) return '';
      if (!owns(hosoId, part)) return 'Bạn không được phân công phụ trách phần ' + (part === 'ATVSLD' ? 'ATVSLĐ' : 'SAG') + ' của ca này';
      if (submitted(hosoId, part)) return 'Phần này đã nộp, không sửa được';
      return '';
    };

    // 1) Hồ sơ ca
    (b.hosos || []).forEach((h) => {
      let r = hmap[h.hoso_id];
      const a = asg[h.hoso_id];
      if (!r) {
        if (!isMgr && !a) { rejected.push({ id: h.hoso_id, error: 'Hồ sơ không có phân công' }); return; }
        r = { hoso_id: h.hoso_id, atvsl_status: 'draft', sag_status: 'draft' };
        hs.rows.push(r); hmap[h.hoso_id] = r;
      }
      ['shift_date', 'shift_code', 'team', 'sub_group', 'zone_code', 'aircraft'].forEach((k) => { if (h[k] !== undefined) r[k] = h[k]; });
      r.atvsl_vaeco_id = a ? a.atvsl_vaeco_id : (h.atvsl_vaeco_id || r.atvsl_vaeco_id || '');
      r.sag_vaeco_id = a ? a.sag_vaeco_id : (h.sag_vaeco_id || r.sag_vaeco_id || '');
      r.year = yearOf_(r.shift_date);
      [['ATVSLD', 'atvsl'], ['SAG', 'sag']].forEach(([part, p]) => {
        const src = (h.parts || {})[part];
        if (!src) return;
        const mine = isMgr || owns(h.hoso_id, part);
        if (!mine) return;
        if (src.total !== undefined) r[p + '_total'] = src.total;
        if (src.done !== undefined) r[p + '_done'] = src.done;
        if (src.status === 'submitted' && r[p + '_status'] !== 'submitted') {
          r[p + '_status'] = 'submitted'; r[p + '_submitted_at'] = src.submitted_at || now_();
        }
      });
      const parts = [['atvsl', r.atvsl_total], ['sag', r.sag_total]].filter((x) => Number(x[1]) > 0);
      r.status = parts.length && parts.every((x) => r[x[0] + '_status'] === 'submitted') ? 'submitted' : 'draft';
      r.data_file_id = dataBook_(r.year, true).getId();
      r.updated_by = me.vaeco_id; r.updated_at = now_(); r._dirty = true;
    });
    save_(hs);

    // 2) Kết quả từng mục → LOG theo năm
    const byYear = {};
    (b.records || []).forEach((rec) => {
      const err = canWrite(rec.hoso_id, rec.part);
      if (err) { rejected.push({ id: rec.record_id, error: err }); return; }
      if (!isMgr && normId_(rec.inspector_vaeco_id) !== normId_(me.vaeco_id)) { rejected.push({ id: rec.record_id, error: 'Sai người kiểm tra' }); return; }
      (byYear[yearOf_(rec.shift_date)] = byYear[yearOf_(rec.shift_date)] || []).push(rec);
    });
    Object.keys(byYear).forEach((y) => {
      const sh = dataTab_(y, 'LOG', true);
      const head = ensureHeaders_(sh, DATA.LOG);
      const idCol = head.indexOf('record_id');
      const last = sh.getLastRow();
      const ids = last > 1 ? sh.getRange(2, idCol + 1, last - 1, 1).getValues().map((x) => String(x[0])) : [];
      const pos = {};
      ids.forEach((id, i) => { pos[id] = i + 2; });
      const fresh = [];
      byYear[y].forEach((rec) => {
        const o = Object.assign({}, rec, { synced_at: now_(), year: Number(y), quarter: 'Q' + Math.ceil(Number(String(rec.shift_date).slice(5, 7)) / 3) });
        const vals = head.map((h) => (h ? sanitize_(o[h] === undefined ? '' : o[h]) : ''));
        if (pos[rec.record_id]) sh.getRange(pos[rec.record_id], 1, 1, head.length).setValues([vals]);
        else { fresh.push(vals); pos[rec.record_id] = -1; }
        saved.push(rec.record_id);
      });
      if (fresh.length) sh.getRange(Math.max(sh.getLastRow(), 1) + 1, 1, fresh.length, head.length).setValues(fresh);
    });

    // 2b) Tính lại Pass/Fail/NIL của các ca liên quan từ LOG (gộp kết quả của mọi người phụ trách)
    const touched = {};
    (b.hosos || []).forEach((h) => { touched[h.hoso_id] = 1; });
    Object.keys(byYear).forEach((y) => byYear[y].forEach((r) => { touched[r.hoso_id] = 1; }));
    Object.keys(touched).forEach((id) => {
      const r = hmap[id];
      if (!r) return;
      const sh = dataTab_(yearOf_(r.shift_date), 'LOG', false);
      if (!sh || sh.getLastRow() < 2) return;
      const head = ensureHeaders_(sh, DATA.LOG);
      const hc = head.indexOf('hoso_id') + 1, sc = head.indexOf('status') + 1;
      const cnt = { Pass: 0, Fail: 0, NIL: 0 };
      sh.getRange(2, hc, sh.getLastRow() - 1, 1).createTextFinder(id).matchEntireCell(true).findAll()
        .forEach((c) => { const v = String(sh.getRange(c.getRow(), sc).getValues()[0][0]); if (cnt[v] !== undefined) cnt[v]++; });
      r.pass = cnt.Pass; r.fail = cnt.Fail; r.nil = cnt.NIL; r._dirty = true;
    });
    save_(hs);

    // 3) Phát hiện → FINDINGS theo năm
    const fy = {};
    (b.findings || []).forEach((f) => { (fy[yearOf_(f.shift_date)] = fy[yearOf_(f.shift_date)] || []).push(f); });
    Object.keys(fy).forEach((y) => {
      const t = table_(dataTab_(y, 'FINDINGS', true), DATA.FINDINGS);
      fy[y].forEach((f) => {
        let r = t.rows.find((x) => x.finding_id === f.finding_id);
        if (!r) {
          const err = canWrite(f.hoso_id, f.part);
          if (err && !(isMgr)) { rejected.push({ id: f.finding_id, error: err }); return; }
          r = { finding_id: f.finding_id, reported_by: f.reported_by || me.vaeco_id, reported_name: f.reported_name || me.full_name, reported_at: f.reported_at || now_() };
          t.rows.push(r);
        } else if (!isMgr && normId_(r.reported_by) !== normId_(me.vaeco_id)) {
          rejected.push({ id: f.finding_id, error: 'Chỉ người báo cáo hoặc U1/U2 được sửa phát hiện' }); return;
        }
        ['record_id', 'hoso_id', 'shift_date', 'shift_code', 'team', 'zone_code', 'aircraft', 'part', 'item_id', 'item_content', 'title',
          'description', 'location', 'risk_level', 'stop_work', 'form2101_ref', 'performed_by', 'corrective_action', 'fix_owner']
          .forEach((k) => { if (f[k] !== undefined) r[k] = f[k]; });
        [1, 2].forEach((n) => {
          const p = (f.photos || []).find((x) => Number(x.slot) === n);
          if (p) { r['photo' + n + '_id'] = p.file_id || ''; r['photo' + n + '_url'] = p.file_id ? driveUrl_(p.file_id) : ''; r['photo' + n + '_info'] = JSON.stringify(p.info || {}); }
          else if (f.photos) { r['photo' + n + '_id'] = ''; r['photo' + n + '_url'] = ''; r['photo' + n + '_info'] = ''; }
        });
        setFixStatus_(r, f.fix_status || r.fix_status || 'OPEN', me);
        r.updated_by = me.vaeco_id; r.updated_at = now_(); r._dirty = true;
        saved.push(f.finding_id);
      });
      save_(t);
    });
    return { ok: true, saved: saved, rejected: rejected };
  } finally { lock.releaseLock(); }
}

function setFixStatus_(r, st, me) {
  st = ['OPEN', 'IN_PROGRESS', 'CLOSED'].indexOf(st) >= 0 ? st : 'OPEN';
  if (st === 'CLOSED' && r.fix_status !== 'CLOSED') { r.closed_at = now_(); r.closed_by = me.vaeco_id; }
  if (st !== 'CLOSED') { r.closed_at = ''; r.closed_by = ''; }
  r.fix_status = st;
}
function driveUrl_(id) { return 'https://drive.google.com/file/d/' + id + '/view'; }

function reopenPart_(b, me) {
  const t = table_(hosoSheet_(), HOSO);
  const r = t.rows.find((x) => x.hoso_id === b.hoso_id);
  if (!r) throw new Error('Không tìm thấy hồ sơ');
  const p = b.part === 'ATVSLD' ? 'atvsl' : 'sag';
  r[p + '_status'] = 'draft'; r[p + '_submitted_at'] = ''; r.status = 'draft';
  r.updated_by = me.vaeco_id; r.updated_at = now_(); r._dirty = true;
  save_(t);
  audit_(me, 'reopenPart', b.hoso_id, b.part);
  return { ok: true, hoso: pub_(r) };
}

/* ============================ ẢNH (Google Drive) ============================ */

function uploadPhoto_(b, me) {
  if (!b.finding_id || !/^FD_[A-Za-z0-9_]+$/.test(b.finding_id)) throw new Error('Mã phát hiện không hợp lệ');
  const bytes = Utilities.base64Decode(String(b.data || ''));
  if (!bytes.length) throw new Error('Ảnh rỗng');
  if (bytes.length > PHOTO_MAX_BYTES) throw new Error('Ảnh quá lớn (' + Math.round(bytes.length / 1024) + ' KB)');
  const mime = /^image\/(jpeg|webp|png)$/.test(b.mime) ? b.mime : 'image/jpeg';
  const ext = mime.split('/')[1].replace('jpeg', 'jpg');
  const d = String(b.shift_date || ymd_());
  const folder = child_(child_(child_(child_(child_(rootFolder_(), 'Anh_Phat_Hien'), 'Nam_' + d.slice(0, 4)), 'Thang_' + d.slice(5, 7)),
    String(b.team || 'NA').replace(/[\\/:*?"<>|]/g, '')), String(b.zone_code || 'NA').replace(/[\\/:*?"<>|]/g, ''));
  const name = b.finding_id + '_' + (Number(b.slot) || 1) + '.' + ext;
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
  // chỉ trả ảnh nằm trong thư mục ảnh của hệ thống
  let p = f.getParents(), ok = false, depth = 0;
  const root = rootFolder_().getId();
  while (p.hasNext() && depth < 7) { const fo = p.next(); if (fo.getId() === root) { ok = true; break; } p = fo.getParents(); depth++; }
  if (!ok) throw new Error('Không có quyền xem ảnh này');
  const blob = f.getBlob();
  let info = {};
  try { info = JSON.parse(f.getDescription() || '{}'); } catch (e) { /* bỏ qua */ }
  return { ok: true, mime: blob.getContentType(), data: Utilities.base64Encode(blob.getBytes()), info: info, name: f.getName() };
}

/* ============================ PHÁT HIỆN ============================ */

function yearsInRange_(from, to) {
  const y1 = yearOf_(from), y2 = yearOf_(to), out = [];
  for (let y = y1; y <= y2; y++) out.push(y);
  return out;
}
function findingsBetween_(from, to) {
  let out = [];
  yearsInRange_(from, to).forEach((y) => {
    const sh = dataTab_(y, 'FINDINGS', false);
    if (!sh) return;
    out = out.concat(table_(sh, DATA.FINDINGS).rows.filter((r) => r.shift_date >= from && r.shift_date <= to).map(pub_));
  });
  return out;
}

function listFindings_(b, me) {
  const to = b.date_to || ymd_();
  const from = b.date_from || addDays_(to, -365);
  let rows = findingsBetween_(from, to);
  if (b.status && b.status !== 'ALL') rows = rows.filter((r) => (b.status === 'NOT_CLOSED' ? r.fix_status !== 'CLOSED' : r.fix_status === b.status));
  if (b.team) rows = rows.filter((r) => r.team === b.team);
  if (b.zone_code) rows = rows.filter((r) => r.zone_code === b.zone_code);
  if (b.risk_level) rows = rows.filter((r) => r.risk_level === b.risk_level);
  if (b.part) rows = rows.filter((r) => r.part === b.part);
  if (b.mine) rows = rows.filter((r) => normId_(r.reported_by) === normId_(me.vaeco_id));
  rows.sort((a, c) => (String(a.reported_at) < String(c.reported_at) ? 1 : -1));
  return { ok: true, findings: rows.slice(0, Number(b.limit) || 300), total: rows.length };
}

function updateFinding_(b, me) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const t = table_(dataTab_(yearOf_(b.shift_date), 'FINDINGS', true), DATA.FINDINGS);
    const r = t.rows.find((x) => x.finding_id === b.finding_id);
    if (!r) throw new Error('Không tìm thấy phát hiện (có thể chưa đồng bộ)');
    const isMgr = me.role === 'U1' || me.role === 'U2';
    if (!isMgr && normId_(r.reported_by) !== normId_(me.vaeco_id)) throw new Error('FORBIDDEN: Chỉ người báo cáo hoặc U1/U2 được cập nhật phát hiện này');
    const p = b.patch || {};
    ['corrective_action', 'fix_owner', 'risk_level', 'description', 'title', 'location', 'form2101_ref'].forEach((k) => { if (p[k] !== undefined) r[k] = p[k]; });
    const before = r.fix_status;
    if (p.fix_status) setFixStatus_(r, p.fix_status, me);
    r.updated_by = me.vaeco_id; r.updated_at = now_(); r._dirty = true;
    save_(t);
    if (before !== r.fix_status) audit_(me, 'updateFinding', r.finding_id, before + ' → ' + r.fix_status);
    return { ok: true, finding: pub_(r) };
  } finally { lock.releaseLock(); }
}

/* ============================ TRA CỨU & TỔNG QUAN ============================ */

function filterHoso_(b) {
  const to = b.date_to || ymd_();
  const from = b.date_from || addDays_(to, -30);
  let rows = table_(hosoSheet_(), HOSO).rows.filter((r) => r.shift_date >= from && r.shift_date <= to);
  if (b.team) rows = rows.filter((r) => r.team === b.team);
  if (b.zone_code) rows = rows.filter((r) => r.zone_code === b.zone_code);
  if (b.shift_code) rows = rows.filter((r) => r.shift_code === b.shift_code);
  if (b.aircraft) rows = rows.filter((r) => String(r.aircraft || '').toUpperCase().indexOf(String(b.aircraft).toUpperCase()) >= 0);
  if (b.vaeco_id) rows = rows.filter((r) => normId_(r.atvsl_vaeco_id) === normId_(b.vaeco_id) || normId_(r.sag_vaeco_id) === normId_(b.vaeco_id));
  if (b.status) rows = rows.filter((r) => r.status === b.status);
  return { from: from, to: to, rows: rows.map(pub_) };
}

function lookup_(b) {
  const f = filterHoso_(b);
  f.rows.sort((a, c) => (a.shift_date + a.shift_code < c.shift_date + c.shift_code ? 1 : -1));
  return { ok: true, hosos: f.rows.slice(0, 300), total: f.rows.length };
}

function hosoDetail_(b) {
  const y = yearOf_(b.shift_date);
  const recs = [];
  const sh = dataTab_(y, 'LOG', false);
  if (sh && sh.getLastRow() > 1) {
    const head = ensureHeaders_(sh, DATA.LOG);
    const col = head.indexOf('hoso_id') + 1;
    const cells = sh.getRange(2, col, sh.getLastRow() - 1, 1).createTextFinder(b.hoso_id).matchEntireCell(true).findAll();
    cells.forEach((c) => {
      const v = sh.getRange(c.getRow(), 1, 1, head.length).getValues()[0];
      const o = {};
      head.forEach((h, i) => { if (h) o[h] = cellText_(v[i], h); });
      recs.push(o);
    });
  }
  const fs = dataTab_(y, 'FINDINGS', false);
  const findings = fs ? table_(fs, DATA.FINDINGS).rows.filter((r) => r.hoso_id === b.hoso_id).map(pub_) : [];
  const h = table_(hosoSheet_(), HOSO).rows.find((r) => r.hoso_id === b.hoso_id);
  return { ok: true, hoso: h ? pub_(h) : null, records: recs, findings: findings };
}

function dashboard_(b) {
  const f = filterHoso_(b);
  const H = f.rows;
  const sum = (k) => H.reduce((a, r) => a + (Number(r[k]) || 0), 0);
  let F = findingsBetween_(f.from, f.to);
  if (b.team) F = F.filter((r) => r.team === b.team);
  if (b.zone_code) F = F.filter((r) => r.zone_code === b.zone_code);
  if (b.shift_code) F = F.filter((r) => r.shift_code === b.shift_code);
  const zones = {};
  H.forEach((r) => {
    const k = r.team + '|' + r.zone_code;
    const z = zones[k] || (zones[k] = { team: r.team, zone_code: r.zone_code, sub_group: r.sub_group, hosos: 0, submitted: 0, total: 0, done: 0, fail: 0 });
    z.hosos++; if (r.status === 'submitted') z.submitted++;
    z.total += (Number(r.atvsl_total) || 0) + (Number(r.sag_total) || 0);
    z.done += (Number(r.atvsl_done) || 0) + (Number(r.sag_done) || 0);
    z.fail += Number(r.fail) || 0;
  });
  const risk = {};
  ['Nghiêm trọng', 'Cao', 'Trung bình', 'Thấp'].forEach((k) => { risk[k] = { open: 0, closed: 0 }; });
  const hira = { ATVSLD: { total: 0, open: 0 }, SAG: { total: 0, open: 0 } };
  F.forEach((r) => {
    const k = risk[r.risk_level] ? r.risk_level : 'Trung bình';
    if (r.fix_status === 'CLOSED') risk[k].closed++; else risk[k].open++;
    const p = hira[r.part] ? r.part : 'ATVSLD';
    hira[p].total++; if (r.fix_status !== 'CLOSED') hira[p].open++;
  });
  const pass = sum('pass'), fail = sum('fail');
  const closed = F.filter((r) => r.fix_status === 'CLOSED').length;
  return {
    ok: true, from: f.from, to: f.to,
    kpi: {
      hosos: H.length, submitted: H.filter((r) => r.status === 'submitted').length, pass: pass, fail: fail, nil: sum('nil'),
      compliance: pass + fail ? pass / (pass + fail) : null,
      findings: F.length, open: F.length - closed, closed: closed, closure: F.length ? closed / F.length : null,
      stop_work: F.filter((r) => truthy_(r.stop_work)).length,
    },
    zones: Object.keys(zones).sort().map((k) => zones[k]), risk: risk, hira: hira,
  };
}

function exportData_(b) {
  const f = filterHoso_(b);
  if (b.type === 'hoso') return { ok: true, rows: f.rows };
  if (b.type === 'findings') {
    let F = findingsBetween_(f.from, f.to);
    if (b.team) F = F.filter((r) => r.team === b.team);
    if (b.zone_code) F = F.filter((r) => r.zone_code === b.zone_code);
    return { ok: true, rows: F };
  }
  if (b.type === 'detail') {
    const ids = {};
    f.rows.forEach((r) => { ids[r.hoso_id] = 1; });
    let out = [];
    yearsInRange_(f.from, f.to).forEach((y) => {
      const sh = dataTab_(y, 'LOG', false);
      if (!sh || sh.getLastRow() < 2) return;
      const head = ensureHeaders_(sh, DATA.LOG);
      const dcol = head.indexOf('shift_date');
      const n = sh.getLastRow() - 1;
      const dates = sh.getRange(2, dcol + 1, n, 1).getValues().map((x) => String(cellText_(x[0], 'shift_date')));
      let lo = -1, hi = -1;
      dates.forEach((d, i) => { if (d >= f.from && d <= f.to) { if (lo < 0) lo = i; hi = i; } });
      if (lo < 0) return;
      const vals = sh.getRange(lo + 2, 1, hi - lo + 1, head.length).getValues();
      vals.forEach((v) => {
        const o = {};
        head.forEach((h, i) => { if (h) o[h] = cellText_(v[i], h); });
        if (ids[o.hoso_id]) out.push(o);
      });
    });
    if (out.length > 30000) out = out.slice(0, 30000);
    return { ok: true, rows: out };
  }
  throw new Error('Loại báo cáo không hợp lệ');
}

/* ============================ DỮ LIỆU (U1/U2) ============================ */

function saveRow_(b, me) {
  const def = EDITABLE[b.table];
  if (!def) throw new Error('Bảng không được phép sửa');
  if (def.roles.indexOf(me.role) < 0) throw new Error('FORBIDDEN: ' + me.role + ' không được sửa bảng ' + b.table);
  const row = b.row || {};
  def.key.forEach((k) => { if (!String(row[k] || '').trim()) throw new Error('Thiếu ' + k); });
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const t = cfg_(b.table);
    const match = (r) => def.key.every((k) => String(r[k]).trim() === String(row[k]).trim());
    let r = t.rows.find(match);
    const isNew = !r;
    if (isNew && b.mode === 'edit') throw new Error('Không tìm thấy dòng để sửa');
    if (!isNew && b.mode === 'add') throw new Error('Mã đã tồn tại: ' + def.key.map((k) => row[k]).join(' / '));
    if (!r) { r = {}; t.rows.push(r); }
    const before = JSON.stringify(pub_(r));
    CFG[b.table].forEach((k) => { if (row[k] !== undefined && ['last_alert'].indexOf(k) < 0) r[k] = row[k]; });
    r._dirty = true;
    save_(t);
    audit_(me, isNew ? 'add' + b.table : 'edit' + b.table, def.key.map((k) => r[k]).join(' / '), isNew ? JSON.stringify(pub_(r)) : before + ' → ' + JSON.stringify(pub_(r)));
    return { ok: true, row: pub_(r) };
  } finally { lock.releaseLock(); }
}

/* ============================ NGƯỜI DÙNG (U1) ============================ */

function listUsers_() {
  const rows = cfg_('USERS').rows.map((u) => ({
    vaeco_id: u.vaeco_id, full_name: u.full_name, dept: u.dept, team: u.team, sub_group: u.sub_group, job_title: u.job_title,
    role: u.role, active: truthy_(u.active), phone: u.phone, note: u.note, must_change: truthy_(u.must_change),
    temp_password: truthy_(u.must_change) && u.role !== 'U1' ? u.temp_password : '',
    has_password: !!u.pw_hash, locked: !!(u.locked_until && new Date(u.locked_until).getTime() > Date.now()),
    last_login: u.last_login, updated_by: u.updated_by, updated_at: u.updated_at,
  }));
  return { ok: true, users: rows, default_password: DEFAULT_PASSWORD };
}

function saveUser_(b, me) {
  const x = b.user || {};
  const id = normId_(x.vaeco_id);
  if (!/^[A-Z0-9]{3,20}$/.test(id)) throw new Error('VAECO ID không hợp lệ');
  if (!String(x.full_name || '').trim()) throw new Error('Nhập họ tên');
  const role = x.role || 'U3';
  if (['U2', 'U3'].indexOf(role) < 0) throw new Error('U1 chỉ được tạo/sửa tài khoản U2 hoặc U3. Tài khoản U1 do chủ sở hữu Google Sheet quản lý.');
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const t = cfg_('USERS');
    let u = t.rows.find((r) => normId_(r.vaeco_id) === id);
    if (u && u.role === 'U1') throw new Error('Không được sửa tài khoản U1 khác');
    if (u && b.mode === 'add') throw new Error('VAECO ID đã tồn tại: ' + id);
    let temp = '';
    const isNew = !u;
    if (!u) { u = { vaeco_id: id, token_ver: 0 }; t.rows.push(u); }
    ['full_name', 'dept', 'team', 'sub_group', 'job_title', 'phone', 'note'].forEach((k) => { if (x[k] !== undefined) u[k] = String(x[k]).trim(); });
    const roleChanged = u.role && u.role !== role;
    u.role = role;
    const wasActive = truthy_(u.active);
    u.active = x.active === undefined ? true : !!x.active;
    if (isNew || !u.pw_hash) { temp = DEFAULT_PASSWORD; setPassword_(u, temp, false); }
    if (roleChanged || (wasActive && !u.active)) u.token_ver = (Number(u.token_ver) || 0) + 1;
    u.updated_by = me.vaeco_id; u.updated_at = now_(); u._dirty = true;
    save_(t);
    dropUserCache_(id);
    audit_(me, isNew ? 'addUser' : 'editUser', id, { role: u.role, active: u.active, team: u.team });
    return { ok: true, user: { vaeco_id: id, full_name: u.full_name, role: u.role, active: u.active }, temp_password: temp };
  } finally { lock.releaseLock(); }
}

function resetPassword_(b, me) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const f = findUser_(b.vaeco_id);
    if (!f.u) throw new Error('Không tìm thấy người dùng');
    if (['U2', 'U3'].indexOf(f.u.role) < 0) throw new Error('U1 chỉ cấp lại mật khẩu cho U2 và U3');
    const temp = DEFAULT_PASSWORD;
    setPassword_(f.u, temp, false);
    f.u.updated_by = me.vaeco_id; f.u.updated_at = now_();
    save_(f.t);
    dropUserCache_(f.u.vaeco_id);
    audit_(me, 'resetPassword', f.u.vaeco_id, 'Đặt lại mật khẩu mặc định');
    return { ok: true, vaeco_id: f.u.vaeco_id, temp_password: temp };
  } finally { lock.releaseLock(); }
}

function unlockUser_(b, me) {
  const f = findUser_(b.vaeco_id);
  if (!f.u) throw new Error('Không tìm thấy người dùng');
  if (['U2', 'U3'].indexOf(f.u.role) < 0) throw new Error('Chỉ mở khóa U2/U3');
  f.u.failed = 0; f.u.locked_until = ''; f.u._dirty = true;
  save_(f.t);
  audit_(me, 'unlockUser', f.u.vaeco_id, '');
  return { ok: true };
}

function auditLog_(b) {
  const t = cfg_('AUDIT_LOG');
  const rows = t.rows.slice(-Math.min(Number(b.limit) || 300, 1000)).reverse().map(pub_);
  return { ok: true, rows: rows };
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
function fmtVn_(ymd) { const p = String(ymd).split('-'); return p[2] + '/' + p[1]; }
function shiftText_(code, shifts) {
  const s = shifts.find((x) => x.code === code) || {};
  const tm = s.start && s.end ? ' (' + s.start + '–' + s.end + ')' : '';
  return (s.label || ('Ca ' + code)) + tm;
}
function partsFor_(a, id) {
  const x = normId_(id), at = normId_(a.atvsl_vaeco_id) === x, sg = normId_(a.sag_vaeco_id) === x;
  return at && sg ? 'SAG và ATVSLĐ' : at ? 'ATVSLĐ' : sg ? 'SAG' : '';
}
function asgLine_(a, id, shifts) {
  return shiftText_(a.shift_code, shifts) + ' · ' + a.team + ' · ' + zoneTxt_(a.zone_code) + (a.aircraft ? ' · Tàu ' + a.aircraft : '') + ' · phụ trách ' + partsFor_(a, id);
}
function zoneTxt_(z) { return /^zone/i.test(String(z)) ? String(z) : 'Zone ' + z; }
function peopleOf_(a) { return [a.atvsl_vaeco_id, a.sag_vaeco_id].map(normId_).filter((v, i, arr) => v && arr.indexOf(v) === i); }

/** Gom thông báo phân công theo người. changes: [{a: phân công sau khi lưu, before: danh sách người trước khi lưu, removed: bool}] */
function assignmentPushes_(changes) {
  const today = ymd_();
  const shifts = cfg_('SHIFTS').rows;
  const by = {};
  changes.forEach((c) => {
    const a = c.a;
    if (!a || String(a.shift_date) < today) return;
    const now = c.removed ? [] : peopleOf_(a);
    now.filter((p) => (c.before || []).indexOf(p) < 0).forEach((p) => { (by[p] = by[p] || { add: [], del: [] }).add.push(a); });
    (c.before || []).filter((p) => now.indexOf(p) < 0).forEach((p) => { (by[p] = by[p] || { add: [], del: [] }).del.push(a); });
  });
  const msgs = [];
  Object.keys(by).forEach((p) => {
    const g = by[p];
    if (g.add.length) {
      const d = g.add[0].shift_date, same = g.add.every((a) => a.shift_date === d);
      msgs.push({
        to: p, tag: 'asg-' + p + '-' + d,
        title: g.add.length === 1 ? 'Phân công ca ngày ' + fmtVn_(d) : 'Có ' + g.add.length + ' ca mới được phân công',
        body: g.add.map((a) => (same && g.add.length === 1 ? '' : fmtVn_(a.shift_date) + ' · ') + asgLine_(a, p, shifts)).join('\n'),
        url: './?date=' + d,
      });
    }
    if (g.del.length) {
      msgs.push({
        to: p, tag: 'asg-del-' + p + '-' + g.del[0].shift_date,
        title: 'Đã hủy phân công',
        body: g.del.map((a) => fmtVn_(a.shift_date) + ' · ' + shiftText_(a.shift_code, shifts) + ' · ' + zoneTxt_(a.zone_code)).join('\n'),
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
  const res = pushSend_([{ to: me.vaeco_id, title: 'Thông báo thử', body: 'Máy này sẽ nhận lịch ca SAG/ATVSLĐ của ' + me.full_name + '.', url: './', tag: 'test' }]);
  return { ok: true, sent: res.sent, failed: res.failed, devices: res.devices };
}

/* ---------- Nhắc lịch 7:00 sáng ---------- */
/** Chạy bởi trigger đúng 7:00: nhắc mọi người có ca trong ngày. */
function pushMorning() {
  const today = ymd_();
  const P = props_();
  try {
    if (P.getProperty('PUSH_MORNING_DONE') === today) return;
    P.setProperty('PUSH_MORNING_DONE', today);
    const shifts = cfg_('SHIFTS').rows;
    const by = {};
    cfg_('ASSIGNMENTS').rows.filter((a) => truthy_(a.active) && a.shift_date === today)
      .forEach((a) => peopleOf_(a).forEach((p) => { (by[p] = by[p] || []).push(a); }));
    const msgs = Object.keys(by).map((p) => ({
      to: p, tag: 'morning-' + today, url: './?date=' + today,
      title: 'Lịch kiểm tra SAG/ATVSLĐ hôm nay ' + fmtVn_(today),
      body: by[p].map((a) => asgLine_(a, p, shifts)).join('\n'),
    }));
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

/* ============================ CÀI ĐẶT (chạy 1 lần từ trình soạn thảo) ============================ */

function setup() {
  const ss = configSS_();
  props_().setProperty('CONFIG_ID', ss.getId());
  Object.keys(CFG).forEach((name) => {
    const sh = ss.getSheetByName(name) || ss.insertSheet(name);
    ensureHeaders_(sh, CFG[name]);
    sh.setFrozenRows(1);
  });
  // Cấp mật khẩu mặc định cho người chưa có mật khẩu
  const t = cfg_('USERS');
  let n = 0;
  t.rows.forEach((u) => {
    u.vaeco_id = normId_(u.vaeco_id);
    if (!u.role) { u.role = 'U3'; u._dirty = true; }
    if (u.active === '' || u.active === undefined) { u.active = true; u._dirty = true; }
    if (!u.pw_hash && u.vaeco_id) { setPassword_(u, DEFAULT_PASSWORD, false); n++; }
  });
  save_(t);
  secret_();
  rootFolder_();
  hosoSheet_();
  dataBook_(yearOf_(ymd_()), true);
  installTriggers();
  Logger.log('Đã cấp mật khẩu mặc định ' + DEFAULT_PASSWORD + ' cho ' + n + ' tài khoản.');
  Logger.log('Thư mục ảnh: ' + rootFolder_().getUrl());
  Logger.log('Sổ hồ sơ 5 năm: ' + hosoSheet_().getParent().getUrl());
  Logger.log('Dữ liệu năm nay: ' + dataBook_(yearOf_(ymd_()), true).getUrl());
  Logger.log('Tiếp theo: Triển khai → Tùy chọn triển khai mới → Ứng dụng web (Thực thi: Tôi · Ai có quyền: Bất kỳ ai).');
}

/** Chủ sở hữu Sheet dùng khi U1 quên mật khẩu: sửa ID rồi bấm Run → mật khẩu về DEFAULT_PASSWORD. */
function adminResetPassword() {
  const ID = 'VAE00000'; // ← sửa thành VAECO ID cần cấp lại
  const f = findUser_(ID);
  if (!f.u) throw new Error('Không tìm thấy ' + ID);
  setPassword_(f.u, DEFAULT_PASSWORD, false);
  save_(f.t);
  dropUserCache_(f.u.vaeco_id);
  Logger.log('Đã đặt mật khẩu của ' + f.u.vaeco_id + ' về ' + DEFAULT_PASSWORD);
}

/** Chạy 1 lần từ trình soạn thảo: đưa mật khẩu của MỌI tài khoản về DEFAULT_PASSWORD, không bắt buộc đổi, mở khóa.
 *  Mọi phiên đăng nhập cũ bị hủy (người dùng đăng nhập lại bằng mật khẩu mặc định). */
function datMatKhauMacDinhTatCa() {
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const t = cfg_('USERS');
    let n = 0;
    t.rows.forEach((u) => {
      if (!u.vaeco_id) return;
      setPassword_(u, DEFAULT_PASSWORD, false);
      n++;
    });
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
  ScriptApp.newTrigger('checkEquipment').timeBased().everyDays(1).atHour(7).inTimezone(TZ).create();
  ScriptApp.newTrigger('pushSchedule').timeBased().everyDays(1).atHour(4).inTimezone(TZ).create(); // bảo đảm luôn có lịch nhắc 7:00
  vapid_();
  Logger.log('Đã hẹn nhắc lịch lúc ' + Utilities.formatDate(pushSchedule(), TZ, 'HH:mm dd/MM/yyyy'));
}

/* ============================ BÁO CÁO THÁNG (Form 2100) & KHÓA SỔ ============================ */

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
  const from = ym + '-01', to = ym + '-31';
  const d = dashboard_({ date_from: from, date_to: to });
  const F = findingsBetween_(from, to);
  let repId = props_().getProperty('REPORT_ID');
  if (!repId) {
    const r = SpreadsheetApp.create('VAECO_ATVSLD_SAG_BAO_CAO_THANG_Form2100');
    repId = r.getId(); moveToRoot_(repId);
    props_().setProperty('REPORT_ID', repId);
  }
  const rep = SpreadsheetApp.openById(repId);
  const sh = rep.getSheetByName(ym) || rep.insertSheet(ym, 0);
  sh.clear();
  const k = d.kpi;
  const pct = (v) => (v === null ? '' : v);
  const rows = [
    ['Tổng hợp checklist ATVSLĐ & SAG tháng ' + ym + ' (số liệu lập báo cáo an toàn tháng – Form 2100)'],
    ['Cập nhật ' + now_()],
    [],
    ['Chỉ số', 'Giá trị'],
    ['Số hồ sơ ca', k.hosos], ['Ca đã nộp', k.submitted], ['Lượt Pass', k.pass], ['Lượt Fail', k.fail], ['Lượt NIL', k.nil],
    ['Tỷ lệ tuân thủ', pct(k.compliance)], ['Tổng phát hiện', k.findings], ['Phát hiện đã đóng', k.closed], ['Tỷ lệ đóng lỗi', pct(k.closure)],
    ['Yêu cầu ngừng việc', k.stop_work],
    [],
    ['Đội', 'Zone', 'Hồ sơ', 'Đã nộp', 'Mục đã chấm', 'Tổng mục', 'Fail'],
  ].concat(d.zones.map((z) => [z.team, z.zone_code, z.hosos, z.submitted, z.done, z.total, z.fail]));
  rows.forEach((r, i) => { if (r.length) sh.getRange(i + 1, 1, 1, r.length).setValues([r]); });
  sh.getRange(1, 1).setFontWeight('bold').setFontSize(13);
  sh.getRange('B10').setNumberFormat('0.0%'); sh.getRange('B13').setNumberFormat('0.0%');
  const start = rows.length + 2;
  const fh = ['Mã phát hiện', 'Ngày', 'Ca', 'Đội', 'Zone', 'Loại', 'Tiêu đề', 'Mô tả', 'Rủi ro', 'Trạng thái', 'Biện pháp', 'Form 2101', 'Người báo cáo', 'Ảnh 1', 'Ảnh 2'];
  sh.getRange(start, 1, 1, fh.length).setValues([fh]).setFontWeight('bold');
  if (F.length) sh.getRange(start + 1, 1, F.length, fh.length).setValues(F.map((r) => [r.finding_id, r.shift_date, r.shift_code, r.team, r.zone_code,
    r.part === 'SAG' ? 'SAG' : 'AVSLĐ', r.title, r.description, r.risk_level, r.fix_status, r.corrective_action, r.form2101_ref, r.reported_name || r.reported_by, r.photo1_url, r.photo2_url]));
}

/* ---------- ĐÓNG GÓI DỮ LIỆU THEO NĂM ----------
 * Mỗi năm một file dữ liệu riêng (VAECO_ATVSLD_SAG_DATA_<năm>), tự tạo khi có kết quả đầu tiên của năm.
 * Ngày 15/01 (chờ máy offline gửi nốt dữ liệu cuối năm), năm cũ được đóng gói vào Drive:
 *   VAECO_ATVSLD_SAG_Drive / Luu_tru / Nam_<năm> /
 *     ├─ VAECO_ATVSLD_SAG_DATA_<năm> (Lưu trữ – chỉ đọc): LOG, FINDINGS, ASSIGNMENTS, AUDIT_LOG, BC_<tháng>, TONG_KET
 *     └─ Anh_Phat_Hien_<năm> (ảnh của năm)
 * Phân công và nhật ký của năm cũ được chuyển khỏi file cấu hình để file nhẹ lại. Link ảnh và tra cứu vẫn dùng được. */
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
    log.push('Phân công chuyển sang lưu trữ: ' + moveRows_('ASSIGNMENTS', (r) => inYear(r.shift_date), ss));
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
  const rows = [['Tổng kết kiểm tra ATVSLĐ & SAG năm ' + year], ['Đóng gói lúc ' + now_()], [],
    ['Kỳ', 'Hồ sơ ca', 'Ca đã nộp', 'Pass', 'Fail', 'NIL', 'Tỷ lệ tuân thủ', 'Phát hiện', 'Đã đóng', 'Tỷ lệ đóng lỗi', 'Ngừng việc']];
  const line = (label, from, to) => {
    const k = dashboard_({ date_from: from, date_to: to }).kpi;
    return [label, k.hosos, k.submitted, k.pass, k.fail, k.nil, k.compliance === null ? '' : k.compliance, k.findings, k.closed, k.closure === null ? '' : k.closure, k.stop_work];
  };
  rows.push(line('Cả năm', year + '-01-01', year + '-12-31'));
  for (let m = 1; m <= 12; m++) { const mm = ('0' + m).slice(-2); rows.push(line('Tháng ' + mm, year + '-' + mm + '-01', year + '-' + mm + '-31')); }
  rows.forEach((r, i) => { if (r.length) sh.getRange(i + 1, 1, 1, r.length).setValues([r]); });
  sh.getRange(1, 1).setFontWeight('bold').setFontSize(13);
  sh.getRange(4, 1, 1, 11).setFontWeight('bold').setBackground('#00566E').setFontColor('#ffffff');
  sh.getRange(5, 7, 13, 1).setNumberFormat('0.0%'); sh.getRange(5, 10, 13, 1).setNumberFormat('0.0%');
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

/* ============================ THIẾT BỊ YCNN: CẢNH BÁO HẠN KIỂM ĐỊNH ============================ */

function checkEquipment() {
  const t = cfg_('EQUIPMENT');
  const today = new Date(ymd_() + 'T00:00:00+07:00');
  const fallback = props_().getProperty('ALERT_EMAIL') || Session.getEffectiveUser().getEmail();
  const byMail = {};
  t.rows.forEach((r) => {
    if (r.active !== '' && !truthy_(r.active)) return;
    if (!r.inspection_due) return;
    const days = Math.round((new Date(String(r.inspection_due).slice(0, 10) + 'T00:00:00+07:00') - today) / 864e5);
    if ([30, 15, 7, 3, 1, 0].indexOf(days) < 0 && !(days < 0 && (-days) % 7 === 0)) return;
    const to = String(r.owner_email || fallback);
    (byMail[to] = byMail[to] || []).push({ r: r, days: days });
  });
  Object.keys(byMail).forEach((to) => {
    const list = byMail[to];
    MailApp.sendEmail({
      to: to,
      subject: '[ATVSLĐ] Cảnh báo hạn kiểm định thiết bị YCNN (' + list.length + ')',
      body: 'Thiết bị có yêu cầu nghiêm ngặt về ATVSLĐ sắp/đã hết hạn kiểm định:\n\n' + list.map((x) => '• ' + x.r.equip_id + ' – ' + x.r.name + ' (' + x.r.team + ' / ' + x.r.zone_code + '): hạn ' + x.r.inspection_due + ' – ' + (x.days < 0 ? 'QUÁ HẠN ' + (-x.days) + ' ngày' : x.days === 0 ? 'HẾT HẠN HÔM NAY' : 'còn ' + x.days + ' ngày')).join('\n') +
        '\n\nKhông đưa thiết bị quá hạn vào sử dụng. Sau khi kiểm định lại, cập nhật hạn trong app (Quản trị → Dữ liệu → Thiết bị YCNN).',
    });
    list.forEach((x) => { x.r.last_alert = now_(); x.r._dirty = true; });
  });
  save_(t);
}
