/**
 * VAECO HAN – Checklist SAG & ATVSLĐ · Máy chủ Google Apps Script · v4
 * ---------------------------------------------------------------------------
 * NGUỒN DỮ LIỆU CHÍNH
 *  - Sổ hệ thống (VAECO_SAG_ATVSLD_HE_THONG): người dùng + quyền, đội, hạng mục checklist, cài đặt, nhật ký, thiết bị nhận thông báo.
 *  - Sổ tháng (VAECO_SAG_ATVSLD_<MM-YYYY>): NHAN_VIEN (tổng hợp mọi đội, xét theo Mã VAECO), NGUON (đã đọc bảng chấm công nào),
 *    PHAN_CONG, PHIEU, KET_QUA, PHAT_HIEN, BAO_CAO.
 *    NHAN_VIEN dựng từ tab "Bảng chấm công" của 8 đội: Đội 1–6, SCCT, PVBD (SETTINGS scan_teams; PKT, BGĐ không quét).
 *    Link ở tab LINKBCC của file Tổng hợp bảng chấm công, khớp tên đội không phân biệt dấu/hoa (PVBĐ = PVBD):
 *    cột Tháng lẻ = tháng 1,3,5,7,9,11 · cột Tháng chẵn = 2,4,6,8,10,12; ô B1 = tháng, B2 = năm của bảng).
 *    Một người có ở nhiều đội (tăng cường) → tính vào đội có chấm công (đội cũ chấm công về 0).
 *  - 0:15 ngày 1 hằng tháng: đọc lần cuối + đóng sổ tháng cũ (chỉ đọc, chuyển vào Luu_tru/<năm>), chuyển ảnh tháng cũ vào lưu trữ,
 *    tạo sổ tháng mới. Trong tháng, NHAN_VIEN quét lại mỗi tuần (thứ Hai 0:30); đội chưa sang tháng mới thì đọc lại hằng ngày đến khi đủ.
 *  - Ảnh finding: Google Drive của chủ sở hữu, thư mục Anh_Finding/<YYYY-MM>/<đội>/<nhánh>, để riêng tư (không chia sẻ link).
 *    Sheet chỉ ghi mã file + link (chỉ người có quyền Drive mở được); app xem ảnh qua máy chủ sau khi kiểm tra đăng nhập.
 * Phân quyền: P1 toàn trung tâm · P2 đội mình · P3 thành viên.
 * Cài lần đầu: chạy setupV3() từ trình soạn thảo.
 */

const VERSION = '4.1.3';
const TZ = 'Asia/Ho_Chi_Minh';
const LINKBCC_ID_DEFAULT = '__LINKBCC_ID__'; // file "Tổng hợp bảng chấm công" (điền khi cài trên máy chủ, không để trong repo công khai)
const ROOT_FOLDER_NAME = 'VAECO_SAG_ATVSLD';
const TOKEN_DAYS = 30;
const PW_ITER = 300;
const MAX_FAILED = 5;
const LOCK_MINUTES = 15;
const PHOTO_MAX_BYTES = 200 * 1024;
const DEFAULT_PASSWORD = '123456';
/* Phân cấp (v4):
 *  P1 – Ban Giám đốc, lãnh đạo PKT: toàn trung tâm (BGĐ ẩn khỏi mọi danh sách).
 *  P2 – đội trưởng/phó, zone manager, foreman, PPC: quản lý đội mình (phân công, theo dõi, quản trị P3/P4).
 *  P3 – nhóm SAG & ATVSLĐ của đội (gồm cả nhóm P4_ATVSLD cũ, v4.1): phân công đội mình, làm SAG + ATVSLĐ được giao. Không quản trị ai.
 *  P4_SAG – các thành viên còn lại: chỉ nhận SAG.
 *  Quản trị (v4.1): P1 chỉnh P1–P4 · P2 chỉnh P2–P4 trong đội mình · P3, P4 không chỉnh được gì.
 *  P4_ATVSLD không còn: dữ liệu cũ ghi P4_ATVSLD được đọc là P3 (roleOf_). */
const ROLES = ['P1', 'P2', 'P3', 'P4_SAG'];
const ROLE_RANK = { P1: 1, P2: 2, P3: 3, P4_SAG: 4 };
/* Bảng mã chấm công (theo hướng dẫn chấm công): mã → [1 = đi làm / 0 = nghỉ, [[giờ bắt đầu, giờ kết thúc] (phút trong ngày)], diễn giải] */
const SHIFT_CODES = {"HC":[1,[[450, 990]],"Làm HC 7h30-16h30"],"OFF":[0,[],""],"C1_8":[1,[[780, 1260]],"Ca 1 từ 13-21h"],"C2_1":[1,[[840, 1320]],"Ca 2 từ 14-22h"],"C2_2":[1,[[900, 1380]],"Ca 2 từ 15-23h"],"C3_1":[1,[[1320, 360]],"Ca 3 từ 22-06h"],"HC+C2_2":[1,[[450, 990], [900, 1380]],"Hành chính+extend"],"HC+C3_1":[1,[[450, 990], [1320, 360]],"Hành chính+extend C3 22-6h"],"C2_2+C3_1":[1,[[900, 1380], [1320, 360]],"Ca 2 15-23h + extend"],"CS_4":[1,[[360, 1080]],"Ca 12h từ 6-18h"],"CC_5":[1,[[1080, 360]],"Ca 12h từ 18-06h"],"H1":[0,[],"Học"],"HN":[0,[],"Học nước ngoài, chấm công bổ sung"],"CTT":[0,[],"Tăng cường TT khác nhưng Off, ngày đi đường"],"CTN":[0,[],"Công tác hội họp hưởng công tác phí, hoặc NLĐ ctac tỉnh mà TT trả TNS"],"H1+C2_2":[1,[[900, 1380]],"Học+làm ca 2"],"H1+C3_1":[1,[[1320, 360]],"Học+làm ca 3"],"RO":[0,[],"Nghỉ không lương"],"H1_1":[0,[],"Học online, học trên tổng cty ko lấy vân tay"],"VT":[0,[],"Tham gia hội thao, văn nghệ, công đoàn trong tỉnh"],"VTN":[0,[],"Tham gia hội thao, văn nghệ, công đoàn ngoại tỉnh"],"D":[0,[],"Dạy ca hành chính"],"D+C2_2":[0,[[900, 1380]],"Dạy ca hành chính, làm thông ca 2"],"D+C3_1":[0,[[1320, 360]],"Dạy ca hành chính, làm ca 3"],"HC+D":[0,[[450, 990]],"Làm ca hành chính, dạy ca 2"],"DL":[1,[[450, 990]],"Vừa dạy vừa làm ca HC"],"OFFIX":[0,[],""],"H1/2":[1,[],"Học nửa buổi, tính làm thêm"],"H1_1/2":[1,[],"Học nửa buổi online, học trên tổng cty nửa buổi => tính làm thêm"],"B":[0,[],"Nghỉ bù, đội dky trên Bravo trước khi nghỉ"],"F":[0,[],"Nghỉ phép, đội dky trên Bravo trước khi nghỉ"],"HL":[1,[[450, 990]],"Học nửa buổi, làm nửa buổi"],"HL+C2_2":[1,[[900, 1380]],"Học nửa buổi, làm thông đến ca 2"],"LT":[0,[],"NLĐ làm thêm cả ngày, ko phân lịch làm việc"],"LTD":[0,[],"Giáo viên dạy dẫn đến thừa công"],"O1":[0,[],"Nghỉ ốm, có giấy xác nhận của cơ sở y tế"],"CS_6":[1,[[450, 1170]],"Ca 12h từ 7h30-19h30"],"CC_8":[1,[[1200, 480]],"Ca 12h từ 20h-8h"],"C1_6":[1,[[600, 1080]],"Ca 1 từ 10h-18h"],"D2+C3_1":[0,[[1320, 360]],"dạy ca 2, làm ca 3"],"H1+D":[0,[],"Học ca hành chính, dạy ca 2"],"C2_4":[1,[[990, 30]],"Ca 2 từ 16h30-24h30"],"C2_3":[1,[[960, 0]],"Ca 2 từ 16h-24h"],"OCC":[1,[],"Trực oncall ca chiều 12h"],"HC+OCC":[1,[[450, 990]],"Làm HC+Trực oncall ca chiều 12h"],"H1+OCC":[1,[],"Học +Trực oncall ca chiều 12h"],"OCS":[1,[],"Trực oncall ca sáng 12h"],"CS_4+OCC":[1,[[360, 1080]],"Làm CS + trực oncall ca chiều 12h"],"TOC":[1,[],"Trực oncall ca hành chính, 8h"],"TOC+C3_1":[1,[[1320, 360]],"Trực oncall ca hành chính, 8h+ làm ca 3 22h-06h"],"H1/2+C3_1":[1,[[1320, 360]],"Học nửa ngày+làm ca 3"],"D18":[1,[[780, 1260]],"Dạy ca 2 từ 13-21h"],"CS_7":[1,[[480, 1200]],"Ca 12h từ 8h-20h"],"CS_5":[1,[[420, 1140]],"Ca 12h từ 07-19h"],"C2_8":[1,[[1260, 300]],"Ca 2 từ 21h-05h"],"CC_1":[1,[[840, 120]],"Ca 12h từ 14h-02h"],"CC_4":[1,[[1020, 300]],"Ca 12h từ 17h-05h"],"CS_3":[1,[[300, 1020]],"Ca 12h từ 05h-17h"],"CC_5+LT":[1,[[1080, 360]],"trực chống bão YAGI"],"CS_9":[1,[[600, 1320]],"Ca 12h từ 10-22h"],"C1_4":[1,[[540, 1020]],"Ca từ 9h-17h"],"HOFF":[0,[],"OFF khi đang đi học"],"HC+2H":[1,[[450, 1110]],"Ca hành chính + làm thêm 2h"],"C1_3":[1,[[420, 960]],"Ca từ 7-16h"],"TCHC":[0,[],"Tăng cường TT khác làm ca 8h"],"TC12H":[0,[],"Tăng cường TT khác làm ca 12h"],"CC_2":[1,[[900, 180]],"Ca 12h từ 15h-03h"],"H1_1+C3_1":[1,[[1320, 360]],"Học ở TCty+làm ca 3"],"C2_6":[1,[[1080, 120]],"Ca 2 từ 18-2h sáng"],"C3_2":[1,[[1380, 420]],"Ca 3 từ 23h-7h sáng"],"C2_5":[1,[[1020, 60]],"Ca 2 từ 17-1h sáng"],"TS2":[0,[],"Nam nghỉ thai sản khi vợ sinh"],"C1_2":[1,[[360, 840]],"Ca 8h từ 6h-14h"],"C2_7":[1,[[1200, 240]],"Ca 8h từ 20h-4h"],"H2_1":[0,[],"Học ở nước ngoài"],"H_NB":[0,[],"Đào tạo nội bộ"],"CC_6":[1,[[1140, 420]],"Ca 12h từ 19h-07h"],"CC_7":[1,[[1170, 450]],"Ca 12h từ 19h30-07h30"],"R":[0,[],"Nghỉ việc riêng hưởng lương: hiếu hỷ"]};
const BRANCH_LABEL = { SAG: 'SAG', ATVSLD: 'ATVSLĐ' };
const P = 'V3_'; // tiền tố Script Properties của bản v3

/* Đội / phòng. to_rule tự chỉnh theo bảng chấm công mỗi lần đọc: đội ghi zone → zone, đội ghi Tổ 1/Tổ 2 → to2.
 * to_rule: zone = chia theo zone 128/34/567/AVI · to2 = Tổ 1 (128+AVI: T2, T7, CN) / Tổ 2 (34+567: T3–T6)
 * · to7 = 7 tổ, tổ n trực thứ n (Tổ 1 = CN, Tổ 2 = T2 … Tổ 7 = T7) · all = không chia tổ. */
const DEFAULT_TEAMS = [
  ['Đội 1', 'Đội 1', true, true, 'zone', 1], ['Đội 2', 'Đội 2', true, true, 'to2', 2], ['Đội 3', 'Đội 3', true, true, 'to2', 3],
  ['Đội 4', 'Đội 4', true, true, 'zone', 4], ['Đội 5', 'Đội 5', true, true, 'zone', 5], ['Đội 6', 'Đội 6', true, true, 'zone', 6],
  ['SCCT', 'SCCT', true, true, 'to7', 7], ['PVBD', 'PVBD', true, true, 'all', 8], ['PKT', 'Phòng Kỹ thuật', true, true, 'all', 9],
  ['BGĐ', 'Ban Giám đốc', false, false, 'all', 10],
];
/* Các đội quét bảng chấm công để dựng hồ sơ tháng (đổi ở SETTINGS → scan_teams, cách nhau bằng dấu phẩy). */
const SCAN_TEAMS_DEFAULT = ['Đội 1', 'Đội 2', 'Đội 3', 'Đội 4', 'Đội 5', 'Đội 6', 'SCCT', 'PVBD', 'PKT'];
const SCAN_TEAMS_V8 = 'Đội 1, Đội 2, Đội 3, Đội 4, Đội 5, Đội 6, SCCT, PVBD'; // danh sách cũ (chưa có PKT) → tự nâng lên mặc định mới
const ZONE_DAYS_DEFAULT = { '128': [1, 7], '34': [2, 3], '567': [4, 5], 'AVI': [6] };
/* Quyền ban đầu (từ bản cũ). Người không có trong bảng chấm công nào được tạo tay. */
const SEED_ROLES = [
  ['VAE00533', 'Nguyễn Thành Chung', 'BGĐ', 'P1'], ['VAE00827', 'Lê Tiến Dũng', 'BGĐ', 'P1'],
  ['VAE00561', 'Nguyễn Thái Sơn', 'PKT', 'P1'], ['VAE01047', 'Nguyễn Huy Tùng', 'PKT', 'P1'],
  ['VAE00422', 'Ngô Vĩnh Hà', 'Đội 5', 'P2'], ['VAE01984', 'Phạm Hồng Quân', 'Đội 5', 'P2'], ['VAE03668', 'Phạm Tiến Dũng', 'Đội 5', 'P2'],
];

/* ---------- Cấu trúc bảng ---------- */
const CFG = {
  USERS: ['vaeco_id', 'full_name', 'team', 'to', 'phone', 'role', 'active', 'manual', 'note', 'pw_salt', 'pw_hash', 'token_ver', 'failed',
    'locked_until', 'last_login', 'must_change', 'temp_password', 'month_seen', 'home_team', 'home_role', 'updated_by', 'updated_at',
    'line', 'chuc_vu', 'mgr_teams', 'atv'],
  TEAMS: ['code', 'name', 'sag', 'atvsld', 'to_rule', 'sort', 'active'],
  HANG_MUC: ['item_id', 'branch', 'team', 'stt', 'group', 'content', 'method', 'duration', 'section', 'sessions', 'photo_required',
    'sort', 'active', 'updated_by', 'updated_at'],
  SETTINGS: ['key', 'value', 'note'],
  THANG: ['month', 'spreadsheet_id', 'status', 'people', 'built_at', 'closed_at', 'url'],
  AUDIT_LOG: ['time', 'actor', 'role', 'action', 'target', 'detail'],
  /* Đầu mối P2 (danh sách chính thức). Có dòng → chỉ những người này là P2 (P1 giữ P1); P2 khác hạ P3. Không đưa vào repo công khai. */
  DAU_MOI_P2: ['vaeco_id', 'full_name', 'team', 'phu_trach_chung', 'ghi_chu'],
  /* Phân cấp chính thức (P1/P2/P3/P4_ATVSLD) + Line Đội 5. Nạp vào tài khoản bằng hàm apDungPhanCap(). Không đưa vào repo công khai. */
  PHAN_CAP: ['vaeco_id', 'full_name', 'team', 'role', 'chuc_vu', 'line', 'ghi_chu'],
  PUSH_SUBS: ['endpoint', 'vaeco_id', 'p256dh', 'auth', 'device', 'active', 'created_at', 'updated_at', 'last_ok', 'last_error'],
};
const NV_FIXED = ['Mã VAECO', 'Họ và Tên', 'Đội', 'Tổ', 'Số điện thoại', 'Tổng công ước tính', 'Số công còn thiếu (ước tính)', 'Đội khác có tên', 'Vai trò', 'Đội gốc', 'Đội hiện tại'];
const MON = {
  NGUON: ['team', 'parity', 'spreadsheet_id', 'sheet_month', 'sheet_year', 'status', 'people', 'read_at'],
  PHAN_CONG: ['asg_id', 'shift_date', 'team', 'branch', 'vaeco_id', 'full_name', 'to', 'zone', 'work_code', 'active',
    'created_by', 'created_at', 'updated_by', 'updated_at'],
  PHIEU: ['phieu_id', 'shift_date', 'team', 'branch', 'vaeco_id', 'full_name', 'to', 'zone', 'status', 'total', 'done',
    'nil', 'finding', 'open_findings', 'first_finding_at', 'started_at', 'submitted_at', 'updated_by', 'updated_at'],
  KET_QUA: ['record_id', 'phieu_id', 'shift_date', 'team', 'branch', 'to', 'zone', 'item_id', 'item_group', 'buoi', 'status', 'note',
    'finding_id', 'vaeco_id', 'full_name', 'created_at', 'updated_at', 'synced_at'],
  PHAT_HIEN: ['finding_id', 'record_id', 'phieu_id', 'shift_date', 'team', 'branch', 'to', 'zone', 'buoi', 'item_id', 'item_group',
    'item_content', 'note', 'photo1_id', 'photo1_link', 'photo1_info', 'photo2_id', 'photo2_link', 'photo2_info',
    'fix_status', 'fix_note', 'closed_at', 'closed_by', 'reported_by', 'reported_name', 'reported_at', 'updated_by', 'updated_at', 'source',
    'photo_count', 'photos_json', 'photo_more_links', 'fix_photos_json', 'fix_photo_links'],
};

/* ============================ HTTP ============================ */

