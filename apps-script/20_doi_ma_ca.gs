/* 20_doi_ma_ca.gs – Đội, tổ/zone và mã chấm công: ai đi làm (isWorking_), giờ ca (shiftText_). */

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
/** v4.7 – giờ ca tính bằng phút từ 0:00 ngày làm: [vào ca, hết ca] (qua nửa đêm thì > 1440); mã không có giờ → null.
 *  Ca nối liền nhau (HC + ca 2) tính là một; cách nhau trên 60 phút (HC + ca 3) lấy ca đầu. Giống shiftSpan ở js/core/hang_muc.js. */
function shiftSpan_(code) {
  const rr = shiftRanges_(code);
  if (!rr.length) return null;
  const st = Number(rr[0][0]);
  let en = Number(rr[0][1]);
  if (en <= st) en += 1440;
  for (let k = 1; k < rr.length; k++) {
    let a = Number(rr[k][0]), z = Number(rr[k][1]);
    if (a < st) { a += 1440; z += 1440; }
    if (z <= a) z += 1440;
    if (a > en + 60) break;
    en = Math.max(en, z);
  }
  return [st, en];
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

/** Phiên bản của file này – lệnh ping liệt kê để biết đã dán đủ, đúng file chưa. Sửa file thì tăng số này. */
function ver_20_doi_ma_ca_() { return '4.7.0'; }
