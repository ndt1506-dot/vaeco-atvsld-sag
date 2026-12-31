/* 50_tai_khoan.gs – Quản trị tài khoản: danh sách, sửa người dùng, đổi cấp, thêm người, đặt lại mật khẩu. */

/* ============================ TÀI KHOẢN ============================ */

function userPub_(u) {
  return { vaeco_id: u.vaeco_id, full_name: u.full_name, team: u.team || '', to: u.to || '', role: roleOf_(u.role), active: truthy_(u.active),
    phone: u.phone || '', note: u.note || '', manual: truthy_(u.manual), last_login: u.last_login || '',
    home_team: u.home_team || '', home_role: u.home_role || '', line: u.line || '', chuc_vu: u.chuc_vu || '', mgr_teams: u.mgr_teams || '', atv: u.atv || '', zone: u.zone || '',
    locked: !!(u.locked_until && new Date(u.locked_until).getTime() > Date.now()), updated_at: u.updated_at || '' };
}
function listUsers_(b, me) {
  const ym = ymOf_(ymd_());
  let st = null;
  try { if (monthBook_(ym, false)) st = staff_(ym); } catch (e) { st = null; }
  const has = st && Object.keys(st).length > 0;
  const okTeams = {}; // chỉ đánh dấu với đội có bảng chấm công đọc được tháng này (Ban Giám đốc, phòng ban… không có bảng thì bỏ qua)
  if (has) { try { mrows_(ym, 'NGUON').forEach((x) => { if (x.status === 'OK') okTeams[x.team] = 1; }); } catch (e) { /* bỏ qua */ } }
  // P2/P3 thấy người của đội mình + người đội mình đang làm tạm thời ở đội khác (chỉ xem)
  const mt = myTeams_(me);
  const rows = cfg_('USERS').rows.filter((u) => u.vaeco_id && u.team !== 'BGĐ' && (me.role === 'P1' || mt.indexOf(u.team) >= 0 || mt.indexOf(u.home_team) >= 0)).map((u) => {
    const o = userPub_(u);
    if (has && (okTeams[u.team] || st[normId_(u.vaeco_id)])) {
      const p = st[normId_(u.vaeco_id)];
      o.roster = !p ? 'none' : p.teams && p.teams[u.team] ? 'home' : 'other';  // none = không có trong bảng chấm công tháng này
      o.roster_team = p ? p.cur || p.team : '';
      o.part_in = p && p.teams ? Object.keys(p.teams).filter((t) => t !== (p.cur || p.team)) : [];
    }
    return o;
  });
  return { ok: true, users: rows, month: ym, roster_known: !!has, default_password: DEFAULT_PASSWORD };
}
/** Cấp quản trị (v4.1): P1 chỉnh P1, P2, P3, P4 toàn trung tâm · P2 chỉnh P2, P3, P4 trong đội mình · P3, P4 không chỉnh được gì. Không tự đổi quyền mình. */
function canSetRole_(me, role) { const m = roleOf_(me.role); return m === 'P1' || (m === 'P2' && rankOf_(role) >= 2); }
function assignableRoles_(me) { return ROLES.filter((r) => canSetRole_(me, r)); }
function checkRoleChange_(me, u, newRole) {
  const cur = roleOf_(u.role);
  if (newRole === cur) return;
  if (normId_(u.vaeco_id) === normId_(me.vaeco_id)) throw new Error('Không tự thay đổi quyền của chính mình');
  if (!canSetRole_(me, cur) || !canSetRole_(me, newRole)) throw new Error('FORBIDDEN: ' + me.role + ' chỉ đổi được giữa các cấp ' + assignableRoles_(me).join(', '));
}
function canEditUser_(me, u) {
  if (u.team === 'BGĐ') return false;
  if (!canSetRole_(me, u.role)) return false;
  return me.role === 'P1' || (me.role === 'P2' && (myTeams_(me).indexOf(u.team) >= 0 || (u.home_team && myTeams_(me).indexOf(u.home_team) >= 0)));
}
function saveUser_(b, me) {
  const x = b.user || {};
  const id = normId_(x.vaeco_id);
  if (!/^VAE\d{3,}$/.test(id)) throw new Error('Mã VAECO dạng VAE + số, ví dụ VAE01234');
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const t = cfg_('USERS');
    let u = t.rows.find((r) => normId_(r.vaeco_id) === id);
    const isNew = !u;
    if (b.mode === 'add' && u) throw new Error(id + ' đã có tài khoản (' + u.full_name + ' · ' + (u.team || '') + ')');
    if (!isNew && !canEditUser_(me, u)) throw new Error('FORBIDDEN: Không có quyền sửa tài khoản này');
    const team = me.role === 'P1' ? (x.team || (u && u.team) || '') : (x.team && myTeams_(me).indexOf(x.team) >= 0 ? x.team : (u && myTeams_(me).indexOf(u.team) >= 0 ? u.team : me.team));
    if (!team || !teamInfo_(team) || team === 'BGĐ') throw new Error('Chọn đội / phòng');
    const newRole = roleOf_(x.role || (u && u.role) || 'P4_SAG');
    if (isNew) {
      if (!canSetRole_(me, newRole)) throw new Error('FORBIDDEN: ' + me.role + ' chỉ tạo được tài khoản ' + assignableRoles_(me).join(', '));
      if (!x.full_name) throw new Error('Nhập họ tên');
      u = { vaeco_id: id, role: newRole, active: true, manual: true }; t.rows.push(u);
    } else checkRoleChange_(me, u, newRole);
    const roleChanged = !isNew && roleOf_(u.role) !== newRole;
    const wasActive = truthy_(u.active);
    ['full_name', 'to', 'phone', 'note', 'chuc_vu'].forEach((k) => { if (x[k] !== undefined) u[k] = String(x[k] || '').trim(); });
    if (x.line !== undefined) u.line = /^(LUF|VNA)$/.test(String(x.line)) ? String(x.line) : '';
    if (ZONE_KHONG_.indexOf(team) >= 0) u.zone = ''; else if (x.zone !== undefined) u.zone = zoneVal_(team, x.zone);
    if (!isNew && team !== u.team) u.manual = true; // đổi đội bằng tay → không bị bảng chấm công ghi đè
    if (x.manual !== undefined && me.role === 'P1') u.manual = truthy_(x.manual);
    u.team = team;
    u.role = newRole;
    if (x.active !== undefined) {
      if (!truthy_(x.active) && id === normId_(me.vaeco_id)) throw new Error('Không tự ngưng tài khoản của mình');
      u.active = truthy_(x.active);
    }
    let temp = '';
    if (isNew || !u.pw_hash) { temp = DEFAULT_PASSWORD; setPassword_(u, temp); }
    if (roleChanged || (wasActive && !truthy_(u.active))) u.token_ver = (Number(u.token_ver) || 0) + 1;
    u.updated_by = me.vaeco_id; u.updated_at = now_(); u._dirty = true;
    save_(t);
    dropUserCache_(id);
    audit_(me, isNew ? 'addUser' : 'editUser', id, { team: u.team, role: u.role, active: u.active });
    return { ok: true, user: userPub_(u), temp_password: temp };
  } finally { lock.releaseLock(); }
}
/** Đổi quyền nhiều người một lần. b.ids = [mã VAECO], b.role = P1|P2|P3. Người nào không được đổi thì báo lý do, người khác vẫn đổi. */
function setRoles_(b, me) {
  const role = roleOf_(b.role);
  if (ROLES.indexOf(String(b.role)) < 0) throw new Error('Chọn quyền ' + ROLES.join(', '));
  if (!canSetRole_(me, role)) throw new Error('FORBIDDEN: ' + me.role + ' chỉ đổi được thành ' + assignableRoles_(me).join(', '));
  const ids = uniqIds_(b.ids || []);
  if (!ids.length) throw new Error('Chưa chọn ai');
  if (ids.length > 500) throw new Error('Tối đa 500 người mỗi lần');
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const t = cfg_('USERS');
    const map = {};
    t.rows.forEach((u) => { if (u.vaeco_id) map[normId_(u.vaeco_id)] = u; });
    const changed = [], skipped = [];
    ids.forEach((id) => {
      const u = map[id];
      if (!u) { skipped.push({ id: id, error: 'Không có tài khoản' }); return; }
      if (roleOf_(u.role) === role) { skipped.push({ id: id, error: 'Đã là ' + role }); return; }
      try {
        if (!canEditUser_(me, u)) throw new Error('Không có quyền với tài khoản này');
        checkRoleChange_(me, u, role);
      } catch (e) { skipped.push({ id: id, error: String(e.message || e).replace(/^FORBIDDEN:\s*/, '') }); return; }
      u.role = role;
      u.token_ver = (Number(u.token_ver) || 0) + 1;   // đăng nhập lại để nhận quyền mới
      u.updated_by = me.vaeco_id; u.updated_at = now_(); u._dirty = true;
      changed.push(id);
    });
    if (changed.length) {
      save_(t);
      changed.forEach(dropUserCache_);
      audit_(me, 'setRoles', role, changed.join(' '));
    }
    return { ok: true, role: role, changed: changed, skipped: skipped };
  } finally { lock.releaseLock(); }
}
/** Người trong bảng chấm công tháng chưa có tài khoản, hoặc tài khoản đang Ngưng – để tick thêm nhiều người một lần. */
function userCandidates_(b, me) {
  const ym = /^\d{4}-\d{2}$/.test(String(b.month || '')) ? b.month : ymOf_(ymd_());
  const map = {};
  cfg_('USERS').rows.forEach((u) => { if (u.vaeco_id) map[normId_(u.vaeco_id)] = u; });
  const st = staff_(ym);
  const people = Object.keys(st).map((id) => st[id])
    .filter((p) => me.role === 'P1' || myTeams_(me).indexOf(p.cur || p.team) >= 0)
    .map((p) => { const u = map[p.id]; return { id: p.id, name: p.name, team: p.cur || p.team, to: p.to, phone: p.phone, status: !u ? 'new' : truthy_(u.active) ? 'has' : 'off' }; })
    .filter((p) => p.status !== 'has');
  return { ok: true, month: ym, people: people };
}
/** Thêm nhiều người một lần. Mới → tạo tài khoản (mật khẩu 123456 đặt khi đăng nhập lần đầu); đang Ngưng → dùng lại.
 *  P1 chọn đội và quyền tùy ý; P2 chỉ thêm P3 vào đội mình. */