/** đổi role P4_ATVSLD / P4_SAG → P3 trong kết quả trả cho app cũ */
function legacyRoles_(o, d) {
  d = d || 0;
  if (!o || typeof o !== 'object' || d > 6) return o;
  if (Array.isArray(o)) { for (let i = 0; i < o.length; i++) o[i] = legacyRoles_(o[i], d + 1); return o; }
  Object.keys(o).forEach((k) => {
    const v = o[k];
    if ((k === 'role' || k === 'home_role') && /^P4/.test(String(v))) o[k] = 'P3';
    else if (v && typeof v === 'object') o[k] = legacyRoles_(v, d + 1);
  });
  return o;
}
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
    // app cũ (≤ 3.1.x, chưa gửi cv) chỉ biết P1/P2/P3 → hiện P4_* thành P3 để không mất menu
    const out = (o) => json_(body.cv ? o : legacyRoles_(o));
    if (a === 'login') return out(login_(body));
    const me = auth_(body, a === 'changePassword' || a === 'me');
    const R = ROUTES[a];
    if (!R) return json_({ ok: false, error: 'Lệnh không hỗ trợ: ' + a });
    if (R.roles && R.roles.indexOf(me.role) < 0) return json_({ ok: false, code: 'FORBIDDEN', error: 'Tài khoản ' + me.role + ' không có quyền thực hiện thao tác này' });
    return out(R.fn(body, me));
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
  grid: { fn: grid_, roles: ['P1', 'P2', 'P3'] },
  saveAssign: { fn: saveAssign_, roles: ['P1', 'P2', 'P3'] },
  replaceAssign: { fn: replaceAssign_, roles: ['P1', 'P2', 'P3'] },
  refreshRoster: { fn: refreshRoster_, roles: ['P1', 'P2', 'P3'] },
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
  setRoles: { fn: setRoles_, roles: ['P1', 'P2'] },
  userCandidates: { fn: userCandidates_, roles: ['P1', 'P2'] },
  addUsers: { fn: addUsers_, roles: ['P1', 'P2'] },
  resetPassword: { fn: resetPassword_, roles: ['P1', 'P2'] },
  unlockUser: { fn: unlockUser_, roles: ['P1', 'P2'] },
  saveItem: { fn: saveItem_, roles: ['P1', 'P2'] },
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
/** Phiếu chỉ điền trong đúng ngày được phân công. '' = được. */
function dayRule_(shiftDate, whenIso) {
  if (ymd_() < shiftDate) return 'Chưa đến ngày ' + fmtVn_(shiftDate) + ' – chỉ điền checklist trong đúng ngày được phân công';
  if (dayOf_(whenIso) !== shiftDate) return 'Đã qua ngày ' + fmtVn_(shiftDate) + ' – chỉ điền checklist trong đúng ngày được phân công';
  return '';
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
/** Thư mục Drive riêng của tháng: VAECO_SAG_ATVSLD/Thang/<năm>/Thang_<MM-YYYY> */
function monthFolder_(ym) { return child_(child_(child_(rootFolder_(), 'Thang'), ym.slice(0, 4)), 'Thang_' + ym.slice(5, 7) + '-' + ym.slice(0, 4)); }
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
  DriveApp.getFileById(ss.getId()).moveTo(monthFolder_(ym)); // mỗi tháng một thư mục Drive riêng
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

/* ============================ XÁC THỰC ============================ */

function secret_() {
  let s = props_().getProperty(P + 'TOKEN_SECRET');
  if (!s) { s = hex_(randBytes_(32)); props_().setProperty(P + 'TOKEN_SECRET', s); }
  return s;
}
function sign_(payload) { return Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(payload, secret_())).replace(/=+$/, ''); }
function makeToken_(u) {
  const p = [u.vaeco_id, Number(u.token_ver) || 0, Date.now() + TOKEN_DAYS * 864e5].join('.');
  return 'v3.' + p + '.' + sign_(p);
}
function hashPw_(pw, salt) {
  let h = String(pw);
  for (let i = 0; i < PW_ITER; i++) h = hex_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, salt + '|' + h + '|' + i, Utilities.Charset.UTF_8));
  return h;
}
function setPassword_(u, pw) {
  u.pw_salt = hex_(randBytes_(16));
  u.pw_hash = hashPw_(pw, u.pw_salt);
  u.must_change = false; u.temp_password = '';
  u.token_ver = (Number(u.token_ver) || 0) + 1;
  u.failed = 0; u.locked_until = '';
  u._dirty = true;
}
/** Chính sách mật khẩu khi người dùng tự đặt: ≥ 10 ký tự, có chữ hoa, chữ thường, chữ số, ký tự đặc biệt; không khoảng trắng; không chứa mã nhân viên. */
const PW_MIN = 10;
function checkPolicy_(pw, id) {
  pw = String(pw || '');
  const miss = [];
  if (pw.length < PW_MIN) miss.push('tối thiểu ' + PW_MIN + ' ký tự');
  if (!/[A-Z]/.test(pw)) miss.push('chữ in hoa (A–Z)');
  if (!/[a-z]/.test(pw)) miss.push('chữ thường (a–z)');
  if (!/[0-9]/.test(pw)) miss.push('chữ số (0–9)');
  if (!/[^A-Za-z0-9\s]/.test(pw)) miss.push('ký tự đặc biệt (vd ! @ # $ % & * ?)');
  if (/\s/.test(pw)) miss.push('không có khoảng trắng');
  const num = String(id || '').replace(/^VAE0*/i, '');
  if (num && num.length >= 3 && pw.toUpperCase().indexOf(num) >= 0) miss.push('không chứa mã nhân viên');
  if (miss.length) throw new Error('Mật khẩu chưa đạt: ' + miss.join(', '));
}
function roleOf_(r) {
  r = String(r || '').toUpperCase().trim().replace(/\s+/g, '');
  if (r === 'P4A' || r === 'P4_ATVSLĐ' || r === 'P4_ATVSLD') r = 'P3'; // v4.1: nhóm P4_ATVSLD gộp vào P3
  if (r === 'P4S' || r === 'P4') r = 'P4_SAG';
  return ROLES.indexOf(r) >= 0 ? r : 'P4_SAG';
}
const rankOf_ = (r) => ROLE_RANK[roleOf_(r)] || 5;
/** Đội người này quản lý được (P2/P3): đội của mình + đội ghi thêm ở mgr_teams. */
function myTeams_(me) {
  const out = [me.team];
  String(me.mgr_teams || '').split(/[,;]/).map((x) => x.trim()).filter((x) => x).forEach((x) => { if (out.indexOf(x) < 0) out.push(x); });
  return out;
}
/** Nhánh người có cấp này được nhận (v4.1.1): P3 nhận cả hai; P4_SAG, P1, P2 nhận SAG; P1/P2 đồng thời thuộc P3 (atv) nhận cả SAG và ATVSLĐ. */
function canTake_(role, br, atv) {
  role = roleOf_(role);
  if (role === 'P1' || role === 'P2') return /^P(3|4_ATVSLD)$/.test(String(atv || '')) || br === 'SAG'; // v4.1.1: P1/P2 nhận SAG; ATVSLĐ khi đồng thời thuộc P3

  if (role === 'P3') return true;
  if (role === 'P4_SAG') return br === 'SAG';
  return false;
}
function publicUser_(u) {
  return { vaeco_id: u.vaeco_id, full_name: u.full_name, team: u.team || '', to: u.to || '', phone: u.phone || '', role: roleOf_(u.role), must_change: false,
    line: u.line || '', chuc_vu: u.chuc_vu || '', mgr_teams: u.mgr_teams || '', atv: u.atv || '' };
}
function userLite_(u) {
  return { vaeco_id: u.vaeco_id, full_name: u.full_name, team: u.team || '', to: u.to || '', phone: u.phone || '',
    role: roleOf_(u.role), active: truthy_(u.active), token_ver: Number(u.token_ver) || 0, line: u.line || '', chuc_vu: u.chuc_vu || '', mgr_teams: u.mgr_teams || '', atv: u.atv || '' };
}
function cacheUser_(u) { CacheService.getScriptCache().put('u3:' + u.vaeco_id, JSON.stringify(userLite_(u)), 180); }
function dropUserCache_(id) { CacheService.getScriptCache().remove('u3:' + normId_(id)); }
/** Mã VAECO dạng chuẩn: 'VAE' + 5 chữ số. Nhận '1234', 'vae1234', 'VAE01234' → 'VAE01234'. */
function vaeId_(v) {
  const s = normId_(v);
  const m = s.match(/^(?:VAE)?0*(\d{1,})$/);
  if (!m) return s;
  return 'VAE' + (m[1].length < 5 ? ('00000' + m[1]).slice(-5) : m[1]);
}
function findUser_(id) {
  const t = cfg_('USERS');
  const want = vaeId_(id);
  const num = (x) => { const m = normId_(x).match(/^VAE0*(\d+)$/); return m ? m[1] : null; };
  const n = num(want);
  return { t: t, u: t.rows.find((r) => normId_(r.vaeco_id) === want) || (n ? t.rows.find((r) => num(r.vaeco_id) === n) : undefined) };
}
function auth_(body) {
  const m = String(body.token || '').split('.');
  if (m.length !== 5 || m[0] !== 'v3') throw new Error('AUTH: Vui lòng đăng nhập');
  const payload = m.slice(1, 4).join('.');
  if (sign_(payload) !== m[4]) throw new Error('AUTH: Phiên đăng nhập không hợp lệ');
  if (Number(m[3]) < Date.now()) throw new Error('AUTH: Phiên đăng nhập đã hết hạn, vui lòng đăng nhập lại');
  let u = null;
  const c = CacheService.getScriptCache().get('u3:' + m[1]);
  if (c) u = JSON.parse(c);
  else { const f = findUser_(m[1]); if (f.u) { cacheUser_(f.u); u = userLite_(f.u); } }
  if (!u || !u.vaeco_id) throw new Error('AUTH: Tài khoản không tồn tại');
  if (!truthy_(u.active)) throw new Error('AUTH: Tài khoản đã bị vô hiệu hóa');
  if (Number(u.token_ver) !== Number(m[2])) throw new Error('AUTH: Mật khẩu hoặc quyền đã thay đổi, vui lòng đăng nhập lại');
  u.role = roleOf_(u.role);
  return u;
}
function login_(b) {
  const id = vaeId_(b.vaeco_id);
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
      return { ok: false, error: 'Tài khoản tạm khóa đến ' + Utilities.formatDate(new Date(u.locked_until), TZ, 'HH:mm') + ' do nhập sai nhiều lần. Liên hệ P1/P2 để mở khóa.' };
    }
    if (!u.pw_hash) { setPassword_(u, DEFAULT_PASSWORD); }
    if (hashPw_(pw, u.pw_salt) !== u.pw_hash) {
      u.failed = (Number(u.failed) || 0) + 1;
      if (u.failed >= MAX_FAILED) u.locked_until = Utilities.formatDate(new Date(Date.now() + LOCK_MINUTES * 6e4), TZ, "yyyy-MM-dd'T'HH:mm:ssXXX");
      u._dirty = true; save_(f.t);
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
    checkPolicy_(np, u.vaeco_id);
    if (np === String(b.old_password)) throw new Error('Mật khẩu mới phải khác mật khẩu cũ');
    setPassword_(u, np);
    u.updated_by = me.vaeco_id; u.updated_at = now_();
    save_(f.t); cacheUser_(u);
    audit_(me, 'changePassword', me.vaeco_id, '');
    return { ok: true, token: makeToken_(u), user: publicUser_(u) };
  } finally { lock.releaseLock(); }
}

/* ============================ ĐỘI, TỔ TRỰC ============================ */

function teamsCfg_() {
  if (MEMO.teams) return MEMO.teams;
  const rows = cfg_('TEAMS').rows.filter((t) => t.code && (t.active === '' || truthy_(t.active)));
  const list = rows.length ? rows : DEFAULT_TEAMS.map((d) => ({ code: d[0], name: d[1], sag: d[2], atvsld: d[3], to_rule: d[4], sort: d[5] }));
  const out = list.map((t) => ({ code: String(t.code), name: String(t.name || t.code), sag: truthy_(t.sag), atvsld: truthy_(t.atvsld),
    to_rule: String(t.to_rule || 'all'), sort: Number(t.sort) || 99 })).sort((a, b) => a.sort - b.sort);
  if (rows.length) MEMO.teams = out;
  return out;
}
function teamInfo_(code) { return teamsCfg_().find((t) => t.code === code) || null; }
function zoneDays_() {
  const s = String(setting_('sag_zone_days') || '').trim();
  if (!s) return ZONE_DAYS_DEFAULT;
  const out = {};
  s.split(';').forEach((p) => { const m = p.split(':'); if (m.length === 2) out[m[0].trim()] = m[1].split(',').map(Number).filter((n) => n >= 1 && n <= 7); });
  return Object.keys(out).length ? out : ZONE_DAYS_DEFAULT;
}
/** Zone SAG trực trong ngày (Đội 5) */
function dutyZone_(ymd) { const d = isoDow_(ymd), z = zoneDays_(); return Object.keys(z).find((k) => z[k].indexOf(d) >= 0) || ''; }
/** Tổ trực của đội trong ngày: chuỗi tổ, hoặc '' = mọi người. */
function dutyTo_(rule, ymd) {
  const d = isoDow_(ymd);
  if (rule === 'zone') return dutyZone_(ymd);
  if (rule === 'to2') return d === 1 || d === 6 || d === 7 ? '1' : '2';
  if (rule === 'to7') return d === 7 ? '1' : String(d + 1);
  return '';
}
function dutyLabel_(rule, to) { return !to ? '' : rule === 'zone' ? 'Zone ' + to : 'Tổ ' + to; }
/** Tổ của người → khóa luân phiên. Bảng chấm công các đội ghi khác nhau:
 *  Đội 5 / Đội 1 / Đội 4 / Đội 6 ghi zone (128, 34, 567, AVI); Đội 3 ghi số (1, 2); Đội 2 ghi "Tổ 1", "Tổ 2"; SCCT ghi 1–7.
 *  Đội chia 2 tổ (to2): zone 128 + AVI = Tổ 1, zone 34 + 567 = Tổ 2.
 *  Chữ khác (CB, CBQL, FM, FM-PPC, CB+FM, CBD, TC …) → không theo luân phiên (luôn được chọn). */
function toNorm_(to) { return String(to || '').trim().toUpperCase().replace(/^(T[ỔO]|ZONE)\s*/, '').trim(); }
function toKey_(rule, to) {
  const s = toNorm_(to);
  const z = ['128', '34', '567', 'AVI'].indexOf(s) >= 0 ? s : '';
  if (rule === 'zone') return z;
  if (rule === 'to2') { if (z) return z === '128' || z === 'AVI' ? '1' : '2'; return /^0?[12]$/.test(s) ? String(Number(s)) : ''; }
  if (rule === 'to7') return /^0?[1-7]$/.test(s) ? String(Number(s)) : '';
  return '';
}
function onDuty_(rule, to, ymd) { const k = toKey_(rule, to); const d = dutyTo_(rule, ymd); return !d || !k || k === d; }
/** Mã công "đi tăng cường" nơi khác: *_TC / *TC (HC_TC, C2_1TC…), TCHC, TC12H, TC12L, CTt.
 *  Ngày đó người này KHÔNG có mặt ở đội của bảng chấm công này. */
function isAwayTC_(code) {
  return String(code || '').toUpperCase().split('+').some((t) => /^(TCHC|TC12H|TC12L|CTT)$|_?TC$/.test(t.trim()));
}
/** Mã công → thông tin trong bảng mã (chữ hoa, bỏ khoảng trắng). */
function shiftInfo_(code) {
  const k = String(code || '').toUpperCase().replace(/\s+/g, '');
  return k ? SHIFT_CODES[k] || null : null;
}
/** Đi làm theo bảng mã chấm công (cột Làm/Nghỉ): OFF, phép, học, dạy, đào tạo, công tác, đi tăng cường = không phân công được. */
function isWorking_(code) {
  if (isAwayTC_(code)) return false;
  const i = shiftInfo_(code);
  if (i) return i[0] === 1;
  return String(code || '').toUpperCase().split('+')   // mã chưa có trong bảng: đoán theo dạng mã
    .some((t) => /^(HC|HL|DL|C\d_\d+|CS_\d+|CC_\d+|OCC|OCS|TOC)$/.test(t.trim()));
}
/** Giờ làm của mã: [[bắt đầu, kết thúc] phút] – mã ghép lấy giờ từng phần. */
function shiftRanges_(code) {
  const i = shiftInfo_(code);
  if (i && i[1].length) return i[1];
  const out = [];
  String(code || '').toUpperCase().split('+').forEach((t) => { const j = SHIFT_CODES[t.trim()]; if (j) j[1].forEach((r) => out.push(r)); });
  return out;
}
const hm_ = (m) => { m = ((m % 1440) + 1440) % 1440; const h = Math.floor(m / 60), mi = m % 60; return h + 'h' + (mi ? ('0' + mi).slice(-2) : ''); };
/** "20h-4h <8h>" – giờ ca để hiển thị / thông báo. */
function shiftText_(code) {
  const rr = shiftRanges_(code);
  if (!rr.length) { const i = shiftInfo_(code); return i ? i[2] : ''; }
  return rr.map((r) => { const d = ((r[1] - r[0]) % 1440 + 1440) % 1440 || 1440; return hm_(r[0]) + '-' + hm_(r[1]) + ' <' + (d / 60) + 'h>'; }).join(' + ');
}

/** Cách chia trực của đội theo cột Tổ trong bảng chấm công: đội ghi zone (128, 34, 567, AVI) → trực theo zone riêng từng zone;
 *  đội ghi Tổ 1 / Tổ 2 → trực theo tổ. Chỉ đổi giữa 'zone' và 'to2' (SCCT 7 tổ, PVBD không chia giữ nguyên). Trả về danh sách đã đổi. */
function autoToRules_(byTeam) {
  const T = cfg_('TEAMS');
  const ch = [];
  T.rows.forEach((r) => {
    const v = byTeam[r.code];
    const cur = String(r.to_rule || 'all');
    if (!v || !v.length || (cur !== 'zone' && cur !== 'to2')) return;
    let z = 0, n = 0;
    v.forEach((x) => { const s = toNorm_(x); if (['128', '34', '567', 'AVI'].indexOf(s) >= 0) z++; else if (/^0?[12]$/.test(s)) n++; });
    const want = z > n ? 'zone' : n > z ? 'to2' : cur;
    if (want !== cur) { r.to_rule = want; r._dirty = true; ch.push(r.code + ': ' + (cur === 'zone' ? 'zone' : 'tổ') + ' → ' + (want === 'zone' ? 'zone' : 'tổ')); }
  });
  if (ch.length) { save_(T); MEMO.teams = null; try { audit_(SYS, 'autoToRule', '', ch.join('; ')); } catch (e) { /* bỏ qua */ } }
  return ch;
}

/* ============================ SỔ TỔNG NHÂN VIÊN THEO THÁNG ============================ */

