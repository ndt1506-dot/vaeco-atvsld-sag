/* 36_phan_lich.gs – Phân lịch đội hằng tháng (tàu / gói công việc của từng đội theo ngày). Chỉ P0 nạp và xem file (v4.13).
 * Từ v4.15, Thông tin chung hiện đội nào có tàu gì ngày nào (tauBetween_): ai xem được lịch của đội nào thì thấy tàu của đội đó.
 * App đọc file Excel ngay trên máy rồi gửi các dòng lên; ở đây kiểm tra lại và ghi vào sổ hệ thống:
 *   PHAN_LICH      – mỗi dòng một gói công việc của một tháng. days = "01X 02X 10X*": ngày + ký hiệu ghi trong file.
 *   PHAN_LICH_NAP  – mỗi tháng một dòng: nạp file nào, lúc nào.
 * Nạp lại một tháng = thay toàn bộ dòng của tháng đó, tháng khác giữ nguyên. Không đụng lịch đi làm (vẫn lấy ở bảng chấm công). */

function phanLichOut_(r) {
  return { reg: r.reg, wp: r.wp, desc: r.wp_desc, start: r.start_date, end: r.end_date, ca: r.ca, opr: r.opr, squad: r.squad,
    points: r.points === '' ? '' : Number(r.points), days: String(r.days || '').split(' ').filter(String).map((x) => [x.slice(0, 2), x.slice(2)]) };
}
/** {month} → danh sách tháng đã nạp + các dòng của một tháng (mặc định: tháng này, chưa có thì tháng mới nhất). */
function phanLich_(b, me) {
  const naps = cfg_('PHAN_LICH_NAP').rows.map((r) => ({ month: r.month, file_name: r.file_name, title: r.title, note: r.note, count: Number(r.count) || 0, at: r.at }))
    .sort((x, y) => (x.month < y.month ? 1 : -1));
  const has = (m) => naps.some((n) => n.month === m);
  const month = has(b.month) ? b.month : has(ymOf_()) ? ymOf_() : naps.length ? naps[0].month : '';
  return { ok: true, month: month, months: naps, rows: month ? cfg_('PHAN_LICH').rows.filter((r) => r.month === month).map(phanLichOut_) : [] };
}
/** Gói công việc đã phân đội của một tháng, null = tháng chưa nạp. Nhớ tạm 10 phút vì ai mở Thông tin chung cũng cần. */
function plThang_(month) {
  const cache = CacheService.getScriptCache(), key = 'pl1:' + month;
  const hit = cache.get(key);
  if (hit) return JSON.parse(hit).rows;
  const nap = cfg_('PHAN_LICH_NAP').rows.some((r) => r.month === month);
  const rows = !nap ? null : cfg_('PHAN_LICH').rows.filter((r) => r.month === month && r.squad).map((r) => {
    const o = phanLichOut_(r);
    return { team: o.squad, reg: o.reg, wp: o.wp, desc: o.desc, start: o.start, end: o.end, ca: o.ca, opr: o.opr,
      days: o.days.filter((d) => !/^[-–]$/.test(d[1])).map((d) => month + '-' + d[0]) }; // "–" = tạm hoãn, file không tính
  }).filter((o) => o.days.length);
  try { cache.put(key, JSON.stringify({ rows: rows }), 600); } catch (e) { /* tháng quá lớn thì đọc thẳng từ sổ */ }
  return rows;
}
/** SETTINGS `tau_gop`: đội đang tạm gộp, tàu file ghi cho đội trước dấu > thì hiện ở đội sau. Ví dụ "Đội 1>Đội 4"; nhiều cặp cách nhau dấu ;
 *  Có thể thêm ngày bắt đầu, ngày kết thúc: "Đội 1>Đội 4 2026-11-15 2027-01-31". Hết gộp thì ghi ngày kết thúc (lịch cũ giữ nguyên) hoặc xóa trống. */
