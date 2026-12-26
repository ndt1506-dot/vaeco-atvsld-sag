/* 70_phan_tich.gs – Sổ PHÂN TÍCH (v4.2.2): gom dữ liệu các sổ tháng thành bảng phẳng, mỗi dòng 1 sự việc, để lọc / pivot / Looker Studio.
 *
 * Sổ riêng mỗi năm: VAECO_SAG_ATVSLD_PHAN_TICH_<năm> trong thư mục gốc (KHÔNG đụng sổ tháng, chỉ đọc).
 * Bảng sự việc (F_…) – cột "thang" để lọc; mỗi lần chạy viết lại các tháng được dựng, giữ nguyên tháng khác:
 *   F_PHIEU          1 dòng / 1 lượt phân công (phieu_id = asg_id): ai, ngày, đội, nhánh, đã làm chưa, nộp lúc nào, bao nhiêu NIL/finding.
 *   F_HANG_MUC_NGAY  1 dòng / hạng mục / đội / nhánh / ngày: số lần kiểm, NIL, finding → hạng mục nào hay có lỗi.
 *   F_PHAT_HIEN      1 dòng / finding (checklist + báo nhanh): mở/đóng, mất bao nhiêu giờ để đóng, số ảnh.
 *   F_CHAM_CONG      1 dòng / người / đội / ngày có mã: mã công, có đi làm không, số giờ ca.
 * Bảng danh mục (D_…) – viết lại toàn bộ mỗi lần:
 *   D_NGAY, D_DOI, D_HANG_MUC, D_NHAN_SU (không có mật khẩu, số điện thoại), D_MA_CONG.
 *
 * Chạy tay: xayKhoPhanTich() – dựng tháng này (+ tháng trước nếu đang ngày 1–3).
 *           xayKhoPhanTichTatCa() – dựng lại mọi tháng có trong THANG (lần đầu).
 *           caiKhoPhanTich() – dựng tất cả + cài lịch chạy 01:00 mỗi đêm.
 */

const PT_SHEETS = {
  F_PHIEU: ['thang', 'ngay', 'thu', 'doi', 'nhanh', 'vaeco_id', 'ho_ten', 'to', 'zone', 'ma_cong', 'con_phan_cong', 'trang_thai',
    'tong', 'da_lam', 'nil', 'finding', 'finding_mo', 'ty_le_xong', 'bat_dau', 'nop_luc', 'phut_lam', 'nop_dung_ngay', 'phieu_id'],
  F_HANG_MUC_NGAY: ['thang', 'ngay', 'doi', 'nhanh', 'item_id', 'nhom', 'so_lan_kiem', 'nil', 'finding', 'ty_le_finding'],
  F_PHAT_HIEN: ['thang', 'ngay', 'doi', 'nhanh', 'to', 'zone', 'buoi', 'item_id', 'nhom', 'nguon', 'trang_thai_kp', 'bao_luc', 'dong_luc',
    'gio_den_khi_dong', 'nguoi_bao', 'ten_nguoi_bao', 'so_anh', 'so_anh_kp', 'finding_id', 'phieu_id'],
  F_CHAM_CONG: ['thang', 'ngay', 'vaeco_id', 'ho_ten', 'doi', 'to', 'ma_cong', 'di_lam', 'gio_ca'],
  D_NGAY: ['ngay', 'thang', 'nam', 'tuan', 'thu', 'ten_thu', 'cuoi_tuan'],
  D_DOI: ['doi', 'ten', 'co_sag', 'co_atvsld', 'cach_chia_truc', 'dang_dung'],
  D_HANG_MUC: ['item_id', 'nhanh', 'doi', 'stt', 'nhom', 'noi_dung', 'phan', 'buoi', 'can_anh', 'dang_dung'],
  D_NHAN_SU: ['vaeco_id', 'ho_ten', 'doi', 'to', 'cap', 'line', 'chuc_vu', 'nhom_atvsld', 'dang_dung'],
  D_MA_CONG: ['ma_cong', 'di_lam', 'gio', 'mo_ta'],
};
const PT_FACTS = ['F_PHIEU', 'F_HANG_MUC_NGAY', 'F_PHAT_HIEN', 'F_CHAM_CONG'];
const TEN_THU = ['', 'Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7', 'Chủ nhật'];

