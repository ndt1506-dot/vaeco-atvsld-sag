/* 31_phan_cong.gs – Màn Phân công: lưới người × ngày (grid_), lưu phân công, thay người. */

/* ============================ PHÂN CÔNG (lưới bảng chấm công) ============================ */

/** Lưới phân công cả tháng của 1 đội: người × ngày, mã chấm công, tổ trực, phân công hiện có. */
function grid_(b, me) {
  const team = me.role === 'P1' ? (b.team || me.team) : (b.team && myTeams_(me).indexOf(b.team) >= 0 ? b.team : me.team);
  const t = teamInfo_(team);
  if (!t) throw new Error('Không có đội ' + team);
  const ym = /^\d{4}-\d{2}$/.test(String(b.month || '')) ? b.month : ymOf_(b.date || ymd_());
  // v4.17: chỉ tạo sổ cho tháng này và tháng kế tiếp (v4.19: tháng kế tiếp chỉ từ ngày 28); xem tháng khác thì lưới trống, không tạo gì
  if (!monthBook_(ym, false) && ym >= ymOf_(ymd_()) && ym <= addMonths_(ymOf_(ymd_()), nextOpen_() ? 1 : 0)) { monthBook_(ym, true); try { buildMonth_(ym); } catch (e) { /* chưa có bảng */ } }
  const st = staff_(ym);
  const users = {};
  cfg_('USERS').rows.forEach((u) => { if (u.vaeco_id) users[normId_(u.vaeco_id)] = u; });
  const people = Object.keys(st).map((id) => staffIn_(st, id, team)).filter((p) => p)
    .map((p) => ({ id: p.id, name: p.name, to: p.to, phone: p.phone, total: p.total, lack: p.lack, others: p.others, codes: p.codes.slice(0, daysIn_(ym)),
      temp: p.role === 'Tạm thời', part: p.role === 'Một phần tháng', home: p.home || '', cur: p.cur || '',
      user: !!(users[p.id] && truthy_(users[p.id].active)), role: users[p.id] ? roleOf_(users[p.id].role) : 'P4_SAG',
      line: users[p.id] ? users[p.id].line || '' : '', chuc_vu: users[p.id] ? users[p.id].chuc_vu || '' : '', atv: users[p.id] ? users[p.id].atv || '' : '' }))
    .filter((p) => !(users[p.id] && users[p.id].team === 'BGĐ'));
  // v4.1: hiện lịch làm việc của mọi người thuộc đội (P1, P2, P3, P4_SAG) kể cả khi tên nằm ở bảng chấm công đội khác
  Object.keys(users).forEach((id) => {
    const u = users[id];
    if (!truthy_(u.active) || u.team === 'BGĐ' || (rankOf_(u.role) > 3 && !st[id]) || myTeams_(u).indexOf(team) < 0 || people.some((p) => p.id === id)) return;
    const any = st[id];
    people.push({ id: id, name: u.full_name, to: u.to || (any ? any.to : ''), phone: u.phone || '', total: '', lack: '', others: '', codes: any ? any.codes.slice(0, daysIn_(ym)) : [],
      temp: false, part: false, home: '', cur: any ? any.cur || any.team : '', guest: true, user: true, role: roleOf_(u.role), line: u.line || '', chuc_vu: u.chuc_vu || '', atv: u.atv || '' });
  });
  const n = daysIn_(ym);
  const days = [];
  for (let d = 1; d <= n; d++) {
    const date = ym + '-' + ('0' + d).slice(-2);
    days.push({ date: date, dow: isoDow_(date), duty: '', duty_label: '' }); // bỏ trực theo zone/ngày: cứ đi làm là phân công được
  }
  const ph = phieuMap_(ym + '-01', ym + '-' + n);
  const asg = {};
  mrows_(ym, 'PHAN_CONG').filter((a) => truthy_(a.active) && a.team === team).forEach((a) => {
    asg[a.shift_date + '|' + a.branch + '|' + normId_(a.vaeco_id)] = asgOut_(a, ph[a.asg_id]);
  });
  const need = {};
  needReplace_(ym, team).forEach((x) => { need[x.a.shift_date + '|' + x.a.branch + '|' + normId_(x.a.vaeco_id)] = x.reason; });
  // người đã phân công nhưng không còn trong quân số đội → vẫn hiện một dòng để thấy ô đỏ và thay người
  Object.keys(asg).forEach((k) => {
    const id = k.split('|')[2];
    if (people.some((p) => p.id === id)) return;
    const a = asg[k];
    people.push({ id: id, name: a.full_name || id, to: a.to || '', phone: '', total: '', lack: '', others: '', codes: [], temp: false, part: false, home: '', cur: '',
      gone: true, user: !!(users[id] && truthy_(users[id].active)), role: users[id] ? roleOf_(users[id].role) : 'P4_SAG', line: users[id] ? users[id].line || '' : '' });
  });
  const src = mrows_(ym, 'NGUON').find((s) => s.team === team) || null;
  return { ok: true, team: team, team_info: t, month: ym, days: days, people: people, asg: asg, need: need, source: src ? pub_(src) : null, today: ymd_(),
    lines: team === 'Đội 5' ? ['LUF', 'VNA'] : [] };
}

