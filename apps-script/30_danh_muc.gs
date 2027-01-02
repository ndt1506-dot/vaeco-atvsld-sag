/* 30_danh_muc.gs – Danh mục gửi về máy (master_) và màn Thông tin chung (board_). */

/* ============================ DANH MỤC ============================ */

function itemsFor_(me) {
  return cfg_('HANG_MUC').rows.filter((r) => r.item_id && (r.active === '' || truthy_(r.active)))
    .map((r) => ({ item_id: r.item_id, branch: r.branch, team: r.team || '*', stt: Number(r.stt) || 0, group: r.group, content: r.content,
      method: r.method, duration: r.duration, section: r.section || 'daily', sessions: r.sessions || '', photo_required: truthy_(r.photo_required), sort: Number(r.sort) || Number(r.stt) || 0 }))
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
    first_finding_at: p.first_finding_at || '', submitted_at: p.submitted_at || '', started_at: p.started_at || '',
    reopened_at: p.reopened_at || '', reopened_by: p.reopened_by || '', reopen_until: p.reopen_until || '',
    lam_bu_at: p.lam_bu_at || '', lam_bu_by: p.lam_bu_by || '', first_submitted_at: p.first_submitted_at || '', co: co || [] };
}

function master_(b, me) {
  const today = ymd_();
  const users = cfg_('USERS').rows.filter((u) => u.vaeco_id && truthy_(u.active))
    .filter((u) => u.team !== 'BGĐ' && (me.role === 'P1' || myTeams_(me).indexOf(u.team) >= 0 || roleOf_(u.role) === 'P1'))
    .map((u) => ({ vaeco_id: u.vaeco_id, full_name: u.full_name, team: u.team || '', to: u.to || '', role: roleOf_(u.role), line: u.line || '', zone: u.zone || '' }));
  const settings = {};
  cfg_('SETTINGS').rows.forEach((r) => { if (r.key && r.key !== 'linkbcc_id') settings[r.key] = r.value; });
  const from = addDays_(today, -7), to = addDays_(today, 30);
  // v4.20: phiếu cũ hơn 7 ngày trong tháng mà đang được mở lại cũng gửi về máy người được phân công
  const tu = from < today.slice(0, 8) + '01' ? from : today.slice(0, 8) + '01';
  const all = asgBetween_(tu, to, null);
  const ph = phieuMap_(tu, to);
  const mine = all.filter((a) => normId_(a.vaeco_id) === normId_(me.vaeco_id) && (a.shift_date >= from || dangMoLai_(ph[a.asg_id])));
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
  const fins = findingsBetween_(monday, sunday, teams), quick = fins.filter((f) => !f.phieu_id);
  const xong = {}; // v4.15.2: số finding đã khắc phục của từng phiếu (một mục có thể nhiều finding nên không suy được từ cột finding)
  fins.forEach((f) => { if (f.phieu_id && f.fix_status === 'CLOSED') xong[f.phieu_id] = (xong[f.phieu_id] || 0) + 1; });
  const tlist = teamsCfg_().filter((t) => (t.sag || t.atvsld) && inTeams_(teams, t.code));
  const days = [];
  for (let i = 0; i < nDays; i++) {
    const d = addDays_(monday, i);
    days.push({ date: d, dow: isoDow_(d), duty: {} }); // v4: bỏ trực zone theo thứ – ai đi làm cũng phân công được
  }
  const cells = {};
  rows.forEach((a) => { const k = a.team + '|' + a.shift_date; (cells[k] = cells[k] || []).push(Object.assign(asgOut_(a, ph[a.asg_id]), { fixed_findings: xong[a.asg_id] || 0 })); });
  quick.forEach((f) => { const k = f.team + '|' + f.shift_date; (cells[k] = cells[k] || []).push(Object.assign({ quick: true }, f)); });
  Object.keys(cells).forEach((k) => cells[k].sort((x, y) => (x.quick ? 1 : 0) - (y.quick ? 1 : 0) || String(x.branch).localeCompare(String(y.branch)) || String(x.full_name || '').localeCompare(String(y.full_name || ''))));
  return { ok: true, monday: monday, from: monday, to: sunday, range: month ? 'month' : 'week', teams: tlist.map((t) => ({ code: t.code, name: t.name })), days: days, cells: cells,
    na: naBetween_(monday, sunday, teams), tau: tauBetween_(monday, sunday, teams) };
}

/* ======================= KHÔNG ÁP DỤNG (v4.4) =======================
 * Ô trống trên lịch có 2 trường hợp: đội chưa phân công, hoặc đội xác nhận ngày đó "Không áp dụng"
 * (không có tàu bay, đội nghỉ, khác). Lưu ở tab KHONG_AP_DUNG của sổ hệ thống, một dòng/đội/ngày (active = FALSE khi bỏ). */
const NA_REASONS_ = ['Không có tàu bay', 'Đội nghỉ', 'Khác'];
function naBetween_(from, to, teams) {
  const out = {};
  cfg_('KHONG_AP_DUNG').rows.forEach((r) => {
    if (!truthy_(r.active) || r.shift_date < from || r.shift_date > to || !inTeams_(teams, r.team)) return;
    out[r.team + '|' + r.shift_date] = { reason: r.reason, note: r.note, by: r.by, by_name: r.by_name, at: r.at };
  });
  return out;
}
/** {team, dates:[yyyy-MM-dd…] (hoặc date), reason, note, clear} – P1 mọi đội; P2/P3 đội mình quản lý. */
function setNA_(b, me) {
  const team = String(b.team || '');
  assertTeam_(me, team);
  if (!teamsCfg_().some((t) => t.code === team)) throw new Error('Không có đội ' + team);
  const dates = uniqDates_(b.dates || [b.date]);
  if (!dates.length || dates.length > 62) throw new Error('Ngày không hợp lệ');
  const clear = b.clear === true;
  const reason = String(b.reason || '');
  const note = String(b.note || '').trim().slice(0, 200);
  if (!clear) {
    if (NA_REASONS_.indexOf(reason) < 0) throw new Error('Chọn lý do: ' + NA_REASONS_.join(' / '));
    if (reason === 'Khác' && !note) throw new Error('Chọn "Khác" thì ghi rõ lý do');
  }
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const t = cfg_('KHONG_AP_DUNG');
    const at = now_();
    dates.forEach((d) => {
      let r = t.rows.find((x) => x.team === team && x.shift_date === d);
      if (clear) { if (r && truthy_(r.active)) { r.active = false; r.by = me.vaeco_id; r.by_name = me.full_name; r.at = at; r._dirty = true; } return; }
      if (!r) { r = { team: team, shift_date: d }; t.rows.push(r); }
      Object.assign(r, { reason: reason, note: note, active: true, by: me.vaeco_id, by_name: me.full_name, at: at, _dirty: true });
    });
    save_(t);
  } finally { lock.releaseLock(); }
  audit_(me, clear ? 'NA_CLEAR' : 'NA_SET', team, { dates: dates, reason: reason, note: note });
  return { ok: true, team: team, dates: dates, clear: clear, na: naBetween_(dates[0], dates[dates.length - 1], [team]) };
}
function uniqDates_(a) { const o = []; (Array.isArray(a) ? a : []).forEach((d) => { d = String(d || ''); if (isYmd_(d) && o.indexOf(d) < 0) o.push(d); }); return o.sort(); }

/** Phiên bản của file này – lệnh ping liệt kê để biết đã dán đủ, đúng file chưa. Sửa file thì tăng số này. */
function ver_30_danh_muc_() { return '4.22.0'; }