function addUsers_(b, me) {
  const role = roleOf_(b.role || 'P4_SAG');
  if (!canSetRole_(me, role)) throw new Error('FORBIDDEN: ' + me.role + ' chỉ thêm được tài khoản ' + assignableRoles_(me).join(', '));
  const list = (b.users || []).slice(0, 500);
  if (!list.length) throw new Error('Chưa chọn ai');
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const t = cfg_('USERS');
    const map = {};
    t.rows.forEach((u) => { if (u.vaeco_id) map[normId_(u.vaeco_id)] = u; });
    const added = [], reactivated = [], skipped = [];
    list.forEach((x) => {
      const id = vaeId_(x.vaeco_id);
      if (!/^VAE\d{3,}$/.test(id)) { skipped.push({ id: String(x.vaeco_id || ''), error: 'Mã VAECO không hợp lệ' }); return; }
      const team = me.role === 'P1' ? String(x.team || '') : (x.team && myTeams_(me).indexOf(String(x.team)) >= 0 ? String(x.team) : me.team);
      if (!team || !teamInfo_(team) || team === 'BGĐ') { skipped.push({ id: id, error: 'Chưa chọn đội' }); return; }
      let u = map[id];
      if (u) {
        if (truthy_(u.active)) { skipped.push({ id: id, error: 'Đã có tài khoản (' + (u.team || '') + ')' }); return; }
        if (!canEditUser_(me, u) && !canSetRole_(me, u.role)) { skipped.push({ id: id, error: 'Tài khoản thuộc ' + (u.team || '') + ' – nhờ P1 mở lại' }); return; }
        u.active = true;
        if (u.team !== team) { u.team = team; u.manual = true; }
        if (roleOf_(u.role) !== role && canSetRole_(me, u.role) && normId_(u.vaeco_id) !== normId_(me.vaeco_id)) { u.role = role; u.token_ver = (Number(u.token_ver) || 0) + 1; }
        u.updated_by = me.vaeco_id; u.updated_at = now_(); u._dirty = true;
        reactivated.push(id); return;
      }
      const name = String(x.full_name || '').trim();
      if (!name) { skipped.push({ id: id, error: 'Thiếu họ tên' }); return; }
      u = { vaeco_id: id, full_name: name, team: team, to: String(x.to || '').trim(), phone: String(x.phone || '').trim(), role: role, active: true,
        manual: !x.from_roster, updated_by: me.vaeco_id, updated_at: now_(), _dirty: true };
      t.rows.push(u); map[id] = u; added.push(id);
    });
    if (added.length || reactivated.length) {
      save_(t);
      added.concat(reactivated).forEach(dropUserCache_);
      audit_(me, 'addUsers', role, { added: added, reactivated: reactivated });
    }
    return { ok: true, role: role, added: added, reactivated: reactivated, skipped: skipped, default_password: DEFAULT_PASSWORD };
  } finally { lock.releaseLock(); }
}
function targetUser_(me, id) {
  const f = findUser_(id);
  if (!f.u) throw new Error('Không tìm thấy ' + id);
  if (normId_(f.u.vaeco_id) === normId_(me.vaeco_id)) throw new Error('Dùng mục Tài khoản để đổi mật khẩu của chính mình');
  if (!canEditUser_(me, f.u)) throw new Error('FORBIDDEN: Không có quyền với tài khoản này');
  return f;
}
function resetPassword_(b, me) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const f = targetUser_(me, b.vaeco_id);
    setPassword_(f.u, DEFAULT_PASSWORD);
    f.u.updated_by = me.vaeco_id; f.u.updated_at = now_();
    save_(f.t);
    dropUserCache_(f.u.vaeco_id);
    audit_(me, 'resetPassword', f.u.vaeco_id, 'Đặt lại mật khẩu mặc định');
    return { ok: true, temp_password: DEFAULT_PASSWORD };
  } finally { lock.releaseLock(); }
}
function unlockUser_(b, me) {
  const f = targetUser_(me, b.vaeco_id);
  f.u.failed = 0; f.u.locked_until = ''; f.u._dirty = true;
  save_(f.t);
  audit_(me, 'unlockUser', f.u.vaeco_id, '');
  return { ok: true };
}

