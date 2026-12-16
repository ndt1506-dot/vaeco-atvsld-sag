/* 30_danh_muc.gs – Danh mục gửi về máy (master_) và màn Thông tin chung (board_). */

/* ============================ DANH MỤC ============================ */

function itemsFor_(me) {
  return cfg_('HANG_MUC').rows.filter((r) => r.item_id && (r.active === '' || truthy_(r.active)))
    .map((r) => ({ item_id: r.item_id, branch: r.branch, team: r.team || '*', stt: Number(r.stt) || 0, group: r.group, content: r.content,
      method: r.method, duration: r.duration, section: r.section || 'daily', photo_required: truthy_(r.photo_required), sort: Number(r.sort) || Number(r.stt) || 0 }))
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
    first_finding_at: p.first_finding_at || '', submitted_at: p.submitted_at || '', started_at: p.started_at || '', co: co || [] };
}

function master_(b, me) {
  const today = ymd_();
  const users = cfg_('USERS').rows.filter((u) => u.vaeco_id && truthy_(u.active))
    .filter((u) => u.team !== 'BGĐ' && (me.role === 'P1' || myTeams_(me).indexOf(u.team) >= 0 || roleOf_(u.role) === 'P1'))
    .map((u) => ({ vaeco_id: u.vaeco_id, full_name: u.full_name, team: u.team || '', to: u.to || '', role: roleOf_(u.role), line: u.line || '' }));
  const settings = {};
  cfg_('SETTINGS').rows.forEach((r) => { if (r.key && r.key !== 'linkbcc_id') settings[r.key] = r.value; });
  const from = addDays_(today, -7), to = addDays_(today, 30);
  const all = asgBetween_(from, to, null);
  const mine = all.filter((a) => normId_(a.vaeco_id) === normId_(me.vaeco_id));
  const ph = phieuMap_(from, to);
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
  const quick = findingsBetween_(monday, sunday, teams).filter((f) => !f.phieu_id);
  const tlist = teamsCfg_().filter((t) => (t.sag || t.atvsld) && inTeams_(teams, t.code));
  const days = [];
  for (let i = 0; i < nDays; i++) {
    const d = addDays_(monday, i);
    days.push({ date: d, dow: isoDow_(d), duty: {} }); // v4: bỏ trực zone theo thứ – ai đi làm cũng phân công được
  }
  const cells = {};
  rows.forEach((a) => { const k = a.team + '|' + a.shift_date; (cells[k] = cells[k] || []).push(asgOut_(a, ph[a.asg_id])); });
  quick.forEach((f) => { const k = f.team + '|' + f.shift_date; (cells[k] = cells[k] || []).push(Object.assign({ quick: true }, f)); });
  Object.keys(cells).forEach((k) => cells[k].sort((x, y) => (x.quick ? 1 : 0) - (y.quick ? 1 : 0) || String(x.branch).localeCompare(String(y.branch)) || String(x.full_name || '').localeCompare(String(y.full_name || ''))));
  return { ok: true, monday: monday, from: monday, to: sunday, range: month ? 'month' : 'week', teams: tlist.map((t) => ({ code: t.code, name: t.name })), days: days, cells: cells };
}

/** Phiên bản của file này – lệnh ping liệt kê để biết đã dán đủ, đúng file chưa. Sửa file thì tăng số này. */
function ver_30_danh_muc_() { return '4.2.0'; }
