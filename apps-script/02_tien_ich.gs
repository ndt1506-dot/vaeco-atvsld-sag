/* 02_tien_ich.gs – Tiện ích dùng chung: mở sổ, đọc/ghi tab, ngày giờ, bộ nhớ đệm, nhật ký AUDIT_LOG. */

/* ============================ TIỆN ÍCH ============================ */

function props_() { return PropertiesService.getScriptProperties(); }
function now_() { return Utilities.formatDate(new Date(), TZ, "yyyy-MM-dd'T'HH:mm:ssXXX"); }
function ymd_(d) { return Utilities.formatDate(d || new Date(), TZ, 'yyyy-MM-dd'); }
function truthy_(v) { return v === true || /^(true|1|x|yes|có|co)$/i.test(String(v === undefined || v === null ? '' : v).trim()); }
function normId_(v) { return String(v || '').replace(/\s+/g, '').toUpperCase(); }
function sanitize_(v) {
  if (v === null || v === undefined) return '';
  if (typeof v === 'string' && /^[=+\-@]/.test(v)) return "'" + v;
  if (typeof v === 'string' && (/^0\d+$/.test(v) || /^\d{1,2}:\d{2}$/.test(v) || /^\d{4}-\d{2}$/.test(v) || /^\d+$/.test(v) || /^\d+,\d+$/.test(v))) return "'" + v;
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
function cellText_(v, key) {
  if (v instanceof Date) {
    const t = Utilities.formatDate(v, TZ, 'HH:mm:ss');
    if (/date$/.test(key || '') || t === '00:00:00') return Utilities.formatDate(v, TZ, 'yyyy-MM-dd');
    return Utilities.formatDate(v, TZ, "yyyy-MM-dd'T'HH:mm:ssXXX");
  }
  if (typeof v === 'number') return String(v);
  return v;
}
function addDays_(ymd, n) { const d = new Date(ymd + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
/** 1 = Thứ 2 … 7 = Chủ nhật */
function isoDow_(ymd) { const d = new Date(String(ymd).slice(0, 10) + 'T00:00:00Z').getUTCDay(); return d === 0 ? 7 : d; }
const DOW_VN = ['', 'Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7', 'Chủ nhật'];
/** dd/mm/yy */
function fmtVn_(ymd) { const p = String(ymd).split('-'); return p[2] + '/' + p[1] + '/' + String(p[0]).slice(2); }
function isYmd_(s) { return /^\d{4}-\d{2}-\d{2}$/.test(String(s || '')); }
function ymOf_(d) { return String(d || ymd_()).slice(0, 7); }
function addMonths_(ym, n) { let y = Number(ym.slice(0, 4)), m = Number(ym.slice(5, 7)) + n; while (m > 12) { m -= 12; y++; } while (m < 1) { m += 12; y--; } return y + '-' + ('0' + m).slice(-2); }
function daysIn_(ym) { return new Date(Date.UTC(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)), 0)).getUTCDate(); }
function monthsBetween_(from, to) { const out = []; let m = ymOf_(from); const end = ymOf_(to); while (m <= end && out.length < 60) { out.push(m); m = addMonths_(m, 1); } return out; }
function ymLabel_(ym) { return ym.slice(5, 7) + '/' + ym.slice(0, 4); }
function dayOf_(iso) { const d = iso ? new Date(iso) : null; return d && !isNaN(d.getTime()) ? ymd_(d) : ymd_(); }
/** Phiếu chỉ điền trong đúng ngày được phân công (v4.7: ca đêm được đến 60 phút sau giờ hết ca – fillClose_). '' = được. */
function dayRule_(shiftDate, whenIso, workCode) {
  if (ymd_() < shiftDate) return 'Chưa đến ngày ' + fmtVn_(shiftDate) + ' – chỉ điền checklist trong đúng ngày được phân công';
  const w = whenIso ? new Date(whenIso) : new Date();
  const t = isNaN(w.getTime()) ? Date.now() : w.getTime();
  if (moTamPhieu_(shiftDate, t)) return '';
  if (t < dayStart_(shiftDate) || t >= fillClose_(shiftDate, workCode)) return 'Đã qua ngày ' + fmtVn_(shiftDate) + ' – chỉ điền checklist trong đúng ngày được phân công';
  return '';
}
/** Mở tạm phiếu cũ: trong khung giờ này, phiếu có ngày từ tu đến den (đã qua) điền và nộp được. Hết giờ tự khóa lại.
 *  26/12/2026: mở phiếu tháng 12 từ 9:30 đến 17:30 giờ VN. Giữ cùng giá trị với MO_TAM_PHIEU trong js/core/hang_muc.js. */
function moTamPhieu_(shiftDate, t) {
  const M = { tu: '2026-12-01', den: '2026-12-31', mo: '2026-12-26T09:30:00+07:00', dong: '2026-12-26T17:30:00+07:00' };
  return shiftDate >= M.tu && shiftDate <= M.den && t >= new Date(M.mo).getTime() && t < new Date(M.dong).getTime();
}
/** Mốc 0:00 (giờ VN) của một ngày, tính bằng ms. */
function dayStart_(date) { return new Date(date + 'T00:00:00+07:00').getTime(); }
/** Mốc khóa phiếu: hết ngày, hoặc 60 phút sau giờ hết ca nếu ca kết thúc từ nửa đêm trở đi. */
function fillClose_(date, workCode) {
  const s = shiftSpan_(workCode);
  return dayStart_(date) + (s && s[1] >= 1440 ? Math.max(1440, s[1] + NIGHT_GRACE) : 1440) * 60000;
}
function teamSlug_(team) {
  return String(team || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D')
    .replace(/^Doi\s*/i, 'D').replace(/[^A-Za-z0-9]/g, '').toUpperCase() || 'NA';
}
function uniqIds_(a) { const o = []; (a || []).forEach((x) => { const id = normId_(x); if (id && o.indexOf(id) < 0) o.push(id); }); return o; }
const pub_ = (o) => { const r = {}; Object.keys(o).forEach((k) => { if (k.charAt(0) !== '_') r[k] = o[k]; }); return r; };

/* ---------- Bảng: đọc / ghi theo tên cột ---------- */
function ensureHeaders_(sh, required) {
  const lastCol = Math.max(sh.getLastColumn(), 1);
  let head = sh.getRange(1, 1, 1, lastCol).getValues()[0].map((h) => String(h).trim());
  while (head.length && !head[head.length - 1]) head.pop();
  const missing = required.filter((h) => head.indexOf(h) < 0);
  if (missing.length) {
    sh.getRange(1, head.length + 1, 1, missing.length).setValues([missing]).setFontWeight('bold').setBackground('#1B6A87').setFontColor('#ffffff');
    head = head.concat(missing);
  }
  return head;
}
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

/* ---------- File & thư mục ---------- */
function rootFolder_() {
  const id = props_().getProperty(P + 'ROOT_ID');
  if (id) { try { const f = DriveApp.getFolderById(id); if (!f.isTrashed()) return f; } catch (e) { /* tạo lại */ } }
  const f = DriveApp.createFolder(ROOT_FOLDER_NAME);
  props_().setProperty(P + 'ROOT_ID', f.getId());
  return f;
}
/* v4.19: mọi thứ của một tháng nằm gọn trong một thư mục, tháng nào cũng cùng cấu trúc:
 *   VAECO_SAG_ATVSLD/<năm>/<tháng>/<năm>, ví dụ 2027 → 1/2027
 *     Sổ tháng · Ảnh finding/<đội>/<nhánh> · Ảnh khắc phục/<đội>/<nhánh>
 *   Sổ phân tích của năm nằm ngay trong thư mục năm; sổ hệ thống dùng chung nằm ở thư mục gốc. */
const ANH_FINDING = 'Ảnh finding', ANH_KHAC_PHUC = 'Ảnh khắc phục';
function yearFolder_(year) { return child_(rootFolder_(), String(year)); }
function monthName_(ym) { return Number(ym.slice(5, 7)) + '/' + ym.slice(0, 4); }
function monthFolder_(ym) { return child_(yearFolder_(ym.slice(0, 4)), monthName_(ym)); }
/** Tạo sẵn hai thư mục ảnh của tháng để tháng mới mở ra đã đủ cấu trúc. */
function monthTree_(ym) { const f = monthFolder_(ym); child_(f, ANH_FINDING); child_(f, ANH_KHAC_PHUC); return f; }
/** Nơi cất ảnh: loai = ANH_FINDING | ANH_KHAC_PHUC. Tên đội phải nằm ngay trên thư mục nhánh (getPhoto_ dựa vào đó để xét quyền). */
function photoFolder_(ym, loai, team, branch) { return child_(child_(child_(monthFolder_(ym), loai), team), branch); }
function child_(parent, name) { const it = parent.getFoldersByName(name); return it.hasNext() ? it.next() : parent.createFolder(name); }
function styleHead_(sh, n) {
  sh.getRange(1, 1, 1, n).setFontWeight('bold').setBackground('#1B6A87').setFontColor('#ffffff');
  sh.setFrozenRows(1);
}
/* Bộ nhớ tạm trong 1 lần chạy – tránh mở lại sổ / đọc lại bảng cấu hình nhiều lần */
const MEMO = {};
function configSS_() {
  if (MEMO.cfgSS) return MEMO.cfgSS;
  const id = props_().getProperty(P + 'CONFIG_ID');
  if (id) return (MEMO.cfgSS = SpreadsheetApp.openById(id));
  const ss = SpreadsheetApp.create('VAECO_SAG_ATVSLD_HE_THONG');
  DriveApp.getFileById(ss.getId()).moveTo(rootFolder_());
  props_().setProperty(P + 'CONFIG_ID', ss.getId());
  const first = ss.getSheets()[0];
  Object.keys(CFG).forEach((name, i) => {
    const sh = i === 0 ? first.setName(name) : ss.insertSheet(name);
    sh.getRange(1, 1, 1, CFG[name].length).setValues([CFG[name]]); styleHead_(sh, CFG[name].length);
  });
  return ss;
}
function cfgSheet_(name) { const ss = configSS_(); return ss.getSheetByName(name) || ss.insertSheet(name); }
function cfg_(name) { return table_(cfgSheet_(name), CFG[name]); }
function setting_(key) {
  if (!MEMO.settings) MEMO.settings = cfg_('SETTINGS').rows;
  const r = MEMO.settings.find((x) => x.key === key);
  return r ? String(r.value) : '';
}
function setSetting_(key, value, note) {
  const t = cfg_('SETTINGS');
  let r = t.rows.find((x) => x.key === key);
  if (!r) { r = { key: key }; t.rows.push(r); }
  r.value = value; if (note !== undefined) r.note = note; r._dirty = true;
  save_(t);
  MEMO.settings = null;
}

/** Sổ tháng. create = tạo nếu chưa có. */
function monthBook_(ym, create) {
  const key = P + 'MONTH_' + ym;
  MEMO.books = MEMO.books || {};
  if (MEMO.books[ym]) return MEMO.books[ym];
  const id = props_().getProperty(key);
  if (id) { try { return (MEMO.books[ym] = SpreadsheetApp.openById(id)); } catch (e) { /* bị xóa → tạo lại */ } }
  if (!create) return null;
  const ss = SpreadsheetApp.create('VAECO_SAG_ATVSLD_' + ym.slice(5, 7) + '-' + ym.slice(0, 4));
  DriveApp.getFileById(ss.getId()).moveTo(monthTree_(ym)); // mỗi tháng một thư mục Drive riêng, có sẵn chỗ để ảnh
  props_().setProperty(key, ss.getId());
  const first = ss.getSheets()[0].setName('NHAN_VIEN');
  first.getRange(1, 1, 1, NV_FIXED.length).setValues([NV_FIXED]); styleHead_(first, NV_FIXED.length);
  Object.keys(MON).forEach((name) => { const sh = ss.insertSheet(name); sh.getRange(1, 1, 1, MON[name].length).setValues([MON[name]]); styleHead_(sh, MON[name].length); });
  const t = cfg_('THANG');
  let r = t.rows.find((x) => x.month === ym);
  if (!r) { r = { month: ym }; t.rows.push(r); }
  Object.assign(r, { spreadsheet_id: ss.getId(), status: 'Đang mở', url: ss.getUrl(), _dirty: true });
  save_(t);
  return ss;
}
function monthSheet_(ym, name, create) {
  const ss = monthBook_(ym, create);
  if (!ss) return null;
  let sh = ss.getSheetByName(name);
  if (!sh && create) { sh = ss.insertSheet(name); if (MON[name]) { sh.getRange(1, 1, 1, MON[name].length).setValues([MON[name]]); styleHead_(sh, MON[name].length); } }
  return sh;
}
function mtab_(ym, name, create) {
  const sh = monthSheet_(ym, name, create);
  return sh ? table_(sh, MON[name]) : null;
}
function mrows_(ym, name) { const t = mtab_(ym, name, false); return t ? t.rows : []; }

function audit_(me, action, target, detail) {
  try {
    const sh = cfgSheet_('AUDIT_LOG');
    sh.appendRow([now_(), me ? me.vaeco_id : '', me ? me.role : '', action, sanitize_(target || ''), sanitize_(typeof detail === 'string' ? detail : JSON.stringify(detail || '')).toString().slice(0, 1000)]);
  } catch (e) { /* không chặn nghiệp vụ */ }
}

/** Phiên bản của file này – lệnh ping liệt kê để biết đã dán đủ, đúng file chưa. Sửa file thì tăng số này. */
function ver_02_tien_ich_() { return '4.19.0'; }
