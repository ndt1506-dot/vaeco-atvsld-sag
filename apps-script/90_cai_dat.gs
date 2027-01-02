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
 *  - D (v4.9): vào ca; C (v4.16): đến lượt buổi chiều của SAG, 300 phút sau khi vào ca;
 *  - K / R (v4.9): còn 60 phút / 30 phút (trước 4.16: 20 phút) hết ca mà phiếu chưa nộp. Xét cả ca đêm bắt đầu từ hôm qua.
 *  App đang mở thì tự kêu tiếng riêng theo cùng các mốc này (js/lib/nhac_ca.js). */
const SHIFT_KINDS = 'TDCKR'; // trùng lúc thì chỉ gửi loại đứng sau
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
/** Lúc này cần nhắc loại nào cho phân công này, theo thứ tự SHIFT_KINDS. Các mốc phải khớp NHAC.marks (js/lib/nhac_ca.js). */
function shiftRemindKinds_(a, nowMs) {
  const s = shiftSpan_(a.work_code);
  if (!s) return []; // mã không có giờ ca (trực oncall…): chỉ có nhắc 7:00 sáng
  const m = (nowMs - dayStart_(a.shift_date)) / 60000;
  const at = (x, to) => x < s[1] && m >= x && m < to;
  const on = { T: s[0] > PUSH_MORNING_HOUR * 60 + 30 && at(s[0] - 30, s[0]), D: at(s[0], s[0] + 40),
    C: a.branch === 'SAG' && at(s[0] + 300, Math.min(s[0] + 340, s[1])), K: at(s[1] - 60, s[1] - 30), R: at(s[1] - 30, s[1]) };
  return SHIFT_KINDS.split('').filter((k) => on[k]);
}
function shiftRemindMsg_(k, to, list, nowMs) {
  const a = list[0], brs = brsText_(list), line = dayLine_(a.shift_date, a.team, a.work_code);
  const o = { to: to, url: './?date=' + a.shift_date };
  if (k === 'T') return Object.assign(o, { tag: 'shift-' + a.shift_date, title: 'Sắp vào ca ' + a.work_code + ' – ' + brs,
    body: 'Bạn có lịch kiểm tra ' + brs + ' ca ' + a.work_code + ' hôm nay\n' + line + '\nĐiền checklist trong giờ ca.' });
  Object.assign(o, { kind: k, date: a.shift_date, tag: 'nhac-' + a.shift_date + '-' + k, ttl: k === 'K' || k === 'R' ? 1800 : 2400 }); // máy tắt mạng lâu quá thì bỏ, không báo muộn
  if (k === 'D') return Object.assign(o, { title: 'Đã vào ca, mở checklist ' + brs, body: line });
  if (k === 'C') return Object.assign(o, { title: 'Đến lượt 2 của checklist SAG', body: 'Chấm phần Buổi chiều\n' + line });
  const left = Math.max(1, Math.ceil(shiftSpan_(a.work_code)[1] - (nowMs - dayStart_(a.shift_date)) / 60000));
  return Object.assign(o, { title: 'Còn ' + left + ' phút hết ca', body: (k === 'R' ? 'Chưa nộp' : 'Kiểm tra lại') + ' checklist ' + brs + '. Làm nốt và ký xác nhận.\n' + line });
}
/** Chạy tay một lần khi lên v4.9: đổi lịch nhắc trong ca từ 15 phút sang 5 phút một lần (không đụng các lịch khác). */
function datLichNhacCa() {
  ScriptApp.getProjectTriggers().filter((t) => t.getHandlerFunction() === 'shiftReminder').forEach((t) => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('shiftReminder').timeBased().everyMinutes(5).create();
  Logger.log('Đã đặt lịch nhắc ca 5 phút một lần');
}
/** Chạy tay một lần khi lên v4.12: quét file danh sách lao động + bảng chấm công một lần mỗi ngày, trong khoảng 0:00–0:30. */
function datLichQuet() {
  ScriptApp.getProjectTriggers().filter((t) => t.getHandlerFunction() === 'dailyRefresh').forEach((t) => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('dailyRefresh').timeBased().everyDays(1).atHour(0).nearMinute(15).inTimezone(TZ).create();
  Logger.log('Đã đặt lịch quét 0h hằng ngày');
}
/* ---------- PHÂN CẤP (tab PHAN_CAP trong sổ hệ thống) ---------- */
/** {VAE…: {team, role}} – P1/P2/P3 ghi trong PHAN_CAP: giữ đội ghi trong bảng khi quét chấm công. */
function mgrPinMap_() {
  if (MEMO.pin) return MEMO.pin;
  const out = {};
  let rows = [];
  try { rows = cfg_('PHAN_CAP').rows; } catch (e) { rows = []; }
  rows.forEach((r) => {
    const id = normId_(r.vaeco_id);
    const role = String(r.role || '').trim() ? roleOf_(r.role) : '';
    if (!/^VAE\d+$/.test(id) || !role || rankOf_(role) > 3) return;
    if (!out[id] || rankOf_(role) < rankOf_(out[id].role)) out[id] = { team: p2Team_(r.team), role: role };
  });
  return (MEMO.pin = out);
}
/** Nạp phân cấp từ tab PHAN_CAP vào tài khoản: cấp cao nhất của mỗi người; P1/P2/P3 theo đội ghi trong bảng (P2 ở nhiều đội → mgr_teams);
 *  Line Đội 5 (LUF/VNA); người không có trong bảng → P4_SAG. Chạy một lần sau khi sửa bảng (hàm apDungPhanCap). */
function applyPhanCap_() {
  const pc = cfg_('PHAN_CAP').rows;
  if (!pc.length) return { skipped: 'Tab PHAN_CAP trống' };
  MEMO.pin = null;
  const t = cfg_('USERS');
  const map = {};
  t.rows.forEach((u) => { if (u.vaeco_id) map[normId_(u.vaeco_id)] = u; });
  let st = null;
  const want = {}, miss = [];
  pc.forEach((r) => {
    let id = normId_(r.vaeco_id);
    const team = p2Team_(r.team);
    if (!/^VAE\d+$/.test(id) && r.full_name) {
      st = st || staff_(ymOf_(ymd_()));
      const nm = String(r.full_name).trim().toLowerCase();
      const hit = Object.keys(st).filter((x) => String(st[x].name || '').trim().toLowerCase() === nm && staffIn_(st, x, team));
      id = hit.length === 1 ? hit[0] : '';
    }
    if (!id) { miss.push(r.full_name + ' (' + team + ')'); return; }
    const w = want[id] = want[id] || { role: '', teams: [], chuc_vu: '', line: '', name: r.full_name, atv: '' };
    const role = String(r.role || '').trim() ? roleOf_(r.role) : '';
    if (role) {
      if (!w.role || rankOf_(role) < rankOf_(w.role)) { w.role = role; if (rankOf_(role) <= 3) w.teams = [team]; if (r.chuc_vu) w.chuc_vu = r.chuc_vu; }
      else if (role === w.role && rankOf_(role) <= 3 && w.teams.indexOf(team) < 0) w.teams.push(team);
    }
    if (r.line) w.line = String(r.line).toUpperCase();
    if (role === 'P3') w.atv = 'P3'; // dòng P3 (kể cả P4_ATVSLD cũ) → P1/P2 đồng thời thuộc P3
  });
  let changed = 0, added = 0;
  const ros = roster_(ymd_()) || {}; // v4.12: đội theo file danh sách lao động, bảng PHAN_CAP chỉ quyết cấp
  const bump = (u) => { u.token_ver = (Number(u.token_ver) || 0) + 1; };
  Object.keys(want).forEach((id) => {
    const w = want[id];
    let u = map[id];
    if (!u) {
      if (!w.role || rankOf_(w.role) > 3) return; // P4 chưa có tài khoản: đợi quét bảng chấm công
      u = { vaeco_id: id, full_name: w.name, team: w.teams[0], role: w.role, active: true, manual: false, updated_by: 'PHAN_CAP', updated_at: now_(), _dirty: true };
      t.rows.push(u); map[id] = u; added++;
    }
    const before = JSON.stringify([u.role, u.team, u.mgr_teams, u.line, u.chuc_vu, u.atv]);
    if (w.role) {
      if (roleOf_(u.role) !== w.role) bump(u);
      u.role = w.role;
      if (rankOf_(w.role) <= 3) { u.team = (ros[id] && ros[id].team) || w.teams[0]; u.mgr_teams = w.teams.slice(1).filter((x) => x !== u.team).join(', '); u.home_team = ''; u.home_role = ''; }
      else u.mgr_teams = '';
    }
    if (w.chuc_vu) u.chuc_vu = w.chuc_vu;
    if (w.line) u.line = w.line;
    u.atv = w.role && rankOf_(w.role) <= 2 ? w.atv : '';
    if (JSON.stringify([u.role, u.team, u.mgr_teams, u.line, u.chuc_vu, u.atv]) !== before) { u.updated_by = 'PHAN_CAP'; u.updated_at = now_(); u._dirty = true; changed++; }
  });
  // không có cấp trong bảng → P4_SAG (kể cả P2/P3 cũ)
  t.rows.forEach((u) => {
    const id = normId_(u.vaeco_id);
    if (!id || (want[id] && want[id].role)) return;
    if (roleOf_(u.role) !== 'P4_SAG' || String(u.role) !== 'P4_SAG') {
      if (roleOf_(u.role) !== 'P4_SAG') bump(u);
      u.role = 'P4_SAG'; u.mgr_teams = ''; u.atv = ''; u.home_role = ''; u.updated_by = 'PHAN_CAP'; u.updated_at = now_(); u._dirty = true; changed++;
    }
  });
  save_(t);
  // v4.14: ai được làm ATVSLĐ theo file nhân lực (bản đọc gần nhất), không theo dòng P3 của PHAN_CAP
  const nl = String(setting_('nhan_luc_id') || '').trim() && props_().getProperty(P + 'NHAN_LUC_IDS');
  if (nl) nhanLucApply_(nl.split(' '));
  const cache = CacheService.getScriptCache();
  const keys = Object.keys(map).map((id) => 'u3:' + id);
  for (let i = 0; i < keys.length; i += 100) cache.removeAll(keys.slice(i, i + 100));
  const cnt = {};
  t.rows.forEach((u) => { if (u.vaeco_id) cnt[roleOf_(u.role)] = (cnt[roleOf_(u.role)] || 0) + 1; });
  audit_(SYS, 'applyPhanCap', '', 'Đổi ' + changed + ' · thêm ' + added + ' · ' + JSON.stringify(cnt));
  return { changed: changed, added: added, roles: cnt, chua_tim_thay: miss };
}
/** Chạy tay trong trình soạn thảo sau khi sửa tab PHAN_CAP. */
function apDungPhanCap() { const r = applyPhanCap_(); Logger.log(JSON.stringify(r)); return r; }
function installTriggers() {
  ScriptApp.getProjectTriggers().filter((t) => ['hourlyRefresh', 'weeklyRefresh', 'newMonthCheck', 'monthClose', 'pushMorning', 'pushSchedule', 'periodClose', 'yearClose'].indexOf(t.getHandlerFunction()) >= 0)
    .forEach((t) => ScriptApp.deleteTrigger(t));
  datLichQuet(); // quét lịch đi làm một lần mỗi ngày lúc 0h
  datLichNhacCa(); // nhắc trong ca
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
 * (mật khẩu thô không còn ở đâu cả). Đổi mật khẩu: vào app, màn Tài khoản;
 * quên mật khẩu thì đặt lại V3_P0_SETUP rồi chạy lại. */
function datTaiKhoanP0() {
  const pr = props_();
  const raw = String(pr.getProperty(P + 'P0_SETUP') || '').trim();
  const i = raw.indexOf('|');
  if (i < 0) throw new Error('Thêm thuộc tính tập lệnh ' + P + 'P0_SETUP = "<Mã VAECO>|<mật khẩu>" trước khi chạy.');
  const id = vaeId_(raw.slice(0, i));
  const pw = raw.slice(i + 1);
  if (!id || !pw) throw new Error(P + 'P0_SETUP phải có dạng "<Mã VAECO>|<mật khẩu>".');
  pr.setProperty(P + 'P0_ID', id);
  setP0Password_(pw);
  pr.deleteProperty(P + 'P0_SETUP');
  const r = { tai_khoan_p0: id, da_dat: true };
  Logger.log(JSON.stringify(r));
  return r;
}
/** Gỡ hẳn tài khoản P0 ẩn (giữ V3_P0_VER để phiên cũ không dùng lại được nếu sau này đặt lại P0). */
function xoaTaiKhoanP0() {
  const pr = props_();
  [P + 'P0_ID', P + 'P0_SALT', P + 'P0_HASH', P + 'P0_SETUP'].forEach((k) => pr.deleteProperty(k));
  Logger.log('Đã gỡ tài khoản P0.');
  return { da_go: true };
}

/* ---------- XẾP LẠI DRIVE THEO THÁNG (v4.19) ----------
 * Chạy tay gomDriveTheoThang() sau khi dán máy chủ 4.19: chuyển sổ và ảnh đã có sang <năm>/<tháng>/<năm>.
 * Chỉ CHUYỂN chỗ, mã tệp giữ nguyên nên link trong sổ và ảnh trong app vẫn mở được. Chỉ bỏ vào thùng rác thư mục cũ đã trống.
 * Chạy lại bao nhiêu lần cũng được; kết quả có con_nua = true (sắp hết 6 phút) thì chạy thêm lần nữa. */
function gomDriveTheoThang() {
  const het = Date.now() + 27e4, kq = { so: 0, anh: 0, bo_qua: [], loi: [], con_nua: false };
  const thu = (ten, fn) => { try { return fn(); } catch (e) { if (kq.loi.length < 20) kq.loi.push(ten + ': ' + String(e.message || e).slice(0, 150)); return null; } };
  const dau = (it) => (it.hasNext() ? it.next() : null);
  const con = (p, ten) => (p ? dau(p.getFoldersByName(ten)) : null);
  const hetGio = () => { if (Date.now() > het) kq.con_nua = true; return kq.con_nua; };
  const ds = (it) => { const a = []; while (it.hasNext()) a.push(it.next()); return a; };
  const donTrong = (f) => { if (f && !f.getFiles().hasNext() && !f.getFolders().hasNext()) thu('Bỏ thư mục trống ' + f.getName(), () => f.setTrashed(true)); };
  const root = rootFolder_();
  // chuyển ảnh trong `tu` (đội/nhánh) về đúng loại; `chiKP` = tu đang là Ảnh finding của tháng, chỉ tách ảnh khắc phục ra
  const xepAnh = (tu, ym, chiKP) => ds(tu.getFolders()).forEach((doi) => {
    ds(doi.getFolders()).forEach((nhanh) => {
      const dich = {};
      ds(nhanh.getFiles()).forEach((f) => {
        const kp = /_KP_\d+\.\w+$/.test(f.getName());
        if ((chiKP && !kp) || hetGio()) return;
        const loai = kp ? ANH_KHAC_PHUC : ANH_FINDING;
        thu('Ảnh ' + f.getName(), () => { f.moveTo(dich[loai] = dich[loai] || photoFolder_(ym, loai, doi.getName(), nhanh.getName())); kq.anh++; });
      });
      if (!chiKP) donTrong(nhanh);
    });
    if (!chiKP) donTrong(doi);
  });

  const cu = con(root, 'Thang'), anhCu = con(root, 'Anh_Finding'), luu = con(root, 'Luu_tru');
  const sau = addMonths_(ymOf_(ymd_()), 1), thang = {};
  Object.keys(props_().getProperties()).forEach((k) => { const m = k.match(/MONTH_(\d{4}-\d{2})$/); if (m && k === P + 'MONTH_' + m[1]) thang[m[1]] = 1; });
  Object.keys(thang).sort().forEach((ym) => {
    if (hetGio()) return;
    if (ym > sau) { kq.bo_qua.push(ym + ' (tháng xa, sổ trống)'); return; }
    const so = thu('Sổ ' + ym, () => DriveApp.getFileById(props_().getProperty(P + 'MONTH_' + ym)));
    if (!so || so.isTrashed()) { kq.bo_qua.push(ym + ' (không còn sổ)'); return; }
    const dich = thu('Thư mục ' + ym, () => monthFolder_(ym));
    if (!dich) return;
    const cha = dau(so.getParents());
    if (!cha || cha.getId() !== dich.getId()) thu('Sổ ' + ym, () => { so.moveTo(dich); kq.so++; });
    // ảnh cũ: Anh_Finding/<YYYY-MM>, hoặc Luu_tru/<năm>/Anh_<YYYY-MM> nếu tháng đã đóng (có thể có cả hai)
    [con(con(luu, ym.slice(0, 4)), 'Anh_' + ym), con(anhCu, ym)].forEach((tu) => {
      if (!tu || hetGio()) return;
      // tháng chưa có thư mục ảnh: chuyển nguyên thư mục một lần cho nhanh
      if (!con(dich, ANH_FINDING)) { if (thu('Ảnh ' + ym, () => { tu.moveTo(dich); tu.setName(ANH_FINDING); return true; })) return; }
      xepAnh(tu, ym, false);
      donTrong(tu);
    });
    const af = con(dich, ANH_FINDING);
    if (af) xepAnh(af, ym, true);
    thu('Thư mục ảnh ' + ym, () => monthTree_(ym));
  });
  // sổ phân tích của từng năm
  Object.keys(props_().getProperties()).forEach((k) => {
    const m = k.indexOf(P + 'PT_') === 0 && k.slice((P + 'PT_').length).match(/^\d{4}$/);
    if (!m) return;
    thu('Sổ phân tích ' + m[0], () => {
      const f = DriveApp.getFileById(props_().getProperty(k)), dich = yearFolder_(m[0]), cha = dau(f.getParents());
      if (!f.isTrashed() && (!cha || cha.getId() !== dich.getId())) { f.moveTo(dich); kq.so++; }
    });
  });
  // bỏ các thư mục cũ đã trống; thư mục nào còn tệp thì để nguyên
  [cu, luu, anhCu].forEach((g) => { if (!g) return; ds(g.getFolders()).forEach((n) => { ds(n.getFolders()).forEach(donTrong); donTrong(n); }); donTrong(g); });
  audit_(SYS, 'gomDriveTheoThang', '', JSON.stringify(kq));
  Logger.log(JSON.stringify(kq));
  return kq;
}

/** Phiên bản của file này – lệnh ping liệt kê để biết đã dán đủ, đúng file chưa. Sửa file thì tăng số này. */
function ver_90_cai_dat_() { return '4.21.0'; }