/** Nhãn tổ/zone của người: 'Zone 128', 'Tổ 2' … */
/* v4.3.0: zone 128/34/567/AVI luôn ghi "Zone …" (kể cả đội chia 2 tổ – trước đây zone 34 bị ghi thành "Tổ 2");
 *  chỉ số tổ 1–7 mới ghi "Tổ …"; chữ khác (FM-PPC …) giữ nguyên. */
function toLabel_(rule, to) {
  const s = toNorm_(to);
  if (['128', '34', '567', 'AVI'].indexOf(s) >= 0) return 'Zone ' + s;
  const k = toKey_(rule, to);
  return k ? 'Tổ ' + k : String(to || '');
}
/** Có giao được nhánh br ngày date cho người id ở đội không? → '' nếu được, ngược lại lý do. */
function canAssign_(t, st, users, team, id, date, br) {
  if (date < ymd_()) return 'ngày đã qua';
  if (br === 'SAG' && !t.sag) return t.name + ' không có nhánh SAG';
  if (br === 'ATVSLD' && !t.atvsld) return t.name + ' không có nhánh ATVSLĐ';
  const p = staffIn_(st, id, team);
  if (!p) return 'không có trong bảng chấm công ' + team;
  const u = users[id];
  if (!u || !truthy_(u.active)) return 'chưa có tài khoản đang dùng';
  if (!canTake_(u.role, br, u.atv)) return roleOf_(u.role) + ' không thuộc nhóm ATVSLĐ – chỉ nhận SAG';
  const code = p.codes[Number(date.slice(8, 10)) - 1] || '';
  if (!isWorking_(code)) return isAwayTC_(code) ? 'đi tăng cường (' + code + ')' : 'không đi làm (' + (code || 'trống') + ')';
  return '';
}
/** Thay người cho một phân công (ô đỏ): {team, date, branch, from, to} – bỏ người cũ, giao người mới trong cùng một lần lưu. */
function replaceAssign_(b, me) {
  const team = me.role === 'P1' ? b.team : me.team;
  assertTeam_(me, team);
  const t = teamInfo_(team);
  if (!t) throw new Error('Không có đội ' + team);
  const date = String(b.date || ''), br = b.branch, from = normId_(b.from), to = normId_(b.to);
  if (!isYmd_(date) || (br !== 'SAG' && br !== 'ATVSLD') || !/^VAE\d+$/.test(to)) throw new Error('Thiếu thông tin thay người');
  if (from === to) throw new Error('Chọn người khác để thay');
  const ym = ymOf_(date);
  const users = {};
  cfg_('USERS').rows.forEach((u) => { if (u.vaeco_id) users[normId_(u.vaeco_id)] = u; });
  const st = staff_(ym);
  const why = canAssign_(t, st, users, team, to, date, br);
  const pto = staffIn_(st, to, team);
  if (why) throw new Error(((pto && pto.name) || to) + ': ' + why);
  const changes = [];
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const tb = mtab_(ym, 'PHAN_CONG', true);
    const ph = {};
    mrows_(ym, 'PHIEU').forEach((r) => { ph[r.phieu_id] = r; });
    const old = from ? tb.rows.find((x) => x.asg_id === asgId_(date, team, br, from) && truthy_(x.active)) : null;
    if (old) {
      const p = ph[old.asg_id];
      if (p && (p.status === 'submitted' || Number(p.done) > 0 || Number(p.finding) > 0)) throw new Error('Người cũ đã bắt đầu chấm – không thay được');
      old.active = false; old.updated_by = me.vaeco_id; old.updated_at = now_(); old._dirty = true;
      changes.push({ a: pub_(old), removed: true });
    }
    const aid = asgId_(date, team, br, to);
    let a = tb.rows.find((x) => x.asg_id === aid);
    if (!a) { a = { asg_id: aid, created_by: me.vaeco_id, created_at: now_() }; tb.rows.push(a); }
    Object.assign(a, { shift_date: date, team: team, branch: br, vaeco_id: to, full_name: pto.name, to: pto.to,
      zone: toLabel_(t.to_rule, pto.to), work_code: pto.codes[Number(date.slice(8, 10)) - 1] || '',
      active: true, updated_by: me.vaeco_id, updated_at: now_(), _dirty: true });
    changes.push({ a: pub_(a), removed: false });
    save_(tb);
    audit_(me, 'replaceAssign', team, date + ':' + br + ':' + (from || '-') + '→' + to);
  } finally { lock.releaseLock(); }
  const push = notifyAssignments_(changes);
  return { ok: true, changed: changes.length, push: push };
}
/** ops: [{date, branch, id, on}] – thêm (on) / bỏ phân công. */
function saveAssign_(b, me) {
  const team = me.role === 'P1' ? b.team : me.team;
  assertTeam_(me, team);
  const t = teamInfo_(team);
  if (!t) throw new Error('Không có đội ' + team);
  const ops = (b.ops || []).filter((o) => isYmd_(o.date) && (o.branch === 'SAG' || o.branch === 'ATVSLD') && /^VAE\d+$/.test(normId_(o.id)));
  if (!ops.length) return { ok: true, changed: 0 };
  const today = ymd_();
  const users = {};
  cfg_('USERS').rows.forEach((u) => { if (u.vaeco_id) users[normId_(u.vaeco_id)] = u; });
  const byMonth = {};
  ops.forEach((o) => { (byMonth[ymOf_(o.date)] = byMonth[ymOf_(o.date)] || []).push(o); });
  const changes = [], errors = [];
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    Object.keys(byMonth).forEach((ym) => {
      const tb = mtab_(ym, 'PHAN_CONG', true);
      const ph = {};
      mrows_(ym, 'PHIEU').forEach((r) => { ph[r.phieu_id] = r; });
      const st = staff_(ym);
      byMonth[ym].forEach((o) => {
        const id = normId_(o.id), br = o.branch, date = o.date;
        const lbl = (st[id] && st[id].name || id) + ' ' + BRANCH_LABEL[br] + ' ' + fmtVn_(date);
        if (date < today) { errors.push(lbl + ': ngày đã qua'); return; }
        const aid = asgId_(date, team, br, id);
        let a = tb.rows.find((x) => x.asg_id === aid);
        if (o.on) {
          if (a && truthy_(a.active)) return;
          const why = canAssign_(t, st, users, team, id, date, br);
          if (why) { errors.push(lbl + ': ' + why); return; }
          const p = staffIn_(st, id, team);
          const code = p.codes[Number(date.slice(8, 10)) - 1] || '';
          if (!a) { a = { asg_id: aid, created_by: me.vaeco_id, created_at: now_() }; tb.rows.push(a); }
          Object.assign(a, { shift_date: date, team: team, branch: br, vaeco_id: id, full_name: p.name, to: p.to,
            zone: toLabel_(t.to_rule, p.to),
            work_code: code, active: true, updated_by: me.vaeco_id, updated_at: now_(), _dirty: true });
          changes.push({ a: pub_(a), removed: false });
        } else {
          if (!a || !truthy_(a.active)) return;
          const p = ph[aid];
          if (p && (p.status === 'submitted' || Number(p.done) > 0 || Number(p.finding) > 0)) { errors.push(lbl + ': đã bắt đầu chấm – không bỏ được'); return; }
          a.active = false; a.updated_by = me.vaeco_id; a.updated_at = now_(); a._dirty = true;
          changes.push({ a: pub_(a), removed: true });
        }
      });
      save_(tb);
    });
    if (changes.length) audit_(me, 'saveAssign', team, changes.map((c) => (c.removed ? '-' : '+') + c.a.shift_date + ':' + c.a.branch + ':' + c.a.vaeco_id).join(' '));
  } finally { lock.releaseLock(); }
  const push = changes.length ? notifyAssignments_(changes) : { sent: 0 };
  return { ok: true, changed: changes.length, errors: errors, push: push };
}
function refreshRoster_(b, me) {
  const ym = /^\d{4}-\d{2}$/.test(String(b.month || '')) ? b.month : ymOf_(ymd_());
  if (props_().getProperty(P + 'CLOSED_' + ym)) throw new Error('Sổ tháng ' + ymLabel_(ym) + ' đã đóng');
  if (ym > addMonths_(ymOf_(ymd_()), 1)) throw new Error('Chỉ đọc được bảng chấm công đến ' + ymLabel_(addMonths_(ymOf_(ymd_()), 1)));
  monthBook_(ym, true);
  let r;
  try { r = buildMonth_(ym); } catch (e) { audit_(me, 'refreshRosterLoi', ym, String(e.message || e).slice(0, 200)); throw e; } // ghi lại để biết vì sao tháng đó trống
  audit_(me, 'refreshRoster', ym, r.people + ' người');
  try { notifyNeedReplace_(); } catch (e) { /* bỏ qua */ }
  return { ok: true, month: ym, people: r.people, sources: r.sources, rule_changes: r.rule_changes || [], p2: r.p2 || null };
}

/** Phiên bản của file này – lệnh ping liệt kê để biết đã dán đủ, đúng file chưa. Sửa file thì tăng số này. */
function ver_31_phan_cong_() { return '4.19.0'; }
