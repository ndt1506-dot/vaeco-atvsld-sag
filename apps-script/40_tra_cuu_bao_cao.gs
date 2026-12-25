/* 40_tra_cuu_bao_cao.gs – Tra cứu, Thống kê, xuất CSV, báo cáo tháng (tab BAO_CAO). */

/* ============================ TRA CỨU · THỐNG KÊ ============================ */

function phieuRows_(b, me) {
  const from = isYmd_(b.date_from) ? b.date_from : addDays_(ymd_(), -6);
  const to = isYmd_(b.date_to) ? b.date_to : ymd_();
  const teams = viewTeams_(me, b.team);
  const asg = asgBetween_(from, to, teams);
  const ph = phieuMap_(from, to);
  let rows = asg.map((a) => asgOut_(a, ph[a.asg_id]));
  if (b.to) rows = rows.filter((r) => r.to === b.to || r.zone === b.to || r.zone === 'Tổ ' + b.to || r.zone === 'Zone ' + b.to);
  if (b.branch) rows = rows.filter((r) => r.branch === b.branch);
  if (b.vaeco_id) { const q = normId_(b.vaeco_id); rows = rows.filter((r) => normId_(r.vaeco_id).indexOf(q) >= 0 || String(r.full_name).toUpperCase().indexOf(String(b.vaeco_id).toUpperCase()) >= 0); }
  if (b.state) rows = rows.filter((r) => (b.state === 'submitted' ? r.status === 'submitted' : b.state === 'open' ? r.status !== 'submitted' : b.state === 'finding' ? r.finding > 0 : true));
  rows.sort((x, y) => (x.shift_date < y.shift_date ? 1 : x.shift_date > y.shift_date ? -1 : x.team.localeCompare(y.team) || x.branch.localeCompare(y.branch) || x.full_name.localeCompare(y.full_name)));
  return { from: from, to: to, teams: teams, rows: rows };
}
function lookup_(b, me) { const r = phieuRows_(b, me); return { ok: true, from: r.from, to: r.to, total: r.rows.length, rows: r.rows.slice(0, 800) }; }
function findingsBetween_(from, to, teams) {
  let out = [];
  monthsBetween_(from, to).forEach((ym) => {
    out = out.concat(mrows_(ym, 'PHAT_HIEN').filter((f) => f.shift_date >= from && f.shift_date <= to && f.fix_status !== 'VOID' && inTeams_(teams, f.team)).map(pub_));
  });
  return out;
}
function stats_(b, me) {
  const r = phieuRows_(b, me);
  const P2 = r.rows;
  let F = findingsBetween_(r.from, r.to, r.teams);
  if (b.to) F = F.filter((f) => f.to === b.to || f.zone === b.to || f.zone === 'Tổ ' + b.to || f.zone === 'Zone ' + b.to);
  if (b.branch) F = F.filter((f) => f.branch === b.branch);
  const sum = (a, k) => a.reduce((s, x) => s + (Number(x[k]) || 0), 0);
  const nil = sum(P2, 'nil'), fin = sum(P2, 'finding');
  const closed = F.filter((f) => f.fix_status === 'CLOSED').length;
  const kpi = { phieu: P2.length, submitted: P2.filter((p) => p.status === 'submitted').length, todo: P2.filter((p) => p.state === 'todo').length,
    nil: nil, finding: fin, compliance: nil + fin ? nil / (nil + fin) : null, findings: F.length, open: F.length - closed, closed: closed, closure: F.length ? closed / F.length : null };
  const group = (arr, keyFn) => { const m = {}; arr.forEach((x) => { const k = keyFn(x); (m[k] = m[k] || []).push(x); }); return m; };
  const byTo = group(P2, (p) => (p.team || '') + '|' + (p.to || '—'));
  const tos = Object.keys(byTo).map((k) => { const a = byTo[k]; const s = k.split('|');
    return { team: s[0], to: s[1], phieu: a.length, submitted: a.filter((p) => p.status === 'submitted').length, nil: sum(a, 'nil'), finding: sum(a, 'finding') }; })
    .sort((a, c) => a.team.localeCompare(c.team) || a.to.localeCompare(c.to));
  const byItem = group(F, (f) => f.branch + '|' + groupId_(f.item_id) + '|' + (f.item_group || ''));
  const items = Object.keys(byItem).map((k) => { const s = k.split('|'); const a = byItem[k];
    return { branch: s[0], item_id: s[1], group: s[2], findings: a.length, open: a.filter((f) => f.fix_status !== 'CLOSED').length }; })
    .sort((a, c) => c.findings - a.findings);
  const byDay = group(P2, (p) => p.shift_date);
  const days = Object.keys(byDay).sort().map((d) => { const a = byDay[d]; return { date: d, phieu: a.length, submitted: a.filter((p) => p.status === 'submitted').length, finding: sum(a, 'finding') }; });
  const byPerson = group(P2, (p) => p.vaeco_id);
  const people = Object.keys(byPerson).map((id) => { const a = byPerson[id];
    return { vaeco_id: id, full_name: a[0].full_name, team: a[0].team, to: a[0].to, phieu: a.length, submitted: a.filter((p) => p.status === 'submitted').length, finding: sum(a, 'finding') }; })
    .sort((a, c) => c.phieu - a.phieu || a.full_name.localeCompare(c.full_name));
  const open = F.filter((f) => f.fix_status !== 'CLOSED').sort((a, c) => String(c.reported_at).localeCompare(String(a.reported_at))).slice(0, 50);
  return { ok: true, from: r.from, to: r.to, kpi: kpi, tos: tos, items: items, days: days, people: people, open: open };
}
function exportData_(b, me) {
  const r = phieuRows_(b, me);
  const out = { ok: true, from: r.from, to: r.to };
  if (b.kind === 'phieu') out.rows = r.rows;
  else if (b.kind === 'findings') out.rows = findingsBetween_(r.from, r.to, r.teams);
  else {
    const want = {};
    r.rows.forEach((p) => { want[p.asg_id] = p; });
    let rows = [];
    monthsBetween_(r.from, r.to).forEach((ym) => { rows = rows.concat(mrows_(ym, 'KET_QUA').filter((x) => want[x.phieu_id]).map(pub_)); });
    out.rows = rows;
  }
  return out;
}