/** Phiên bản của file này – lệnh ping liệt kê để biết đã dán đủ, đúng file chưa. Sửa file thì tăng số này. */
/* ============================ ZONE TỪNG NGƯỜI (4.18.0, ý chủ app) ============================
 * Cột USERS.zone: zone đặt tay, bảng chấm công không ghi đè. Trống = theo cột Tổ của bảng chấm công (app tự suy, không có thì ghi N/A).
 * Giá trị: 128, 34, 567, AVI hoặc N/A. SCCT ghi tổ: "Tổ 1" … "Tổ 7". PVBD, PKT không ghi zone. */
const ZONE_KHONG_ = ['PVBD', 'PKT', 'BGĐ'];
function zoneVal_(team, v) {
  const s = String(v === null || v === undefined ? '' : v).trim().toUpperCase().replace(/^(T[ỔO]|ZONE)\s*/, '').trim();
  if (!s) return '';
  if (ZONE_KHONG_.indexOf(team) >= 0) throw new Error(team + ' không ghi zone');
  if (team === 'SCCT') { if (/^0?[1-7]$/.test(s)) return 'Tổ ' + Number(s); throw new Error('SCCT ghi tổ từ 1 đến 7'); }
  if (s === 'N/A' || s === 'NA') return 'N/A';
  if (['128', '34', '567', 'AVI'].indexOf(s) >= 0) return s;
  throw new Error('Zone chỉ nhận 128, 34, 567, AVI hoặc N/A');
}
/** Sửa zone một người: P1 mọi đội; P2, P3 người trong đội mình (đội chính + mgr_teams). */
function setZone_(b, me) {
  const id = normId_(b.vaeco_id);
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const t = cfg_('USERS');
    const u = t.rows.find((r) => normId_(r.vaeco_id) === id);
    if (!u) throw new Error('Không thấy tài khoản ' + id);
    if (me.role !== 'P1' && myTeams_(me).indexOf(u.team) < 0) throw new Error('FORBIDDEN: Chỉ sửa zone của người trong đội mình');
    const z = zoneVal_(u.team, b.zone);
    if (String(u.zone || '') !== z) {
      u.zone = z; u.updated_by = me.vaeco_id; u.updated_at = now_(); u._dirty = true;
      save_(t);
      audit_(me, 'setZone', id, { team: u.team, zone: z });
    }
    return { ok: true, vaeco_id: u.vaeco_id, team: u.team, zone: z };
  } finally { lock.releaseLock(); }
}
function ver_50_tai_khoan_() { return '4.18.0'; }
