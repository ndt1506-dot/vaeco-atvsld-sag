/* 21_cham_cong.gs – Đọc bảng chấm công các đội → NHAN_VIEN của sổ tháng; dailyRefresh, monthClose, ô cần người thay. */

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

/* ---------- AI THUỘC ĐỘI NÀO (v4.12) ----------
 *  Đội của mỗi người lấy ở file danh sách lao động (SETTINGS nhan_su_id), KHÔNG suy từ bảng chấm công nữa: người đã chuyển đội
 *  vẫn còn tên và mã đi làm ở bảng của đội cũ. Bảng chấm công (LINKBCC) chỉ cho lịch đi làm.
 *    - tab "DS HAN Base (Current)": Mã VAECO, Đơn vị gốc; From, To, Đơn vị hiện tại chỉ dùng cho người không có ở tab kia;
 *    - tab "Luân chuyển nội bộ": Mã NV, From, To, Đơn vị đến (To trống = chuyển hẳn).
 *  Không khai báo nhan_su_id → suy từ bảng chấm công như trước. */
const NHAN_SU_TAB = 'DS HAN Base (Current)', LUAN_CHUYEN_TAB = 'Luân chuyển nội bộ';
/** dd/mm/yyyy → yyyy-mm-dd; trống hoặc TBD → ''; không đọc được → null. */
function dmy_(s) {
  const v = String(s || '').trim();
  if (!v || /^TBD$/i.test(v)) return '';
  const m = v.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})$/);
  return m && Number(m[2]) <= 12 && Number(m[1]) <= 31 ? m[3] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[1]).slice(-2) : null;
}
/** Hai tab của file → {VAE…: {team, base, temp, unit}} tại ngày date. team = '' khi đang ở đơn vị ngoài trung tâm.
 *  Dòng luân chuyển đã bắt đầu, nằm dưới cùng, là dòng có hiệu lực (như công thức cột "Đơn vị hiện tại" của file).
 *  Dòng đó hết hạn → về lần chuyển hẳn (To trống) gần nhất trước đó, không có thì về đơn vị gốc. */