/** Sổ phân tích của năm (tạo nếu chưa có). */
function khoPT_(year) {
  const key = P + 'PT_' + year;
  const id = props_().getProperty(key);
  if (id) { try { return SpreadsheetApp.openById(id); } catch (e) { /* bị xóa → tạo lại */ } }
  const ss = SpreadsheetApp.create('VAECO_SAG_ATVSLD_PHAN_TICH_' + year);
  DriveApp.getFileById(ss.getId()).moveTo(rootFolder_());
  props_().setProperty(key, ss.getId());
  const names = Object.keys(PT_SHEETS);
  names.forEach((n, i) => { const sh = i === 0 ? ss.getSheets()[0].setName(n) : ss.insertSheet(n); ghiTieuDe_(sh, PT_SHEETS[n]); });
  return ss;
}
function ghiTieuDe_(sh, head) { sh.getRange(1, 1, 1, head.length).setValues([head]); styleHead_(sh, head.length); }
function ptSheet_(ss, name) { let sh = ss.getSheetByName(name); if (!sh) { sh = ss.insertSheet(name); ghiTieuDe_(sh, PT_SHEETS[name]); } return sh; }

/** Viết bảng: giữ các dòng không thuộc tháng `months` (cột 1 = thang), thay bằng `rows`. months = null → viết lại toàn bộ. */
function ghiBang_(ss, name, rows, months) {
  const head = PT_SHEETS[name];
  const sh = ptSheet_(ss, name);
  let keep = [];
  if (months && sh.getLastRow() > 1) {
    keep = sh.getRange(2, 1, sh.getLastRow() - 1, head.length).getValues()
      .filter((r) => months.indexOf(r[0] instanceof Date ? Utilities.formatDate(r[0], TZ, 'yyyy-MM') : String(r[0]).replace(/^'/, '')) < 0)
      .map((r) => { if (head[0] === 'thang' && !(r[0] instanceof Date)) r[0] = "'" + String(r[0]).replace(/^'/, ''); return r; });
  }
  // cột thang ghi dạng chữ ('2026-12) để Sheets không tự đổi thành ngày → lần sau còn lọc đúng tháng
  const all = keep.concat(rows.map((o) => head.map((h) => (o[h] === undefined || o[h] === null ? '' : h === 'thang' ? "'" + o[h] : o[h]))));
  const key = (r) => String(r[0]).replace(/^'/, '') + (r[1] instanceof Date ? ymd_(r[1]) : String(r[1]));
  all.sort((a, b) => key(a).localeCompare(key(b)));
  if (sh.getLastRow() > 1) sh.getRange(2, 1, sh.getLastRow() - 1, sh.getLastColumn()).clearContent();
  if (all.length) {
    if (sh.getMaxRows() < all.length + 1) sh.insertRowsAfter(sh.getMaxRows(), all.length + 1 - sh.getMaxRows());
    sh.getRange(2, 1, all.length, head.length).setValues(all);
  }
  return all.length;
}

const soGio_ = (a, b) => { const x = new Date(a).getTime(), y = new Date(b).getTime(); return isNaN(x) || isNaN(y) || y < x ? '' : Math.round((y - x) / 36e5 * 10) / 10; };
const soPhut_ = (a, b) => { const x = new Date(a).getTime(), y = new Date(b).getTime(); return isNaN(x) || isNaN(y) || y < x ? '' : Math.round((y - x) / 6e4); };
const so_ = (v) => { const n = Number(v); return isNaN(n) ? 0 : n; };

/** Các bảng sự việc của một tháng (chỉ đọc sổ tháng). */
function factsThang_(ym) {
  const out = { F_PHIEU: [], F_HANG_MUC_NGAY: [], F_PHAT_HIEN: [], F_CHAM_CONG: [] };
  if (!monthBook_(ym, false)) return out;
  const asg = mrows_(ym, 'PHAN_CONG'), phieu = mrows_(ym, 'PHIEU'), kq = mrows_(ym, 'KET_QUA'), fd = mrows_(ym, 'PHAT_HIEN');

  // F_PHIEU: hợp phân công (còn hiệu lực hoặc đã có phiếu) và phiếu
  const pm = {}; phieu.forEach((p) => { pm[p.phieu_id] = p; });
  const seen = {};
  const dong = (a, p) => {
    const x = p || {}, b = a || x;
    const tong = so_(x.total), done = so_(x.done);
    const ngay = String(b.shift_date || '').slice(0, 10);
    return { thang: ym, ngay: ngay, thu: isYmd_(ngay) ? isoDow_(ngay) : '', doi: b.team, nhanh: b.branch, vaeco_id: b.vaeco_id, ho_ten: b.full_name,
      to: b.to, zone: b.zone, ma_cong: a ? a.work_code : '', con_phan_cong: a ? (truthy_(a.active) ? 'Có' : 'Đã bỏ') : 'Không thấy',
      trang_thai: !p ? 'Chưa làm' : x.status === 'submitted' ? 'Đã nộp' : 'Đang làm', tong: tong, da_lam: done, nil: so_(x.nil), finding: so_(x.finding),
      finding_mo: so_(x.open_findings), ty_le_xong: tong ? Math.round(done / tong * 1000) / 1000 : '', bat_dau: x.started_at || '', nop_luc: x.submitted_at || '',
      phut_lam: x.submitted_at ? soPhut_(x.started_at, x.submitted_at) : '', nop_dung_ngay: x.submitted_at ? (dayOf_(x.submitted_at) === ngay ? 'Có' : 'Không') : '',
      phieu_id: b.asg_id || x.phieu_id };
  };
  asg.forEach((a) => { if (!truthy_(a.active) && !pm[a.asg_id]) return; seen[a.asg_id] = 1; out.F_PHIEU.push(dong(a, pm[a.asg_id])); });
  phieu.forEach((p) => { if (!seen[p.phieu_id]) out.F_PHIEU.push(dong(null, p)); });

  // F_HANG_MUC_NGAY: đếm kết quả theo hạng mục / đội / nhánh / ngày
  const g = {};
  kq.forEach((r) => {
    if (r.status !== 'NIL' && r.status !== 'FINDING') return;
    const gid = groupId_(r.item_id), k = [r.shift_date, r.team, r.branch, gid].join('|');
    const o = g[k] || (g[k] = { thang: ym, ngay: String(r.shift_date).slice(0, 10), doi: r.team, nhanh: r.branch, item_id: gid, nhom: r.item_group, so_lan_kiem: 0, nil: 0, finding: 0 });
    o.so_lan_kiem++; if (r.status === 'NIL') o.nil++; else o.finding++;
  });
  Object.keys(g).forEach((k) => { const o = g[k]; o.ty_le_finding = Math.round(o.finding / o.so_lan_kiem * 1000) / 1000; out.F_HANG_MUC_NGAY.push(o); });

  // F_PHAT_HIEN: bỏ finding đã hủy (VOID – người kiểm sửa lại thành NIL)
  fd.forEach((f) => {
    if (f.fix_status === 'VOID') return;
    let fixN = 0; try { fixN = f.fix_photos_json ? JSON.parse(f.fix_photos_json).length : 0; } catch (e) { fixN = 0; }
    const anh = so_(f.photo_count) || ['photo1_id', 'photo2_id'].filter((c) => f[c]).length;
    out.F_PHAT_HIEN.push({ thang: ym, ngay: String(f.shift_date).slice(0, 10), doi: f.team, nhanh: f.branch, to: f.to, zone: f.zone, buoi: f.buoi,
      item_id: groupId_(f.item_id), nhom: f.item_group, nguon: f.source || 'Checklist', trang_thai_kp: f.fix_status === 'CLOSED' ? 'Đã khắc phục' : 'Đang mở',
      bao_luc: f.reported_at, dong_luc: f.closed_at, gio_den_khi_dong: f.fix_status === 'CLOSED' ? soGio_(f.reported_at, f.closed_at) : '',
      nguoi_bao: f.reported_by, ten_nguoi_bao: f.reported_name, so_anh: anh, so_anh_kp: fixN, finding_id: f.finding_id, phieu_id: f.phieu_id });
  });

  // F_CHAM_CONG: NHAN_VIEN dạng cột ngày → mỗi ô có mã thành 1 dòng
  const sh = monthSheet_(ym, 'NHAN_VIEN', false);
  if (sh && sh.getLastRow() > 1) {
    const all = sh.getRange(1, 1, sh.getLastRow(), sh.getLastColumn()).getDisplayValues();
    const H = all[0].map((c) => String(c).trim());
    const cols = [];
    H.forEach((c, i) => { const m = c.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2})$/); if (m) cols.push([i, '20' + m[3] + '-' + m[2].padStart(2, '0') + '-' + m[1].padStart(2, '0')]); }); // Sheets có thể tự đổi 07/12/26 thành 7/12/26
    all.slice(1).forEach((r) => {
      const id = normId_(r[0]);
      if (!id) return;
      cols.forEach(([i, ngay]) => {
        const code = String(r[i] || '').trim();
        if (!code || code === '0') return;
        const gio = shiftRanges_(code).reduce((s, x) => s + ((((x[1] - x[0]) % 1440) + 1440) % 1440 || 1440) / 60, 0);
        out.F_CHAM_CONG.push({ thang: ym, ngay: ngay, vaeco_id: id, ho_ten: r[1], doi: r[2], to: r[3], ma_cong: code, di_lam: isWorking_(code) ? 'Có' : 'Không', gio_ca: gio || '' });
      });
    });
  }
  return out;
}

/** Bảng danh mục (lấy từ sổ hệ thống). */
function dimsPT_(year) {
  const d = { D_NGAY: [], D_DOI: [], D_HANG_MUC: [], D_NHAN_SU: [], D_MA_CONG: [] };
  for (let m = 1; m <= 12; m++) {
    const ym = year + '-' + ('0' + m).slice(-2);
    for (let i = 1; i <= daysIn_(ym); i++) {
      const ngay = ym + '-' + ('0' + i).slice(-2), t = isoDow_(ngay);
      const dt = new Date(ngay + 'T00:00:00Z'); dt.setUTCDate(dt.getUTCDate() + 4 - t); // tuần ISO
      const tuan = Math.ceil(((dt - Date.UTC(dt.getUTCFullYear(), 0, 1)) / 864e5 + 1) / 7);
      d.D_NGAY.push({ ngay: ngay, thang: ym, nam: year, tuan: tuan, thu: t, ten_thu: TEN_THU[t], cuoi_tuan: t >= 6 ? 'Có' : 'Không' });
    }
  }
  cfg_('TEAMS').rows.forEach((t) => d.D_DOI.push({ doi: t.code, ten: t.name, co_sag: truthy_(t.sag) ? 'Có' : 'Không', co_atvsld: truthy_(t.atvsld) ? 'Có' : 'Không', cach_chia_truc: t.to_rule, dang_dung: truthy_(t.active) ? 'Có' : 'Không' }));
  cfg_('HANG_MUC').rows.forEach((h) => d.D_HANG_MUC.push({ item_id: h.item_id, nhanh: h.branch, doi: h.team, stt: h.stt, nhom: h.group, noi_dung: h.content, phan: h.section, buoi: h.sessions, can_anh: truthy_(h.photo_required) ? 'Có' : 'Không', dang_dung: truthy_(h.active) ? 'Có' : 'Không' }));
  cfg_('USERS').rows.forEach((u) => { if (u.vaeco_id) d.D_NHAN_SU.push({ vaeco_id: normId_(u.vaeco_id), ho_ten: u.full_name, doi: u.team, to: u.to, cap: roleOf_(u.role), line: u.line, chuc_vu: u.chuc_vu, nhom_atvsld: atvP3_(u.atv) ? 'Có' : '', dang_dung: truthy_(u.active) ? 'Có' : 'Không' }); });
  Object.keys(SHIFT_CODES).forEach((c) => { const s = SHIFT_CODES[c]; d.D_MA_CONG.push({ ma_cong: c, di_lam: s[0] === 1 ? 'Có' : 'Không', gio: shiftText_(c), mo_ta: s[2] }); });
  return d;
}

/** Dựng các tháng `months` (cùng hoặc khác năm). Trả về số dòng từng bảng. */
function dungPhanTich_(months) {
  const t0 = Date.now();
  const byYear = {};
  months.forEach((ym) => { (byYear[ym.slice(0, 4)] = byYear[ym.slice(0, 4)] || []).push(ym); });
  const kq = {};
  Object.keys(byYear).forEach((y) => {
    const ss = khoPT_(y);
    const f = { F_PHIEU: [], F_HANG_MUC_NGAY: [], F_PHAT_HIEN: [], F_CHAM_CONG: [] };
    byYear[y].forEach((ym) => { const x = factsThang_(ym); PT_FACTS.forEach((n) => { Array.prototype.push.apply(f[n], x[n]); }); });
    PT_FACTS.forEach((n) => { kq[y + ' ' + n] = ghiBang_(ss, n, f[n], byYear[y]); });
    const d = dimsPT_(y);
    Object.keys(d).forEach((n) => { kq[y + ' ' + n] = ghiBang_(ss, n, d[n], null); });
    kq[y + ' url'] = ss.getUrl();
  });
  kq.giay = Math.round((Date.now() - t0) / 1000);
  Logger.log(JSON.stringify(kq));
  return kq;
}
/** Chạy mỗi đêm: tháng này, và cả tháng trước nếu đang ngày 1–3 (dữ liệu cuối tháng có thể còn gửi muộn). */
function xayKhoPhanTich() {
  const today = ymd_(), ym = ymOf_(today);
  const months = Number(today.slice(8, 10)) <= 3 ? [addMonths_(ym, -1), ym] : [ym];
  return dungPhanTich_(months);
}
/** Dựng lại mọi tháng có trong THANG (lần đầu, hoặc khi sửa cấu trúc bảng). */
function xayKhoPhanTichTatCa() {
  // cột month có thể là chữ '2026-12' hoặc ô ngày (Sheets tự đổi) → lấy 7 ký tự đầu
  const months = cfg_('THANG').rows.map((r) => String(r.month || '').replace(/^'/, '').slice(0, 7)).filter((m, i, a) => /^\d{4}-\d{2}$/.test(m) && a.indexOf(m) === i).sort();
  return dungPhanTich_(months.length ? months : [ymOf_(ymd_())]);
}
/** Cài một lần: dựng tất cả + lịch chạy 01:00 mỗi đêm (sau dailyRefresh 23:30). */
function caiKhoPhanTich() {
  ScriptApp.getProjectTriggers().filter((t) => t.getHandlerFunction() === 'xayKhoPhanTich').forEach((t) => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('xayKhoPhanTich').timeBased().everyDays(1).atHour(1).nearMinute(0).inTimezone(TZ).create();
  return xayKhoPhanTichTatCa();
}

/** Phiên bản của file này – lệnh ping liệt kê để biết đã dán đủ, đúng file chưa. Sửa file thì tăng số này. */
function ver_70_phan_tich_() { return '4.11.0'; }