function linkbccId_() {
  const s = setting_('linkbcc_id');
  if (s) return s;
  return LINKBCC_ID_DEFAULT.indexOf('__') === 0 ? '' : LINKBCC_ID_DEFAULT;
}
/** [{team, odd, even}] từ tab LINKBCC của file Tổng hợp bảng chấm công */
function linkbcc_() {
  const id = linkbccId_();
  if (!id) throw new Error('Chưa khai báo file Tổng hợp bảng chấm công (SETTINGS linkbcc_id)');
  const sh = SpreadsheetApp.openById(id).getSheetByName('LINKBCC');
  if (!sh) throw new Error('File Tổng hợp bảng chấm công không có tab LINKBCC');
  const v = sh.getDataRange().getDisplayValues();
  const sid = (s) => (String(s || '').match(/\/d\/([-\w]{25,})/) || String(s || '').match(/^([-\w]{25,})$/) || [])[1] || '';
  return v.slice(1).filter((r) => String(r[0]).trim()).map((r) => ({ team: String(r[0]).trim(), odd: sid(r[1]), even: sid(r[2]) }));
}
/** Khóa so khớp tên đội: bỏ dấu, chữ hoa, bỏ khoảng trắng – "PVBĐ" = "PVBD", "ĐỘI 1" = "Đội 1", "Đội SCCT" = "SCCT". */
function teamKey_(s) {
  const k = String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[đĐ]/g, 'D').toUpperCase().replace(/[^A-Z0-9]/g, '');
  const m = k.match(/^(?:DOI|PHONG)([A-Z][A-Z0-9]*)$/);
  return m ? m[1] : k;
}
/** Các đội phải quét (mã đội theo bảng TEAMS): SETTINGS scan_teams, mặc định Đội 1–6, SCCT, PVBD. */
function scanTeams_() {
  let s = String(setting_('scan_teams') || '').trim();
  if (s.replace(/\s+/g, '') === SCAN_TEAMS_V8.replace(/\s+/g, '')) s = SCAN_TEAMS_DEFAULT.join(', '); // bản cũ chưa có PKT
  const list = s ? s.split(/[,;\n]/).map((x) => x.trim()).filter((x) => x) : SCAN_TEAMS_DEFAULT.slice();
  const cfg = teamsCfg_();
  const out = [];
  list.forEach((x) => {
    const k = teamKey_(x);
    const t = cfg.find((c) => teamKey_(c.code) === k || teamKey_(c.name) === k);
    const code = t ? t.code : x;
    if (out.indexOf(code) < 0) out.push(code);
  });
  return out;
}
/** Link bảng chấm công của đúng các đội cần quét, theo thứ tự danh sách; đội không có dòng ở LINKBCC vẫn có mặt (missing). */
function scanLinks_() {
  const by = {};
  linkbcc_().forEach((r) => { const k = teamKey_(r.team); if (!by[k]) by[k] = r; });
  return scanTeams_().map((team) => { const r = by[teamKey_(team)]; return { team: team, odd: r ? r.odd : '', even: r ? r.even : '', missing: !r }; });
}
/** Đọc 1 bảng chấm công: kiểm tra B1/B2, trả về người. */
function readTimesheet_(sid) {
  const ss = SpreadsheetApp.openById(sid);
  const sh = ss.getSheetByName('Bảng chấm công') || ss.getSheets().find((s) => /ch[ấa]m c[ôo]ng/i.test(s.getName()));
  if (!sh) throw new Error('Không có tab "Bảng chấm công"');
  const vals = sh.getDataRange().getDisplayValues();
  return parseTimesheet_(vals);
}
/** Chuỗi trông như mã chấm công (để nhận ô ghi lệch cột); không nhận LT/LTD vì cột làm thêm giờ có thể ghi các mã này */
function shiftLike_(s) {
  const k = String(s || '').toUpperCase().replace(/\s+/g, '');
  if (!k || /^LTD?$/.test(k)) return false;
  return k.split('+').every((t) => SHIFT_CODES[t] || /^(HC|OFF|OFFIX(ED)?|C\d_\d+|CS_\d+|CC_\d+|H\d(_\d)?|D\d*|[A-Z0-9]+_?TC|TC12[HL]|CTT|VTN?)$/.test(t));
}
function num_(s) { const n = Number(String(s || '').replace(/\s/g, '').replace(',', '.')); return isNaN(n) ? '' : n; }
function parseTimesheet_(vals) {
  const month = Number(String((vals[0] || [])[1] || '').trim()) || 0;
  const year = Number(String((vals[1] || [])[1] || '').trim()) || 0;
  const hr = vals.findIndex((r) => r.some((c) => /M[ãa] VAECO/i.test(String(c))));
  if (hr < 0) throw new Error('Không thấy dòng tiêu đề "Mã VAECO"');
  const H = vals[hr].map((c) => String(c).trim());
  const idCol = H.findIndex((c) => /M[ãa] VAECO/i.test(c));
  const nameCol = H.findIndex((c) => /H[ọo] v[àa] T[êe]n/i.test(c));
  let toCol = -1;
  for (let r = hr + 1; r <= hr + 3 && r < vals.length && toCol < 0; r++) toCol = vals[r].findIndex((c) => /^T[ổo]$/i.test(String(c).trim()));
  if (toCol < 0) toCol = nameCol + 1;
  const phoneCol = H.findIndex((c) => /đi[eệ]n tho[aạ]i/i.test(c));
  const totalCol = H.findIndex((c) => /T[ổo]ng c[ôo]ng [ưu][ớo]c t[íi]nh/i.test(c));
  let lackCol = -1;
  for (let r = hr; r <= hr + 3 && r < vals.length && lackCol < 0; r++) lackCol = vals[r].findIndex((c) => /c[ôo]ng c[òo]n thi[ếe]u/i.test(String(c)));
  if (lackCol < 0) lackCol = H.findIndex((c) => /^C[ôo]ng TC$/i.test(c));
  const dayCol = {};
  H.forEach((c, i) => { if (i > nameCol && /^\d{1,2}$/.test(c)) { const d = Number(c); if (d >= 1 && d <= 31 && dayCol[d] === undefined) dayCol[d] = i; } });
  const people = [];
  const seen = {};
  for (let r = hr + 1; r < vals.length; r++) {
    const id = normId_(vals[r][idCol]);
    if (!/^VAE\d+$/.test(id) || seen[id]) continue;
    seen[id] = 1;
    const codes = [];
    for (let d = 1; d <= 31; d++) {
      let c = dayCol[d] !== undefined ? String(vals[r][dayCol[d]] || '').trim() : '';
      // v4.1.2: có dòng (vd FM-PPC Đội 5) ghi lệch sang trái – mã của ngày d nằm ở cột ngay sau ô "Chấm công" của ngày d-1
      if (!c && dayCol[d] !== undefined && dayCol[d - 1] !== undefined) {
        const s = String(vals[r][dayCol[d - 1] + 1] || '').trim();
        if (s && dayCol[d - 1] + 1 !== dayCol[d] && shiftLike_(s)) c = s;
      }
      codes.push(c);
    }
    people.push({ id: id, name: String(vals[r][nameCol] || '').replace(/\s*-\s*B\d.*$/, '').replace(/\s+/g, ' ').trim(),
      to: String(vals[r][toCol] || '').trim(), phone: phoneCol >= 0 ? String(vals[r][phoneCol] || '').trim() : '',
      total: totalCol >= 0 ? num_(vals[r][totalCol]) : '', lack: lackCol >= 0 ? num_(vals[r][lackCol]) : '', codes: codes });
  }
  return { month: month, year: year, people: people, days: Object.keys(dayCol).length };
}
function marks_(p) { return p.codes.filter((c) => c && c !== '0').length; }

/** Dựng / cập nhật NHAN_VIEN của tháng ym từ bảng chấm công của mọi đội. */
function buildMonth_(ym) {
  const mm = Number(ym.slice(5, 7)), yy = Number(ym.slice(0, 4));
  const parity = mm % 2 ? 'odd' : 'even';
  const links = scanLinks_(); // chỉ các đội cần quét – đủ 8 đội, không lấy PKT
  const src = [];
  const all = {};
  let prev = null; // dữ liệu lần đọc trước – giữ lại cho đội đọc lỗi / bảng chưa đúng tháng, không để mất quân số
  try { prev = monthSheet_(ym, 'NHAN_VIEN', false) ? staff_(ym) : null; } catch (e) { prev = null; }
  // Tháng mới mà bảng đội chưa sang tháng: lấy danh sách người + tổ của THÁNG TRƯỚC làm nền (chưa có ngày công)
  let last = null;
  const lastOf = () => {
    if (last === null) { try { const pym = addMonths_(ym, -1); last = monthSheet_(pym, 'NHAN_VIEN', false) ? staff_(pym) : {}; } catch (e) { last = {}; } }
    return last;
  };
  const keepPrev = (s) => {
    let n = 0;
    const has = prev && Object.keys(prev).some((id) => prev[id].teams && prev[id].teams[s.team] && prev[id].teams[s.team].codes.some((c) => c));
    const base = has ? prev : lastOf();
    Object.keys(base || {}).forEach((id) => {
      const r = base[id].teams && base[id].teams[s.team];
      if (!r || (base !== prev && r.role === 'Một phần tháng')) return;
      (all[id] = all[id] || []).push({ team: s.team, id: id, name: r.name, to: r.to, phone: r.phone, total: base === prev ? r.total : '', lack: base === prev ? r.lack : '',
        codes: base === prev ? r.codes : [] });
      n++;
    });
    if (n) { s.status += base === prev ? ' – giữ dữ liệu lần đọc trước' : ' – tạm lấy danh sách tháng trước'; s.people = n; }
  };
  links.forEach((l) => {
    const sid = l[parity];
    const s = { team: l.team, parity: parity === 'odd' ? 'Tháng lẻ' : 'Tháng chẵn', spreadsheet_id: sid, sheet_month: '', sheet_year: '', status: '', people: 0, read_at: now_() };
    src.push(s);
    if (l.missing) { s.status = 'Không có dòng đội này ở tab LINKBCC'; keepPrev(s); return; }
    if (!sid) { s.status = 'Chưa có link ' + (parity === 'odd' ? 'tháng lẻ' : 'tháng chẵn') + ' ở tab LINKBCC'; keepPrev(s); return; }
    try {
      const ts = readTimesheet_(sid);
      s.sheet_month = ts.month; s.sheet_year = ts.year;
      if (ts.month !== mm || ts.year !== yy) { s.status = 'Bảng đang là tháng ' + ts.month + '/' + ts.year + ' – chưa sang ' + ymLabel_(ym); keepPrev(s); return; }
      s.status = 'OK'; s.people = ts.people.length;
      ts.people.forEach((p) => { (all[p.id] = all[p.id] || []).push(Object.assign({ team: l.team }, p)); });
    } catch (e) { s.status = 'Lỗi: ' + String(e.message || e).slice(0, 120); keepPrev(s); }
  });
  // Thuật toán xếp người – chạy 0:15 ngày 1 (tạo hồ sơ tháng mới), quét lại mỗi tuần, tháng chẵn / lẻ như nhau:
  //  1. Gom mọi dòng cùng Mã VAECO trên bảng chấm công các đội của tháng.
  //  2. Ngày CÓ MẶT LÀM VIỆC ở một đội = mã đi làm (HC, ca, ca 12h, trực oncall…). Không tính OFF, phép, học, dạy, ô 0 / trống,
  //     và KHÔNG TÍNH ngày mà bất kỳ bảng nào ghi đi tăng cường (HC_TC, C2_1TC, TCHC, TC12H, TC12L, CTt).
  //  3. ĐỘI HIỆN TẠI = đội có ngày làm gần hôm nay nhất (tháng sau: đội nhiều ngày làm nhất). Tài khoản theo đội này.
  //  4. ĐỘI GỐC: nếu ở đội cũ chấm công 0 (không làm ngày nào) mà lại có tên đi làm ở tổ của đội khác
  //     → người đó là QUÂN SỐ TẠM THỜI của đội đang làm; đội cũ là đội gốc (về lại thì tự trả về, P2 được trả quyền).
  //  5. Đội chỉ có tên mà không làm ngày nào → không tính quân số ở đội đó. Đi tăng cường → không tính.
  //  6. Không còn trong bảng chấm công nào → không vào danh sách phân công; Quản trị đánh dấu "Không có trong BCC".
  // đội ghi zone → trực theo zone; đội ghi Tổ 1 / Tổ 2 → trực theo tổ (chỉ xét đội đọc được tháng này)
  const okT = {}; src.forEach((s) => { if (s.status === 'OK') okT[s.team] = 1; });
  const byTeam = {};
  Object.keys(all).forEach((id) => all[id].forEach((p) => { if (okT[p.team]) (byTeam[p.team] = byTeam[p.team] || []).push(p.to); }));
  const ruleChanges = autoToRules_(byTeam);
  const order = {};
  teamsCfg_().forEach((t, i) => { order[t.code] = i; });
  const ord = (t) => (order[t] === undefined ? 99 : order[t]);
  const today = ymd_(), tym = ymOf_(today);
  const lastDay = ym === tym ? Number(today.slice(8, 10)) : ym < tym ? 31 : 0;
  const rows = [], homes = [];
  Object.keys(all).forEach((id) => {
    const c = all[id];
    const tcDay = (d) => c.some((x) => isAwayTC_(x.codes[d]));
    const info = c.map((p) => ({ p: p, w: p.codes.map((code, d) => (isWorking_(code) && !tcDay(d) ? d + 1 : 0)).filter((d) => d) }));
    const cmp = (a, b) => b.w.length - a.w.length || marks_(b.p) - marks_(a.p) || (Number(b.p.total) || 0) - (Number(a.p.total) || 0) || ord(a.p.team) - ord(b.p.team);
    const working = info.filter((x) => x.w.length);
    const lastW = (x) => x.w.filter((d) => d <= lastDay).reduce((m, d) => Math.max(m, d), 0);
    const cur = working.length ? working.slice().sort((a, b) => (lastDay ? lastW(b) - lastW(a) : 0) || cmp(a, b))[0]
      : (info.find((x) => !x.p.codes.length) || info.slice().sort(cmp)[0]); // chưa có ngày công: theo danh sách tháng trước
    const zero = info.filter((x) => x !== cur && !x.w.length);
    const base = working.length && zero.length ? zero.slice().sort((a, b) => ord(a.p.team) - ord(b.p.team))[0] : cur;
    const name = cur.p.name || (c.find((x) => x.name) || {}).name || '';
    const phone = cur.p.phone || (c.find((x) => x.phone) || {}).phone || '';
    info.forEach((x) => {
      if (x !== cur && !x.w.length && x.p.codes.length) return; // đội cũ chấm 0 / chỉ có tên / ngày đi tăng cường → không tính quân số ở đội đó
      rows.push({ id: id, name: name, team: x.p.team, to: x.p.to, phone: phone, total: x.p.total, lack: x.p.lack,
        others: c.filter((y) => y !== x.p).map((y) => y.team).join(', '),
        role: x === cur ? (base === cur ? 'Chính' : 'Tạm thời') : 'Một phần tháng', home: base.p.team, cur: cur.p.team, codes: x.p.codes });
    });
    homes.push({ id: id, name: name, team: cur.p.team, to: cur.p.to, phone: phone, base: base.p.team });
  });
  rows.sort((a, b) => ord(a.team) - ord(b.team) || String(a.to).localeCompare(String(b.to), 'vi', { numeric: true }) || a.name.localeCompare(b.name, 'vi'));
  writeNhanVien_(ym, rows);
  const nt = mtab_(ym, 'NGUON', true);
  nt.sh.getRange(2, 1, Math.max(nt.sh.getLastRow(), 2), nt.head.length).clearContent();
  nt.rows = src.map((s) => Object.assign({ _dirty: true }, s));
  save_(nt);
  syncUsers_(ym, homes); // tài khoản theo đội hiện tại, nhớ đội gốc
  const p2 = null;
  const t = cfg_('THANG');
  const r = t.rows.find((x) => x.month === ym);
  if (r) { r.people = homes.length; r.built_at = now_(); r._dirty = true; save_(t); }
  CacheService.getScriptCache().remove('nv5:' + ym);
  return { month: ym, people: homes.length, temporary: rows.filter((x) => x.role === 'Tạm thời').length, sources: src, rule_changes: ruleChanges, p2: p2 };
}
function writeNhanVien_(ym, rows) {
  const sh = monthSheet_(ym, 'NHAN_VIEN', true);
  const n = daysIn_(ym);
  const head = NV_FIXED.concat(Array.from({ length: n }, (_, i) => ('0' + (i + 1)).slice(-2) + '/' + ym.slice(5, 7) + '/' + ym.slice(2, 4)));
  sh.clearContents();
  sh.getRange(1, 1, 1, head.length).setValues([head]); styleHead_(sh, head.length);
  sh.setFrozenColumns(3);
  if (rows.length) {
    sh.getRange(2, 1, rows.length, head.length).setNumberFormat('@').setValues(rows.map((p) => [p.id, p.name, p.team, p.to, p.phone,
      p.total === '' ? '' : String(p.total).replace('.', ','), p.lack === '' ? '' : String(p.lack).replace('.', ','), p.others, p.role || 'Chính', p.home || p.team, p.cur || p.team].concat(p.codes.slice(0, n))));
  }
}
/** Đọc NHAN_VIEN (đệm 10 phút): {id: dòng ở đội hiện tại + teams: {đội: dòng}} – dòng = {id,name,team,to,phone,total,lack,others,role,home,cur,codes[]}.
 *  Đọc theo tiêu đề nên sổ tháng cũ (chưa có cột Vai trò) vẫn đọc đúng. */
function staff_(ym) {
  const cache = CacheService.getScriptCache();
  const key = 'nv5:' + ym;
  const parts = cache.get(key);
  if (parts) {
    const n = Number(parts);
    const got = cache.getAll(Array.from({ length: n }, (_, i) => key + ':' + i));
    if (Object.keys(got).length === n) { let s = ''; for (let i = 0; i < n; i++) s += got[key + ':' + i]; return JSON.parse(s); }
  }
  const sh = monthSheet_(ym, 'NHAN_VIEN', false);
  const out = {};
  if (sh && sh.getLastRow() > 1) {
    const all = sh.getRange(1, 1, sh.getLastRow(), sh.getLastColumn()).getDisplayValues();
    const H = all[0].map((c) => String(c).trim());
    const d0 = H.findIndex((c) => /^\d{2}\/\d{2}\/\d{2}$/.test(c));
    const col = (name) => H.indexOf(name);
    const cRole = col('Vai trò'), cHome = col('Đội gốc') >= 0 ? col('Đội gốc') : col('Đội chính'), cCur = col('Đội hiện tại');
    all.slice(1).forEach((r) => {
      const id = normId_(r[0]);
      if (!id) return;
      const row = { id: id, name: r[1], team: r[2], to: r[3], phone: r[4], total: r[5], lack: r[6], others: r[7],
        role: cRole >= 0 ? (r[cRole] || 'Chính') : 'Chính', home: cHome >= 0 ? (r[cHome] || r[2]) : r[2],
        cur: cCur >= 0 ? (r[cCur] || r[2]) : r[2], codes: r.slice(d0 >= 0 ? d0 : NV_FIXED.length) };
      const cur = out[id];
      if (row.team === row.cur || !cur) {
        const teams = cur ? cur.teams : {};
        out[id] = Object.assign(row, { teams: teams });
      }
      out[id].teams[row.team] = Object.assign({}, row, { teams: undefined });
    });
  }
  try {
    const s = JSON.stringify(out), size = 90000, put = {};
    const n = Math.ceil(s.length / size) || 1;
    for (let i = 0; i < n; i++) put[key + ':' + i] = s.slice(i * size, (i + 1) * size);
    put[key] = String(n);
    cache.putAll(put, 600);
  } catch (e) { /* bỏ đệm */ }
  return out;
}
/** Dòng của người này trong danh sách quân số của đội (đội hiện tại hoặc đội có làm một phần tháng) */
function staffIn_(st, id, team) { const p = st[normId_(id)]; return p && p.teams ? p.teams[team] || null : p && p.team === team ? p : null; }
function codeOf_(ym, id, ymd) { const p = staff_(ym)[normId_(id)]; return p ? (p.codes[Number(ymd.slice(8, 10)) - 1] || '') : ''; }

/** Người có trong sổ tháng → tài khoản (thêm mới P3 mật khẩu mặc định; cập nhật tên/đội/tổ; giữ quyền và mật khẩu). */
function syncUsers_(ym, rows) {
  const t = cfg_('USERS');
  const map = {};
  t.rows.forEach((u) => { if (u.vaeco_id) map[normId_(u.vaeco_id)] = u; });
  let added = 0, moved = 0;
  const cur = ym >= ymOf_(ymd_());
  const dm = mgrPinMap_(); // P1/P2/P3 theo bảng PHAN_CAP – giữ đội ghi trong bảng, không kéo theo bảng chấm công
  rows.forEach((p) => {
    let u = map[p.id];
    if (!u) {
      u = { vaeco_id: p.id, full_name: p.name, team: p.team, to: p.to, phone: p.phone, role: 'P4_SAG', active: true, manual: false, month_seen: ym, updated_by: 'HE_THONG', updated_at: now_(), _dirty: true };
      t.rows.push(u); map[p.id] = u; added++; return;
    }
    if (!cur && String(u.month_seen || '') > ym) return; // không ghi đè bằng tháng cũ
    const temp = p.base && p.base !== p.team; // đang là quân số tạm thời ở đội khác
    // v4.1: chức vụ và đơn vị kế thừa từ tháng trước – P1/P2/P3 giữ đội đang ghi, chỉ P4 đi theo bảng chấm công
    const changedTeam = u.team !== p.team && !truthy_(u.manual) && !dm[p.id] && rankOf_(u.role) > 3;
    if (changedTeam) {
      moved++;
      const back = u.home_team && p.team === u.home_team; // về lại đội gốc
      if (back) {
        if ((u.home_role === 'P2' || u.home_role === 'P3') && rankOf_(u.role) > rankOf_(u.home_role)) { u.role = u.home_role; u.token_ver = (Number(u.token_ver) || 0) + 1; }
        u.note = ('Về lại ' + p.team + ' ' + ymLabel_(ym) + '. ' + (u.note || '')).slice(0, 300);
      }
      u.team = p.team;
    }
    if (!truthy_(u.manual) && rankOf_(u.role) > 3) {
      if (temp) u.home_team = p.base;
      else if (u.home_team && (p.team === u.home_team || !changedTeam)) { u.home_team = ''; u.home_role = ''; }
    }
    if (!truthy_(u.manual) && String(p.to || '').trim()) { u.to = p.to; } // tháng mới chưa ghi tổ → giữ tổ/zone tháng trước
    if (p.name) u.full_name = p.name;
    if (p.phone) u.phone = p.phone;
    u.month_seen = ym; u.updated_at = now_(); u._dirty = true;
  });
  save_(t);
  const cache = CacheService.getScriptCache();
  const keys = Object.keys(map).map((id) => 'u3:' + id);
  for (let i = 0; i < keys.length; i += 100) cache.removeAll(keys.slice(i, i + 100));
  return { added: added, moved: moved };
}