function rosterFrom_(ds, rot, date) {
  const hr = ds.findIndex((r) => r.some((c) => /^M[ãa] VAECO$/i.test(String(c).trim())));
  if (hr < 0) throw new Error('Tab ' + NHAN_SU_TAB + ' không có cột Mã VAECO');
  const col = (h, re) => h.findIndex((c) => re.test(String(c).replace(/\s+/g, ' ').trim()));
  const cId = col(ds[hr], /^M[ãa] VAECO$/i), cBase = col(ds[hr], /^Đơn vị gốc$/i), cNow = col(ds[hr], /^Đơn vị hiện tại$/i),
    cFrom = col(ds[hr], /^From$/i), cTo = col(ds[hr], /^To$/i);
  const h = rot[0] || [];
  const rId = col(h, /^M[ãa] NV$/i), rFrom = col(h, /^From$/i), rTo = col(h, /^To$/i), rUnit = col(h, /Đơn vị đến/i);
  if ([cBase, cNow, cFrom, cTo].some((c) => c < 0) || [rId, rFrom, rTo, rUnit].some((c) => c < 0)) throw new Error('File danh sách lao động đổi tên cột');
  const cfg = teamsCfg_();
  const code = (u) => { const k = teamKey_(u); const t = k && cfg.find((c) => teamKey_(c.code) === k || teamKey_(c.name) === k); return t ? t.code : ''; };
  const moves = {};
  rot.slice(1).forEach((r) => {
    const id = normId_(r[rId]), from = dmy_(r[rFrom]), to = dmy_(r[rTo]), unit = String(r[rUnit] || '').trim();
    if (!/^VAE\d+$/.test(id) || !unit || !from || to === null || from > date) return;
    (moves[id] = moves[id] || []).push({ to: to, unit: unit });
  });
  const out = {};
  ds.slice(hr + 1).forEach((r) => {
    const id = normId_(r[cId]), base = String(r[cBase] || '').trim();
    if (!/^VAE\d+$/.test(id) || !base) return;
    const mv = moves[id] || [];
    if (!mv.length) { // không có ở tab luân chuyển: đơn vị và thời hạn gõ thẳng ở tab danh sách (người của MCC, QA, Hanline sang học tập)
      const from = dmy_(r[cFrom]), to = dmy_(r[cTo]), unit = String(r[cNow] || '').trim();
      if (from && from <= date && to !== null && unit && unit.charAt(0) !== '#') mv.push({ to: to, unit: unit });
    }
    const last = mv[mv.length - 1];
    const on = last && (!last.to || last.to >= date) ? last : mv.filter((m) => !m.to).pop();
    const unit = on ? on.unit : base;
    out[id] = { team: code(unit), base: code(base), temp: !!(on && on.to), unit: unit };
  });
  return out;
}
/** Chỉ giữ các cột cần dùng của hai tab, để cất lại dùng cả tuần (không cất tên, số điện thoại). */
function rosterTrim_(ds, rot) {
  const pick = (rows, res) => {
    const idx = res.map((re) => (rows[0] || []).findIndex((c) => re.test(String(c).replace(/\s+/g, ' ').trim())));
    if (idx.some((i) => i < 0)) throw new Error('File danh sách lao động đổi tên cột');
    return rows.filter((r, i) => !i || /^VAE\d+$/.test(normId_(r[idx[0]]))).map((r) => idx.map((i) => String(r[i] == null ? '' : r[i]).replace(/\s+/g, ' ').trim()));
  };
  const hr = ds.findIndex((r) => r.some((c) => /^M[ãa] VAECO$/i.test(String(c).trim())));
  if (hr < 0) throw new Error('Tab ' + NHAN_SU_TAB + ' không có cột Mã VAECO');
  return { ds: pick(ds.slice(hr), [/^M[ãa] VAECO$/i, /^Đơn vị gốc$/i, /^Đơn vị hiện tại$/i, /^From$/i, /^To$/i]),
    rot: pick(rot, [/^M[ãa] NV$/i, /^From$/i, /^To$/i, /Đơn vị đến/i]) };
}
/** Bản đọc gần nhất, cất ở Script Properties (mỗi ô tối đa 9 KB nên chia khúc). {id, day, ds, rot} hoặc null. */
function rosterSaved_() {
  const pr = props_(), n = Number(pr.getProperty(P + 'NHAN_SU_N') || 0);
  if (!n) return null;
  let s = '';
  for (let i = 0; i < n; i++) s += pr.getProperty(P + 'NHAN_SU_' + i) || '';
  try { return JSON.parse(s); } catch (e) { return null; }
}
function rosterSave_(o) {
  const pr = props_(), s = JSON.stringify(o), SZ = 2800, n = Math.ceil(s.length / SZ), cu = Number(pr.getProperty(P + 'NHAN_SU_N') || 0);
  pr.deleteProperty(P + 'NHAN_SU_N'); // đang ghi dở mà bị ngắt thì coi như chưa có, lần sau đọc lại file
  for (let i = 0; i < n; i++) pr.setProperty(P + 'NHAN_SU_' + i, s.slice(i * SZ, (i + 1) * SZ));
  for (let i = n; i < cu; i++) pr.deleteProperty(P + 'NHAN_SU_' + i);
  pr.setProperty(P + 'NHAN_SU_N', String(n));
}
/** Thứ Hai của tuần chứa ngày d (yyyy-mm-dd). */
function monday_(d) {
  const t = new Date(d + 'T12:00:00+07:00');
  return ymd_(new Date(t.getTime() - ((t.getUTCDay() + 6) % 7) * 864e5));
}
/** Danh sách đội tại ngày date; null = chưa khai báo file.
 *  File đọc mỗi tuần một lần (lượt quét 0h thứ Hai; lỗi thì đêm sau đọc lại), các ngày khác dùng bản đã cất: ngày From / To trong đó vẫn có hiệu lực đúng ngày.
 *  Đọc lỗi → dùng bản tuần trước; chưa có bản nào → giữ nguyên đội đang ghi trong app, không xếp lại theo bảng chấm công. */
