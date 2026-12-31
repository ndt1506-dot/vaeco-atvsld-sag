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
  const gop = tauGop_().filter((g) => g.start <= to && g.end >= from);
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
    out.do = { at: sd.at, vt: {}, cho: sd.cho || [], lich: sd.lich || [], doc: sd.doc || null }; // cho, lich, doc: cả sân đỗ, để vẽ sơ đồ (js/views/san_do.js)
    out.rows.forEach((r) => { const k = tauKey_(r.reg); if (sd.vt[k]) out.do.vt[k] = sd.vt[k]; });
  }
  return out;
}

/* ======================= VỊ TRÍ ĐỖ HIỆN TẠI (v4.17.1) =======================
 * Đọc tab "PSM - Details" của bảng SÂN ĐỖ (SETTINGS `san_do_id`, để trống = tắt), mỗi giờ một lần trong khung `san_do_gio` (trống = 5-24: từ lượt 5 giờ sáng đến lượt 0 giờ đêm; 24 = 0 giờ).
 * Chỉ giữ lần đọc gần nhất, ở Script Properties V3_SAN_DO = {at, vt: {số tàu: vị trí}, cho: [[vị trí, số tàu, đơn vị quản lý, giờ đến, ghi chú]…],
 * lich: [[số tàu, đội, ngày bắt đầu, ngày kết thúc, loại check, giờ bắt đầu, giờ kết thúc]…], doc: {trai, phai, duoi: đội có phòng DOC ở cạnh đó của Hangar 2}} (lich, doc ở tab "PSM - Drawing"). Đọc lỗi thì giữ bản cũ; quá 24 giờ không đọc được thì app thôi hiện. */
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
/** Bảng "List of A/C HAN Base Maintenance Check" bên phải tab PSM - Drawing và chỗ đặt nhãn "Squad n" quanh Hangar 2 → {lich, doc}.
 *  Một ô có thể ghi hai đợt, mỗi đợt một dòng (loại check dòng 1 đi với ngày thứ nhất…). BQDB (bảo quản) thường không có ngày kết thúc. */
function sanDoCheck_(vals) {
  const s = (v) => String(v === null || v === undefined ? '' : v).trim(), cot = (r, re) => r.findIndex((c) => re.test(s(c)));
  const h = vals.findIndex((r) => cot(r, /^CHECK DURATION$/i) >= 0 && cot(r, /^SQUAD$/i) >= 0);
  if (h < 0) throw new Error('Không thấy bảng CHECK DURATION / SQUAD ở tab PSM - Drawing');
  const cr = cot(vals[h], /^A\/C REG/i), ct = cot(vals[h], /^CHECK TYPE/i), ca = cot(vals[h], /^CHECK DURATION$/i), cs = cot(vals[h], /^SQUAD$/i);
  if (cr < 0) throw new Error('Không thấy cột A/C REG. ở tab PSM - Drawing');
  const ngay = (v) => (s(v).match(/\d{1,2}\/\d{1,2}\/\d{2,4}/g) || []).map((x) => { const p = x.split('/'); return (p[2].length === 2 ? '20' + p[2] : p[2]) + '-' + p[1].padStart(2, '0') + '-' + p[0].padStart(2, '0'); });
  const gio = (v) => (s(v).match(/\d{1,2}:\d{2}/) || [''])[0], lich = [];
  vals.slice(h + 1).forEach((r) => {
    const reg = s(r[cr]), doi = s(r[cs]).replace(/^Squad\s*/i, 'Đội ');
    if (!/\d|^D-/.test(reg) || !doi) return;
    const a = ngay(r[ca]), b = ngay(r[ca + 1]), loai = ct < 0 ? [] : s(r[ct]).split(/\n/).map(s).filter(String);
    for (let k = 0; k < Math.max(a.length, b.length, 1); k++) lich.push([reg.slice(0, 12), doi.slice(0, 20), a[k] || '', b[k] || '', (loai[k] || '').slice(0, 40), a[k] ? gio(r[ca]) : '', b[k] ? gio(r[ca + 1]) : '']);
  });
  const doc = { trai: [], phai: [], duoi: [] };
  const hr = vals.findIndex((r) => cot(r, /^HANGAR 2$/i) >= 0);
  if (hr >= 0) {
    const hc = cot(vals[hr], /^HANGAR 2$/i);
    for (let r = Math.max(0, hr - 12); r < vals.length; r++) for (let c = 0; c < ca - 5; c++) {
      const m = s(vals[r][c]).match(/^Squad\s*(\d+)$/i);
      if (!m || c < hc - 20) continue; // xa bên trái là DOC của Hangar 1
      doc[r > hr ? 'duoi' : c < hc ? 'trai' : 'phai'].push([r > hr ? c : r, 'Đội ' + m[1]]);
    }
  }
  Object.keys(doc).forEach((k) => { doc[k] = doc[k].sort((x, y) => x[0] - y[0]).map((x) => x[1]); });
  return { lich: lich, doc: doc };
}
function docSanDo_() {
  const id = String(setting_('san_do_id') || '').trim();
  if (!id) return { skipped: 'Chưa có SETTINGS san_do_id' };
  try {
    const ss = SpreadsheetApp.openById(id), sh = ss.getSheetByName('PSM - Details');
    if (!sh) throw new Error('Không có tab PSM - Details');
    const doc = sanDoFrom_(sh.getRange(1, 1, Math.min(sh.getLastRow(), 200), 9).getDisplayValues());
    let ck = sanDo_() || {}; // tab PSM - Drawing lỗi thì vẫn cập nhật vị trí, thời gian check và DOC giữ bản cũ
    try {
      const ve = ss.getSheetByName('PSM - Drawing');
      if (!ve) throw new Error('Không có tab PSM - Drawing');
      ck = sanDoCheck_(ve.getRange(1, 1, Math.min(ve.getLastRow(), 80), ve.getLastColumn()).getDisplayValues());
    } catch (e) { audit_(null, 'docSanDoLoi', '', String(e && e.message || e)); }
    props_().setProperty(P + 'SAN_DO', JSON.stringify({ at: now_(), vt: doc.vt, cho: doc.cho, lich: ck.lich || [], doc: ck.doc || null }));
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
