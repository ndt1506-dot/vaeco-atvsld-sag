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
 *    Ai thuộc đội nào: theo file danh sách lao động (SETTINGS nhan_su_id, v4.12); chưa khai báo file thì suy từ bảng chấm công.
 *  - 0:15 ngày 1 hằng tháng: đọc lần cuối + đóng sổ tháng cũ (chỉ đọc),
 *    tạo sổ tháng mới. Trong tháng, quét lại mỗi ngày một lần lúc 0h.
 *  - Ảnh finding: Google Drive của chủ sở hữu, thư mục <năm>/<tháng>/<năm>/Ảnh finding và Ảnh khắc phục/<đội>/<nhánh> (v4.21), để riêng tư (không chia sẻ link).
 *    Sheet chỉ ghi mã file + link (chỉ người có quyền Drive mở được); app xem ảnh qua máy chủ sau khi kiểm tra đăng nhập.
 * Phân quyền: P1 toàn trung tâm · P2 đội mình · P3 thành viên.
 * Cài lần đầu: chạy setupV3() từ trình soạn thảo.
 *
 * v4.2: máy chủ chia thành nhiều file .gs (00_cau_hinh … 90_cai_dat) trong CÙNG một dự án Apps Script.
 * Mọi file dùng chung tên hàm/hằng số. File này phải đứng đầu (hằng số dùng chung). Lệnh ping trả `files` = phiên bản từng file.
 */

const VERSION = '4.22.0';
const TZ = 'Asia/Ho_Chi_Minh';
const LINKBCC_ID_DEFAULT = '__LINKBCC_ID__'; // file "Tổng hợp bảng chấm công" (điền khi cài trên máy chủ, không để trong repo công khai)
const ROOT_FOLDER_NAME = 'VAECO_SAG_ATVSLD';
const NEXT_MONTH_DAY = 28; // v4.21: từ ngày 28 mới tự quét bảng chấm công của tháng sau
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
/* Cột buoi của KET_QUA / PHAT_HIEN: S buổi sáng, C buổi chiều (SAG), X cả ngày (ATVSLĐ).
 * Web 4.9 – 4.17 chia theo phần của ca (cột sessions của HANG_MUC cũng vậy): D đầu ca · G giữa ca · K cuối ca · P phát sinh. */
const PHASE_LABEL = { D: 'Đầu ca', G: 'Giữa ca', K: 'Cuối ca', P: 'Phát sinh' };
const NIGHT_GRACE = 60; // ca kết thúc từ nửa đêm trở đi: điền phiếu được đến 60 phút sau giờ hết ca (khớp js/core/hang_muc.js)
const REOPEN_HOURS = 24; // v4.20: phiếu được mở lại thì điền và nộp lại được trong bấy nhiêu giờ, kể cả khi đã qua ngày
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