function roster_(date) {
  const id = String(setting_('nhan_su_id') || '').trim();
  if (!id) return null;
  let old = rosterSaved_();
  if (old && old.id !== id) old = null;
  if (old && monday_(old.day) === monday_(ymd_())) return rosterFrom_(old.ds, old.rot, date);
  try {
    const ss = SpreadsheetApp.openById(id);
    const v = (name) => { const sh = ss.getSheetByName(name); if (!sh) throw new Error('Không có tab ' + name); return sh.getDataRange().getDisplayValues(); };
    const t = rosterTrim_(v(NHAN_SU_TAB), v(LUAN_CHUYEN_TAB));
    const out = rosterFrom_(t.ds, t.rot, date);
    const n = Object.keys(out).filter((x) => out[x].team).length;
    if (n < 100) throw new Error('chỉ đọc được ' + n + ' người');
    rosterSave_({ id: id, day: ymd_(), ds: t.ds, rot: t.rot });
    audit_(SYS, 'docNhanSu', ymd_(), n + ' người');
    return out;
  } catch (e) {
    audit_(SYS, 'docNhanSuLoi', date, (old ? 'Dùng bản đọc ngày ' + old.day + '. ' : 'Giữ đội đang ghi trong app. ') + String(e.message || e).slice(0, 200));
    if (old) return rosterFrom_(old.ds, old.rot, date);
    const out = {};
    cfg_('USERS').rows.forEach((u) => {
      const uid = normId_(u.vaeco_id);
      if (uid && truthy_(u.active) && teamInfo_(u.team)) out[uid] = { team: u.team, base: u.home_team || u.team, temp: !!u.home_team, unit: u.team };
    });
    return out;
  }
}
/** Chạy tay khi vừa sửa file danh sách lao động và không muốn chờ đến thứ Hai: đọc lại file và xếp đội ngay. */
function docLaiNhanSu() {
  props_().deleteProperty(P + 'NHAN_SU_N');
  return refreshMonth_('docLaiNhanSu');
}
/* ---------- AI ĐƯỢC LÀM ATVSLĐ (v4.14) ----------
 *  File "NHÂN LỰC SAG và ATVSLĐ" của trung tâm (SETTINGS nhan_luc_id), đọc mỗi tuần một lần ở lượt quét 0h thứ Hai (lỗi thì đêm sau đọc lại).
 *  Đúng hẳn theo file: có dấu x ở cột ATVSLĐ → P4 thành P3, P1/P2 được thêm atv; không có → P3 về P4_SAG, P1/P2 bỏ atv.
 *  Không đổi cấp P1/P2, không đổi đội (đội theo file danh sách lao động). Để trống nhan_luc_id → không đụng gì. */
const NHAN_LUC_TAB = 'Tổng hợp';
/** Khóa so tên: bỏ hoa thường, khoảng trắng thừa, chỗ đặt dấu ("Thuỳ" = "Thùy"), nhưng khác dấu là khác tên. */
function tenKey_(s) {
  return String(s || '').normalize('NFD').toLowerCase().trim().split(/\s+/).map((w) => w.replace(/[\u0300-\u036f]/g, '') + (w.match(/[\u0300-\u036f]/g) || []).sort().join('')).join(' ');
}
/** Bảng của file + tài khoản → {ids: [VAE…], la: [dòng không biết là ai]}.
 *  Mã và tên lệch nhau: nếu đúng một người cùng đội có tên đó thì lấy người đó (file từng ghi nhầm mã của người cũ), không thì tin mã.
 *  Không có mã: tìm theo tên trong đội hoặc đội gốc. */
