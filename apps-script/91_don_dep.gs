/* 91_don_dep.gs – Dọn sổ dữ liệu, chỉ chạy tay từ trình soạn thảo (app không gọi được).
 * Thứ tự: xemTruocDon() → saoLuuSo() → donSo() → apDungChecklistMoi() → xayKhoPhanTichTatCa().
 * donSo() không chạy nếu chưa sao lưu trong 24 giờ, hoặc nếu dữ liệu đã khác lần xem trước. */

/** Các tháng ghi trong THANG (ô có thể là chữ '2026-12' hoặc đã bị Sheets đổi thành ngày). */
function cacThang_() {
  return cfg_('THANG').rows.map((r) => String(r.month || '').replace(/^'/, '').slice(0, 7)).filter((m, i, a) => /^\d{4}-\d{2}$/.test(m) && a.indexOf(m) === i).sort();
}
/** Dòng mẫu của một tháng. Phiếu mẫu mà người thật đã điền hoặc sửa thì giữ nguyên cùng mọi dòng đi kèm. */
function timMau_(ym) {
  const t = {};
  ['PHAN_CONG', 'PHIEU', 'KET_QUA', 'PHAT_HIEN'].forEach((n) => { t[n] = mtab_(ym, n, false) || { rows: [] }; });
  const mau = {}, that = {};
  t.PHAN_CONG.rows.forEach((r) => {
    if (r.created_by !== DON_MAU) return;
    mau[r.asg_id] = 1;
    if (r.updated_by !== DON_MAU && truthy_(r.active)) that[r.asg_id] = 1; // người thật đã phân công lại
  });
  t.PHIEU.rows.forEach((r) => { if (mau[r.phieu_id] && r.updated_by !== DON_MAU) that[r.phieu_id] = 1; });
  // app gửi giờ dạng UTC (đuôi Z), dữ liệu mẫu ghi giờ +07:00
  t.KET_QUA.rows.forEach((r) => { if (mau[r.phieu_id] && /Z$/.test(String(r.created_at))) that[r.phieu_id] = 1; });
  t.PHAT_HIEN.rows.forEach((r) => { if (mau[r.phieu_id] && r.updated_by !== DON_MAU) that[r.phieu_id] = 1; });
  const xoa = (n, khoa) => ({ sh: t[n].sh, rows: t[n].rows.filter((r) => mau[r[khoa]] && !that[r[khoa]]).map((r) => r._row) });
  return { giu: Object.keys(that).sort(), bang: { PHAT_HIEN: xoa('PHAT_HIEN', 'phieu_id'), KET_QUA: xoa('KET_QUA', 'phieu_id'), PHIEU: xoa('PHIEU', 'phieu_id'), PHAN_CONG: xoa('PHAN_CONG', 'asg_id') } };
}
/** Tháng xa hơn tháng sau mà sổ chưa có dòng nào. */
function thangTrong_() {
  return cacThang_().filter((ym) => {
    if (ym <= thangXaNhat_()) return false;
    const ss = monthBook_(ym, false);
    return !!ss && ['NHAN_VIEN'].concat(Object.keys(MON)).every((n) => { const sh = ss.getSheetByName(n); return !sh || n === 'NGUON' || sh.getLastRow() < 2; });
  });
}
function keHoachDon_() {
  const mau = {}, dem = { thang: {}, so_trong: thangTrong_(), bang_bo: DON_BANG_BO.filter((n) => configSS_().getSheetByName(n)) };
  cacThang_().filter((ym) => !props_().getProperty(P + 'CLOSED_' + ym)).forEach((ym) => {
    const m = timMau_(ym);
    if (!Object.keys(m.bang).some((n) => m.bang[n].rows.length)) return;
    mau[ym] = m;
    const d = { giu: m.giu };
    Object.keys(m.bang).forEach((n) => { d[n] = m.bang[n].rows.length; });
    dem.thang[ym] = d;
  });
  return { mau: mau, dem: dem };
}
/** Chỉ đọc: in ra những gì donSo() sẽ xóa, và nhớ lại để donSo() đối chiếu. */
function xemTruocDon() {
  const s = JSON.stringify(keHoachDon_().dem);
  props_().setProperty(P + 'DON_XEM', s);
  Logger.log(s);
  return s;
}
/** Chép sổ hệ thống, các sổ tháng và sổ phân tích vào thư mục Sao_luu/<ngày giờ>. */
function saoLuuSo() {
  const thu = child_(child_(rootFolder_(), 'Sao_luu'), Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd_HH-mm'));
  const pr = props_().getProperties(), ids = [];
  Object.keys(pr).forEach((k) => { if (k === P + 'CONFIG_ID' || /^V3_MONTH_\d{4}-\d{2}$/.test(k) || /^V3_PT_\d{4}$/.test(k)) ids.push(pr[k]); });
  const ten = ids.map((id) => { const f = DriveApp.getFileById(id); f.makeCopy(f.getName(), thu); return f.getName(); });
  props_().setProperty(P + 'DON_SAO_LUU', now_());
  audit_(SYS, 'saoLuuSo', '', ten.join(', '));
  Logger.log('Đã sao lưu ' + ten.length + ' sổ vào ' + thu.getUrl());
  return ten;
}
/** Xóa các dòng theo số dòng, từ dưới lên, gộp dòng liền nhau. */
function xoaDong_(sh, rows) {
  const a = rows.slice().sort((x, y) => y - x);
  for (let i = 0; i < a.length;) {
    let j = i;
    while (j + 1 < a.length && a[j + 1] === a[j] - 1) j++;
    if (sh.getMaxRows() - (j - i + 1) < 2) sh.insertRowAfter(sh.getMaxRows()); // Sheets không cho xóa hết dòng dưới tiêu đề
    sh.deleteRows(a[j], j - i + 1);
    i = j + 1;
  }
}
function donSo() {
  const luu = props_().getProperty(P + 'DON_SAO_LUU');
  if (!luu || Date.now() - new Date(luu).getTime() > 864e5) throw new Error('Chưa sao lưu trong 24 giờ qua – chạy saoLuuSo() trước');
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const k = keHoachDon_(), s = JSON.stringify(k.dem);
    if (s !== props_().getProperty(P + 'DON_XEM')) throw new Error('Dữ liệu khác lần xem trước – chạy lại xemTruocDon() rồi đối chiếu: ' + s);
    // xóa bảng con trước, phân công sau cùng: nếu dừng giữa chừng thì chạy lại vẫn nhận ra dòng mẫu
    Object.keys(k.mau).forEach((ym) => { const b = k.mau[ym].bang; Object.keys(b).forEach((n) => { if (b[n].rows.length) xoaDong_(b[n].sh, b[n].rows); }); });
    k.dem.so_trong.forEach((ym) => {
      const t = cfg_('THANG');
      DriveApp.getFileById(monthBook_(ym, false).getId()).setTrashed(true);
      props_().deleteProperty(P + 'MONTH_' + ym);
      delete MEMO.books[ym];
      xoaDong_(t.sh, t.rows.filter((r) => String(r.month).replace(/^'/, '').slice(0, 7) === ym).map((r) => r._row));
    });
    k.dem.bang_bo.forEach((n) => { const ss = configSS_(); ss.deleteSheet(ss.getSheetByName(n)); });
    props_().deleteProperty(P + 'DON_XEM');
    audit_(SYS, 'donSo', '', s);
    Logger.log('Đã dọn: ' + s);
    return s;
  } finally { lock.releaseLock(); }
}

/** Phiên bản của file này – lệnh ping liệt kê để biết đã dán đủ, đúng file chưa. Sửa file thì tăng số này. */
function ver_91_don_dep_() { return '4.11.0'; }