/* ---------- Cấu trúc bảng ---------- */
const CFG = {
  USERS: ['vaeco_id', 'full_name', 'team', 'to', 'phone', 'role', 'active', 'manual', 'note', 'pw_salt', 'pw_hash', 'token_ver', 'failed',
    'locked_until', 'last_login', 'must_change', 'temp_password', 'month_seen', 'home_team', 'home_role', 'updated_by', 'updated_at',
    'line', 'chuc_vu', 'mgr_teams', 'atv', 'zone'], // zone (4.18.0): zone đặt tay của từng người, bảng chấm công không ghi đè
  TEAMS: ['code', 'name', 'sag', 'atvsld', 'to_rule', 'sort', 'active'],
  HANG_MUC: ['item_id', 'branch', 'team', 'stt', 'group', 'content', 'method', 'duration', 'section', 'sessions', 'photo_required',
    'sort', 'active', 'updated_by', 'updated_at'],
  SETTINGS: ['key', 'value', 'note'],
  THANG: ['month', 'spreadsheet_id', 'status', 'people', 'built_at', 'closed_at', 'url'],
  AUDIT_LOG: ['time', 'actor', 'role', 'action', 'target', 'detail'],
  /* Phân cấp chính thức (P1/P2/P3/P4_ATVSLD) + Line Đội 5. Nạp vào tài khoản bằng hàm apDungPhanCap(). Không đưa vào repo công khai. */
  PHAN_CAP: ['vaeco_id', 'full_name', 'team', 'role', 'chuc_vu', 'line', 'ghi_chu'],
  /* v4.4 (web 4.5.0): đội xác nhận một ngày "Không áp dụng" (không có tàu bay, đội nghỉ…) – ô trống trên lịch Thông tin chung hiện xám kèm lý do thay vì "Chưa phân". */
  KHONG_AP_DUNG: ['team', 'shift_date', 'reason', 'note', 'active', 'by', 'by_name', 'at'],
  /* v4.13: phân lịch đội hằng tháng, chỉ P0 nạp và xem (36_phan_lich.gs) */
  PHAN_LICH: ['month', 'stt', 'reg', 'wp', 'wp_desc', 'start_date', 'end_date', 'ca', 'opr', 'squad', 'points', 'days'],
  PHAN_LICH_NAP: ['month', 'file_name', 'title', 'note', 'count', 'by', 'at'],
  PUSH_SUBS: ['endpoint', 'vaeco_id', 'p256dh', 'auth', 'device', 'active', 'created_at', 'updated_at', 'last_ok', 'last_error'],
};
const NV_FIXED = ['Mã VAECO', 'Họ và Tên', 'Đội', 'Tổ', 'Số điện thoại', 'Tổng công ước tính', 'Số công còn thiếu (ước tính)', 'Đội khác có tên', 'Vai trò', 'Đội gốc', 'Đội hiện tại'];
const MON = {
  NGUON: ['team', 'parity', 'spreadsheet_id', 'sheet_month', 'sheet_year', 'status', 'people', 'read_at'],
  PHAN_CONG: ['asg_id', 'shift_date', 'team', 'branch', 'vaeco_id', 'full_name', 'to', 'zone', 'work_code', 'active',
    'created_by', 'created_at', 'updated_by', 'updated_at'],
  PHIEU: ['phieu_id', 'shift_date', 'team', 'branch', 'vaeco_id', 'full_name', 'to', 'zone', 'status', 'total', 'done',
    'nil', 'finding', 'open_findings', 'first_finding_at', 'started_at', 'submitted_at', 'updated_by', 'updated_at',
    'reopened_at', 'reopened_by', 'reopen_until', 'first_submitted_at', // v4.20: phiếu được mở lại
    'lam_bu_at', 'lam_bu_by'], // v4.22: phiếu quên nộp được mở để làm bù sau ngày được giao (lúc mở, người mở)
  KET_QUA: ['record_id', 'phieu_id', 'shift_date', 'team', 'branch', 'to', 'zone', 'item_id', 'item_group', 'buoi', 'status', 'note',
    'finding_id', 'vaeco_id', 'full_name', 'created_at', 'updated_at', 'synced_at'],
  PHAT_HIEN: ['finding_id', 'record_id', 'phieu_id', 'shift_date', 'team', 'branch', 'to', 'zone', 'buoi', 'item_id', 'item_group',
    'item_content', 'note', 'photo1_id', 'photo1_link', 'photo1_info', 'photo2_id', 'photo2_link', 'photo2_info',
    'fix_status', 'fix_note', 'closed_at', 'closed_by', 'reported_by', 'reported_name', 'reported_at', 'updated_by', 'updated_at', 'source',
    'photo_count', 'photos_json', 'photo_more_links', 'fix_photos_json', 'fix_photo_links'],
};

/** Phiên bản của file này – lệnh ping liệt kê để biết đã dán đủ, đúng file chưa. Sửa file thì tăng số này. */
function ver_00_cau_hinh_() { return '4.22.0'; }