function nhanLucFrom_(v, users) {
  const cot = (r, re) => r.findIndex((c) => re.test(String(c).replace(/\s+/g, ' ').trim()));
  const hr = v.findIndex((r) => cot(r, /^M[ãa] NV$/i) >= 0);
  if (hr < 0) throw new Error('File nhân lực không có cột MÃ NV');
  const cId = cot(v[hr], /^M[ãa] NV$/i), cTen = cot(v[hr], /^H[ọo] t[êe]n$/i), cDoi = cot(v[hr], /^Đơn vị$/i), cAt = cot(v[hr], /^ATVSL[DĐ]/i);
  if (cTen < 0 || cDoi < 0 || cAt < 0) throw new Error('File nhân lực đổi tên cột');
  const cfg = teamsCfg_();
  const doi = (u) => { let k = teamKey_(u); if (k === 'STR') k = 'SCCT'; const t = k && cfg.find((c) => teamKey_(c.code) === k || teamKey_(c.name) === k); return t ? t.code : ''; };
  const by = {}, ten = {};
  users.forEach((u) => { const id = normId_(u.vaeco_id); if (!id || !truthy_(u.active)) return; by[id] = u; const k = tenKey_(u.full_name); (ten[k] = ten[k] || []).push(id); });
  const ids = [], la = [];
  v.slice(hr + 1).forEach((r) => {
    const name = String(r[cTen] || '').trim(), id = vaeId_(r[cId]), d = doi(r[cDoi]);
    if ((!name && !id) || String(r[cAt] || '').trim().toLowerCase() !== 'x') return;
    const k = tenKey_(name);
    let ra = by[id] ? id : '';
    if (!ra || (k && tenKey_(by[ra].full_name) !== k)) {
      const cung = (ten[k] || []).filter((x) => d && (by[x].team === d || by[x].home_team === d));
      if (cung.length === 1) ra = cung[0];
    }
    if (!ra) la.push(name + (id ? ' (' + id + ')' : ''));
    else if (ids.indexOf(ra) < 0) ids.push(ra);
  });
  return { ids: ids, la: la };
}
/** Đưa danh sách vào tài khoản. Ai đổi quyền thì phải đăng nhập lại. */
function nhanLucApply_(ids) {
  const t = cfg_('USERS'), len = [], xuong = [];
  t.rows.forEach((u) => {
    const id = normId_(u.vaeco_id);
    if (!id || !truthy_(u.active)) return;
    const co = ids.indexOf(id) >= 0, role = roleOf_(u.role), ql = rankOf_(role) <= 2;
    if (co === (ql ? atvP3_(u.atv) : role === 'P3')) return;
    if (ql) u.atv = co ? 'P3' : '';
    else { u.role = co ? 'P3' : 'P4_SAG'; u.home_role = ''; }
    u.token_ver = (Number(u.token_ver) || 0) + 1;
    u.updated_by = 'NHAN_LUC'; u.updated_at = now_(); u._dirty = true;
    (co ? len : xuong).push(id);
  });
  if (len.length || xuong.length) { save_(t); len.concat(xuong).forEach(dropUserCache_); }
  return { len: len, xuong: xuong };
}
/** Đọc file và áp dụng nếu tuần này chưa làm (ep = true: làm ngay). Đọc lỗi hoặc danh sách ngắn bất thường → không đổi quyền ai, đêm sau đọc lại. */
function nhanLuc_(ep) {
  const id = String(setting_('nhan_luc_id') || '').trim(), pr = props_();
  if (!id) return null;
  const ngay = pr.getProperty(P + 'NHAN_LUC_DAY');
  if (!ep && ngay && monday_(ngay) === monday_(ymd_())) return 'Tuần này đã đọc';
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const sh = SpreadsheetApp.openById(id).getSheetByName(NHAN_LUC_TAB);
    if (!sh) throw new Error('Không có tab ' + NHAN_LUC_TAB);
    const r = nhanLucFrom_(sh.getDataRange().getDisplayValues(), cfg_('USERS').rows);
    const cu = String(pr.getProperty(P + 'NHAN_LUC_IDS') || '').split(' ').filter((x) => x).length;
    if (r.ids.length < Math.max(20, cu * 0.6)) throw new Error('chỉ đọc được ' + r.ids.length + ' người (lần trước ' + cu + ')');
    const k = nhanLucApply_(r.ids);
    pr.setProperty(P + 'NHAN_LUC_IDS', r.ids.join(' '));
    pr.setProperty(P + 'NHAN_LUC_DAY', ymd_());
    audit_(SYS, 'docNhanLuc', ymd_(), r.ids.length + ' người làm ATVSLĐ · thêm: ' + (k.len.join(' ') || '0') + ' · bỏ: ' + (k.xuong.join(' ') || '0') + (r.la.length ? ' · không rõ là ai: ' + r.la.join(', ') : ''));
    return { nguoi: r.ids.length, them: k.len, bo: k.xuong, khong_ro: r.la };
  } catch (e) {
    audit_(SYS, 'docNhanLucLoi', ymd_(), 'Giữ quyền đang có. ' + String(e.message || e).slice(0, 200));
    return { loi: String(e.message || e) };
  } finally { lock.releaseLock(); }
}
/** Chạy tay khi vừa sửa file nhân lực và không muốn chờ đến thứ Hai. */
function docLaiNhanLuc() { const r = nhanLuc_(true); Logger.log(JSON.stringify(r)); return r; }

