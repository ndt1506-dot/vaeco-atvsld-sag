/* 01_http.gs – Cổng vào: doGet/doPost, bảng lệnh routes_(), trả JSON, tương thích app cũ (legacyRoles_). */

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
  if (a === 'ping') return json_({ ok: true, version: VERSION, time: now_(), files: filesInfo_() });
  return json_({ ok: false, error: 'Dùng POST' });
}
function doPost(e) {
  let body;
  try { body = JSON.parse((e && e.postData && e.postData.contents) || '{}'); } catch (err) { return json_({ ok: false, error: 'JSON không hợp lệ' }); }
  try {
    const a = body.action;
    if (a === 'ping') return json_({ ok: true, version: VERSION, time: now_(), files: filesInfo_() });
    // app cũ (≤ 3.1.x, chưa gửi cv) chỉ biết P1/P2/P3 → hiện P4_* thành P3 để không mất menu
    const out = (o) => json_(body.cv ? o : legacyRoles_(o));
    if (a === 'login') return out(login_(body));
    if (a === 'ssoLogin') return out(ssoLogin_(body)); // v4.6: vé của web đội (62_web_doi.gs)
    const me = auth_(body, a === 'changePassword' || a === 'me');
    const R = routes_()[a];
    if (!R) return json_({ ok: false, error: 'Lệnh không hỗ trợ: ' + a });
    if (R.roles && R.roles.indexOf(me.role) < 0) return json_({ ok: false, code: 'FORBIDDEN', error: 'Tài khoản ' + me.role + ' không có quyền thực hiện thao tác này' });
    if (R.p0 && me.token_id !== P0_TOKEN) return json_({ ok: false, code: 'FORBIDDEN', error: 'Tài khoản này không có quyền thực hiện thao tác này' });
    return out(R.fn(body, me));
  } catch (err) {
    const msg = String(err && err.message || err);
    const code = /^AUTH:/.test(msg) ? 'AUTH' : /^MUST_CHANGE/.test(msg) ? 'MUST_CHANGE' : /^FORBIDDEN:/.test(msg) ? 'FORBIDDEN' : '';
    return json_({ ok: false, code: code, error: msg.replace(/^(AUTH|FORBIDDEN|MUST_CHANGE):\s*/, '') });
  }
}
/* v4.2: bảng lệnh tạo khi có request đầu tiên (không tạo lúc nạp file) – vì các hàm nằm ở file khác,
   Apps Script nạp từng file theo thứ tự, tạo sớm sẽ báo "chưa khai báo". */
let ROUTES_ = null;
function routes_() {
  if (ROUTES_) return ROUTES_;
  ROUTES_ = {
    me: { fn: (b, me) => ({ ok: true, user: publicUser_(me) }) },
    changePassword: { fn: changePassword_ },
    master: { fn: (b, me) => Object.assign(master_(b, me), { nghe: typeof ngheKey_ === 'function' && !!ngheKey_() }) }, // nghe: có khóa AI của Google cho nút Nói
    board: { fn: board_ },
    setNA: { fn: setNA_, roles: ['P1', 'P2', 'P3'] },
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
    nghe: { fn: (b) => nghe_(b) }, // 35_giong_noi.gs; gọi qua hàm để chưa dán file đó thì các lệnh khác vẫn chạy
    updateFinding: { fn: updateFinding_ },
    lookup: { fn: lookup_ },
    stats: { fn: stats_ },
    exportData: { fn: exportData_ },
    listUsers: { fn: listUsers_, roles: ['P1', 'P2'] },
    saveUser: { fn: saveUser_, roles: ['P1', 'P2'] },
    setZone: { fn: setZone_, roles: ['P1', 'P2', 'P3'] }, // 4.18.0: sửa zone một người ở Thông tin chung / Phân công
    setRoles: { fn: setRoles_, roles: ['P1', 'P2'] },
    userCandidates: { fn: userCandidates_, roles: ['P1', 'P2'] },
    addUsers: { fn: addUsers_, roles: ['P1', 'P2'] },
    resetPassword: { fn: resetPassword_, roles: ['P1', 'P2'] },
    unlockUser: { fn: unlockUser_, roles: ['P1', 'P2'] },
    saveItem: { fn: saveItem_, roles: ['P1', 'P2'] },
    phanLich: { fn: (b, me) => phanLich_(b, me), roles: ['P1'], p0: true }, // p0: chỉ tài khoản P0, P1 cũng bị chặn (36_phan_lich.gs)
    savePhanLich: { fn: (b, me) => savePhanLich_(b, me), roles: ['P1'], p0: true },
    pushKey: { fn: pushKey_ },
    pushSubscribe: { fn: pushSubscribe_ },
    pushUnsubscribe: { fn: pushUnsubscribe_ },
    pushTest: { fn: pushTest_ },
  };
  return ROUTES_;
}
function json_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }


/** Phiên bản từng file .gs (v4.2). File nào thiếu → 'THIẾU'. Gọi lúc chạy nên không phụ thuộc thứ tự file. */
function filesInfo_() {
  const out = {};
  const chk = (n, f) => { try { out[n] = f(); } catch (e) { out[n] = 'THIẾU'; } };
  chk('00_cau_hinh', () => ver_00_cau_hinh_());
  chk('01_http', () => ver_01_http_());
  chk('02_tien_ich', () => ver_02_tien_ich_());
  chk('10_xac_thuc_quyen', () => ver_10_xac_thuc_quyen_());
  chk('20_doi_ma_ca', () => ver_20_doi_ma_ca_());
  chk('21_cham_cong', () => ver_21_cham_cong_());
  chk('30_danh_muc', () => ver_30_danh_muc_());
  chk('31_phan_cong', () => ver_31_phan_cong_());
  chk('32_phieu', () => ver_32_phieu_());
  chk('33_phat_hien', () => ver_33_phat_hien_());
  chk('34_anh', () => ver_34_anh_());
  chk('35_giong_noi', () => ver_35_giong_noi_());
  chk('36_phan_lich', () => ver_36_phan_lich_());
  chk('40_tra_cuu_bao_cao', () => ver_40_tra_cuu_bao_cao_());
  chk('50_tai_khoan', () => ver_50_tai_khoan_());
  chk('51_hang_muc', () => ver_51_hang_muc_());
  chk('60_thong_bao', () => ver_60_thong_bao_());
  chk('61_web_push', () => ver_61_web_push_());
  chk('62_web_doi', () => ver_62_web_doi_());
  chk('70_phan_tich', () => ver_70_phan_tich_());
  chk('90_cai_dat', () => ver_90_cai_dat_());
  return out;
}
/** Phiên bản của file này – lệnh ping liệt kê để biết đã dán đủ, đúng file chưa. Sửa file thì tăng số này. */
function ver_01_http_() { return '4.18.0'; }