function tauGop_() {
  return String(setting_('tau_gop') || '').split(';')
    .map((x) => x.trim().match(/^(.+?)\s*>\s*(.+?)(?:\s+(\d{4}-\d{2}-\d{2}))?(?:\s+(\d{4}-\d{2}-\d{2}))?$/)).filter(Boolean)
    .map((m) => ({ from: m[1], to: m[2], start: m[3] || '0000', end: m[4] || '9999' }));
}
/** Lịch tàu cho Thông tin chung: {months: các tháng đã nạp, rows: gói công việc của những đội được xem}. Tháng không có trong months = chưa nạp file, không phải là không có tàu. */
function tauBetween_(from, to, teams) {
  const gop0 = tauGop_(), gop = gop0.filter((g) => g.start <= to && g.end >= from);
  const out = { months: [], rows: [], gop: {} };
  gop.forEach((g) => { out.gop[g.from] = g.to; });
  monthsBetween_(from, to).forEach((m) => {
    const rows = plThang_(m);
    if (!rows) return;
    out.months.push(m);
    rows.forEach((r) => {
      const by = {}; // đội hiện dải → các ngày
      r.days.filter((d) => d >= from && d <= to).forEach((d) => {
        const g = gop.find((x) => x.from === r.team && d >= x.start && d <= x.end), t = g ? g.to : r.team;
        (by[t] = by[t] || []).push(d);
      });
      Object.keys(by).filter((t) => inTeams_(teams, t)).forEach((t) => out.rows.push(Object.assign({}, r, { team: t, days: by[t] }, t === r.team ? {} : { src: r.team })));
    });
  });
  const sd = sanDo_();
  if (sd) { // vt: chỉ những tàu của đội người này được xem
    out.do = { at: sd.at, vt: {}, cho: sd.cho || [], lich: lichCho_(sd.cho || [], gop0) }; // cho, lich: cả sân đỗ, để vẽ sơ đồ (js/views/san_do.js)
    out.rows.forEach((r) => { const k = tauKey_(r.reg); if (sd.vt[k]) out.do.vt[k] = sd.vt[k]; });
  }
  return out;
}

/** Thời gian check và đội của những tàu đang trên sân đỗ, theo phân lịch tháng này và tháng sau: {số tàu: [[đội, bắt đầu, kết thúc]…]}, chỉ đợt chưa xong.
 *  Các gói cùng tàu, cùng đội liền hoặc trùng ngày gộp thành một đợt. Không phụ thuộc khoảng ngày đang xem. */
function lichCho_(cho, gop) {
  const nay = now_().slice(0, 10), co = {}, out = {};
  cho.forEach((c) => String(c[1]).split(/[\s,;\/]+/).map(tauKey_).filter(Boolean).forEach((k) => { co[k] = 1; }));
  const m = nay.slice(0, 7), sau = m.slice(5) === '12' ? (Number(m.slice(0, 4)) + 1) + '-01' : m.slice(0, 5) + String(Number(m.slice(5)) + 1).padStart(2, '0');
  [m, sau].forEach((t) => (plThang_(t) || []).forEach((r) => {
    const k = tauKey_(r.reg), a = r.start || r.days[0], b = r.end || r.days[r.days.length - 1];
    if (!co[k] || b < nay) return;
    const luc = a > nay ? a : nay, g = gop.find((x) => x.from === r.team && luc >= x.start && luc <= x.end);
    (out[k] = out[k] || []).push([g ? g.to : r.team, a, b]);
  }));
  Object.keys(out).forEach((k) => {
    out[k] = out[k].sort((x, y) => (x[0] + x[1] < y[0] + y[1] ? -1 : 1)).reduce((ds, x) => {
      const c = ds[ds.length - 1];
      if (c && c[0] === x[0] && x[1] <= addDays_(c[2], 1)) { if (x[2] > c[2]) c[2] = x[2]; } else ds.push(x.slice());
      return ds;
    }, []).sort((x, y) => (x[1] < y[1] ? -1 : 1));
  });
  return out;
}