/** Lịch đi làm của một người khi đội đã biết: lấy bảng của đội đó; ngày để trống mới lấy ở bảng khác (bảng đội gốc xét sau cùng). */
function mergeCodes_(own, others) {
  const list = (own ? [own] : []).concat(others);
  const n = list.reduce((m, p) => Math.max(m, p.codes.length), 0);
  const has = (c) => c && c !== '0';
  return Array.from({ length: n }, (_, d) => { const p = list.find((x) => has(x.codes[d])); return p ? p.codes[d] : (own && own.codes[d]) || ''; });
}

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
    const has = prev && Object.keys(prev).some((id) => prev[id].teams && prev[id].teams[s.team] && marks_(prev[id].teams[s.team])); // ô '0' là ô trống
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
  const ruleChanges = ym > ymOf_(ymd_()) ? [] : autoToRules_(byTeam); // tháng sau chưa tới: chưa đổi cách chia tổ / zone đang dùng
  const order = {};
  teamsCfg_().forEach((t, i) => { order[t.code] = i; });
  const ord = (t) => (order[t] === undefined ? 99 : order[t]);
  const today = ymd_(), tym = ymOf_(today);
  const lastDay = ym === tym ? Number(today.slice(8, 10)) : ym < tym ? 31 : 0;
  const rows = [], homes = [], away = [];
  const ros = roster_(ym === tym ? today : ym < tym ? ym + '-' + ('0' + daysIn_(ym)).slice(-2) : ym + '-01');
  Object.keys(all).forEach((id) => {
    const c = all[id];
    const f = ros && ros[id];
    if (f && !f.team) { away.push(id + ' ' + f.unit); return; } // đang ở đơn vị ngoài trung tâm → không vào danh sách phân công
    if (f) { // v4.12: đội theo file danh sách lao động, mỗi người đúng một đội
      const own = c.find((p) => p.team === f.team);
      const rest = c.filter((p) => p !== own).sort((a, b) => (a.team === f.base ? 1 : 0) - (b.team === f.base ? 1 : 0) || marks_(b) - marks_(a) || ord(a.team) - ord(b.team));
      const m = own || rest[0], base = f.temp && f.base ? f.base : f.team;
      const name = m.name || (c.find((x) => x.name) || {}).name || '', phone = m.phone || (c.find((x) => x.phone) || {}).phone || '';
      rows.push({ id: id, name: name, team: f.team, to: own ? own.to : '', phone: phone, total: m.total, lack: m.lack, others: rest.map((p) => p.team).join(', '),
        role: base === f.team ? 'Chính' : 'Tạm thời', home: base, cur: f.team, codes: mergeCodes_(own, rest) });
      homes.push({ id: id, name: name, team: f.team, to: own ? own.to : '', phone: phone, base: base, file: true });
      return;
    }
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
  // có trong file nhưng không có tên ở bảng chấm công nào: chỉ sửa đội của tài khoản đã có
  if (ros) Object.keys(ros).forEach((id) => { if (!all[id] && ros[id].team) homes.push({ id: id, team: ros[id].team, base: ros[id].team, file: true, only: true }); });
  rows.sort((a, b) => ord(a.team) - ord(b.team) || String(a.to).localeCompare(String(b.to), 'vi', { numeric: true }) || a.name.localeCompare(b.name, 'vi'));
  writeNhanVien_(ym, rows);
  const nt = mtab_(ym, 'NGUON', true);
  nt.sh.getRange(2, 1, Math.max(nt.sh.getLastRow(), 2), nt.head.length).clearContent();
  nt.rows = src.map((s) => Object.assign({ _dirty: true }, s));
  save_(nt);
  const sync = syncUsers_(ym, homes); // tài khoản theo đội hiện tại, nhớ đội gốc
  if (sync.list.length) audit_(SYS, 'chuyenDoi', ym, sync.list.join('; '));
  const p2 = null;
  const t = cfg_('THANG');
  const r = t.rows.find((x) => x.month === ym);
  const people = homes.filter((p) => !p.only).length;
  if (r) { r.people = people; r.built_at = now_(); r._dirty = true; save_(t); }
  CacheService.getScriptCache().remove('nv5:' + ym);
  return { month: ym, people: people, moved: sync.list, away: away, temporary: rows.filter((x) => x.role === 'Tạm thời').length, sources: src, rule_changes: ruleChanges, p2: p2 };
}
function writeNhanVien_(ym, rows) {
  const sh = monthSheet_(ym, 'NHAN_VIEN', true);
  const n = daysIn_(ym);
  const head = NV_FIXED.concat(Array.from({ length: n }, (_, i) => ('0' + (i + 1)).slice(-2) + '/' + ym.slice(5, 7) + '/' + ym.slice(2, 4)));
  // v4.17.1: người lấy từ danh sách tháng trước (đội chưa chuyển bảng) chưa có mã công, vẫn phải đủ n ô ngày: thiếu cột là Google báo lỗi.
  // Dựng xong mới xóa bảng cũ, để lỗi giữa chừng không làm mất danh sách.
  const data = rows.map((p) => [p.id, p.name, p.team, p.to, p.phone,
    p.total === '' ? '' : String(p.total).replace('.', ','), p.lack === '' ? '' : String(p.lack).replace('.', ','), p.others, p.role || 'Chính', p.home || p.team, p.cur || p.team]
    .concat(Array.from({ length: n }, (_, i) => p.codes[i] || '')));
  sh.clearContents();
  sh.getRange(1, 1, 1, head.length).setValues([head]); styleHead_(sh, head.length);
  sh.setFrozenColumns(3);
  if (data.length) sh.getRange(2, 1, data.length, head.length).setNumberFormat('@').setValues(data);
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

/** Người có trong sổ tháng → tài khoản (thêm mới P3 mật khẩu mặc định; cập nhật tên/đội/tổ; giữ quyền và mật khẩu). */
function syncUsers_(ym, rows) {
  const t = cfg_('USERS');
  const map = {};
  t.rows.forEach((u) => { if (u.vaeco_id) map[normId_(u.vaeco_id)] = u; });
  let added = 0, moved = 0;
  const list = [];
  const cur = ym >= ymOf_(ymd_()), later = ym > ymOf_(ymd_());
  const dm = mgrPinMap_(); // P1/P2/P3 theo bảng PHAN_CAP – giữ đội ghi trong bảng, không kéo theo bảng chấm công
  rows.forEach((p) => {
    let u = map[p.id];
    if (p.only && (!u || truthy_(u.manual) || u.team === p.team)) return;
    if (!u) {
      u = { vaeco_id: p.id, full_name: p.name, team: p.team, to: p.to, phone: p.phone, role: 'P4_SAG', active: true, manual: false, month_seen: ym, updated_by: 'HE_THONG', updated_at: now_(), _dirty: true };
      t.rows.push(u); map[p.id] = u; added++; return;
    }
    if (later) return; // v4.17: đọc trước tháng sau chỉ ghi sổ tháng đó, tài khoản đang dùng giữ nguyên đội cho đến khi sang tháng
    if (!cur && String(u.month_seen || '') > ym) return; // không ghi đè bằng tháng cũ
    const temp = p.base && p.base !== p.team; // đang là quân số tạm thời ở đội khác
    // v4.1: P1/P2/P3 không bị bảng chấm công kéo đi đội khác. v4.12: đội lấy từ file danh sách lao động (p.file) thì mọi cấp đều theo file, giữ nguyên cấp.
    const changedTeam = u.team !== p.team && !truthy_(u.manual) && (p.file || (!dm[p.id] && rankOf_(u.role) > 3));
    if (changedTeam) {
      moved++;
      list.push(p.id + ' ' + u.team + ' → ' + p.team);
      const back = u.home_team && p.team === u.home_team; // về lại đội gốc
      if (back) {
        if ((u.home_role === 'P2' || u.home_role === 'P3') && rankOf_(u.role) > rankOf_(u.home_role)) { u.role = u.home_role; u.token_ver = (Number(u.token_ver) || 0) + 1; }
        u.note = ('Về lại ' + p.team + ' ' + ymLabel_(ym) + '. ' + (u.note || '')).slice(0, 300);
      }
      u.team = p.team;
      if (u.mgr_teams) u.mgr_teams = String(u.mgr_teams).split(/[,;]/).map((x) => x.trim()).filter((x) => x && x !== p.team).join(', ');
    }
    if (p.only) { u.updated_at = now_(); u._dirty = true; return; }
    if (!truthy_(u.manual) && (p.file || rankOf_(u.role) > 3)) {
      if (temp) u.home_team = p.base;
      else if (u.home_team && (p.file || p.team === u.home_team || !changedTeam)) { u.home_team = ''; u.home_role = ''; }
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
  return { added: added, moved: moved, list: list };
}

/* ---------- Hẹn giờ tự động ----------
 *  0:15 ngày 1 hằng tháng  monthClose  : đóng sổ tháng cũ (lưu trữ), TẠO SỔ THÁNG MỚI trong thư mục Drive mới của tháng.
 *                                        Đội nào bảng chưa sang tháng → tạm lấy danh sách người + tổ tháng trước; cấp (P1/P2/P3) giữ từ tháng trước.
 *  0h hằng ngày (0:00–0:30)  dailyRefresh: đọc file danh sách lao động + bảng chấm công các đội, MỘT lần mỗi ngày → cập nhật sổ tháng app đang dùng, rồi đọc trước tháng kế tiếp;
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
/** v4.17: đọc trước tháng kế tiếp mỗi đêm, để đội vừa chuyển bảng sang tháng mới là hôm sau phân công được. Không đụng tài khoản (syncUsers_). */
function refreshNext_() {
  const ym = addMonths_(ymOf_(ymd_()), 1);
  try {
    monthBook_(ym, true);
    const r = buildMonth_(ym);
    audit_(SYS, 'docThangSau', ym, r.people + ' người · ' + r.sources.filter((x) => x.status !== 'OK').map((x) => x.team + ': ' + x.status).join('; '));
    return r;
  } catch (e) { audit_(SYS, 'docThangSauLoi', ym, String(e.message || e).slice(0, 200)); return null; }
}
function dailyRefresh() {
  // v4.12: một ngày quét một lần. Lượt chạy thêm trong ngày (lịch cũ 12:00, 23:30 của tài khoản khác) chỉ quét khi lượt 0h bị lỗi.
  const today = ymd_();
  if (props_().getProperty(P + 'SCAN_DAY') === today) return 'Hôm nay đã quét';
  if (today.slice(8, 10) === '01' && Date.now() < dayStart_(today) + 36e5) return 'Ngày 1: monthClose (0:15) quét';
  const r = refreshMonth_('dailyRefresh');
  if (r) props_().setProperty(P + 'SCAN_DAY', today);
  try { nhanLuc_(); } catch (e) { Logger.log('Đọc file nhân lực lỗi: ' + e); }
  refreshNext_();
  try { notifyNeedReplace_(); } catch (e) { Logger.log('Báo cần người thay lỗi: ' + e); }
  return r;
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
    try { buildMonth_(ymOf_(today)); props_().setProperty(P + 'SCAN_DAY', today); audit_(SYS, 'newMonth', ymOf_(today), 'Tạo sổ tháng mới'); } catch (e) { Logger.log('Tháng mới chưa đọc được: ' + e); }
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

/** Phiên bản của file này – lệnh ping liệt kê để biết đã dán đủ, đúng file chưa. Sửa file thì tăng số này. */
function ver_21_cham_cong_() { return '4.17.1'; }
