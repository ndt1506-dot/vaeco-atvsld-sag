/* 90_cai_dat.gs – Cài đặt, chạy tay từ trình soạn thảo: setupV3, installTriggers, apDungPhanCap. */

/* ============================ CÀI ĐẶT (chạy từ trình soạn thảo Apps Script) ============================ */

const SYS = { vaeco_id: 'HE_THONG', full_name: 'Hệ thống', role: 'P1', team: '' };

/** Chạy 1 lần: tạo sổ hệ thống, nạp đội/hạng mục/quyền, dựng sổ tháng hiện tại từ bảng chấm công, cài lịch chạy. */
function setupV3() {
  const ss = configSS_();
  const T = cfg_('TEAMS');
  DEFAULT_TEAMS.forEach((d) => {
    if (T.rows.find((r) => r.code === d[0])) return;
    T.rows.push({ code: d[0], name: d[1], sag: d[2], atvsld: d[3], to_rule: d[4], sort: d[5], active: true, _dirty: true });
  });
  save_(T);
  const H = cfg_('HANG_MUC');
  SEED_ITEMS.forEach((x) => {
    if (H.rows.find((r) => r.item_id === x[0])) return;
    H.rows.push(Object.assign(seedRow_(x), { photo_required: false, updated_by: SYS.vaeco_id, updated_at: now_(), _dirty: true }));
  });
  save_(H);
  if (!setting_('linkbcc_id')) setSetting_('linkbcc_id', LINKBCC_ID_DEFAULT, 'ID bảng tính Tổng hợp bảng chấm công (tab LINKBCC)');
  if (!setting_('scan_teams')) setSetting_('scan_teams', SCAN_TEAMS_DEFAULT.join(', '), 'Các đội quét bảng chấm công (cách nhau dấu phẩy). PKT, BGĐ không quét.');
  if (!setting_('sag_zone_days')) setSetting_('sag_zone_days', '128:1,7;34:2,3;567:4,5;AVI:6', 'Đội 5: zone trực theo thứ (1 = Thứ 2 … 7 = Chủ nhật)');
  // v4.2: bỏ danh sách quyền gõ sẵn (SEED_ROLES) khỏi code công khai – quyền nạp từ tab PHAN_CAP bằng apDungPhanCap.
  const ym = ymOf_(ymd_());
  monthBook_(ym, true);
  const r = buildMonth_(ym);
  installTriggers();
  vapid_();
  audit_(SYS, 'setupV3', ym, r.people + ' người');
  Logger.log('Sổ hệ thống: ' + ss.getUrl());
  Logger.log('Sổ tháng ' + ym + ': ' + monthBook_(ym, false).getUrl() + ' · ' + r.people + ' người · ' + JSON.stringify(r.sources));
  return r;
}
/* ---------- Tên đội trong danh sách phân cấp (STR = SCCT…) ---------- */
const P2_TEAM_ALIAS = { STR: 'SCCT', 'ĐỘI STR': 'SCCT', 'DOI STR': 'SCCT' };
function p2Team_(s) {
  const v = String(s || '').trim();
  if (P2_TEAM_ALIAS[v.toUpperCase()]) return P2_TEAM_ALIAS[v.toUpperCase()];
  const k = teamKey_(v);
  if (k === 'STR') return 'SCCT';
  const t = teamsCfg_().find((c) => teamKey_(c.code) === k || teamKey_(c.name) === k);
  return t ? t.code : v;
}
/** Bật SAG/ATVSLĐ cho Phòng Kỹ thuật (một lần) và đưa PKT vào danh sách quét. */
function enablePKT_() {
  if (props_().getProperty(P + 'PKT_ON')) return;
  const T = cfg_('TEAMS');
  const r = T.rows.find((x) => x.code === 'PKT');
  if (r) { r.sag = true; r.atvsld = true; r.active = true; r._dirty = true; save_(T); MEMO.teams = null; }
  const s = String(setting_('scan_teams') || '');
  if (s && !/PKT/i.test(s)) setSetting_('scan_teams', s.replace(/\s*$/, '') + ', PKT');
  props_().setProperty(P + 'PKT_ON', now_());
}
/** Lịch chạy 5 phút một lần. Mỗi phân công nhắc mỗi loại đúng một lần (khóa ở V3_SHIFT_SENT):
 *  - T: 30 phút trước giờ vào ca (ca bắt đầu từ 7:30 trở xuống đã có nhắc 7:00 sáng);
 *  - D / G / C (v4.9): đến giờ mở phần đầu ca / giữa ca (+60 phút) / cuối ca (+300 phút);
 *  - K / R (v4.9): còn 60 phút / 20 phút hết ca mà phiếu chưa nộp. Xét cả ca đêm bắt đầu từ hôm qua.
 *  App đang mở thì tự kêu tiếng riêng theo cùng các mốc này (js/lib/nhac_ca.js). */