/* ---------- Hẹn giờ tự động ----------
 *  0:15 ngày 1 hằng tháng  monthClose  : đóng sổ tháng cũ (lưu trữ), TẠO SỔ THÁNG MỚI trong thư mục Drive mới của tháng.
 *                                        Đội nào bảng chưa sang tháng → tạm lấy danh sách người + tổ tháng trước; cấp (P1/P2/P3) giữ từ tháng trước.
 *  12:00 và 23:30 hằng ngày dailyRefresh: quét lại bảng chấm công các đội → cập nhật sổ tháng app đang dùng;
 *                                        người đã phân công mà nay nghỉ → ô đỏ, báo P2 của đội chọn người thay.
 *  Quét 9 đơn vị: Đội 1–6, SCCT, PVBD, PKT (SETTINGS scan_teams).
 *  Cần ngay: Quản trị / Phân công → "Đọc lại bảng chấm công". */
function refreshMonth_(why) {
  const ym = ymOf_(ymd_());
  if (!monthBook_(ym, false)) monthBook_(ym, true);
  try {
    const r = buildMonth_(ym);
    audit_(SYS, why, ym, r.people + ' người · ' + r.sources.filter((x) => x.status !== 'OK').map((x) => x.team + ': ' + x.status).join('; '));
    return r;
  } catch (e) { Logger.log('Đọc bảng chấm công lỗi: ' + e); return null; }
}
function dailyRefresh() {
  const r = refreshMonth_('dailyRefresh');
  try { notifyNeedReplace_(); } catch (e) { Logger.log('Báo cần người thay lỗi: ' + e); }
  return r;
}
function weeklyRefresh() { return dailyRefresh(); }
function newMonthCheck() {
  const ym = ymOf_(ymd_());
  let pending = !monthBook_(ym, false);
  if (!pending) {
    const src = mrows_(ym, 'NGUON');
    const ok = {};
    src.forEach((x) => { if (x.status === 'OK') ok[teamKey_(x.team)] = 1; });
    pending = scanTeams_().some((t) => !ok[teamKey_(t)]); // còn đội chưa đọc được tháng này (chưa sang tháng, lỗi, thiếu link)
  }
  return pending ? refreshMonth_('newMonthCheck') : 'Đủ đội – không cần đọc lại';
}
/** Phân công còn hiệu lực (hôm nay trở đi, chưa bắt đầu chấm) mà người đó nay KHÔNG đi làm / đi tăng cường / không còn trong quân số đội
 *  → cần người thay. Trả về [{a, reason}]. */
function needReplace_(ym, team) {
  const today = ymd_();
  const st = staff_(ym);
  const ph = {};
  mrows_(ym, 'PHIEU').forEach((r) => { ph[r.phieu_id] = r; });
  const out = [];
  mrows_(ym, 'PHAN_CONG').filter((a) => truthy_(a.active) && a.shift_date >= today && (!team || a.team === team)).forEach((a) => {
    const p = ph[a.asg_id];
    if (p && (p.status === 'submitted' || Number(p.done) > 0 || Number(p.finding) > 0)) return; // đã làm – giữ nguyên
    const row = staffIn_(st, a.vaeco_id, a.team);
    let why = '';
    if (!row) why = 'Không còn trong quân số ' + a.team;
    else {
      const code = row.codes[Number(String(a.shift_date).slice(8, 10)) - 1] || '';
      if (isAwayTC_(code)) why = 'Đi tăng cường (' + code + ')';
      else if (!isWorking_(code)) why = 'Nghỉ (' + (code || 'trống') + ')';
    }
    if (why) out.push({ a: a, reason: why });
  });
  return out;
}
/** Sau mỗi lần quét: báo P2 của đội (và người phân công) những ô đỏ MỚI – mỗi ô chỉ báo một lần. */
function notifyNeedReplace_() {
  const ym = ymOf_(ymd_());
  let list = needReplace_(ym);
  const nx = addMonths_(ym, 1);
  if (monthBook_(nx, false)) list = list.concat(needReplace_(nx));
  const pr = props_();
  let seen = {};
  try { seen = JSON.parse(pr.getProperty(P + 'NEED_SEEN') || '{}'); } catch (e) { seen = {}; }
  const today = ymd_();
  Object.keys(seen).forEach((k) => { if (k.slice(0, 10) < today) delete seen[k]; });
  const fresh = list.filter((x) => !seen[x.a.shift_date + '|' + x.a.asg_id]);
  fresh.forEach((x) => { seen[x.a.shift_date + '|' + x.a.asg_id] = 1; });
  pr.setProperty(P + 'NEED_SEEN', JSON.stringify(seen));
  if (!fresh.length) return { sent: 0 };
  const byTeam = {};
  fresh.forEach((x) => { (byTeam[x.a.team] = byTeam[x.a.team] || []).push(x); });
  const users = cfg_('USERS').rows.filter((u) => truthy_(u.active));
  const msgs = [];
  Object.keys(byTeam).forEach((team) => {
    const g = byTeam[team];
    const to = users.filter((u) => (roleOf_(u.role) === 'P2' || roleOf_(u.role) === 'P3') && myTeams_(u).indexOf(team) >= 0).map((u) => normId_(u.vaeco_id));
    g.forEach((x) => { if (x.a.created_by && to.indexOf(normId_(x.a.created_by)) < 0) to.push(normId_(x.a.created_by)); });
    const body = g.slice(0, 6).map((x) => fmtVn_(x.a.shift_date) + ' · ' + BRANCH_LABEL[x.a.branch] + ' · ' + x.a.full_name + ' – ' + x.reason).join('\n') + (g.length > 6 ? '\n…' : '');
    to.forEach((id) => msgs.push({ to: id, tag: 'need-' + team + '-' + today, url: './#assign', title: team + ': ' + g.length + ' phân công cần người thay', body: body }));
  });
  return pushSend_(msgs);
}
/** Giữ tên cũ để chạy tay trong trình soạn thảo: đọc lại ngay bảng chấm công tháng này. */
function hourlyRefresh() { return refreshMonth_('manualRefresh'); }
/** 0:15 ngày 1: đóng sổ tháng cũ, chuyển ảnh tháng cũ vào lưu trữ, mở sổ tháng mới. */
function monthClose() {
  const today = ymd_();
  try {
    if (today.slice(8, 10) !== '01') return;
    const prev = addMonths_(ymOf_(today), -1);
    closeMonth_(prev);
    monthBook_(ymOf_(today), true);
    try { buildMonth_(ymOf_(today)); audit_(SYS, 'newMonth', ymOf_(today), 'Tạo sổ tháng mới'); } catch (e) { Logger.log('Tháng mới chưa đọc được: ' + e); }
  } finally { scheduleMonthClose(); }
}
function closeMonth_(ym) {
  if (props_().getProperty(P + 'CLOSED_' + ym)) return 'Đã đóng';
  const ss = monthBook_(ym, false);
  if (!ss) return 'Không có sổ tháng ' + ym;
  try { buildMonth_(ym); } catch (e) { Logger.log('Đọc lần cuối lỗi: ' + e); }
  try { monthlyReport_(ym); } catch (e) { Logger.log('Báo cáo tháng lỗi: ' + e); }
  const me = Session.getEffectiveUser();
  ss.getSheets().forEach((sh) => {
    sh.getProtections(SpreadsheetApp.ProtectionType.SHEET).forEach((p) => p.remove());
    const p = sh.protect().setDescription('Đã đóng sổ ' + ymLabel_(ym) + ' – chỉ đọc');
    try { p.addEditor(me); p.removeEditors(p.getEditors().filter((u) => u.getEmail() !== me.getEmail())); if (p.canDomainEdit()) p.setDomainEdit(false); } catch (e) { /* bỏ qua */ }
  });
  ss.rename('VAECO_SAG_ATVSLD_' + ym.slice(5, 7) + '-' + ym.slice(0, 4) + ' (Đã đóng)');
  const arch = child_(child_(rootFolder_(), 'Luu_tru'), ym.slice(0, 4));
  DriveApp.getFileById(ss.getId()).moveTo(arch);
  const pf = child_(rootFolder_(), 'Anh_Finding').getFoldersByName(ym);
  if (pf.hasNext()) { const f = pf.next(); f.setName('Anh_' + ym); f.moveTo(arch); }
  props_().setProperty(P + 'CLOSED_' + ym, now_());
  const t = cfg_('THANG');
  const r = t.rows.find((x) => x.month === ym);
  if (r) { r.status = 'Đã đóng'; r.closed_at = now_(); r._dirty = true; save_(t); }
  audit_(SYS, 'closeMonth', ym, 'Đã đóng sổ và chuyển ảnh vào lưu trữ');
  return 'OK';
}
/** Hẹn đúng 0:15 ngày 1 tháng sau (trigger một lần), luôn được hẹn lại sau mỗi lần chạy. */
function scheduleMonthClose() {
  ScriptApp.getProjectTriggers().filter((t) => t.getHandlerFunction() === 'monthClose').forEach((t) => ScriptApp.deleteTrigger(t));
  const next = addMonths_(ymOf_(ymd_()), 1);
  const at = new Date(next + '-01T00:15:00+07:00');
  ScriptApp.newTrigger('monthClose').timeBased().at(at).create();
  return at;
}

/* ============================ PHẠM VI THEO VAI TRÒ ============================ */

function canManageTeam_(me, team) { return me.role === 'P1' || ((me.role === 'P2' || me.role === 'P3') && myTeams_(me).indexOf(team) >= 0); }
/** Đội được xem: P1 → đội chọn (hoặc mọi đội); P2/P3 → đội mình. */
function viewTeams_(me, team) {
  if (me.role === 'P1') return team && team !== 'ALL' ? [team] : null;
  const mt = myTeams_(me);
  return team && mt.indexOf(team) >= 0 ? [team] : mt.length > 1 && (!team || team === 'ALL') ? mt : [me.team];
}
function inTeams_(teams, t) { return !teams || teams.indexOf(t) >= 0; }
function assertTeam_(me, team) { if (me.role !== 'P1' && myTeams_(me).indexOf(team) < 0) throw new Error('FORBIDDEN: Chỉ được thao tác trong ' + (me.team || 'đội của mình')); }

/* ============================ DANH MỤC ============================ */

function itemsFor_(me) {
  return cfg_('HANG_MUC').rows.filter((r) => r.item_id && (r.active === '' || truthy_(r.active)))
    .map((r) => ({ item_id: r.item_id, branch: r.branch, team: r.team || '*', stt: Number(r.stt) || 0, group: r.group, content: r.content,
      method: r.method, duration: r.duration, section: r.section || 'daily', photo_required: truthy_(r.photo_required), sort: Number(r.sort) || Number(r.stt) || 0 }))
    .sort((a, b) => (a.branch < b.branch ? -1 : a.branch > b.branch ? 1 : a.sort - b.sort));
}
function phieuDate_(pid) { const m = String(pid).match(/^PC_(\d{4})(\d{2})(\d{2})_/); return m ? m[1] + '-' + m[2] + '-' + m[3] : ''; }
function asgId_(date, team, branch, vid) { return 'PC_' + String(date).replace(/-/g, '') + '_' + teamSlug_(team) + '_' + branch + '_' + normId_(vid); }
/** Phân công đang hiệu lực trong khoảng ngày (gom từ các sổ tháng) */
function asgBetween_(from, to, teams) {
  let out = [];
  monthsBetween_(from, to).forEach((ym) => {
    out = out.concat(mrows_(ym, 'PHAN_CONG').filter((a) => truthy_(a.active) && a.shift_date >= from && a.shift_date <= to && inTeams_(teams, a.team)));
  });
  return out;
}
function phieuMap_(from, to) {
  const out = {};
  monthsBetween_(from, to).forEach((ym) => { mrows_(ym, 'PHIEU').forEach((r) => { out[r.phieu_id] = pub_(r); }); });
  return out;
}
function asgOut_(a, ph, co) {
  const p = ph || {};
  const st = Number(p.finding) > 0 ? 'finding' : p.status === 'submitted' ? 'good' : Number(p.done) > 0 ? 'doing' : 'todo';
  return { asg_id: a.asg_id || a.phieu_id, shift_date: a.shift_date, team: a.team, branch: a.branch, vaeco_id: a.vaeco_id, full_name: a.full_name,
    to: a.to, zone: a.zone, work_code: a.work_code || '', state: st, status: p.status || '', done: Number(p.done) || 0, total: Number(p.total) || 0,
    nil: Number(p.nil) || 0, finding: Number(p.finding) || 0, open_findings: Number(p.open_findings) || 0,
    first_finding_at: p.first_finding_at || '', submitted_at: p.submitted_at || '', started_at: p.started_at || '', co: co || [] };
}

function master_(b, me) {
  const today = ymd_();
  const users = cfg_('USERS').rows.filter((u) => u.vaeco_id && truthy_(u.active))
    .filter((u) => u.team !== 'BGĐ' && (me.role === 'P1' || myTeams_(me).indexOf(u.team) >= 0 || roleOf_(u.role) === 'P1'))
    .map((u) => ({ vaeco_id: u.vaeco_id, full_name: u.full_name, team: u.team || '', to: u.to || '', role: roleOf_(u.role), line: u.line || '' }));
  const settings = {};
  cfg_('SETTINGS').rows.forEach((r) => { if (r.key && r.key !== 'linkbcc_id') settings[r.key] = r.value; });
  const from = addDays_(today, -7), to = addDays_(today, 30);
  const all = asgBetween_(from, to, null);
  const mine = all.filter((a) => normId_(a.vaeco_id) === normId_(me.vaeco_id));
  const ph = phieuMap_(from, to);
  const my = mine.map((a) => asgOut_(a, ph[a.asg_id], all.filter((x) => x.shift_date === a.shift_date && x.team === a.team && x.branch === a.branch && x.asg_id !== a.asg_id)
    .map((x) => ({ vaeco_id: x.vaeco_id, full_name: x.full_name }))));
  const z = zoneDays_();
  return { ok: true, version: VERSION, user: publicUser_(me), teams: teamsCfg_().filter((t) => t.code !== 'BGĐ'), shifts: SHIFT_CODES, zones: Object.keys(z).map((k) => ({ to: k, label: 'Zone ' + k, days: z[k] })),
    items: itemsFor_(me), users: users, settings: settings, my: my, today: today };
}

/* ============================ THÔNG TIN CHUNG (ma trận đội × 7 ngày) ============================ */

function board_(b, me) {
  const date = isYmd_(b.date) ? b.date : ymd_();
  // range = 'month': cả tháng chứa ngày đã chọn (lịch kéo ngang); mặc định: tuần Thứ 2 → Chủ nhật
  const month = b.range === 'month';
  const monday = month ? date.slice(0, 8) + '01' : addDays_(date, 1 - isoDow_(date));
  const sunday = month ? date.slice(0, 8) + ('0' + daysIn_(date.slice(0, 7))).slice(-2) : addDays_(monday, 6);
  const nDays = month ? daysIn_(date.slice(0, 7)) : 7;
  const teams = viewTeams_(me, b.team);
  const rows = asgBetween_(monday, sunday, teams);
  const ph = phieuMap_(monday, sunday);
  const quick = findingsBetween_(monday, sunday, teams).filter((f) => !f.phieu_id);
  const tlist = teamsCfg_().filter((t) => (t.sag || t.atvsld) && inTeams_(teams, t.code));
  const days = [];
  for (let i = 0; i < nDays; i++) {
    const d = addDays_(monday, i);
    days.push({ date: d, dow: isoDow_(d), duty: {} }); // v4: bỏ trực zone theo thứ – ai đi làm cũng phân công được
  }
  const cells = {};
  rows.forEach((a) => { const k = a.team + '|' + a.shift_date; (cells[k] = cells[k] || []).push(asgOut_(a, ph[a.asg_id])); });
  quick.forEach((f) => { const k = f.team + '|' + f.shift_date; (cells[k] = cells[k] || []).push(Object.assign({ quick: true }, f)); });
  Object.keys(cells).forEach((k) => cells[k].sort((x, y) => (x.quick ? 1 : 0) - (y.quick ? 1 : 0) || String(x.branch).localeCompare(String(y.branch)) || String(x.full_name || '').localeCompare(String(y.full_name || ''))));
  return { ok: true, monday: monday, from: monday, to: sunday, range: month ? 'month' : 'week', teams: tlist.map((t) => ({ code: t.code, name: t.name })), days: days, cells: cells };
}

/* ============================ PHÂN CÔNG (lưới bảng chấm công) ============================ */

/** Lưới phân công cả tháng của 1 đội: người × ngày, mã chấm công, tổ trực, phân công hiện có. */
function grid_(b, me) {
  const team = me.role === 'P1' ? (b.team || me.team) : (b.team && myTeams_(me).indexOf(b.team) >= 0 ? b.team : me.team);
  const t = teamInfo_(team);
  if (!t) throw new Error('Không có đội ' + team);
  const ym = /^\d{4}-\d{2}$/.test(String(b.month || '')) ? b.month : ymOf_(b.date || ymd_());
  if (!monthBook_(ym, false) && ym >= ymOf_(ymd_())) { monthBook_(ym, true); try { buildMonth_(ym); } catch (e) { /* chưa có bảng */ } }
  const st = staff_(ym);
  const users = {};
  cfg_('USERS').rows.forEach((u) => { if (u.vaeco_id) users[normId_(u.vaeco_id)] = u; });
  const people = Object.keys(st).map((id) => staffIn_(st, id, team)).filter((p) => p)
    .map((p) => ({ id: p.id, name: p.name, to: p.to, phone: p.phone, total: p.total, lack: p.lack, others: p.others, codes: p.codes.slice(0, daysIn_(ym)),
      temp: p.role === 'Tạm thời', part: p.role === 'Một phần tháng', home: p.home || '', cur: p.cur || '',
      user: !!(users[p.id] && truthy_(users[p.id].active)), role: users[p.id] ? roleOf_(users[p.id].role) : 'P4_SAG',
      line: users[p.id] ? users[p.id].line || '' : '', chuc_vu: users[p.id] ? users[p.id].chuc_vu || '' : '', atv: users[p.id] ? users[p.id].atv || '' : '' }))
    .filter((p) => !(users[p.id] && users[p.id].team === 'BGĐ'));
  // v4.1: hiện lịch làm việc của mọi người thuộc đội (P1, P2, P3, P4_SAG) kể cả khi tên nằm ở bảng chấm công đội khác
  Object.keys(users).forEach((id) => {
    const u = users[id];
    if (!truthy_(u.active) || u.team === 'BGĐ' || (rankOf_(u.role) > 3 && !st[id]) || myTeams_(u).indexOf(team) < 0 || people.some((p) => p.id === id)) return;
    const any = st[id];
    people.push({ id: id, name: u.full_name, to: u.to || (any ? any.to : ''), phone: u.phone || '', total: '', lack: '', others: '', codes: any ? any.codes.slice(0, daysIn_(ym)) : [],
      temp: false, part: false, home: '', cur: any ? any.cur || any.team : '', guest: true, user: true, role: roleOf_(u.role), line: u.line || '', chuc_vu: u.chuc_vu || '', atv: u.atv || '' });
  });
  const n = daysIn_(ym);
  const days = [];
  for (let d = 1; d <= n; d++) {
    const date = ym + '-' + ('0' + d).slice(-2);
    days.push({ date: date, dow: isoDow_(date), duty: '', duty_label: '' }); // bỏ trực theo zone/ngày: cứ đi làm là phân công được
  }
  const ph = phieuMap_(ym + '-01', ym + '-' + n);
  const asg = {};
  mrows_(ym, 'PHAN_CONG').filter((a) => truthy_(a.active) && a.team === team).forEach((a) => {
    asg[a.shift_date + '|' + a.branch + '|' + normId_(a.vaeco_id)] = asgOut_(a, ph[a.asg_id]);
  });
  const need = {};
  needReplace_(ym, team).forEach((x) => { need[x.a.shift_date + '|' + x.a.branch + '|' + normId_(x.a.vaeco_id)] = x.reason; });
  // người đã phân công nhưng không còn trong quân số đội → vẫn hiện một dòng để thấy ô đỏ và thay người
  Object.keys(asg).forEach((k) => {
    const id = k.split('|')[2];
    if (people.some((p) => p.id === id)) return;
    const a = asg[k];
    people.push({ id: id, name: a.full_name || id, to: a.to || '', phone: '', total: '', lack: '', others: '', codes: [], temp: false, part: false, home: '', cur: '',
      gone: true, user: !!(users[id] && truthy_(users[id].active)), role: users[id] ? roleOf_(users[id].role) : 'P4_SAG', line: users[id] ? users[id].line || '' : '' });
  });
  const src = mrows_(ym, 'NGUON').find((s) => s.team === team) || null;
  return { ok: true, team: team, team_info: t, month: ym, days: days, people: people, asg: asg, need: need, source: src ? pub_(src) : null, today: ymd_(),
    lines: team === 'Đội 5' ? ['LUF', 'VNA'] : [] };
}