/* ======================= VỊ TRÍ ĐỖ HIỆN TẠI (v4.17.1) =======================
 * Đọc tab "PSM - Details" của bảng SÂN ĐỖ (SETTINGS `san_do_id`, để trống = tắt), mỗi giờ một lần trong khung `san_do_gio` (trống = 5-24: từ lượt 5 giờ sáng đến lượt 0 giờ đêm; 24 = 0 giờ).
 * Chỉ giữ lần đọc gần nhất, ở Script Properties V3_SAN_DO = {at, vt: {số tàu: vị trí}, cho: [[vị trí, số tàu, đơn vị quản lý, giờ đến, ghi chú]…]}. Đọc lỗi thì giữ bản cũ; quá 24 giờ không đọc được thì app thôi hiện. */
/** Số tàu để so hai file: bỏ dấu cách, gạch nối, tiền tố VN- (VN-A662 = A662). Phải khớp tauKey trong js/views/info.js. */
function tauKey_(v) { return String(v || '').toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/^VN(?=A\d)/, ''); }
function sanDo_() {
  let o = null;
  try { o = JSON.parse(props_().getProperty(P + 'SAN_DO') || 'null'); } catch (e) { return null; }
  return o && o.vt && Date.now() - new Date(o.at).getTime() < 24 * 3600000 ? o : null;
}
/** Các dòng của tab → {vt, cho}. Chỉ lấy dòng có STT: phần dưới cùng là tàu đã kéo ra khai thác. */
function sanDoFrom_(vals) {
  const s = (v) => String(v === null || v === undefined ? '' : v).replace(/\s+/g, ' ').trim();
  const h = vals.findIndex((r) => r.some((c) => /Parking Position/i.test(s(c))) && r.some((c) => /Aircraft Reg/i.test(s(c))));
  if (h < 0) throw new Error('Không thấy cột Parking Position / Aircraft Reg');
  const cot = (re) => vals[h].findIndex((c) => re.test(s(c)));
  const cv = cot(/Parking Position/i), cr = cot(/Aircraft Reg/i), cq = cot(/Control Center/i), cd = cot(/Est\. Arrival/i), cg = cot(/Remark/i), out = {}, cho = [];
  vals.slice(h + 1).forEach((r) => {
    if (!/^\d+$/.test(s(r[0]))) return;
    // cột vị trí gồm khu (Hangar 2, ghi một lần cho cả khu) và chỗ đỗ; không có chỗ đỗ thì lấy khu
    const vt = (r.slice(cv + 1, cr).map(s).filter(String).pop() || s(r[cv])).replace(/ ?\/ ?/g, '/');
    if (!vt) return;
    const o = (c, n) => (c < 0 ? '' : s(r[c]).slice(0, n));
    if (s(r[cr])) cho.push([vt, o(cr, 30), o(cq, 12), o(cd, 20), o(cg, 60)]);
    s(r[cr]).split(/[\s,;\/]+/).map(tauKey_).filter((k) => /\d/.test(k) || /^D[A-Z]{4}$/.test(k)).forEach((k) => { // bỏ "INOP" và chữ khác
      out[k] = out[k] && out[k] !== vt ? out[k] + ', ' + vt : vt;
    });
  });
  if (!Object.keys(out).length) throw new Error('Không đọc được tàu nào');
  return { vt: out, cho: cho };
}
function docSanDo_() {
  const id = String(setting_('san_do_id') || '').trim();
  if (!id) return { skipped: 'Chưa có SETTINGS san_do_id' };
  try {
    const sh = SpreadsheetApp.openById(id).getSheetByName('PSM - Details');
    if (!sh) throw new Error('Không có tab PSM - Details');
    const doc = sanDoFrom_(sh.getRange(1, 1, Math.min(sh.getLastRow(), 200), 9).getDisplayValues());
    props_().setProperty(P + 'SAN_DO', JSON.stringify({ at: now_(), vt: doc.vt, cho: doc.cho }));
    return { ok: true, tau: Object.keys(doc.vt).length };
  } catch (e) {
    audit_(null, 'docSanDoLoi', '', String(e && e.message || e));
    return { error: String(e && e.message || e) };
  }
}
/** Lịch chạy mỗi giờ; ngoài khung giờ thì bỏ qua. */
function quetSanDo() {
  const g = String(setting_('san_do_gio') || '').match(/^\s*(\d{1,2})\s*-\s*(\d{1,2})\s*$/) || [0, 5, 24];
  let h = Number(now_().slice(11, 13));
  if (h < Number(g[1])) h += 24; // 0 giờ đêm là giờ 24 của ngày trước
  if (h > Number(g[2])) return { skipped: 'Ngoài giờ' };
  return docSanDo_();
}
/** Chạy tay một lần khi cài: đọc ngay rồi đặt lịch mỗi giờ. */
function datLichSanDo() {
  ScriptApp.getProjectTriggers().filter((t) => t.getHandlerFunction() === 'quetSanDo').forEach((t) => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('quetSanDo').timeBased().everyHours(1).create();
  Logger.log(JSON.stringify(docSanDo_()));
}
/** {month, file_name, title, note, rows:[{reg, wp, desc, start, end, ca, opr, squad, points, days:[[dd, ký hiệu]…]}…]} */
function savePhanLich_(b, me) {
  const month = String(b.month || '');
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) throw new Error('Tháng không hợp lệ');
  const src = Array.isArray(b.rows) ? b.rows : [];
  if (!src.length || src.length > 1000) throw new Error('File không có dòng nào hoặc quá 1000 dòng');
  const str = (v, n) => String(v === undefined || v === null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, n);
  const nDays = daysIn_(month);
  const fresh = src.map((r, i) => {
    r = r || {};
    const days = (Array.isArray(r.days) ? r.days : []).map((d) => {
      const dd = String(d && d[0]), mark = str(d && d[1], 4).replace(/ /g, '');
      if (!/^\d{2}$/.test(dd) || Number(dd) < 1 || Number(dd) > nDays || !mark) throw new Error('Dòng ' + (i + 1) + ': ngày không hợp lệ');
      return dd + mark;
    });
    const o = { month: month, stt: i + 1, reg: str(r.reg, 40), wp: str(r.wp, 120), wp_desc: str(r.desc, 500), start_date: isYmd_(r.start) ? r.start : '', end_date: isYmd_(r.end) ? r.end : '',
      ca: str(r.ca, 20), opr: str(r.opr, 40), squad: str(r.squad, 40), points: typeof r.points === 'number' && isFinite(r.points) ? r.points : '', days: days.join(' ') };
    if (!o.reg && !o.wp) throw new Error('Dòng ' + (i + 1) + ': thiếu số tàu và số WP');
    return o;
  });
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const t = cfg_('PHAN_LICH');
    const old = t.rows.filter((r) => r.month === month).length;
    const all = t.rows.filter((r) => r.month !== month).concat(fresh);
    const last = t.sh.getLastRow();
    // ghi một lần đè từ dòng 2 rồi mới xóa phần thừa ở cuối: lỗi giữa chừng không làm mất dữ liệu tháng khác
    t.sh.getRange(2, 1, all.length, t.head.length).setValues(all.map((o) => t.head.map((h) => (h && o[h] !== undefined ? sanitize_(o[h]) : ''))));
    if (last > all.length + 1) t.sh.getRange(all.length + 2, 1, last - all.length - 1, t.head.length).clearContent();
    const n = cfg_('PHAN_LICH_NAP');
    let r = n.rows.find((x) => x.month === month);
    if (!r) { r = { month: month }; n.rows.push(r); }
    Object.assign(r, { file_name: str(b.file_name, 200), title: str(b.title, 200), note: str(b.note, 500), count: fresh.length, by: me.vaeco_id, at: now_(), _dirty: true });
    save_(n);
    CacheService.getScriptCache().remove('pl1:' + month);
    audit_(me, 'savePhanLich', month, { file: r.file_name, rows: fresh.length, replaced: old });
  } finally { lock.releaseLock(); }
  return phanLich_({ month: month }, me);
}

/** Phiên bản của file này – lệnh ping liệt kê để biết đã dán đủ, đúng file chưa. Sửa file thì tăng số này. */
function ver_36_phan_lich_() { return '4.17.1'; }