const SHIFT_KINDS = 'TDGCKR'; // trùng lúc thì chỉ gửi loại đứng sau
function shiftReminder() {
  const today = ymd_(), yest = addDays_(today, -1), now = Date.now();
  const pr = props_();
  let sent = {};
  try { sent = JSON.parse(pr.getProperty(P + 'SHIFT_SENT') || '{}'); } catch (e) { sent = {}; }
  const keyOf = (a, k) => a.shift_date + '|' + (k === 'T' ? '' : k + '|') + a.asg_id; // T giữ khóa như bản trước để không nhắc trùng lúc nâng cấp
  const hits = asgBetween_(yest, today, null)
    .map((a) => ({ a: a, kinds: shiftRemindKinds_(a, now).filter((k) => !sent[keyOf(a, k)]) })).filter((x) => x.kinds.length);
  if (!hits.length) return { sent: 0 }; // phần lớn các lượt dừng ở đây, chỉ đọc bảng phân công
  const off = {};
  uniqMonths_([today, yest]).forEach((ym) => { try { needReplace_(ym).forEach((x) => { off[x.a.asg_id] = 1; }); } catch (e) { /* bỏ qua */ } });
  const ph = phieuMap_(yest, today);
  const due = {}; // loại|người → các phiếu
  hits.filter((x) => !off[x.a.asg_id]).forEach((x) => {
    x.kinds.forEach((k) => { sent[keyOf(x.a, k)] = 1; });
    if ((ph[x.a.asg_id] || {}).status === 'submitted') return;
    const g = x.kinds[x.kinds.length - 1] + '|' + normId_(x.a.vaeco_id);
    (due[g] = due[g] || []).push(x.a);
  });
  Object.keys(sent).forEach((k) => { if (k.slice(0, 10) < yest) delete sent[k]; });
  pr.setProperty(P + 'SHIFT_SENT', JSON.stringify(sent));
  const msgs = Object.keys(due).map((g) => shiftRemindMsg_(g.charAt(0), g.slice(2), due[g], now));
  return msgs.length ? pushSend_(msgs) : { sent: 0 };
}
function uniqMonths_(days) { const o = {}; days.forEach((d) => { o[ymOf_(d)] = 1; }); return Object.keys(o); }
/** Lúc này cần nhắc loại nào cho phân công này, theo thứ tự SHIFT_KINDS. Các mốc phải khớp NHAC.marks (js/lib/nhac_ca.js) và PHASE_AFTER (js/core/hang_muc.js). */
function shiftRemindKinds_(a, nowMs) {
  const s = shiftSpan_(a.work_code);
  if (!s) return []; // mã không có giờ ca (trực oncall…): chỉ có nhắc 7:00 sáng
  const m = (nowMs - dayStart_(a.shift_date)) / 60000;
  const at = (x, to) => x < s[1] && m >= x && m < to;
  const on = { T: s[0] > PUSH_MORNING_HOUR * 60 + 30 && at(s[0] - 30, s[0]), D: at(s[0], s[0] + 40), G: at(s[0] + 60, Math.min(s[0] + 100, s[1])),
    C: at(s[0] + 300, Math.min(s[0] + 340, s[1])), K: at(s[1] - 60, s[1] - 20), R: at(s[1] - 20, s[1]) };
  return SHIFT_KINDS.split('').filter((k) => on[k]);
}
function shiftRemindMsg_(k, to, list, nowMs) {
  const a = list[0], brs = brsText_(list), line = dayLine_(a.shift_date, a.team, a.work_code);
  const o = { to: to, url: './?date=' + a.shift_date };
  if (k === 'T') return Object.assign(o, { tag: 'shift-' + a.shift_date, title: 'Sắp vào ca ' + a.work_code + ' – ' + brs,
    body: 'Bạn có lịch kiểm tra ' + brs + ' ca ' + a.work_code + ' hôm nay\n' + line + '\nĐiền checklist trong giờ ca.' });
  Object.assign(o, { kind: k, date: a.shift_date, tag: 'nhac-' + a.shift_date + '-' + k, ttl: k === 'R' ? 1200 : 2400 }); // máy tắt mạng lâu quá thì bỏ, không báo muộn
  const open = { D: 'đầu ca', G: 'giữa ca', C: 'cuối ca' }[k];
  if (open) return Object.assign(o, { title: 'Đã mở checklist ' + open, body: 'Kiểm tra ' + brs + ' phần ' + open + '\n' + line });
  const left = Math.max(1, Math.ceil(shiftSpan_(a.work_code)[1] - (nowMs - dayStart_(a.shift_date)) / 60000));
  return Object.assign(o, { title: 'Còn ' + left + ' phút hết ca', body: (k === 'R' ? 'Chưa nộp' : 'Kiểm tra lại') + ' checklist ' + brs + '. Làm nốt và ký xác nhận.\n' + line });
}
/** Chạy tay một lần khi lên v4.9: đổi lịch nhắc trong ca từ 15 phút sang 5 phút một lần (không đụng các lịch khác). */
function datLichNhacCa() {
  datLichNhacCa(); // nhắc mở từng phần, 60 và 20 phút trước khi hết ca
  ScriptApp.newTrigger('pushSchedule').timeBased().everyDays(1).atHour(4).inTimezone(TZ).create();
  if (!setting_('scan_teams')) setSetting_('scan_teams', SCAN_TEAMS_DEFAULT.join(', '), 'Các đội quét bảng chấm công (cách nhau dấu phẩy). BGĐ không quét.');
  enablePKT_();
  try { cfg_('PHAN_CAP'); } catch (e) { /* tạo tab */ }
  scheduleMonthClose();
  pushSchedule();
}