/** Nhãn tổ/zone của người: 'Zone 128', 'Tổ 2' … */
function toLabel_(rule, to) { const k = toKey_(rule, to); return k ? (rule === 'zone' ? 'Zone ' + k : 'Tổ ' + k) : String(to || ''); }
/** Có giao được nhánh br ngày date cho người id ở đội không? → '' nếu được, ngược lại lý do. */
function canAssign_(t, st, users, team, id, date, br) {
  if (date < ymd_()) return 'ngày đã qua';
  if (br === 'SAG' && !t.sag) return t.name + ' không có nhánh SAG';
  if (br === 'ATVSLD' && !t.atvsld) return t.name + ' không có nhánh ATVSLĐ';
  const p = staffIn_(st, id, team);
  if (!p) return 'không có trong bảng chấm công ' + team;
  const u = users[id];
  if (!u || !truthy_(u.active)) return 'chưa có tài khoản đang dùng';
  if (!canTake_(u.role, br, u.atv)) return roleOf_(u.role) + ' không thuộc nhóm ATVSLĐ – chỉ nhận SAG';
  const code = p.codes[Number(date.slice(8, 10)) - 1] || '';
  if (!isWorking_(code)) return isAwayTC_(code) ? 'đi tăng cường (' + code + ')' : 'không đi làm (' + (code || 'trống') + ')';
  return '';
}
/** Thay người cho một phân công (ô đỏ): {team, date, branch, from, to} – bỏ người cũ, giao người mới trong cùng một lần lưu. */
function replaceAssign_(b, me) {
  const team = me.role === 'P1' ? b.team : me.team;
  assertTeam_(me, team);
  const t = teamInfo_(team);
  if (!t) throw new Error('Không có đội ' + team);
  const date = String(b.date || ''), br = b.branch, from = normId_(b.from), to = normId_(b.to);
  if (!isYmd_(date) || (br !== 'SAG' && br !== 'ATVSLD') || !/^VAE\d+$/.test(to)) throw new Error('Thiếu thông tin thay người');
  if (from === to) throw new Error('Chọn người khác để thay');
  const ym = ymOf_(date);
  const users = {};
  cfg_('USERS').rows.forEach((u) => { if (u.vaeco_id) users[normId_(u.vaeco_id)] = u; });
  const st = staff_(ym);
  const why = canAssign_(t, st, users, team, to, date, br);
  const pto = staffIn_(st, to, team);
  if (why) throw new Error(((pto && pto.name) || to) + ': ' + why);
  const changes = [];
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const tb = mtab_(ym, 'PHAN_CONG', true);
    const ph = {};
    mrows_(ym, 'PHIEU').forEach((r) => { ph[r.phieu_id] = r; });
    const old = from ? tb.rows.find((x) => x.asg_id === asgId_(date, team, br, from) && truthy_(x.active)) : null;
    if (old) {
      const p = ph[old.asg_id];
      if (p && (p.status === 'submitted' || Number(p.done) > 0 || Number(p.finding) > 0)) throw new Error('Người cũ đã bắt đầu chấm – không thay được');
      old.active = false; old.updated_by = me.vaeco_id; old.updated_at = now_(); old._dirty = true;
      changes.push({ a: pub_(old), removed: true });
    }
    const aid = asgId_(date, team, br, to);
    let a = tb.rows.find((x) => x.asg_id === aid);
    if (!a) { a = { asg_id: aid, created_by: me.vaeco_id, created_at: now_() }; tb.rows.push(a); }
    Object.assign(a, { shift_date: date, team: team, branch: br, vaeco_id: to, full_name: pto.name, to: pto.to,
      zone: toLabel_(t.to_rule, pto.to), work_code: pto.codes[Number(date.slice(8, 10)) - 1] || '',
      active: true, updated_by: me.vaeco_id, updated_at: now_(), _dirty: true });
    changes.push({ a: pub_(a), removed: false });
    save_(tb);
    audit_(me, 'replaceAssign', team, date + ':' + br + ':' + (from || '-') + '→' + to);
  } finally { lock.releaseLock(); }
  const push = notifyAssignments_(changes);
  return { ok: true, changed: changes.length, push: push };
}
/** ops: [{date, branch, id, on}] – thêm (on) / bỏ phân công. */
function saveAssign_(b, me) {
  const team = me.role === 'P1' ? b.team : me.team;
  assertTeam_(me, team);
  const t = teamInfo_(team);
  if (!t) throw new Error('Không có đội ' + team);
  const ops = (b.ops || []).filter((o) => isYmd_(o.date) && (o.branch === 'SAG' || o.branch === 'ATVSLD') && /^VAE\d+$/.test(normId_(o.id)));
  if (!ops.length) return { ok: true, changed: 0 };
  const today = ymd_();
  const users = {};
  cfg_('USERS').rows.forEach((u) => { if (u.vaeco_id) users[normId_(u.vaeco_id)] = u; });
  const byMonth = {};
  ops.forEach((o) => { (byMonth[ymOf_(o.date)] = byMonth[ymOf_(o.date)] || []).push(o); });
  const changes = [], errors = [];
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    Object.keys(byMonth).forEach((ym) => {
      const tb = mtab_(ym, 'PHAN_CONG', true);
      const ph = {};
      mrows_(ym, 'PHIEU').forEach((r) => { ph[r.phieu_id] = r; });
      const st = staff_(ym);
      byMonth[ym].forEach((o) => {
        const id = normId_(o.id), br = o.branch, date = o.date;
        const lbl = (st[id] && st[id].name || id) + ' ' + BRANCH_LABEL[br] + ' ' + fmtVn_(date);
        if (date < today) { errors.push(lbl + ': ngày đã qua'); return; }
        const aid = asgId_(date, team, br, id);
        let a = tb.rows.find((x) => x.asg_id === aid);
        if (o.on) {
          if (a && truthy_(a.active)) return;
          const why = canAssign_(t, st, users, team, id, date, br);
          if (why) { errors.push(lbl + ': ' + why); return; }
          const p = staffIn_(st, id, team);
          const code = p.codes[Number(date.slice(8, 10)) - 1] || '';
          if (!a) { a = { asg_id: aid, created_by: me.vaeco_id, created_at: now_() }; tb.rows.push(a); }
          Object.assign(a, { shift_date: date, team: team, branch: br, vaeco_id: id, full_name: p.name, to: p.to,
            zone: toLabel_(t.to_rule, p.to),
            work_code: code, active: true, updated_by: me.vaeco_id, updated_at: now_(), _dirty: true });
          changes.push({ a: pub_(a), removed: false });
        } else {
          if (!a || !truthy_(a.active)) return;
          const p = ph[aid];
          if (p && (p.status === 'submitted' || Number(p.done) > 0 || Number(p.finding) > 0)) { errors.push(lbl + ': đã bắt đầu chấm – không bỏ được'); return; }
          a.active = false; a.updated_by = me.vaeco_id; a.updated_at = now_(); a._dirty = true;
          changes.push({ a: pub_(a), removed: true });
        }
      });
      save_(tb);
    });
    if (changes.length) audit_(me, 'saveAssign', team, changes.map((c) => (c.removed ? '-' : '+') + c.a.shift_date + ':' + c.a.branch + ':' + c.a.vaeco_id).join(' '));
  } finally { lock.releaseLock(); }
  const push = changes.length ? notifyAssignments_(changes) : { sent: 0 };
  return { ok: true, changed: changes.length, errors: errors, push: push };
}
function refreshRoster_(b, me) {
  const ym = /^\d{4}-\d{2}$/.test(String(b.month || '')) ? b.month : ymOf_(ymd_());
  if (props_().getProperty(P + 'CLOSED_' + ym)) throw new Error('Sổ tháng ' + ymLabel_(ym) + ' đã đóng');
  monthBook_(ym, true);
  const r = buildMonth_(ym);
  audit_(me, 'refreshRoster', ym, r.people + ' người');
  try { notifyNeedReplace_(); } catch (e) { /* bỏ qua */ }
  return { ok: true, month: ym, people: r.people, sources: r.sources, rule_changes: r.rule_changes || [], p2: r.p2 || null };
}

/* ============================ PHIẾU: XEM CHI TIẾT ============================ */

function rowsByPhieu_(ym, tab, pid) {
  const sh = monthSheet_(ym, tab, false);
  if (!sh || sh.getLastRow() < 2) return [];
  const head = ensureHeaders_(sh, MON[tab]);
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
  const d = phieuDate_(pid);
  if (!d) throw new Error('Mã phiếu không hợp lệ');
  const ym = ymOf_(d);
  const asgs = mrows_(ym, 'PHAN_CONG');
  const a = asgs.find((x) => x.asg_id === pid) || null;
  const p = mrows_(ym, 'PHIEU').find((x) => x.phieu_id === pid) || null;
  const base = a || p;
  if (!base) throw new Error('Không tìm thấy phiếu');
  // v4.1.3: P2/P3 xem được phiếu của mọi đội mình quản lý (đội chính + mgr_teams), không chỉ đội chính
  if (me.role !== 'P1' && myTeams_(me).indexOf(base.team) < 0 && normId_(base.vaeco_id) !== normId_(me.vaeco_id)) throw new Error('FORBIDDEN: Phiếu của đội khác');
  const recs = rowsByPhieu_(ym, 'KET_QUA', pid);
  const fins = rowsByPhieu_(ym, 'PHAT_HIEN', pid).filter((f) => f.fix_status !== 'VOID');
  const co = a ? asgs.filter((x) => truthy_(x.active) && x.shift_date === a.shift_date && x.team === a.team && x.branch === a.branch && x.asg_id !== a.asg_id)
    .map((x) => ({ vaeco_id: x.vaeco_id, full_name: x.full_name })) : [];
  return { ok: true, assignment: asgOut_(base, p, co), phieu: p ? pub_(p) : null, records: recs, findings: fins };
}

/* ============================ GHI KẾT QUẢ (đồng bộ từ máy) ============================ */

/* Ảnh finding: không giới hạn 2 ảnh. Ảnh 1, 2 vẫn ghi vào cột photo1_/photo2_ như cũ (tương thích sổ cũ);
   toàn bộ danh sách ảnh (kể cả ảnh 3, 4…) lưu ở cột photos_json, link Drive của ảnh 3 trở đi ở photo_more_links. */
const PHOTO_MAX_PER_FINDING = 10;
function photoCols_(f, photos, keepIfMissing) {
  const list = (photos || []).filter((p) => p && p.file_id).sort((a, b) => Number(a.slot) - Number(b.slot)).slice(0, PHOTO_MAX_PER_FINDING);
  if (!list.length && keepIfMissing) return;
  [1, 2].forEach((n) => {
    const p = list[n - 1];
    if (p) { f['photo' + n + '_id'] = p.file_id; f['photo' + n + '_link'] = driveUrl_(p.file_id); f['photo' + n + '_info'] = JSON.stringify(p.info || {}); }
    else { f['photo' + n + '_id'] = ''; f['photo' + n + '_link'] = ''; f['photo' + n + '_info'] = ''; }
  });
  f.photo_count = list.length || '';
  f.photos_json = list.length ? JSON.stringify(list.map((p) => ({ slot: Number(p.slot) || 0, file_id: String(p.file_id), info: p.info || {} }))) : '';
  f.photo_more_links = list.slice(2).map((p) => driveUrl_(p.file_id)).join('\n');
}
function driveUrl_(id) { return 'https://drive.google.com/file/d/' + id + '/view'; }

function saveBatch_(b, me) {
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const pids = uniqIds_([].concat((b.records || []).map((r) => r.phieu_id), (b.phieus || []).map((h) => h.phieu_id)).map(String));
    const months = {};
    pids.forEach((pid) => { const d = phieuDate_(pid); if (d) months[ymOf_(d)] = 1; });
    const asg = {}, P_ = {};
    Object.keys(months).forEach((ym) => {
      mrows_(ym, 'PHAN_CONG').forEach((a) => { asg[a.asg_id] = a; });
      P_[ym] = mtab_(ym, 'PHIEU', true);
    });
    const pmap = {}, before = {};
    Object.keys(P_).forEach((ym) => P_[ym].rows.forEach((r) => { pmap[r.phieu_id] = r; before[r.phieu_id] = r.status; }));
    const saved = [], rejected = [];
    const canWrite = (pid) => {
      const a = asg[pid];
      if (!a || !truthy_(a.active)) return 'Phiếu không còn trong phân công';
      if (normId_(a.vaeco_id) !== normId_(me.vaeco_id)) return 'Chỉ người được phân công mới điền được phiếu này';
      if (before[pid] === 'submitted') return 'Phiếu đã nộp – nhờ P1/P2 mở lại nếu cần sửa';
      return '';
    };
    const byMonth = {};
    (b.records || []).forEach((rec) => {
      const err = canWrite(rec.phieu_id) || dayRule_(asg[rec.phieu_id].shift_date, rec.updated_at);
      if (err) { rejected.push({ id: rec.record_id, error: err }); return; }
      if (String(rec.record_id).indexOf(rec.phieu_id + '_') !== 0) { rejected.push({ id: rec.record_id, error: 'Mã kết quả không hợp lệ' }); return; }
      const ym = ymOf_(phieuDate_(rec.phieu_id));
      (byMonth[ym] = byMonth[ym] || []).push(rec);
    });
    const touched = {};
    Object.keys(byMonth).forEach((ym) => {
      const sh = monthSheet_(ym, 'KET_QUA', true);
      const head = ensureHeaders_(sh, MON.KET_QUA);
      const idCol = head.indexOf('record_id');
      const last = sh.getLastRow();
      const ids = last > 1 ? sh.getRange(2, idCol + 1, last - 1, 1).getValues().map((x) => String(x[0])) : [];
      const pos = {};
      ids.forEach((id, i) => { pos[id] = i + 2; });
      const fresh = [];
      const ft = mtab_(ym, 'PHAT_HIEN', true);
      const fmap = {};
      ft.rows.forEach((f) => { fmap[f.finding_id] = f; });
      const extra = {};   // FD_<record_id> → [FD_<record_id>_2, _3…]
      Object.keys(fmap).forEach((k) => { const m = k.match(/^(FD_.+_[A-Z])_(\d+)$/); if (m) (extra[m[1]] = extra[m[1]] || []).push(k); });
      const fmine = (id) => [id].concat(extra[id] || []);
      byMonth[ym].forEach((rec) => {
        const a = asg[rec.phieu_id];
        const st = rec.status === 'NIL' || rec.status === 'FINDING' ? rec.status : '';
        const fid = 'FD_' + rec.record_id;
        const o = { record_id: rec.record_id, phieu_id: rec.phieu_id, shift_date: a.shift_date, team: a.team, branch: a.branch, to: a.to, zone: a.zone,
          item_id: rec.item_id, item_group: rec.item_group || '', buoi: rec.buoi || '', status: st, note: String(rec.note || '').slice(0, 2000),
          finding_id: st === 'FINDING' ? fid : '', vaeco_id: a.vaeco_id, full_name: a.full_name, created_at: rec.created_at || now_(),
          updated_at: rec.updated_at || now_(), synced_at: now_() };
        const vals = head.map((h) => (h ? sanitize_(o[h] === undefined ? '' : o[h]) : ''));
        if (pos[rec.record_id] > 0) sh.getRange(pos[rec.record_id], 1, 1, head.length).setValues([vals]);
        else if (!pos[rec.record_id]) { fresh.push(vals); pos[rec.record_id] = -1; }
        // Mỗi finding của mục là 1 dòng PHAT_HIEN: FD_<record_id> (finding 1), FD_<record_id>_2, _3…
        const keep = {};
        if (st === 'FINDING') {
          recFindings_(rec).forEach((x) => {
            const id = x.n === 1 ? fid : fid + '_' + x.n;
            keep[id] = 1;
            let f = fmap[id];
            if (!f) { f = { finding_id: id, reported_by: me.vaeco_id, reported_name: me.full_name, reported_at: x.found_at || rec.found_at || now_(), fix_status: 'OPEN', source: 'Checklist' }; ft.rows.push(f); fmap[id] = f; }
            if (f.fix_status === 'VOID') f.fix_status = 'OPEN';
            Object.assign(f, { record_id: rec.record_id, phieu_id: rec.phieu_id, shift_date: a.shift_date, team: a.team, branch: a.branch, to: a.to, zone: a.zone,
              buoi: rec.buoi || '', item_id: rec.item_id, item_group: rec.item_group || '', item_content: String(rec.item_content || '').slice(0, 500), note: x.note });
            if (x.photos) photoCols_(f, x.photos, false);
            f.updated_by = me.vaeco_id; f.updated_at = now_(); f._dirty = true;
          });
        }
        fmine(fid).forEach((id) => {
          const f = fmap[id];
          if (!f || keep[id] || f.fix_status === 'VOID' || f.fix_status === 'CLOSED') return;
          f.fix_status = 'VOID'; f.updated_by = me.vaeco_id; f.updated_at = now_(); f._dirty = true;
        });
        touched[rec.phieu_id] = 1;
        saved.push(rec.record_id);
      });
      if (fresh.length) sh.getRange(Math.max(sh.getLastRow(), 1) + 1, 1, fresh.length, head.length).setValues(fresh);
      save_(ft);
    });
    (b.phieus || []).forEach((h) => {
      let err = canWrite(h.phieu_id);
      if (!err && ymd_() < asg[h.phieu_id].shift_date) err = dayRule_(asg[h.phieu_id].shift_date, '');
      if (!err && h.status === 'submitted') err = dayRule_(asg[h.phieu_id].shift_date, h.submitted_at);
      if (err) { rejected.push({ id: h.phieu_id, error: err }); return; }
      const a = asg[h.phieu_id];
      let r = pmap[h.phieu_id];
      if (!r) { r = { phieu_id: h.phieu_id, status: 'draft', started_at: h.started_at || now_() }; P_[ymOf_(a.shift_date)].rows.push(r); pmap[h.phieu_id] = r; }
      Object.assign(r, { shift_date: a.shift_date, team: a.team, branch: a.branch, vaeco_id: a.vaeco_id, full_name: a.full_name, to: a.to, zone: a.zone });
      if (h.total !== undefined) r.total = Number(h.total) || 0;
      if (h.done !== undefined) r.done = Number(h.done) || 0;
      if (h.status === 'submitted' && r.status !== 'submitted') { r.status = 'submitted'; r.submitted_at = h.submitted_at || now_(); }
      r.updated_by = me.vaeco_id; r.updated_at = now_(); r._dirty = true;
      touched[h.phieu_id] = 1;
      saved.push(h.phieu_id);
    });
    Object.keys(touched).forEach((pid) => {
      let r = pmap[pid];
      const a = asg[pid];
      if (!r) {
        if (!a) return;
        r = { phieu_id: pid, status: 'draft', started_at: now_(), shift_date: a.shift_date, team: a.team, branch: a.branch, vaeco_id: a.vaeco_id, full_name: a.full_name, to: a.to, zone: a.zone };
        P_[ymOf_(a.shift_date)].rows.push(r); pmap[pid] = r;
      }
      recountPhieu_(r);
      r._dirty = true;
    });
    Object.keys(P_).forEach((ym) => save_(P_[ym]));
    return { ok: true, saved: saved, rejected: rejected };
  } finally { lock.releaseLock(); }
}
/** Danh sách finding của 1 kết quả: rec.findings (app mới, nhiều finding / mục) hoặc 1 finding = rec.note + rec.photos (app cũ) */
function recFindings_(rec) {
  const all = rec.photos;
  if (Array.isArray(rec.findings) && rec.findings.length) {
    const seen = {};
    return rec.findings.slice(0, 10).map((x) => ({ n: Math.max(1, Math.floor(Number(x.n) || 1)), note: String(x.note || '').slice(0, 2000), found_at: x.found_at || '' }))
      .filter((x) => (seen[x.n] ? false : (seen[x.n] = true)))
      .map((x) => Object.assign(x, { photos: all ? all.filter((p) => (Number(p.fn) || 1) === x.n) : undefined }));
  }
  return [{ n: 1, note: String(rec.note || '').slice(0, 2000), found_at: rec.found_at || '', photos: all }];
}
function recountPhieu_(r) {
  const ym = ymOf_(r.shift_date);
  const recs = rowsByPhieu_(ym, 'KET_QUA', r.phieu_id);
  r.nil = recs.filter((x) => x.status === 'NIL').length;
  r.finding = recs.filter((x) => x.status === 'FINDING').length;
  const fins = rowsByPhieu_(ym, 'PHAT_HIEN', r.phieu_id).filter((f) => f.fix_status !== 'VOID');
  r.open_findings = fins.filter((f) => f.fix_status !== 'CLOSED').length;
  r.first_finding_at = fins.map((f) => String(f.reported_at || '')).filter(Boolean).sort()[0] || '';
}
function reopenPhieu_(b, me) {
  const d = phieuDate_(b.phieu_id);
  if (!d) throw new Error('Mã phiếu không hợp lệ');
  const t = mtab_(ymOf_(d), 'PHIEU', false);
  const r = t && t.rows.find((x) => x.phieu_id === b.phieu_id);
  if (!r) throw new Error('Không tìm thấy phiếu');
  assertTeam_(me, r.team);
  if (r.shift_date !== ymd_()) throw new Error('Chỉ mở lại phiếu trong đúng ngày ' + fmtVn_(r.shift_date));
  r.status = 'draft'; r.submitted_at = ''; r.updated_by = me.vaeco_id; r.updated_at = now_(); r._dirty = true;
  save_(t);
  audit_(me, 'reopenPhieu', b.phieu_id, '');
  return { ok: true, phieu: pub_(r) };
}

