/* 10_xac_thuc_quyen.gs – Đăng nhập, token, mật khẩu và LUẬT QUYỀN (roleOf_, canTake_ …). Sửa luật quyền thì sửa cả js/core.js. */

/* ============================ XÁC THỰC ============================ */

function secret_() {
  let s = props_().getProperty(P + 'TOKEN_SECRET');
  if (!s) { s = hex_(randBytes_(32)); props_().setProperty(P + 'TOKEN_SECRET', s); }
  return s;
}
function sign_(payload) { return Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(payload, secret_())).replace(/=+$/, ''); }
function makeToken_(u) {
  const p = [u.vaeco_id, Number(u.token_ver) || 0, Date.now() + TOKEN_DAYS * 864e5].join('.');
  return 'v3.' + p + '.' + sign_(p);
}
function hashPw_(pw, salt) {
  let h = String(pw);
  for (let i = 0; i < PW_ITER; i++) h = hex_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, salt + '|' + h + '|' + i, Utilities.Charset.UTF_8));
  return h;
}
function setPassword_(u, pw) {
  u.pw_salt = hex_(randBytes_(16));
  u.pw_hash = hashPw_(pw, u.pw_salt);
  u.must_change = false; u.temp_password = '';
  u.token_ver = (Number(u.token_ver) || 0) + 1;
  u.failed = 0; u.locked_until = '';
  u._dirty = true;
}
/** Chính sách mật khẩu khi người dùng tự đặt: ≥ 10 ký tự, có chữ hoa, chữ thường, chữ số, ký tự đặc biệt; không khoảng trắng; không chứa mã nhân viên. */
const PW_MIN = 10;
function checkPolicy_(pw, id) {
  pw = String(pw || '');
  const miss = [];
  if (pw.length < PW_MIN) miss.push('tối thiểu ' + PW_MIN + ' ký tự');
  if (!/[A-Z]/.test(pw)) miss.push('chữ in hoa (A–Z)');
  if (!/[a-z]/.test(pw)) miss.push('chữ thường (a–z)');
  if (!/[0-9]/.test(pw)) miss.push('chữ số (0–9)');
  if (!/[^A-Za-z0-9\s]/.test(pw)) miss.push('ký tự đặc biệt (vd ! @ # $ % & * ?)');
  if (/\s/.test(pw)) miss.push('không có khoảng trắng');
  const num = String(id || '').replace(/^VAE0*/i, '');
  if (num && num.length >= 3 && pw.toUpperCase().indexOf(num) >= 0) miss.push('không chứa mã nhân viên');
  if (miss.length) throw new Error('Mật khẩu chưa đạt: ' + miss.join(', '));
}
function roleOf_(r) {
  r = String(r || '').toUpperCase().trim().replace(/\s+/g, '');
  if (r === 'P4A' || r === 'P4_ATVSLĐ' || r === 'P4_ATVSLD') r = 'P3'; // v4.1: nhóm P4_ATVSLD gộp vào P3
  if (r === 'P4S' || r === 'P4') r = 'P4_SAG';
  return ROLES.indexOf(r) >= 0 ? r : 'P4_SAG';
}
const rankOf_ = (r) => ROLE_RANK[roleOf_(r)] || 5;
/** Đội người này quản lý được (P2/P3): đội của mình + đội ghi thêm ở mgr_teams. */
function myTeams_(me) {
  const out = [me.team];
  String(me.mgr_teams || '').split(/[,;]/).map((x) => x.trim()).filter((x) => x).forEach((x) => { if (out.indexOf(x) < 0) out.push(x); });
  return out;
}
/** Nhánh người có cấp này được nhận (v4.1.1): P3 nhận cả hai; P4_SAG, P1, P2 nhận SAG; P1/P2 đồng thời thuộc P3 (atv) nhận cả SAG và ATVSLĐ. */
/** Cột atv có nghĩa "đồng thời thuộc P3" – y hệt normRole(atv) === 'P3' bên app (v4.2.2: nhận cả P4_ATVSLĐ, P4A cũ). */
function atvP3_(atv) { const a = String(atv || ''); return a === 'P3' || /^P4_?(ATVSL[DĐ]|A)$/i.test(a); }
function canTake_(role, br, atv) {
  role = roleOf_(role);
  if (role === 'P1' || role === 'P2') return atvP3_(atv) || br === 'SAG'; // v4.1.1: P1/P2 nhận SAG; ATVSLĐ khi đồng thời thuộc P3

  if (role === 'P3') return true;
  if (role === 'P4_SAG') return br === 'SAG';
  return false;
}
function publicUser_(u) {
  return { vaeco_id: u.vaeco_id, full_name: u.full_name, team: u.team || '', to: u.to || '', phone: u.phone || '', role: roleOf_(u.role), must_change: truthy_(u.must_change),
    line: u.line || '', chuc_vu: u.chuc_vu || '', mgr_teams: u.mgr_teams || '', atv: u.atv || '' };
}
function userLite_(u) {
  return { vaeco_id: u.vaeco_id, full_name: u.full_name, team: u.team || '', to: u.to || '', phone: u.phone || '',
    role: roleOf_(u.role), active: truthy_(u.active), token_ver: Number(u.token_ver) || 0, must_change: truthy_(u.must_change), line: u.line || '', chuc_vu: u.chuc_vu || '', mgr_teams: u.mgr_teams || '', atv: u.atv || '' };
}
function cacheUser_(u) { CacheService.getScriptCache().put('u3:' + u.vaeco_id, JSON.stringify(userLite_(u)), 180); }
function dropUserCache_(id) { CacheService.getScriptCache().remove('u3:' + normId_(id)); }
/** Mã VAECO dạng chuẩn: 'VAE' + 5 chữ số. Nhận '1234', 'vae1234', 'VAE01234' → 'VAE01234'. */
function vaeId_(v) {
  const s = normId_(v);
  const m = s.match(/^(?:VAE)?0*(\d{1,})$/);
  if (!m) return s;
  return 'VAE' + (m[1].length < 5 ? ('00000' + m[1]).slice(-5) : m[1]);
}
function findUser_(id) {
  const t = cfg_('USERS');
  const want = vaeId_(id);
  const num = (x) => { const m = normId_(x).match(/^VAE0*(\d+)$/); return m ? m[1] : null; };
  const n = num(want);
  return { t: t, u: t.rows.find((r) => normId_(r.vaeco_id) === want) || (n ? t.rows.find((r) => num(r.vaeco_id) === n) : undefined) };
}
/** v4.2.1: allowMust = true cho lệnh changePassword / me (vẫn dùng được khi đang bị bắt đổi mật khẩu). */
function auth_(body, allowMust) {
  const m = String(body.token || '').split('.');
  if (m.length !== 5 || m[0] !== 'v3') throw new Error('AUTH: Vui lòng đăng nhập');
  const payload = m.slice(1, 4).join('.');
  if (sign_(payload) !== m[4]) throw new Error('AUTH: Phiên đăng nhập không hợp lệ');
  if (Number(m[3]) < Date.now()) throw new Error('AUTH: Phiên đăng nhập đã hết hạn, vui lòng đăng nhập lại');
  let u = null;
  const c = CacheService.getScriptCache().get('u3:' + m[1]);
  if (c) u = JSON.parse(c);
  else { const f = findUser_(m[1]); if (f.u) { cacheUser_(f.u); u = userLite_(f.u); } }
  if (!u || !u.vaeco_id) throw new Error('AUTH: Tài khoản không tồn tại');
  if (!truthy_(u.active)) throw new Error('AUTH: Tài khoản đã bị vô hiệu hóa');
  if (Number(u.token_ver) !== Number(m[2])) throw new Error('AUTH: Mật khẩu hoặc quyền đã thay đổi, vui lòng đăng nhập lại');
  // v4.2.1: còn dùng mật khẩu mặc định → chặn mọi thao tác, app (mọi phiên bản) tự mở màn Đổi mật khẩu khi nhận mã MUST_CHANGE
  if (truthy_(u.must_change) && !allowMust) throw new Error('MUST_CHANGE: Bạn đang dùng mật khẩu mặc định. Hãy đặt mật khẩu mới để tiếp tục.');
  u.role = roleOf_(u.role);
  return u;
}
function login_(b) {
  const id = vaeId_(b.vaeco_id);
  const pw = String(b.password || '');
  if (!id || !pw) return { ok: false, error: 'Nhập VAECO ID và mật khẩu' };
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const f = findUser_(id);
    const u = f.u;
    const bad = { ok: false, error: 'Sai VAECO ID hoặc mật khẩu' };
    if (!u || !truthy_(u.active)) return bad;
    if (u.locked_until && new Date(u.locked_until).getTime() > Date.now()) {
      return { ok: false, error: 'Tài khoản tạm khóa đến ' + Utilities.formatDate(new Date(u.locked_until), TZ, 'HH:mm') + ' do nhập sai nhiều lần. Liên hệ P1/P2 để mở khóa.' };
    }
    if (!u.pw_hash) { setPassword_(u, DEFAULT_PASSWORD); }
    if (hashPw_(pw, u.pw_salt) !== u.pw_hash) {
      u.failed = (Number(u.failed) || 0) + 1;
      if (u.failed >= MAX_FAILED) u.locked_until = Utilities.formatDate(new Date(Date.now() + LOCK_MINUTES * 6e4), TZ, "yyyy-MM-dd'T'HH:mm:ssXXX");
      u._dirty = true; save_(f.t);
      return u.failed >= MAX_FAILED ? { ok: false, error: 'Sai mật khẩu ' + MAX_FAILED + ' lần. Tài khoản bị khóa ' + LOCK_MINUTES + ' phút.' } : bad;
    }
    u.failed = 0; u.locked_until = ''; u.last_login = now_(); u._dirty = true;
    u.must_change = pw === DEFAULT_PASSWORD; // v4.2.1: đăng nhập bằng 123456 → bắt đổi mật khẩu ngay
    save_(f.t);
    cacheUser_(u);
    return { ok: true, token: makeToken_(u), user: publicUser_(u) };
  } finally { lock.releaseLock(); }
}
function changePassword_(b, me) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const f = findUser_(me.vaeco_id);
    const u = f.u;
    if (hashPw_(String(b.old_password || ''), u.pw_salt) !== u.pw_hash) throw new Error('Mật khẩu hiện tại không đúng');
    const np = String(b.new_password || '');
    checkPolicy_(np, u.vaeco_id);
    if (np === String(b.old_password)) throw new Error('Mật khẩu mới phải khác mật khẩu cũ');
    setPassword_(u, np);
    u.updated_by = me.vaeco_id; u.updated_at = now_();
    save_(f.t); cacheUser_(u);
    audit_(me, 'changePassword', me.vaeco_id, '');
    return { ok: true, token: makeToken_(u), user: publicUser_(u) };
  } finally { lock.releaseLock(); }
}

/* ============================ PHẠM VI THEO VAI TRÒ ============================ */

function canManageTeam_(me, team) { return me.role === 'P1' || ((me.role === 'P2' || me.role === 'P3') && myTeams_(me).indexOf(team) >= 0); }
/** Đội được xem: P1 → đội chọn (hoặc mọi đội); P2/P3 → đội mình. */
function viewTeams_(me, team) {
  if (me.role === 'P1') return team && team !== 'ALL' ? [team] : null;
  const mt = myTeams_(me);
  return team && mt.indexOf(team) >= 0 ? [team] : mt.length > 1 && (!team || team === 'ALL') ? mt : [me.team];
}
function inTeams_(teams, t) { return !teams || teams.indexOf(t) >= 0; }
function assertTeam_(me, team) { if (me.role !== 'P1' && myTeams_(me).indexOf(team) < 0) throw new Error('FORBIDDEN: Chỉ được thao tác trong ' + (me.team || 'đội của mình')); }

/** Phiên bản của file này – lệnh ping liệt kê để biết đã dán đủ, đúng file chưa. Sửa file thì tăng số này. */
function ver_10_xac_thuc_quyen_() { return '4.2.2'; }