/**
 * v4.5 – Đặt lại mật khẩu mặc định cho mọi người thuộc một đội (gọi từ một hàm tạm trong trình soạn Apps Script, tài khoản chủ).
 * Gồm người của đội đang tăng cường nơi khác; không gồm người đội khác đang tăng cường sang.
 * Cũng mở khóa tài khoản bị khóa do nhập sai. Ai đang đăng nhập thì vẫn đăng nhập (giữ token_ver).
 */
function datLaiMatKhauDoi_(team) {
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const t = cfg_('USERS');
    const ids = [];
    t.rows.forEach((u) => {
      if (!u.vaeco_id || !truthy_(u.active) || (u.home_team || u.team) !== team) return;
      const ver = u.token_ver;
      setPassword_(u, DEFAULT_PASSWORD);
      u.token_ver = ver;
      u.updated_by = SYS.vaeco_id; u.updated_at = now_();
      ids.push(u.vaeco_id);
    });
    save_(t); ids.forEach(dropUserCache_);
    const r = { doi: team, da_dat_lai: ids.length };
    audit_(SYS, 'datLaiMatKhauDoi', team, r);
    Logger.log(JSON.stringify(r));
    return r;
  } finally { lock.releaseLock(); }
}

/* ---------- TÀI KHOẢN P0 ẨN (toàn quyền, không nằm trong sổ USERS) ----------
 * Mã đăng nhập + mật khẩu KHÔNG để trong repo công khai. Cách đặt:
 *   1) Apps Script → Cài đặt dự án → Thuộc tính tập lệnh: thêm một thuộc tính
 *        tên   V3_P0_SETUP
 *        giá trị theo dạng  <Mã VAECO>|<mật khẩu>   (ngăn cách bằng dấu |)
 *   2) Chạy hàm datTaiKhoanP0() một lần.
 * Hàm sẽ băm mật khẩu, lưu V3_P0_ID / V3_P0_SALT / V3_P0_HASH và XÓA V3_P0_SETUP
 * (mật khẩu thô không còn ở đâu cả). Đổi mật khẩu: đặt lại V3_P0_SETUP rồi chạy lại. */
function datTaiKhoanP0() {
  const pr = props_();
  const raw = String(pr.getProperty(P + 'P0_SETUP') || '').trim();
  const i = raw.indexOf('|');
  if (i < 0) throw new Error('Thêm thuộc tính tập lệnh ' + P + 'P0_SETUP = "<Mã VAECO>|<mật khẩu>" trước khi chạy.');
  const id = vaeId_(raw.slice(0, i));
  const pw = raw.slice(i + 1);
  if (!id || !pw) throw new Error(P + 'P0_SETUP phải có dạng "<Mã VAECO>|<mật khẩu>".');
  const salt = hex_(randBytes_(16));
  pr.setProperty(P + 'P0_ID', id);
  pr.setProperty(P + 'P0_SALT', salt);
  pr.setProperty(P + 'P0_HASH', hashPw_(pw, salt));
  pr.deleteProperty(P + 'P0_SETUP');
  const r = { tai_khoan_p0: id, da_dat: true };
  Logger.log(JSON.stringify(r));
  return r;
}
/** Gỡ hẳn tài khoản P0 ẩn (xóa cả ba thuộc tính). */
function xoaTaiKhoanP0() {
  const pr = props_();
  [P + 'P0_ID', P + 'P0_SALT', P + 'P0_HASH', P + 'P0_SETUP'].forEach((k) => pr.deleteProperty(k));
  Logger.log('Đã gỡ tài khoản P0.');
  return { da_go: true };
}

/** Phiên bản của file này – lệnh ping liệt kê để biết đã dán đủ, đúng file chưa. Sửa file thì tăng số này. */
function ver_90_cai_dat_() { return '4.10.0'; }