/* ============================ FINDING BÁO NHANH (ai cũng báo được) ============================ */

const QUICK_RE = /^FA_(\d{4})(\d{2})(\d{2})_([A-Z0-9]+)_(VAE\d+)_([A-Za-z0-9]{4,12})$/;
function saveQuick_(b, me) {
  const items = {};
  cfg_('HANG_MUC').rows.forEach((r) => { if (r.item_id) items[r.item_id] = r; });
  const saved = [], rejected = [], byMonth = {};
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
    else if (props_().getProperty(P + 'CLOSED_' + ymOf_(d))) err = 'Sổ tháng ' + ymLabel_(ymOf_(d)) + ' đã đóng';
    else if (!teamInfo_(team)) err = 'Không có đội ' + team;
    else if (!it) err = 'Loại finding không còn trong danh mục';
    else if (it.team && it.team !== '*' && it.team !== team) err = 'Loại finding không thuộc ' + team;
    if (err) { rejected.push({ id: id, error: err }); return; }
    (byMonth[ymOf_(d)] = byMonth[ymOf_(d)] || []).push({ q: q, d: d, team: team, it: it });
  });
  const fresh = [];
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    Object.keys(byMonth).forEach((ym) => {
      const ft = mtab_(ym, 'PHAT_HIEN', true);
      byMonth[ym].forEach((x) => {
        const q = x.q, it = x.it;
        const t = teamInfo_(x.team);
        let f = ft.rows.find((r) => r.finding_id === q.finding_id);
        if (!f) {
          f = { finding_id: q.finding_id, record_id: q.finding_id, phieu_id: '', reported_by: me.vaeco_id, reported_name: me.full_name,
            reported_at: q.found_at || now_(), fix_status: 'OPEN', source: 'Báo nhanh' };
          ft.rows.push(f); fresh.push(f);
        }
        const duty = dutyTo_(t.to_rule, x.d);
        Object.assign(f, { shift_date: x.d, team: x.team, branch: it.branch, to: me.to || '', zone: toLabel_(t.to_rule, me.to) || dutyLabel_(t.to_rule, duty),
          buoi: it.branch === 'SAG' ? (q.buoi === 'C' ? 'C' : 'S') : '', item_id: it.item_id, item_group: it.group,
          item_content: String(it.content || '').replace(/\[\[|\]\]/g, '').slice(0, 500), note: String(q.note || '').slice(0, 2000) });
        photoCols_(f, q.photos, false);
        f.updated_by = me.vaeco_id; f.updated_at = now_(); f._dirty = true;
        saved.push(q.finding_id);
      });
      save_(ft);
    });
    if (saved.length) audit_(me, 'saveQuick', saved.join(' '), '');
  } finally { lock.releaseLock(); }
  if (fresh.length) {
    try {
      const mgr = cfg_('USERS').rows.filter((u) => truthy_(u.active) && (roleOf_(u.role) === 'P2' || roleOf_(u.role) === 'P3') && normId_(u.vaeco_id) !== normId_(me.vaeco_id));
      const msgs = [];
      fresh.forEach((f) => mgr.filter((u) => u.team === f.team).forEach((u) => msgs.push({
        to: u.vaeco_id, tag: 'fa-' + f.finding_id, title: 'Finding mới – ' + BRANCH_LABEL[f.branch] + ' · ' + f.item_group,
        body: me.full_name + ' (' + me.vaeco_id + ')' + (f.zone ? ' · ' + f.zone : '') + (f.note ? '\n' + String(f.note).slice(0, 120) : ''), url: './',
      })));
      pushSend_(msgs);
    } catch (e) { Logger.log('Lỗi gửi thông báo finding: ' + e); }
  }
  return { ok: true, saved: saved, rejected: rejected };
}

/* ============================ FINDING: KHẮC PHỤC ============================ */

function findingDate_(fid) {
  const pid = (fid.match(/^FD_(PC_\d{8}_[A-Z0-9]+_(?:SAG|ATVSLD)_VAE\d+)_/) || [])[1] || '';
  if (pid) return { pid: pid, date: phieuDate_(pid) };
  const qa = fid.match(QUICK_RE);
  if (qa) return { pid: '', date: qa[1] + '-' + qa[2] + '-' + qa[3] };
  return null;
}
/* Ảnh khắc phục: tải lên cùng thư mục ảnh finding (Anh_Finding/<tháng>/<đội>/<nhánh>), tên <finding_id>_KP_<n>.
   b.fix_photos = [{ data (base64), mime, info }] thêm mới; b.fix_photo_remove = [file_id] bỏ khỏi danh sách (tệp vẫn giữ trên Drive). */
const FIX_PHOTO_MAX = 10;
function fixPhotos_(f, fid, ym, b, me) {
  let list = [];
  try { list = JSON.parse(f.fix_photos_json || '[]') || []; } catch (e) { list = []; }
  const before = JSON.stringify(list);
  if (Array.isArray(b.fix_photo_remove) && b.fix_photo_remove.length) {
    const rm = b.fix_photo_remove.map(String);
    list = list.filter((p) => rm.indexOf(String(p.file_id)) < 0);
  }
  const add = Array.isArray(b.fix_photos) ? b.fix_photos.slice(0, Math.max(0, FIX_PHOTO_MAX - list.length)) : [];
  if (add.length) {
    const team = String(f.team || '').replace(/[\\/:*?"<>|]/g, '') || 'Khac';
    const folder = child_(child_(child_(child_(rootFolder_(), 'Anh_Finding'), ym), team), f.branch || 'Khac');
    let slot = list.reduce((m, p) => Math.max(m, Number(p.slot) || 0), 0);
    add.forEach((x) => {
      const bytes = Utilities.base64Decode(String(x.data || '').replace(/^data:[^,]*,/, ''));
      if (!bytes.length) return;
      if (bytes.length > PHOTO_MAX_BYTES) throw new Error('Ảnh quá lớn (' + Math.round(bytes.length / 1024) + ' KB)');
      const mime = /^image\/(jpeg|webp|png)$/.test(x.mime) ? x.mime : 'image/jpeg';
      slot++;
      const name = fid + '_KP_' + slot + '.' + mime.split('/')[1].replace('jpeg', 'jpg');
      const file = folder.createFile(Utilities.newBlob(bytes, mime, name));
      file.setDescription(JSON.stringify(Object.assign({ by: me.vaeco_id, at: now_(), kind: 'khac_phuc' }, x.info || {})).slice(0, 900));
      list.push({ slot: slot, file_id: file.getId(), info: x.info || {} });
    });
  }
  if (JSON.stringify(list) === before) return;
  f.fix_photos_json = list.length ? JSON.stringify(list) : '';
  f.fix_photo_links = list.map((p) => driveUrl_(p.file_id)).join('\n');
}
function updateFinding_(b, me) {
  const fid = String(b.finding_id || '');
  const fd = findingDate_(fid);
  if (!fd) throw new Error('Mã finding không hợp lệ');
  const ym = ymOf_(fd.date);
  const t = mtab_(ym, 'PHAT_HIEN', false);
  const f = t && t.rows.find((x) => x.finding_id === fid);
  if (!f) throw new Error('Không tìm thấy finding');
  const mine = normId_(f.reported_by) === normId_(me.vaeco_id);
  if (!mine && !canManageTeam_(me, f.team)) throw new Error('FORBIDDEN: Chỉ người báo hoặc P1/P2 của đội được cập nhật');
  const st = b.fix_status === 'CLOSED' ? 'CLOSED' : 'OPEN';
  if (st === 'CLOSED' && f.fix_status !== 'CLOSED') { f.closed_at = now_(); f.closed_by = me.vaeco_id; }
  if (st === 'OPEN') { f.closed_at = ''; f.closed_by = ''; }
  f.fix_status = st;
  if (b.fix_note !== undefined) f.fix_note = String(b.fix_note || '').slice(0, 1000);
  fixPhotos_(f, fid, ym, b, me);
  f.updated_by = me.vaeco_id; f.updated_at = now_(); f._dirty = true;
  save_(t);
  if (fd.pid) {
    const ps = mtab_(ym, 'PHIEU', false);
    const r = ps && ps.rows.find((x) => x.phieu_id === fd.pid);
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
  const asg = asgBetween_(from, to, teams);
  const ph = phieuMap_(from, to);
  let rows = asg.map((a) => asgOut_(a, ph[a.asg_id]));
  if (b.to) rows = rows.filter((r) => r.to === b.to || r.zone === b.to || r.zone === 'Tổ ' + b.to || r.zone === 'Zone ' + b.to);
  if (b.branch) rows = rows.filter((r) => r.branch === b.branch);
  if (b.vaeco_id) { const q = normId_(b.vaeco_id); rows = rows.filter((r) => normId_(r.vaeco_id).indexOf(q) >= 0 || String(r.full_name).toUpperCase().indexOf(String(b.vaeco_id).toUpperCase()) >= 0); }
  if (b.state) rows = rows.filter((r) => (b.state === 'submitted' ? r.status === 'submitted' : b.state === 'open' ? r.status !== 'submitted' : b.state === 'finding' ? r.finding > 0 : true));
  rows.sort((x, y) => (x.shift_date < y.shift_date ? 1 : x.shift_date > y.shift_date ? -1 : x.team.localeCompare(y.team) || x.branch.localeCompare(y.branch) || x.full_name.localeCompare(y.full_name)));
  return { from: from, to: to, teams: teams, rows: rows };
}
function lookup_(b, me) { const r = phieuRows_(b, me); return { ok: true, from: r.from, to: r.to, total: r.rows.length, rows: r.rows.slice(0, 800) }; }
function findingsBetween_(from, to, teams) {
  let out = [];
  monthsBetween_(from, to).forEach((ym) => {
    out = out.concat(mrows_(ym, 'PHAT_HIEN').filter((f) => f.shift_date >= from && f.shift_date <= to && f.fix_status !== 'VOID' && inTeams_(teams, f.team)).map(pub_));
  });
  return out;
}
function stats_(b, me) {
  const r = phieuRows_(b, me);
  const P2 = r.rows;
  let F = findingsBetween_(r.from, r.to, r.teams);
  if (b.to) F = F.filter((f) => f.to === b.to || f.zone === b.to || f.zone === 'Tổ ' + b.to || f.zone === 'Zone ' + b.to);
  if (b.branch) F = F.filter((f) => f.branch === b.branch);
  const sum = (a, k) => a.reduce((s, x) => s + (Number(x[k]) || 0), 0);
  const nil = sum(P2, 'nil'), fin = sum(P2, 'finding');
  const closed = F.filter((f) => f.fix_status === 'CLOSED').length;
  const kpi = { phieu: P2.length, submitted: P2.filter((p) => p.status === 'submitted').length, todo: P2.filter((p) => p.state === 'todo').length,
    nil: nil, finding: fin, compliance: nil + fin ? nil / (nil + fin) : null, findings: F.length, open: F.length - closed, closed: closed, closure: F.length ? closed / F.length : null };
  const group = (arr, keyFn) => { const m = {}; arr.forEach((x) => { const k = keyFn(x); (m[k] = m[k] || []).push(x); }); return m; };
  const byTo = group(P2, (p) => (p.team || '') + '|' + (p.to || '—'));
  const tos = Object.keys(byTo).map((k) => { const a = byTo[k]; const s = k.split('|');
    return { team: s[0], to: s[1], phieu: a.length, submitted: a.filter((p) => p.status === 'submitted').length, nil: sum(a, 'nil'), finding: sum(a, 'finding') }; })
    .sort((a, c) => a.team.localeCompare(c.team) || a.to.localeCompare(c.to));
  const byItem = group(F, (f) => f.branch + '|' + f.item_id + '|' + (f.item_group || ''));
  const items = Object.keys(byItem).map((k) => { const s = k.split('|'); const a = byItem[k];
    return { branch: s[0], item_id: s[1], group: s[2], findings: a.length, open: a.filter((f) => f.fix_status !== 'CLOSED').length }; })
    .sort((a, c) => c.findings - a.findings);
  const byDay = group(P2, (p) => p.shift_date);
  const days = Object.keys(byDay).sort().map((d) => { const a = byDay[d]; return { date: d, phieu: a.length, submitted: a.filter((p) => p.status === 'submitted').length, finding: sum(a, 'finding') }; });
  const byPerson = group(P2, (p) => p.vaeco_id);
  const people = Object.keys(byPerson).map((id) => { const a = byPerson[id];
    return { vaeco_id: id, full_name: a[0].full_name, team: a[0].team, to: a[0].to, phieu: a.length, submitted: a.filter((p) => p.status === 'submitted').length, finding: sum(a, 'finding') }; })
    .sort((a, c) => c.phieu - a.phieu || a.full_name.localeCompare(c.full_name));
  const open = F.filter((f) => f.fix_status !== 'CLOSED').sort((a, c) => String(c.reported_at).localeCompare(String(a.reported_at))).slice(0, 50);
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
    monthsBetween_(r.from, r.to).forEach((ym) => { rows = rows.concat(mrows_(ym, 'KET_QUA').filter((x) => want[x.phieu_id]).map(pub_)); });
    out.rows = rows;
  }
  return out;
}

/* ============================ TÀI KHOẢN ============================ */

function userPub_(u) {
  return { vaeco_id: u.vaeco_id, full_name: u.full_name, team: u.team || '', to: u.to || '', role: roleOf_(u.role), active: truthy_(u.active),
    phone: u.phone || '', note: u.note || '', manual: truthy_(u.manual), last_login: u.last_login || '',
    home_team: u.home_team || '', home_role: u.home_role || '', line: u.line || '', chuc_vu: u.chuc_vu || '', mgr_teams: u.mgr_teams || '', atv: u.atv || '',
    locked: !!(u.locked_until && new Date(u.locked_until).getTime() > Date.now()), updated_at: u.updated_at || '' };
}
function listUsers_(b, me) {
  const ym = ymOf_(ymd_());
  let st = null;
  try { if (monthBook_(ym, false)) st = staff_(ym); } catch (e) { st = null; }
  const has = st && Object.keys(st).length > 0;
  const okTeams = {}; // chỉ đánh dấu với đội có bảng chấm công đọc được tháng này (Ban Giám đốc, phòng ban… không có bảng thì bỏ qua)
  if (has) { try { mrows_(ym, 'NGUON').forEach((x) => { if (x.status === 'OK') okTeams[x.team] = 1; }); } catch (e) { /* bỏ qua */ } }
  // P2/P3 thấy người của đội mình + người đội mình đang làm tạm thời ở đội khác (chỉ xem)
  const mt = myTeams_(me);
  const rows = cfg_('USERS').rows.filter((u) => u.vaeco_id && u.team !== 'BGĐ' && (me.role === 'P1' || mt.indexOf(u.team) >= 0 || mt.indexOf(u.home_team) >= 0)).map((u) => {
    const o = userPub_(u);
    if (has && (okTeams[u.team] || st[normId_(u.vaeco_id)])) {
      const p = st[normId_(u.vaeco_id)];
      o.roster = !p ? 'none' : p.teams && p.teams[u.team] ? 'home' : 'other';  // none = không có trong bảng chấm công tháng này
      o.roster_team = p ? p.cur || p.team : '';
      o.part_in = p && p.teams ? Object.keys(p.teams).filter((t) => t !== (p.cur || p.team)) : [];
    }
    return o;
  });
  return { ok: true, users: rows, month: ym, roster_known: !!has, default_password: DEFAULT_PASSWORD };
}
/** Cấp quản trị (v4.1): P1 chỉnh P1, P2, P3, P4 toàn trung tâm · P2 chỉnh P2, P3, P4 trong đội mình · P3, P4 không chỉnh được gì. Không tự đổi quyền mình. */
function canSetRole_(me, role) { const m = roleOf_(me.role); return m === 'P1' || (m === 'P2' && rankOf_(role) >= 2); }
function assignableRoles_(me) { return ROLES.filter((r) => canSetRole_(me, r)); }
function checkRoleChange_(me, u, newRole) {
  const cur = roleOf_(u.role);
  if (newRole === cur) return;
  if (normId_(u.vaeco_id) === normId_(me.vaeco_id)) throw new Error('Không tự thay đổi quyền của chính mình');
  if (!canSetRole_(me, cur) || !canSetRole_(me, newRole)) throw new Error('FORBIDDEN: ' + me.role + ' chỉ đổi được giữa các cấp ' + assignableRoles_(me).join(', '));
}
function canEditUser_(me, u) {
  if (u.team === 'BGĐ') return false;
  if (!canSetRole_(me, u.role)) return false;
  return me.role === 'P1' || (me.role === 'P2' && (myTeams_(me).indexOf(u.team) >= 0 || (u.home_team && myTeams_(me).indexOf(u.home_team) >= 0)));
}
function saveUser_(b, me) {
  const x = b.user || {};
  const id = normId_(x.vaeco_id);
  if (!/^VAE\d{3,}$/.test(id)) throw new Error('Mã VAECO dạng VAE + số, ví dụ VAE01234');
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const t = cfg_('USERS');
    let u = t.rows.find((r) => normId_(r.vaeco_id) === id);
    const isNew = !u;
    if (b.mode === 'add' && u) throw new Error(id + ' đã có tài khoản (' + u.full_name + ' · ' + (u.team || '') + ')');
    if (!isNew && !canEditUser_(me, u)) throw new Error('FORBIDDEN: Không có quyền sửa tài khoản này');
    const team = me.role === 'P1' ? (x.team || (u && u.team) || '') : (x.team && myTeams_(me).indexOf(x.team) >= 0 ? x.team : (u && myTeams_(me).indexOf(u.team) >= 0 ? u.team : me.team));
    if (!team || !teamInfo_(team) || team === 'BGĐ') throw new Error('Chọn đội / phòng');
    const newRole = roleOf_(x.role || (u && u.role) || 'P4_SAG');
    if (isNew) {
      if (!canSetRole_(me, newRole)) throw new Error('FORBIDDEN: ' + me.role + ' chỉ tạo được tài khoản ' + assignableRoles_(me).join(', '));
      if (!x.full_name) throw new Error('Nhập họ tên');
      u = { vaeco_id: id, role: newRole, active: true, manual: true }; t.rows.push(u);
    } else checkRoleChange_(me, u, newRole);
    const roleChanged = !isNew && roleOf_(u.role) !== newRole;
    const wasActive = truthy_(u.active);
    ['full_name', 'to', 'phone', 'note', 'chuc_vu'].forEach((k) => { if (x[k] !== undefined) u[k] = String(x[k] || '').trim(); });
    if (x.line !== undefined) u.line = /^(LUF|VNA)$/.test(String(x.line)) ? String(x.line) : '';
    if (!isNew && team !== u.team) u.manual = true; // đổi đội bằng tay → không bị bảng chấm công ghi đè
    if (x.manual !== undefined && me.role === 'P1') u.manual = truthy_(x.manual);
    u.team = team;
    u.role = newRole;
    if (x.active !== undefined) {
      if (!truthy_(x.active) && id === normId_(me.vaeco_id)) throw new Error('Không tự ngưng tài khoản của mình');
      u.active = truthy_(x.active);
    }
    let temp = '';
    if (isNew || !u.pw_hash) { temp = DEFAULT_PASSWORD; setPassword_(u, temp); }
    if (roleChanged || (wasActive && !truthy_(u.active))) u.token_ver = (Number(u.token_ver) || 0) + 1;
    u.updated_by = me.vaeco_id; u.updated_at = now_(); u._dirty = true;
    save_(t);
    dropUserCache_(id);
    audit_(me, isNew ? 'addUser' : 'editUser', id, { team: u.team, role: u.role, active: u.active });
    return { ok: true, user: userPub_(u), temp_password: temp };
  } finally { lock.releaseLock(); }
}
/** Đổi quyền nhiều người một lần. b.ids = [mã VAECO], b.role = P1|P2|P3. Người nào không được đổi thì báo lý do, người khác vẫn đổi. */
function setRoles_(b, me) {
  const role = roleOf_(b.role);
  if (ROLES.indexOf(String(b.role)) < 0) throw new Error('Chọn quyền ' + ROLES.join(', '));
  if (!canSetRole_(me, role)) throw new Error('FORBIDDEN: ' + me.role + ' chỉ đổi được thành ' + assignableRoles_(me).join(', '));
  const ids = uniqIds_(b.ids || []);
  if (!ids.length) throw new Error('Chưa chọn ai');
  if (ids.length > 500) throw new Error('Tối đa 500 người mỗi lần');
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const t = cfg_('USERS');
    const map = {};
    t.rows.forEach((u) => { if (u.vaeco_id) map[normId_(u.vaeco_id)] = u; });
    const changed = [], skipped = [];
    ids.forEach((id) => {
      const u = map[id];
      if (!u) { skipped.push({ id: id, error: 'Không có tài khoản' }); return; }
      if (roleOf_(u.role) === role) { skipped.push({ id: id, error: 'Đã là ' + role }); return; }
      try {
        if (!canEditUser_(me, u)) throw new Error('Không có quyền với tài khoản này');
        checkRoleChange_(me, u, role);
      } catch (e) { skipped.push({ id: id, error: String(e.message || e).replace(/^FORBIDDEN:\s*/, '') }); return; }
      u.role = role;
      u.token_ver = (Number(u.token_ver) || 0) + 1;   // đăng nhập lại để nhận quyền mới
      u.updated_by = me.vaeco_id; u.updated_at = now_(); u._dirty = true;
      changed.push(id);
    });
    if (changed.length) {
      save_(t);
      changed.forEach(dropUserCache_);
      audit_(me, 'setRoles', role, changed.join(' '));
    }
    return { ok: true, role: role, changed: changed, skipped: skipped };
  } finally { lock.releaseLock(); }
}
/** Người trong bảng chấm công tháng chưa có tài khoản, hoặc tài khoản đang Ngưng – để tick thêm nhiều người một lần. */
function userCandidates_(b, me) {
  const ym = /^\d{4}-\d{2}$/.test(String(b.month || '')) ? b.month : ymOf_(ymd_());
  const map = {};
  cfg_('USERS').rows.forEach((u) => { if (u.vaeco_id) map[normId_(u.vaeco_id)] = u; });
  const st = staff_(ym);
  const people = Object.keys(st).map((id) => st[id])
    .filter((p) => me.role === 'P1' || myTeams_(me).indexOf(p.cur || p.team) >= 0)
    .map((p) => { const u = map[p.id]; return { id: p.id, name: p.name, team: p.cur || p.team, to: p.to, phone: p.phone, status: !u ? 'new' : truthy_(u.active) ? 'has' : 'off' }; })
    .filter((p) => p.status !== 'has');
  return { ok: true, month: ym, people: people };
}
/** Thêm nhiều người một lần. Mới → tạo tài khoản (mật khẩu 123456 đặt khi đăng nhập lần đầu); đang Ngưng → dùng lại.
 *  P1 chọn đội và quyền tùy ý; P2 chỉ thêm P3 vào đội mình. */
