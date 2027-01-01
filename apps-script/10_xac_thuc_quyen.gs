/* 10_xac_thuc_quyen.gs – Đăng nhập, token, mật khẩu và LUẬT QUYỀN (roleOf_, canTake_ …). Sửa luật quyền thì sửa cả js/core.js. */

/* ============================ XÁC THỰC ============================ */

function secret_() {
  let s = props_().getProperty(P + 'TOKEN_SECRET');
  if (!s) { s = hex_(randBytes_(32)); props_().setProperty(P + 'TOKEN_SECRET', s); }
  return s;
}
function sign_(payload) { return Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(payload, secret_())).replace(/=+$/, ''); }
function makeToken_(u) {
  const p = [u.token_id || u.vaeco_id, Number(u.token_ver) || 0, Date.now() + TOKEN_DAYS * 864e5].join('.');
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
  return Object.assign(u.token_id === P0_TOKEN ? { p0: true } : {}, { // p0 (v4.13): app hiện mục riêng của P0; người khác không có trường này
    vaeco_id: u.vaeco_id, full_name: u.full_name, team: u.team || '', to: u.to || '', phone: u.phone || '', role: roleOf_(u.role), must_change: false, // v4.5: không bắt đổi mật khẩu; giữ trường này cho app cũ
    line: u.line || '', chuc_vu: u.chuc_vu || '', mgr_teams: u.mgr_teams || '', atv: u.atv || '' });
}
function userLite_(u) {
  return { vaeco_id: u.vaeco_id, full_name: u.full_name, team: u.team || '', to: u.to || '', phone: u.phone || '',
    role: roleOf_(u.role), active: truthy_(u.active), token_ver: Number(u.token_ver) || 0, line: u.line || '', chuc_vu: u.chuc_vu || '', mgr_teams: u.mgr_teams || '', atv: u.atv || '' };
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
/* ============================ TÀI KHOẢN P0 ẨN ============================ */
/* P0 là tài khoản quản trị ẩn: không nằm trong sổ USERS nên không hiện ở bất kỳ danh sách nào
 * (quản trị, phân công, Thông tin chung…). Phiên làm việc chạy với toàn quyền như P1 (toàn trung tâm),
 * tức có đủ chức năng của mọi cấp P. Mã đăng nhập + mật khẩu KHÔNG để trong repo công khai: chúng nằm ở
 * Script Properties (V3_P0_ID / V3_P0_SALT / V3_P0_HASH), đặt bằng datTaiKhoanP0() trong 90_cai_dat.gs.
 * v4.10.2: trong app, sổ và thông báo P0 mang mã giả P0_CODE – mã đăng nhập thật không lộ ra, và mã dạng VAE + số thì
 * báo nhanh / ảnh finding (QUICK_RE) mới nhận. Token mang chữ 'P0' (không ai trong USERS có mã này), không mang mã giả. */
const P0_CODE = 'VAE00000', P0_TOKEN = 'P0';
function p0Id_() { const v = props_().getProperty(P + 'P0_ID'); return v ? vaeId_(v) : ''; }
function p0Salt_() { return props_().getProperty(P + 'P0_SALT') || ''; }
function p0Hash_() { return props_().getProperty(P + 'P0_HASH') || ''; }
/** V3_P0_VER tăng mỗi lần đổi mật khẩu → máy khác đang đăng nhập P0 phải đăng nhập lại. */
function p0Ver_() { return Number(props_().getProperty(P + 'P0_VER')) || 0; }
function setP0Password_(pw) {
  const pr = props_(), salt = hex_(randBytes_(16));
  pr.setProperties({ [P + 'P0_SALT']: salt, [P + 'P0_HASH']: hashPw_(pw, salt), [P + 'P0_VER']: String(p0Ver_() + 1) });
}
function isP0_(id) { const p = p0Id_(); return !!p && vaeId_(id) === p; }
/** Tài khoản P0 ở dạng người dùng: toàn quyền (role P1), không thuộc đội nào, không lưu ở sổ. */
function superUser_() {
  return { vaeco_id: P0_CODE, token_id: P0_TOKEN, full_name: 'Quản trị hệ thống', team: '', to: '', phone: '',
    role: 'P1', active: true, token_ver: p0Ver_(), line: '', chuc_vu: '', mgr_teams: '', atv: '' };
}
function auth_(body) {
  const m = String(body.token || '').split('.');
  if (m.length !== 5 || m[0] !== 'v3') throw new Error('AUTH: Vui lòng đăng nhập');
  const payload = m.slice(1, 4).join('.');
  if (sign_(payload) !== m[4]) throw new Error('AUTH: Phiên đăng nhập không hợp lệ');
  if (Number(m[3]) < Date.now()) throw new Error('AUTH: Phiên đăng nhập đã hết hạn, vui lòng đăng nhập lại');
  if ((m[1] === P0_TOKEN && p0Id_()) || isP0_(m[1])) { // P0 ẩn: dựng từ Script Properties, không đọc sổ USERS (token cấp trước v4.10.2 mang mã đăng nhập)
    if (Number(m[2]) !== p0Ver_()) throw new Error('AUTH: Mật khẩu đã thay đổi, vui lòng đăng nhập lại');
    const su = superUser_(); su.role = roleOf_(su.role); return su;
  }
  let u = null;
  const c = CacheService.getScriptCache().get('u3:' + m[1]);
  if (c) u = JSON.parse(c);
  else { const f = findUser_(m[1]); if (f.u) { cacheUser_(f.u); u = userLite_(f.u); } }
  if (!u || !u.vaeco_id) throw new Error('AUTH: Tài khoản không tồn tại');
  if (!truthy_(u.active)) throw new Error('AUTH: Tài khoản đã bị vô hiệu hóa');
  if (Number(u.token_ver) !== Number(m[2])) throw new Error('AUTH: Mật khẩu hoặc quyền đã thay đổi, vui lòng đăng nhập lại');
  u.role = roleOf_(u.role);
  return u;
}
/** Đăng nhập P0 ẩn: theo Script Properties, không đụng sổ USERS. Sai MAX_FAILED lần thì khóa LOCK_MINUTES phút như mọi tài khoản. */
function loginP0_(pw) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const cache = CacheService.getScriptCache(), key = 'p0_sai';
    const sai = Number(cache.get(key)) || 0;
    if (sai >= MAX_FAILED) return { ok: false, error: 'Tài khoản tạm khóa ' + LOCK_MINUTES + ' phút do nhập sai nhiều lần.' };
    if (p0Hash_() && hashPw_(pw, p0Salt_()) === p0Hash_()) {
      cache.remove(key);
      const su = superUser_();
      return { ok: true, token: makeToken_(su), user: publicUser_(su) };
    }
    cache.put(key, String(sai + 1), LOCK_MINUTES * 60);
    return { ok: false, error: 'Sai VAECO ID hoặc mật khẩu' };
  } finally { lock.releaseLock(); }
}
function login_(b) {
  const id = vaeId_(b.vaeco_id);
  const pw = String(b.password || '');
  if (!id || !pw) return { ok: false, error: 'Nhập VAECO ID và mật khẩu' };
  if (isP0_(id)) return loginP0_(pw);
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
    u.must_change = false; // v4.5: 123456 dùng được lâu dài, ai muốn thì tự đổi trong Tài khoản
    save_(f.t);
    cacheUser_(u);
    return { ok: true, token: makeToken_(u), user: publicUser_(u) };
  } finally { lock.releaseLock(); }
}
function changePassword_(b, me) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    if (me.token_id === P0_TOKEN) { // P0 không có dòng trong USERS: mật khẩu nằm ở Script Properties
      if (hashPw_(String(b.old_password || ''), p0Salt_()) !== p0Hash_()) throw new Error('Mật khẩu hiện tại không đúng');
      const p = String(b.new_password || '');
      if (!p) throw new Error('Nhập mật khẩu mới');
      setP0Password_(p);
      audit_(me, 'changePassword', me.vaeco_id, '');
      const su = superUser_();
      return { ok: true, token: makeToken_(su), user: publicUser_(su) };
    }
    const f = findUser_(me.vaeco_id);
    const u = f.u;
    if (!u) throw new Error('Không tìm thấy tài khoản');
    if (hashPw_(String(b.old_password || ''), u.pw_salt) !== u.pw_hash) throw new Error('Mật khẩu hiện tại không đúng');
    const np = String(b.new_password || '');
    if (!np) throw new Error('Nhập mật khẩu mới'); // v4.5: đặt gì cũng được, chỉ không để trống
    setPassword_(u, np);
    u.updated_by = me.vaeco_id; u.updated_at = now_();
    save_(f.t); cacheUser_(u);
    audit_(me, 'changePassword', me.vaeco_id, '');
    return { ok: true, token: makeToken_(u), user: publicUser_(u) };
  } finally { lock.releaseLock(); }
}

