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
  sh.getRange(1, 1, 1, head.length).setNumberFormat('@').setValues([head]); styleHead_(sh, head.length); // '@': giữ tiêu đề ngày là chữ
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

/** Phiên bản của file này – lệnh ping liệt kê để biết đã dán đủ, đúng file chưa. Sửa file thì tăng số này. */
function ver_21_cham_cong_() { return '4.11.0'; }