function addUsers_(b, me) {
  const role = roleOf_(b.role || 'P4_SAG');
  if (!canSetRole_(me, role)) throw new Error('FORBIDDEN: ' + me.role + ' chỉ thêm được tài khoản ' + assignableRoles_(me).join(', '));
  const list = (b.users || []).slice(0, 500);
  if (!list.length) throw new Error('Chưa chọn ai');
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const t = cfg_('USERS');
    const map = {};
    t.rows.forEach((u) => { if (u.vaeco_id) map[normId_(u.vaeco_id)] = u; });
    const added = [], reactivated = [], skipped = [];
    list.forEach((x) => {
      const id = vaeId_(x.vaeco_id);
      if (!/^VAE\d{3,}$/.test(id)) { skipped.push({ id: String(x.vaeco_id || ''), error: 'Mã VAECO không hợp lệ' }); return; }
      const team = me.role === 'P1' ? String(x.team || '') : (x.team && myTeams_(me).indexOf(String(x.team)) >= 0 ? String(x.team) : me.team);
      if (!team || !teamInfo_(team) || team === 'BGĐ') { skipped.push({ id: id, error: 'Chưa chọn đội' }); return; }
      let u = map[id];
      if (u) {
        if (truthy_(u.active)) { skipped.push({ id: id, error: 'Đã có tài khoản (' + (u.team || '') + ')' }); return; }
        if (!canEditUser_(me, u) && !canSetRole_(me, u.role)) { skipped.push({ id: id, error: 'Tài khoản thuộc ' + (u.team || '') + ' – nhờ P1 mở lại' }); return; }
        u.active = true;
        if (u.team !== team) { u.team = team; u.manual = true; }
        if (roleOf_(u.role) !== role && canSetRole_(me, u.role) && normId_(u.vaeco_id) !== normId_(me.vaeco_id)) { u.role = role; u.token_ver = (Number(u.token_ver) || 0) + 1; }
        u.updated_by = me.vaeco_id; u.updated_at = now_(); u._dirty = true;
        reactivated.push(id); return;
      }
      const name = String(x.full_name || '').trim();
      if (!name) { skipped.push({ id: id, error: 'Thiếu họ tên' }); return; }
      u = { vaeco_id: id, full_name: name, team: team, to: String(x.to || '').trim(), phone: String(x.phone || '').trim(), role: role, active: true,
        manual: !x.from_roster, updated_by: me.vaeco_id, updated_at: now_(), _dirty: true };
      t.rows.push(u); map[id] = u; added.push(id);
    });
    if (added.length || reactivated.length) {
      save_(t);
      added.concat(reactivated).forEach(dropUserCache_);
      audit_(me, 'addUsers', role, { added: added, reactivated: reactivated });
    }
    return { ok: true, role: role, added: added, reactivated: reactivated, skipped: skipped, default_password: DEFAULT_PASSWORD };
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
    setPassword_(f.u, DEFAULT_PASSWORD);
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

/* ============================ HẠNG MỤC CHECKLIST ============================ */

function saveItem_(b, me) {
  const x = b.item || {};
  const t = cfg_('HANG_MUC');
  let r = x.item_id ? t.rows.find((i) => i.item_id === x.item_id) : null;
  const team = me.role === 'P1' ? (x.team || (r && r.team) || '*') : me.team;
  if (r && me.role !== 'P1' && r.team !== me.team) throw new Error('FORBIDDEN: Hạng mục dùng chung chỉ P1 sửa được; P2 thêm hạng mục riêng cho đội mình');
  const branch = x.branch === 'ATVSLD' ? 'ATVSLD' : 'SAG';
  if (!String(x.group || '').trim() || !String(x.content || '').trim()) throw new Error('Nhập nhóm hạng mục và nội dung kiểm tra');
  if (!r) { r = { item_id: (branch === 'SAG' ? 'SAG' : 'AT') + Utilities.getUuid().replace(/-/g, '').slice(0, 6).toUpperCase() }; t.rows.push(r); }
  Object.assign(r, { branch: branch, team: team, stt: Number(x.stt) || 0, group: String(x.group).trim(), content: String(x.content).trim(),
    method: String(x.method || '').trim(), duration: String(x.duration || '').trim(), section: x.section === 'extra' ? 'extra' : 'daily',
    sessions: branch === 'SAG' ? 'S,C' : '', photo_required: truthy_(x.photo_required), sort: Number(x.sort) || Number(x.stt) || 0,
    active: x.active === undefined ? true : truthy_(x.active), updated_by: me.vaeco_id, updated_at: now_(), _dirty: true });
  save_(t);
  audit_(me, 'saveItem', r.item_id, { branch: branch, team: team, active: r.active });
  return { ok: true, item: pub_(r), items: itemsFor_(me) };
}

/* ============================ ẢNH FINDING (Drive riêng tư của chủ hệ thống) ============================ */
/*  Bảo mật: tệp ảnh KHÔNG chia sẻ link công khai. Sổ tháng chỉ lưu mã tệp + link Drive (chỉ chủ sở hữu / người được cấp quyền mở được).
    App xem ảnh qua lệnh getPhoto (phải đăng nhập, ảnh phải nằm trong thư mục hệ thống). Ảnh được nén & bỏ EXIF/GPS ngay trên máy trước khi gửi. */

function uploadPhoto_(b, me) {
  const fid = String(b.finding_id || '');
  const fd = fid.match(/^FD_PC_(\d{4})(\d{2})(\d{2})_([A-Z0-9]+)_(SAG|ATVSLD)_(VAE\d+)_[A-Za-z0-9_]+$/);
  const fq = fd ? null : fid.match(QUICK_RE);
  if (!fd && !fq) throw new Error('Mã finding không hợp lệ');
  const m = fd || [fq[0], fq[1], fq[2], fq[3], fq[4], 'Bao_nhanh', fq[5]];
  const ym = m[1] + '-' + m[2];
  if (m[6] !== normId_(me.vaeco_id)) throw new Error(fd ? 'Chỉ người được phân công mới tải ảnh cho phiếu này' : 'Chỉ người báo finding mới tải ảnh');
  if (m[1] + '-' + m[2] + '-' + m[3] > ymd_()) throw new Error('Chưa đến ngày ' + m[3] + '/' + m[2] + ' – chỉ điền checklist trong đúng ngày được phân công');
  if (props_().getProperty(P + 'CLOSED_' + ym)) throw new Error('Sổ tháng ' + ymLabel_(ym) + ' đã đóng');
  const bytes = Utilities.base64Decode(String(b.data || ''));
  if (!bytes.length) throw new Error('Ảnh rỗng');
  if (bytes.length > PHOTO_MAX_BYTES) throw new Error('Ảnh quá lớn (' + Math.round(bytes.length / 1024) + ' KB)');
  const mime = /^image\/(jpeg|webp|png)$/.test(b.mime) ? b.mime : 'image/jpeg';
  const ext = mime.split('/')[1].replace('jpeg', 'jpg');
  const team = String(b.team || m[4]).replace(/[\\/:*?"<>|]/g, '');
  const folder = child_(child_(child_(child_(rootFolder_(), 'Anh_Finding'), ym), team), m[5]);
  const name = fid + '_' + (Number(b.slot) || 1) + '.' + ext;
  const it = folder.getFilesByName(name);
  let file = it.hasNext() ? it.next() : null;
  if (file && b.replace) { file.setTrashed(true); file = null; }
  if (!file) {
    file = folder.createFile(Utilities.newBlob(bytes, mime, name));
    file.setDescription(JSON.stringify(Object.assign({ by: me.vaeco_id, at: now_() }, b.info || {})).slice(0, 900));
  }
  return { ok: true, file_id: file.getId(), url: driveUrl_(file.getId()), kb: Math.round(bytes.length / 1024) };
}
function getPhoto_(b, me) {
  const f = DriveApp.getFileById(String(b.file_id || ''));
  let p = f.getParents(), ok = false, depth = 0;
  const root = rootFolder_().getId();
  while (p.hasNext() && depth < 8) { const fo = p.next(); if (fo.getId() === root) { ok = true; break; } p = fo.getParents(); depth++; }
  if (!ok) throw new Error('Không có quyền xem ảnh này');
  // P2/P3 chỉ xem ảnh của đội mình quản lý (tên thư mục đội nằm ngay trên thư mục nhánh)
  // v4.1.3: tính cả đội quản lý thêm (mgr_teams), không chỉ đội chính
  if (me.role !== 'P1') {
    const br = f.getParents(); const teamF = br.hasNext() ? br.next().getParents() : null;
    const tname = teamF && teamF.hasNext() ? teamF.next().getName() : '';
    const okTeams = myTeams_(me).map((t) => String(t).replace(/[\\/:*?"<>|]/g, ''));
    if (tname && okTeams.indexOf(tname) < 0) throw new Error('FORBIDDEN: Ảnh của đội khác');
  }
  const blob = f.getBlob();
  let info = {};
  try { info = JSON.parse(f.getDescription() || '{}'); } catch (e) { /* bỏ qua */ }
  return { ok: true, mime: blob.getContentType(), data: Utilities.base64Encode(blob.getBytes()), info: info, name: f.getName() };
}

/* ============================ THÔNG BÁO ĐẨY ============================ */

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
    UrlFetchApp.fetchAll(reqs).forEach((r, i) => {
      const s = meta[i], code = r.getResponseCode();
      if (code >= 200 && code < 300) { sent++; s.last_ok = now_(); s.last_error = ''; }
      else { failed++; s.last_error = now_() + ' HTTP ' + code + ' ' + String(r.getContentText() || '').slice(0, 150); if (code === 404 || code === 410) s.active = false; }
      s._dirty = true;
    });
  }
  save_(t);
  return { sent: sent, failed: failed, devices: reqs.length };
}
function asgLine_(a) { const s = shiftText_(a.work_code); return DOW_VN[isoDow_(a.shift_date)] + ' ' + fmtVn_(a.shift_date) + ' · ' + BRANCH_LABEL[a.branch] + (a.work_code ? ' · ca ' + a.work_code + (s ? ' ' + s : '') : '') + ' · ' + a.team; }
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
      g.add.sort((x, y) => (x.shift_date < y.shift_date ? -1 : 1));
      const brs = g.add.map((a) => BRANCH_LABEL[a.branch]).filter((v, i, arr) => arr.indexOf(v) === i).join(' và ');
      msgs.push({ to: p, tag: 'asg-' + p + '-' + g.add[0].shift_date, url: './?date=' + g.add[0].shift_date,
        title: g.add.length === 1 ? 'Bạn được phân công kiểm tra ' + brs : 'Bạn được phân công ' + g.add.length + ' lượt kiểm tra',
        body: g.add.slice(0, 6).map(asgLine_).join('\n') + (g.add.length > 6 ? '\n…' : '') + '\nApp nhắc lại lúc 7:00 sáng ngày làm và 30 phút trước giờ vào ca.' });
    }
    if (g.del.length) msgs.push({ to: p, tag: 'asg-del-' + p + '-' + g.del[0].shift_date, title: 'Đã hủy phân công', body: g.del.slice(0, 6).map(asgLine_).join('\n'), url: './' });
  });
  return msgs;
}
function notifyAssignments_(changes) {
  try { return pushSend_(assignmentPushes_(changes)); } catch (e) { Logger.log('Lỗi gửi thông báo phân công: ' + e); return { error: String(e.message || e) }; }
}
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
    Object.assign(r, { vaeco_id: me.vaeco_id, p256dh: k.p256dh, auth: k.auth, device: String(b.device || '').slice(0, 80), active: true, updated_at: now_(), _dirty: true });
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
/** Trigger một lần đúng 7:00: nhắc người được phân công trong ngày (đọc PHAN_CONG của sổ tháng). */
function pushMorning() {
  const today = ymd_();
  try {
    if (props_().getProperty(P + 'PUSH_DONE') === today) return;
    props_().setProperty(P + 'PUSH_DONE', today);
    const by = {};
    const off = {};
    try { needReplace_(ymOf_(today)).forEach((x) => { off[x.a.asg_id] = 1; }); } catch (e) { /* bỏ qua */ }
    mrows_(ymOf_(today), 'PHAN_CONG').filter((a) => truthy_(a.active) && a.shift_date === today && !off[a.asg_id]) // người hôm nay nghỉ không nhắc
      .forEach((a) => { const p = normId_(a.vaeco_id); (by[p] = by[p] || []).push(a); });
    const msgs = Object.keys(by).map((p) => {
      const brs = by[p].map((a) => BRANCH_LABEL[a.branch]).filter((v, i, arr) => arr.indexOf(v) === i).join(' và ');
      const a0 = by[p][0];
      const s = shiftText_(a0.work_code);
      return { to: p, tag: 'morning-' + today, url: './?date=' + today, title: 'Hôm nay bạn kiểm tra ' + brs,
        body: DOW_VN[isoDow_(today)] + ' ' + fmtVn_(today) + (a0.work_code ? ' · ca ' + a0.work_code + (s ? ' ' + s : '') : '') + ' · ' + a0.team + '\nThực hiện trong giờ ca. Mở app để điền checklist.' };
    });
    const r = pushSend_(msgs);
    Logger.log('Nhắc lịch ' + today + ': ' + msgs.length + ' người, ' + r.sent + ' thiết bị nhận');
  } finally { pushSchedule(); }
}
function pushSchedule() {
  ScriptApp.getProjectTriggers().filter((t) => t.getHandlerFunction() === 'pushMorning').forEach((t) => ScriptApp.deleteTrigger(t));
  const today = ymd_();
  let at = new Date(today + 'T' + ('0' + PUSH_MORNING_HOUR).slice(-2) + ':00:00+07:00');
  if (at.getTime() <= Date.now() || props_().getProperty(P + 'PUSH_DONE') === today) at = new Date(at.getTime() + 864e5);
  ScriptApp.newTrigger('pushMorning').timeBased().at(at).create();
  return at;
}