/* ============================ PHẠM VI THEO VAI TRÒ ============================ */

function canManageTeam_(me, team) { return me.role === 'P1' || ((me.role === 'P2' || me.role === 'P3') && myTeams_(me).indexOf(team) >= 0); }
/** Khắc phục finding (v4.20): người báo và P1/P2/P3 của đội làm được mọi thao tác. Người khác trong đội (P4) ghi nhận khắc phục
 *  cho finding đang mở, và chỉ mở lại hay sửa cái chính mình đã đóng. Khớp canFixFinding trong js/core/quyen.js. */
function canFixFinding_(me, f) {
  if (normId_(f.reported_by) === normId_(me.vaeco_id) || canManageTeam_(me, f.team)) return true;
  return myTeams_(me).indexOf(f.team) >= 0 && (f.fix_status !== 'CLOSED' || normId_(f.closed_by) === normId_(me.vaeco_id));
}
/** Đội được xem: P1 → đội chọn (hoặc mọi đội); P2/P3 → đội mình. */
function viewTeams_(me, team) {
  if (me.role === 'P1') return team && team !== 'ALL' ? [team] : null;
  const mt = myTeams_(me);
  return team && mt.indexOf(team) >= 0 ? [team] : mt.length > 1 && (!team || team === 'ALL') ? mt : [me.team];
}
function inTeams_(teams, t) { return !teams || teams.indexOf(t) >= 0; }
function assertTeam_(me, team) { if (me.role !== 'P1' && myTeams_(me).indexOf(team) < 0) throw new Error('FORBIDDEN: Chỉ được thao tác trong ' + (me.team || 'đội của mình')); }

/** Phiên bản của file này – lệnh ping liệt kê để biết đã dán đủ, đúng file chưa. Sửa file thì tăng số này. */
function ver_10_xac_thuc_quyen_() { return '4.20.0'; }