/* ============================ BÁO CÁO THÁNG (tab BAO_CAO trong sổ tháng) ============================ */

function monthlyReport_(ym) {
  const ss = monthBook_(ym, false);
  if (!ss) return;
  const ph = mrows_(ym, 'PHIEU'), asg = mrows_(ym, 'PHAN_CONG').filter((a) => truthy_(a.active));
  const fins = mrows_(ym, 'PHAT_HIEN').filter((f) => f.fix_status !== 'VOID');
  const pm = {}; ph.forEach((p) => { pm[p.phieu_id] = p; });
  const key = {};
  asg.forEach((a) => {
    const k = a.team + '|' + a.branch;
    const o = key[k] = key[k] || { team: a.team, branch: a.branch, asg: 0, sub: 0, nil: 0, fin: 0 };
    const p = pm[a.asg_id] || {};
    o.asg++; if (p.status === 'submitted') o.sub++; o.nil += Number(p.nil) || 0; o.fin += Number(p.finding) || 0;
  });
  const fk = {};
  fins.forEach((f) => { const k = f.team + '|' + f.branch; const o = fk[k] = fk[k] || { all: 0, closed: 0, quick: 0 }; o.all++; if (f.fix_status === 'CLOSED') o.closed++; if (!f.phieu_id) o.quick++; });
  const order = {}; teamsCfg_().forEach((t, i) => { order[t.code] = i; });
  const keys = Object.keys(Object.assign({}, key, fk)).sort((a, b) => (order[a.split('|')[0]] || 0) - (order[b.split('|')[0]] || 0) || a.localeCompare(b));
  const head = ['Đội', 'Nhánh', 'Lượt phân công', 'Phiếu đã nộp', 'Tỷ lệ nộp', 'Mục đạt (NIL)', 'Mục có finding', 'Tổng finding', 'Báo nhanh', 'Đã khắc phục', 'Còn mở'];
  const rows = keys.map((k) => {
    const o = key[k] || { team: k.split('|')[0], branch: k.split('|')[1], asg: 0, sub: 0, nil: 0, fin: 0 };
    const f = fk[k] || { all: 0, closed: 0, quick: 0 };
    return [o.team, BRANCH_LABEL[o.branch] || o.branch, o.asg, o.sub, o.asg ? o.sub / o.asg : '', o.nil, o.fin, f.all, f.quick, f.closed, f.all - f.closed];
  });
  const sh = ss.getSheetByName('BAO_CAO') || ss.insertSheet('BAO_CAO');
  sh.clear();
  sh.getRange(1, 1).setValue('Báo cáo tháng ' + ymLabel_(ym) + ' · lập lúc ' + now_()).setFontWeight('bold');
  sh.getRange(3, 1, 1, head.length).setValues([head]);
  sh.getRange(3, 1, 1, head.length).setFontWeight('bold').setBackground('#1B6A87').setFontColor('#ffffff');
  if (rows.length) { sh.getRange(4, 1, rows.length, head.length).setValues(rows); sh.getRange(4, 5, rows.length, 1).setNumberFormat('0%'); }
  return rows.length;
}
function runMonthlyReportNow() { return monthlyReport_(ymOf_(ymd_())); }

/** Phiên bản của file này – lệnh ping liệt kê để biết đã dán đủ, đúng file chưa. Sửa file thì tăng số này. */
function ver_40_tra_cuu_bao_cao_() { return '4.7.0'; }