/* ============================ BÁO CÁO THÁNG (tab BAO_CAO trong sổ tháng) ============================ */

function monthlyReport_(ym) {
  const ss = monthBook_(ym, false);
  if (!ss) return;
  const ph = mrows_(ym, 'PHIEU'), asg = mrows_(ym, 'PHAN_CONG').filter((a) => truthy_(a.active));
  const fins = mrows_(ym, 'PHAT_HIEN').filter((f) => f.fix_status !== 'VOID');
  const pm = {}; ph.forEach((p) => { pm[p.phieu_id] = p; });
  const key = {};
  asg.forEach((a) => {
    const k = a.team + '|' + a.branch;
    const o = key[k] = key[k] || { team: a.team, branch: a.branch, asg: 0, sub: 0, nil: 0, fin: 0 };
    const p = pm[a.asg_id] || {};
    o.asg++; if (p.status === 'submitted') o.sub++; o.nil += Number(p.nil) || 0; o.fin += Number(p.finding) || 0;
  });
  const fk = {};
  fins.forEach((f) => { const k = f.team + '|' + f.branch; const o = fk[k] = fk[k] || { all: 0, closed: 0, quick: 0 }; o.all++; if (f.fix_status === 'CLOSED') o.closed++; if (!f.phieu_id) o.quick++; });
  const order = {}; teamsCfg_().forEach((t, i) => { order[t.code] = i; });
  const keys = Object.keys(Object.assign({}, key, fk)).sort((a, b) => (order[a.split('|')[0]] || 0) - (order[b.split('|')[0]] || 0) || a.localeCompare(b));
  const head = ['Đội', 'Nhánh', 'Lượt phân công', 'Phiếu đã nộp', 'Tỷ lệ nộp', 'Mục đạt (NIL)', 'Mục có finding', 'Tổng finding', 'Báo nhanh', 'Đã khắc phục', 'Còn mở'];
  const rows = keys.map((k) => {
    const o = key[k] || { team: k.split('|')[0], branch: k.split('|')[1], asg: 0, sub: 0, nil: 0, fin: 0 };
    const f = fk[k] || { all: 0, closed: 0, quick: 0 };
    return [o.team, BRANCH_LABEL[o.branch] || o.branch, o.asg, o.sub, o.asg ? o.sub / o.asg : '', o.nil, o.fin, f.all, f.quick, f.closed, f.all - f.closed];
  });
  const sh = ss.getSheetByName('BAO_CAO') || ss.insertSheet('BAO_CAO');
  sh.clear();
  sh.getRange(1, 1).setValue('Báo cáo tháng ' + ymLabel_(ym) + ' · lập lúc ' + now_()).setFontWeight('bold');
  sh.getRange(3, 1, 1, head.length).setValues([head]);
  sh.getRange(3, 1, 1, head.length).setFontWeight('bold').setBackground('#1B6A87').setFontColor('#ffffff');
  if (rows.length) { sh.getRange(4, 1, rows.length, head.length).setValues(rows); sh.getRange(4, 5, rows.length, 1).setNumberFormat('0%'); }
  return rows.length;
}
function runMonthlyReportNow() { return monthlyReport_(ymOf_(ymd_())); }

/* ============================ HẠNG MỤC MẪU ============================ */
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
  const U = cfg_('USERS');
  SEED_ROLES.forEach((x) => {
    let u = U.rows.find((r) => normId_(r.vaeco_id) === x[0]);
    if (!u) { u = { vaeco_id: x[0], full_name: x[1], team: x[2], active: true }; U.rows.push(u); setPassword_(u, DEFAULT_PASSWORD); }
    u.role = x[3];
    if (x[2] === 'BGĐ' || x[2] === 'PKT') { u.team = x[2]; u.manual = true; }
    u._dirty = true;
  });
  save_(U);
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
/* ---------- ĐẦU MỐI P2 (tab DAU_MOI_P2 trong sổ hệ thống) ---------- */
const P2_TEAM_ALIAS = { STR: 'SCCT', 'ĐỘI STR': 'SCCT', 'DOI STR': 'SCCT' };
function p2Team_(s) {
  const v = String(s || '').trim();
  if (P2_TEAM_ALIAS[v.toUpperCase()]) return P2_TEAM_ALIAS[v.toUpperCase()];
  const k = teamKey_(v);
  if (k === 'STR') return 'SCCT';
  const t = teamsCfg_().find((c) => teamKey_(c.code) === k || teamKey_(c.name) === k);
  return t ? t.code : v;
}
/** {VAE…: {team, name}} – người trong danh sách đầu mối P2 (dòng chưa có mã thì tìm theo tên trong quân số tháng này). */
function p2Map_() {
  if (MEMO.p2) return MEMO.p2;
  const out = {};
  let rows = [];
  try { rows = cfg_('DAU_MOI_P2').rows; } catch (e) { rows = []; }
  let st = null;
  rows.forEach((r) => {
    let id = normId_(r.vaeco_id);
    const team = p2Team_(r.team);
    if (!/^VAE\d+$/.test(id) && r.full_name) {
      st = st || staff_(ymOf_(ymd_()));
      const nm = String(r.full_name).trim().toLowerCase();
      const hit = Object.keys(st).filter((x) => String(st[x].name || '').trim().toLowerCase() === nm);
      const inTeam = hit.filter((x) => staffIn_(st, x, team));
      id = inTeam.length === 1 ? inTeam[0] : ''; // chỉ nhận người cùng tên TRONG đúng đơn vị ghi ở danh sách – tránh nhầm người trùng tên đội khác
    }
    if (id) out[id] = { team: team, name: r.full_name };
  });
  return (MEMO.p2 = out);
}
/** (Bản cũ dùng tab DAU_MOI_P2 – đã thay bằng PHAN_CAP.) Giữ tên hàm để chạy tay không gây lỗi. */
function applyP2List_() { return applyPhanCap_(); }
function apDungDauMoiP2() { return apDungPhanCap(); }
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
    const brs = by[p].map((x) => BRANCH_LABEL[x.branch]).filter((v, i, arr) => arr.indexOf(v) === i).join(' và ');
    return { to: p, tag: 'shift-' + today, url: './?date=' + today, title: 'Sắp vào ca – kiểm tra ' + brs,
      body: 'Ca ' + a.work_code + ' ' + shiftText_(a.work_code) + ' · ' + a.team + '\nĐiền checklist trong giờ ca.' };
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
/** v4.1 – chạy MỘT LẦN sau khi dán bản này: ghi lại P4_ATVSLD → P3 trong USERS (role, atv, home_role) và tab PHAN_CAP.
 *  Không bắt ai đăng nhập lại (máy chủ đã tự đọc P4_ATVSLD là P3). Chạy lại nhiều lần cũng không sao. */
function chuyenP4AtvsldSangP3() {
  const old = (v) => /^P4_?(ATVSL[DĐ]|A)$/i.test(String(v || '').trim());
  const t = cfg_('USERS');
  let users = 0;
  t.rows.forEach((u) => {
    let d = false;
    ['role', 'atv', 'home_role'].forEach((k) => { if (old(u[k])) { u[k] = 'P3'; d = true; } });
    if (d) { u.updated_by = 'V4.1'; u.updated_at = now_(); u._dirty = true; users++; }
  });
  if (users) save_(t);
  let pc = 0;
  try {
    const q = cfg_('PHAN_CAP');
    q.rows.forEach((r) => { if (old(r.role)) { r.role = 'P3'; r._dirty = true; pc++; } });
    if (pc) save_(q);
  } catch (e) { Logger.log('PHAN_CAP: ' + e); }
  MEMO.pin = null;
  const cache = CacheService.getScriptCache();
  const keys = t.rows.filter((u) => u.vaeco_id).map((u) => 'u3:' + normId_(u.vaeco_id));
  for (let i = 0; i < keys.length; i += 100) cache.removeAll(keys.slice(i, i + 100));
  audit_(SYS, 'chuyenP4AtvsldSangP3', '', 'USERS ' + users + ' · PHAN_CAP ' + pc);
  const r = { users: users, phan_cap: pc };
  Logger.log(JSON.stringify(r));
  return r;
}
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
/** Chuyển vào thùng rác các tệp dữ liệu của bản cũ (v1/v2). Khôi phục được trong 30 ngày từ Thùng rác Drive. */
function donDuLieuCu() {
  const pr = props_();
  const out = [];
  ['DATA_2026', 'HOSO_ID', 'REPORT_ID', 'CONFIG_ID'].concat(pr.getKeys().filter((k) => /^DATA_\d{4}$/.test(k) && k !== 'DATA_2026')).forEach((k) => {
    const id = pr.getProperty(k);
    if (!id) return;
    try { DriveApp.getFileById(id).setTrashed(true); out.push(k + ' → thùng rác'); } catch (e) { out.push(k + ': ' + e.message); }
    pr.deleteProperty(k);
  });
  const rid = pr.getProperty('ROOT_FOLDER_ID');
  if (rid) {
    try { DriveApp.getFolderById(rid).setTrashed(true); out.push('Thư mục cũ → thùng rác'); } catch (e) { out.push('Thư mục cũ: ' + e.message); }
    pr.deleteProperty('ROOT_FOLDER_ID');
  }
  ['PUSH_MORNING_DONE', 'TOKEN_SECRET'].forEach((k) => pr.deleteProperty(k));
  Logger.log(out.join('\n') || 'Không còn dữ liệu cũ');
  return out;
}
/** Đặt lại mật khẩu mặc định cho 1 người (sửa ID rồi chạy). */
function adminResetPassword() {
  const f = findUser_('VAE00000');
  if (!f.u) throw new Error('Sửa mã VAECO trong hàm trước khi chạy');
  setPassword_(f.u, DEFAULT_PASSWORD); save_(f.t); dropUserCache_(f.u.vaeco_id);
}

/* ============================ DỮ LIỆU VÍ DỤ (chạy tay từ trình soạn thảo) ============================ */
/* taoViDuTuan(): tạo 28 phân công mẫu cho tuần hiện tại (T2 → CN), mỗi ngày 4 phiếu, đủ các trạng thái
   (All good, Finding đang mở / đã khắc phục, Đang làm, Chưa làm) để xem Thông tin chung, Tra cứu, Thống kê.
   Mọi dòng mẫu ghi created_by = VI_DU. xoaViDu(): xóa sạch dữ liệu mẫu. */

const VI_DU = 'VI_DU';
const VD_NOTES = {
  SAG: ['Chưa đặt rào chắn tại cửa khoang hàng đang mở – đã nhắc tổ bổ sung', 'Còn 2 ốc vít thừa trên sàn khu vực bánh mũi sau khi xong task',
    'Thiếu thẻ DO NOT OPERATE tại CB hệ thống thủy lực đang bảo dưỡng', 'Can hóa chất trên xe đẩy không có nhãn nhận diện'],
  ATVSLD: ['NLĐ không đeo dây an toàn khi làm việc trên dock tầng 2', 'Bình chữa cháy khu vực tổ bị xe dụng cụ che khuất',
    'Dây điện thi công vắt ngang lối đi ẩm ướt', 'Một NLĐ không đi giày bảo hộ khi vào khu vực hangar'],
};

function taoViDuTuan() {
  const today = ymd_();
  const monday = addDays_(today, 1 - isoDow_(today));
  const items = cfg_('HANG_MUC').rows.filter((r) => r.item_id && (r.active === '' || truthy_(r.active)) && (r.section || 'daily') !== 'extra' && (!r.team || r.team === '*'))
    .sort((a, b) => (Number(a.sort) || 0) - (Number(b.sort) || 0));
  const IT = { SAG: items.filter((i) => i.branch === 'SAG'), ATVSLD: items.filter((i) => i.branch === 'ATVSLD') };
  const users = {};
  cfg_('USERS').rows.forEach((u) => { if (u.vaeco_id && truthy_(u.active)) users[normId_(u.vaeco_id)] = u; });
  const others = ['Đội 1', 'Đội 2', 'Đội 3', 'Đội 4', 'Đội 6', 'SCCT', 'PVBD'];
  const out = {};   // ym → {PHAN_CONG:[], PHIEU:[], KET_QUA:[], PHAT_HIEN:[]}
  const log = [];
  let n = 0;
  for (let i = 0; i < 7; i++) {
    const date = addDays_(monday, i);
    const ym = ymOf_(date);
    if (!monthBook_(ym, false)) { log.push(date + ': chưa có sổ tháng ' + ym); continue; }
    const st = staff_(ym);
    const exist = {};
    mrows_(ym, 'PHAN_CONG').forEach((a) => { exist[a.asg_id] = 1; });
    const O = out[ym] = out[ym] || { PHAN_CONG: [], PHIEU: [], KET_QUA: [], PHAT_HIEN: [] };
    const slots = [['Đội 5', 'SAG'], ['Đội 5', 'ATVSLD'], [others[i % 7], 'SAG'], [others[(i + 3) % 7], 'ATVSLD']];
    const used = {};
    slots.forEach((s, k) => {
      let team = s[0];
      const br = s[1];
      let t = teamInfo_(team);
      const pick = (tm) => {
        const ti = teamInfo_(tm);
        const pool = Object.keys(st).map((id) => st[id]).filter((p) => p.team === tm && users[p.id] && !used[p.id]);
        const d = Number(date.slice(8, 10));
        const good = pool.filter((p) => isWorking_(p.codes[d - 1]) && onDuty_(ti.to_rule, p.to, date));
        const list = good.length ? good : pool.filter((p) => isWorking_(p.codes[d - 1]));
        return list.length ? list[(i * 7 + k * 3) % list.length] : null;
      };
      let p = pick(team);
      if (!p) { team = 'Đội 5'; t = teamInfo_(team); p = pick(team); }
      if (!p) { log.push(date + ' ' + s.join(' ') + ': không có người phù hợp'); return; }
      used[p.id] = 1;
      const aid = asgId_(date, team, br, p.id);
      if (exist[aid]) { log.push(aid + ': đã có, bỏ qua'); return; }
      const d = Number(date.slice(8, 10));
      const zone = dutyLabel_(t.to_rule, dutyTo_(t.to_rule, date));
      const base = { shift_date: date, team: team, branch: br, vaeco_id: p.id, full_name: p.name, to: p.to, zone: zone };
      O.PHAN_CONG.push(Object.assign({ asg_id: aid, work_code: p.codes[d - 1] || '', active: true, created_by: VI_DU, created_at: monday + 'T08:00:00+07:00',
        updated_by: VI_DU, updated_at: monday + 'T08:00:00+07:00' }, base));
      // trạng thái mẫu
      let state;
      if (date > today) state = 'todo';
      else if (date === today) state = ['doing', 'finding', 'good', 'todo'][k];
      else state = [['good', 'finding', 'good', 'todo'], ['finding_closed', 'good', 'doing_missed', 'good'], ['good', 'good', 'finding', 'finding_closed']][i % 3][k];
      if (state === 'todo') { n++; return; }
      const its = IT[br];
      const ses = br === 'SAG' ? ['S', 'C'] : ['X'];
      const cells = [];
      its.forEach((it) => ses.forEach((b) => cells.push({ it: it, b: b })));
      const doneN = state === 'doing' || state === 'doing_missed' ? Math.ceil(cells.length / 2) : cells.length;
      const finIdx = state.indexOf('finding') === 0 ? (i + k) % cells.length : -1;
      const tm = (h, m) => date + 'T' + ('0' + h).slice(-2) + ':' + ('0' + m).slice(-2) + ':00+07:00';
      let nil = 0, fin = 0, openF = 0, firstF = '';
      cells.slice(0, doneN).forEach((c, j) => {
        const rid = aid + '_' + c.it.item_id + '_' + c.b;
        const isF = j === finIdx;
        const at = tm(c.b === 'C' ? 14 : 8, 10 + (j % 40));
        O.KET_QUA.push(Object.assign({ record_id: rid, phieu_id: aid, item_id: c.it.item_id, item_group: c.it.group, buoi: c.b,
          status: isF ? 'FINDING' : 'NIL', note: isF ? VD_NOTES[br][(i + k) % 4] : '', finding_id: isF ? 'FD_' + rid : '',
          created_at: at, updated_at: at, synced_at: at }, base));
        if (isF) {
          fin++;
          const closed = state === 'finding_closed';
          if (!closed) openF++;
          firstF = firstF || at;
          O.PHAT_HIEN.push(Object.assign({ finding_id: 'FD_' + rid, record_id: rid, phieu_id: aid, buoi: c.b, item_id: c.it.item_id, item_group: c.it.group,
            item_content: String(c.it.content || '').replace(/\[\[|\]\]/g, '').slice(0, 500), note: VD_NOTES[br][(i + k) % 4],
            fix_status: closed ? 'CLOSED' : 'OPEN', fix_note: closed ? 'Đã khắc phục ngay tại chỗ, tổ trưởng xác nhận' : '',
            closed_at: closed ? tm(15, 20) : '', closed_by: closed ? p.id : '', reported_by: p.id, reported_name: p.name, reported_at: at,
            updated_by: VI_DU, updated_at: at, source: 'Checklist (ví dụ)' }, base));
        } else nil++;
      });
      const submitted = state === 'good' || state.indexOf('finding') === 0;
      O.PHIEU.push(Object.assign({ phieu_id: aid, status: submitted ? 'submitted' : 'draft', total: cells.length, done: doneN, nil: nil, finding: fin,
        open_findings: openF, first_finding_at: firstF, started_at: tm(8, 5), submitted_at: submitted ? tm(16, 30 + k * 5) : '',
        updated_by: VI_DU, updated_at: submitted ? tm(16, 30 + k * 5) : tm(10, 0) }, base));
      n++;
    });
  }
  Object.keys(out).forEach((ym) => Object.keys(out[ym]).forEach((tab) => {
    const rows = out[ym][tab];
    if (!rows.length) return;
    const sh = monthSheet_(ym, tab, true);
    const head = ensureHeaders_(sh, MON[tab]);
    sh.getRange(Math.max(sh.getLastRow(), 1) + 1, 1, rows.length, head.length)
      .setValues(rows.map((o) => head.map((h) => (h && o[h] !== undefined ? sanitize_(o[h]) : ''))));
  }));
  audit_(SYS, 'taoViDuTuan', monday, n + ' phân công mẫu');
  Logger.log('Đã tạo ' + n + ' phân công mẫu tuần ' + monday + '\n' + log.join('\n'));
  return n;
}

/** Xóa toàn bộ dữ liệu mẫu (created_by = VI_DU) trong sổ tháng hiện tại và tháng liền kề. */
function xoaViDu() {
  const cur = ymOf_(ymd_());
  let total = 0;
  [addMonths_(cur, -1), cur, addMonths_(cur, 1)].forEach((ym) => {
    if (!monthBook_(ym, false)) return;
    const ids = {};
    mrows_(ym, 'PHAN_CONG').forEach((a) => { if (a.created_by === VI_DU) ids[a.asg_id] = 1; });
    if (!Object.keys(ids).length) return;
    [['PHAN_CONG', 'asg_id'], ['PHIEU', 'phieu_id'], ['KET_QUA', 'phieu_id'], ['PHAT_HIEN', 'phieu_id']].forEach((x) => {
      const sh = monthSheet_(ym, x[0], false);
      if (!sh || sh.getLastRow() < 2) return;
      const head = ensureHeaders_(sh, MON[x[0]]);
      const col = head.indexOf(x[1]);
      const vals = sh.getRange(2, 1, sh.getLastRow() - 1, head.length).getValues();
      const keep = vals.filter((r) => !ids[String(r[col])]);
      const removed = vals.length - keep.length;
      if (!removed) return;
      sh.getRange(2, 1, vals.length, head.length).clearContent();
      if (keep.length) sh.getRange(2, 1, keep.length, head.length).setValues(keep);
      total += removed;
    });
  });
  audit_(SYS, 'xoaViDu', cur, total + ' dòng');
  Logger.log('Đã xóa ' + total + ' dòng dữ liệu mẫu');
  return total;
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
