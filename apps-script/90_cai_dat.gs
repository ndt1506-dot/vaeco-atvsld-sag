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
    H.rows.push({ item_id: x[0], branch: x[1], team: '*', stt: x[2], group: x[3], content: x[4], method: x[5], duration: x[6], section: x[7],
      sessions: x[1] === 'SAG' ? 'S,C' : '', photo_required: false, sort: x[2], active: true, updated_by: SYS.vaeco_id, updated_at: now_(), _dirty: true });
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
/** Mỗi 15 phút: nhắc người được phân công 30 phút trước giờ vào ca (ca bắt đầu từ 7:30 trở xuống đã có nhắc 7:00 sáng). */
function shiftReminder() {
  const now = new Date();
  const today = ymd_();
  const nowMin = Number(Utilities.formatDate(now, TZ, 'H')) * 60 + Number(Utilities.formatDate(now, TZ, 'm'));
  const pr = props_();
  let sent = {};
  try { sent = JSON.parse(pr.getProperty(P + 'SHIFT_SENT') || '{}'); } catch (e) { sent = {}; }
  Object.keys(sent).forEach((k) => { if (k.slice(0, 10) < today) delete sent[k]; });
  const off = {};
  try { needReplace_(ymOf_(today)).forEach((x) => { off[x.a.asg_id] = 1; }); } catch (e) { /* bỏ qua */ }
  const by = {};
  mrows_(ymOf_(today), 'PHAN_CONG').filter((a) => truthy_(a.active) && a.shift_date === today && !off[a.asg_id] && !sent[today + '|' + a.asg_id]).forEach((a) => {
    const rr = shiftRanges_(a.work_code);
    if (!rr.length) return;
    const start = rr[0][0];
    if (start <= PUSH_MORNING_HOUR * 60 + 30) return;          // nhắc 7:00 đã đủ
    const lead = start - nowMin;
    if (lead > 0 && lead <= 40) { sent[today + '|' + a.asg_id] = 1; const p = normId_(a.vaeco_id); (by[p] = by[p] || []).push(a); }
  });
  pr.setProperty(P + 'SHIFT_SENT', JSON.stringify(sent));
  const msgs = Object.keys(by).map((p) => {
    const a = by[p][0];
    const brs = brsText_(by[p]); // v4.3.0: cùng kiểu lời với thông báo phân công (60_thong_bao.gs)
    return { to: p, tag: 'shift-' + today, url: './?date=' + today, title: 'Sắp vào ca ' + a.work_code + ' – ' + brs,
      body: 'Bạn có lịch kiểm tra ' + brs + ' ca ' + a.work_code + ' hôm nay\n' + dayLine_(today, a.team, a.work_code) + '\nĐiền checklist trong giờ ca.' };
  });
  return msgs.length ? pushSend_(msgs) : { sent: 0 };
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
  const bump = (u) => { u.token_ver = (Number(u.token_ver) || 0) + 1; };
  Object.keys(want).forEach((id) => {
    const w = want[id];
    let u = map[id];
    if (!u) {
      if (!w.role || rankOf_(w.role) > 3) return; // P4 chưa có tài khoản: đợi quét bảng chấm công
      u = { vaeco_id: id, full_name: w.name, team: w.teams[0], role: w.role, active: true, manual: false, must_change: true, updated_by: 'PHAN_CAP', updated_at: now_(), _dirty: true };
      t.rows.push(u); map[id] = u; added++;
    }
    const before = JSON.stringify([u.role, u.team, u.mgr_teams, u.line, u.chuc_vu, u.atv]);
    if (w.role) {
      if (roleOf_(u.role) !== w.role) bump(u);
      u.role = w.role;
      if (rankOf_(w.role) <= 3) { u.team = w.teams[0]; u.mgr_teams = w.teams.slice(1).join(', '); u.home_team = ''; u.home_role = ''; }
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
  ScriptApp.getProjectTriggers().filter((t) => t.getHandlerFunction() === 'dailyRefresh').forEach((t) => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('dailyRefresh').timeBased().everyDays(1).atHour(12).nearMinute(0).inTimezone(TZ).create(); // giữa ngày
  ScriptApp.newTrigger('dailyRefresh').timeBased().everyDays(1).atHour(23).nearMinute(30).inTimezone(TZ).create(); // cuối ngày
  ScriptApp.getProjectTriggers().filter((t) => t.getHandlerFunction() === 'shiftReminder').forEach((t) => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('shiftReminder').timeBased().everyMinutes(15).create(); // nhắc 30 phút trước giờ vào ca
  ScriptApp.newTrigger('pushSchedule').timeBased().everyDays(1).atHour(4).inTimezone(TZ).create();
  if (!setting_('scan_teams')) setSetting_('scan_teams', SCAN_TEAMS_DEFAULT.join(', '), 'Các đội quét bảng chấm công (cách nhau dấu phẩy). BGĐ không quét.');
  enablePKT_();
  try { cfg_('PHAN_CAP'); } catch (e) { /* tạo tab */ }
  scheduleMonthClose();
  pushSchedule();
}

/** Phiên bản của file này – lệnh ping liệt kê để biết đã dán đủ, đúng file chưa. Sửa file thì tăng số này. */
/**
 * v4.2.1 – Chạy tay MỘT LẦN trong trình soạn Apps Script (tài khoản chủ).
 * Tìm tài khoản còn dùng mật khẩu mặc định 123456 (hoặc chưa có mật khẩu) và đánh dấu bắt đổi mật khẩu.
 * Người đang đăng nhập sẵn sẽ được hỏi đổi mật khẩu ở thao tác kế tiếp (sau tối đa ~3 phút do bộ nhớ đệm).
 * kiemTraMatKhauMacDinh() chỉ đếm, không sửa gì; danhDauMatKhauMacDinh() đếm và đánh dấu.
 */
function kiemTraMatKhauMacDinh() { return quetMatKhauMacDinh_(false); }
function danhDauMatKhauMacDinh() { return quetMatKhauMacDinh_(true); }
function quetMatKhauMacDinh_(apply) {
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const t = cfg_('USERS');
    const ids = [];
    const r = { tong_dang_dung: 0, mat_khau_mac_dinh: 0, chua_co_mat_khau: 0, theo_cap: {}, da_danh_dau: 0 };
    t.rows.forEach((u) => {
      if (!u.vaeco_id || !truthy_(u.active)) return;
      r.tong_dang_dung++;
      const noPw = !u.pw_hash;
      const def = noPw || hashPw_(DEFAULT_PASSWORD, u.pw_salt) === u.pw_hash;
      if (!def) return;
      if (noPw) r.chua_co_mat_khau++; else r.mat_khau_mac_dinh++;
      const role = roleOf_(u.role);
      r.theo_cap[role] = (r.theo_cap[role] || 0) + 1;
      if (apply && !noPw && !truthy_(u.must_change)) { u.must_change = true; u._dirty = true; ids.push(u.vaeco_id); r.da_danh_dau++; }
    });
    if (apply && r.da_danh_dau) { save_(t); ids.forEach(dropUserCache_); audit_(SYS, 'danhDauMatKhauMacDinh', '', r); }
    Logger.log(JSON.stringify(r));
    return r;
  } finally { lock.releaseLock(); }
}
function ver_90_cai_dat_() { return '4.3.1'; }
