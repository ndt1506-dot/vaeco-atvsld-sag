/* tests/so_luat_quyen.test.js – So luật quyền giữa app (js/) và máy chủ (apps-script/).
 * Chạy: node tests/so_luat_quyen.test.js   (không cần cài gì thêm, Node ≥ 18)
 * Nạp NGUYÊN code thật của hai bên rồi thử mọi tổ hợp cấp / nhánh / đội; in ra chỗ hai bên trả lời khác nhau.
 * Thoát mã 1 nếu có chỗ lệch chưa được ghi trong DA_BIET (để biết ngay khi sửa một bên mà quên bên kia).
 */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const ROOT = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');

/* ---------- nạp máy chủ: toàn bộ file .gs (dịch vụ Google thay bằng đồ giả) ---------- */
const stub = new Proxy(function () {}, { get: (t, k) => (k === Symbol.toPrimitive ? () => '' : stub), apply: () => stub, construct: () => stub });
const sv = vm.createContext({ console, Logger: { log() {} }, ContentService: stub, PropertiesService: stub, SpreadsheetApp: stub, DriveApp: stub,
  CacheService: stub, LockService: stub, ScriptApp: stub, Utilities: stub, UrlFetchApp: stub, Session: stub });
fs.readdirSync(path.join(ROOT, 'apps-script')).filter((f) => f.endsWith('.gs')).sort()
  .forEach((f) => vm.runInContext(read('apps-script/' + f), sv, { filename: f }));
const S_ = (expr) => vm.runInContext(expr, sv);

/* ---------- nạp app: quyen.js + tien_ich.js (S.user giả) và lấy nguyên biểu thức quyền trong các màn ---------- */
const cl = vm.createContext({ console, S: { user: null }, document: {}, navigator: {} });
['js/core/quyen.js', 'js/core/tien_ich.js'].forEach((f) => vm.runInContext(read(f), cl, { filename: f }));
const C_ = (expr) => vm.runInContext(expr, cl);
/** Lấy biểu thức sau "const <ten> =" trong file (dòng đầu tiên khớp) → để test chạy đúng code đang có trong màn hình. */
function bieuThuc(file, ten) {
  const m = read(file).match(new RegExp('const ' + ten + ' = (.+);\\s*$', 'm'));
  if (!m) throw new Error('Không tìm thấy "const ' + ten + '" trong ' + file);
  return m[1];
}
const asUser = (u) => { cl.S.user = u; };

/* ---------- dữ liệu thử ---------- */
const CAP = ['P1', 'P2', 'P3', 'P4_SAG'];
const CAP_CU = ['P4_ATVSLD', 'P4_ATVSLĐ', 'P4A', 'P4', 'P4S', '', 'p3', 'XYZ']; // giá trị cũ / gõ tay có thể còn trong sổ USERS
const NHANH = ['SAG', 'ATVSLD'];
const DOI = ['Đội 1', 'Đội 2', 'BGĐ'];

const lech = []; // { luat, truong_hop, app, may_chu }
const so = (luat, th, a, b) => { if (a !== b) lech.push({ luat, truong_hop: th, app: a, may_chu: b }); };
let soCa = 0;

/* 1. Ai nhận nhánh nào – canTake (app) ↔ canTake_ (máy chủ). Role đã qua roleOf_ của máy chủ (publicUser_ trả về role đã chuẩn hóa), atv để thô như trong sổ. */
for (const raw of CAP.concat(CAP_CU)) for (const br of NHANH) for (const atv of [''].concat(CAP, CAP_CU)) {
  const role = S_(`roleOf_(${JSON.stringify(raw)})`); // app nhận role đã chuẩn hóa từ máy chủ
  const a = C_(`canTake(${JSON.stringify(role)}, ${JSON.stringify(br)}, ${JSON.stringify(atv)})`);
  const b = S_(`canTake_(${JSON.stringify(raw)}, ${JSON.stringify(br)}, ${JSON.stringify(atv)})`);
  soCa++; so('canTake', `role=${raw || '(trống)'} nhánh=${br} atv=${atv || '(trống)'}`, a, b);
}

/* 2. Thứ bậc và quyền đặt cấp – canSetRole / rolesBelow ↔ canSetRole_ / assignableRoles_ */
for (const me of CAP) {
  for (const r of CAP) { soCa++; so('canSetRole', `${me} đặt ${r}`, C_(`canSetRole('${me}','${r}')`), S_(`canSetRole_({role:'${me}'},'${r}')`)); }
  soCa++; so('rolesBelow', me, C_(`rolesBelow('${me}').join()`), S_(`assignableRoles_({role:'${me}'}).join()`));
}
for (const r of CAP.concat(CAP_CU)) { soCa++; so('rankOf', r || '(trống)', C_(`rankOf(${JSON.stringify(r)})`), S_(`rankOf_(${JSON.stringify(r)})`)); }

/* 3. Đội mình quản lý – myTeams (app) ↔ myTeams_ (máy chủ) */
for (const mgr of ['', 'Đội 2', 'Đội 2; Đội 3', 'Đội 1, Đội 2']) {
  const me = { vaeco_id: 'VAE00001', role: 'P2', team: 'Đội 1', mgr_teams: mgr };
  asUser(me);
  soCa++; so('myTeams', `mgr_teams="${mgr}"`, C_('myTeams().join("|")'), S_(`myTeams_(${JSON.stringify(me)}).join("|")`));
}

/* 4. Sửa tài khoản người khác – màn Quản trị (canEdit trong userForm) ↔ canEditUser_ + chặn tự sửa (targetUser_/saveUser_) */
const canEditExpr = bieuThuc('js/views/admin.js', 'canEdit').replace(/\bisNew\b/g, 'false');
const inMyScopeExpr = bieuThuc('js/views/admin.js', 'inMyScope');
C_(`var inMyScope = ${inMyScopeExpr};`);
for (const meR of CAP) for (const uR of CAP) for (const uTeam of DOI) for (const self of [false, true]) {
  const me = { vaeco_id: 'VAE00001', role: meR, team: 'Đội 1', mgr_teams: '' };
  const u = { vaeco_id: self ? 'VAE00001' : 'VAE00002', role: uR, team: self ? 'Đội 1' : uTeam, home_team: '' };
  if (self && (uTeam !== 'Đội 1' || uR !== meR)) continue;
  asUser(me);
  const a = !!C_(`((me, u) => ${canEditExpr})(${JSON.stringify(me)}, ${JSON.stringify(u)})`);
  const b = !!S_(`canEditUser_(${JSON.stringify(me)}, ${JSON.stringify(u)})`); // saveUser_ dùng canEditUser_ (tự đổi cấp mình bị checkRoleChange_ chặn riêng)
  soCa++; so('sửa tài khoản', `${meR} (Đội 1) sửa ${self ? 'chính mình' : uR + ' ' + uTeam}`, a, b);
}

/* 5. Đóng / mở lại finding – nút trong Thông tin chung & Báo nhanh (canMgr || người báo) ↔ updateFinding_ (người báo || canManageTeam_) */
const canMgrInfo = bieuThuc('js/views/info.js', 'canFix');
const canMgrQuick = bieuThuc('js/views/quick.js', 'canMgr');
for (const meR of CAP) for (const fTeam of ['Đội 1', 'Đội 2']) for (const mine of [false, true]) {
  const me = { vaeco_id: 'VAE00001', role: meR, team: 'Đội 1', mgr_teams: '' };
  asUser(me);
  const b = mine || S_(`canManageTeam_(${JSON.stringify(me)}, ${JSON.stringify(fTeam)})`);
  const aQ = mine || !!C_(`((f) => ${canMgrQuick})({team:${JSON.stringify(fTeam)}})`);
  const aI = mine || !!C_(`((a) => ${canMgrInfo})({team:${JSON.stringify(fTeam)}})`);
  soCa += 2;
  so('đóng finding (Báo nhanh)', `${meR} Đội 1, finding ${fTeam}${mine ? ', tự báo' : ''}`, aQ, b);
  so('đóng finding (Thông tin chung)', `${meR} Đội 1, finding ${fTeam}${mine ? ', tự báo' : ''}`, aI, b);
}

/* 5b. Mở lại phiếu đã nộp – nút trong Thông tin chung (canMgr) ↔ reopenPhieu_ (lệnh chỉ P1/P2 + assertTeam_) */
const canMgrReopen = bieuThuc('js/views/info.js', 'canMgr');
for (const meR of CAP) for (const pTeam of ['Đội 1', 'Đội 2']) {
  const me = { vaeco_id: 'VAE00001', role: meR, team: 'Đội 1', mgr_teams: '' };
  asUser(me);
  const a = !!C_(`((a) => ${canMgrReopen})({team:${JSON.stringify(pTeam)}})`);
  let b = S_('routes_()').reopenPhieu.roles.includes(meR);
  if (b) { try { S_(`assertTeam_(${JSON.stringify(me)}, ${JSON.stringify(pTeam)})`); } catch (e) { b = false; } }
  soCa++; so('mở lại phiếu', `${meR} Đội 1, phiếu ${pTeam}`, a, b);
}

/* 6. Menu app ↔ lệnh máy chủ có giới hạn cấp */
const NAV = {};
C_('var __nav = ' + read('js/core/dieu_huong.js').match(/\[\s*\{ v: 'info'[\s\S]*?\n\];/)[0].replace(/;$/, ''));
C_('__nav').forEach((n) => { NAV[n.v] = n.roles; });
const R = S_('routes_()');
const MENU_LENH = { assign: ['grid', 'saveAssign', 'replaceAssign', 'refreshRoster'], admin: ['listUsers', 'saveUser', 'setRoles', 'userCandidates', 'addUsers', 'resetPassword', 'unlockUser', 'saveItem'] };
for (const [v, cmds] of Object.entries(MENU_LENH)) for (const c of cmds) for (const r of CAP) {
  soCa++; so('menu ↔ lệnh', `${r} mở "${v}" → lệnh ${c}`, NAV[v].includes(r), !R[c].roles || R[c].roles.includes(r));
}
for (const r of CAP) { asUser({ role: r }); soCa++; so('menu ↔ lệnh', `${r} isAdmin ↔ listUsers`, !!C_('isAdmin()'), R.listUsers.roles.includes(r)); }

/* ---------- kết quả ---------- */
/** Chỗ lệch đã biết và đã chấp nhận (ghi lý do). Thêm vào đây nghĩa là cố ý để hai bên khác nhau. */
const DA_BIET = [
  { luat: 'rankOf', khop: /^p3$/, ly_do: 'role app nhận luôn đã được máy chủ chuẩn hóa (roleOf_), không bao giờ là chữ thường' },
  { luat: 'sửa tài khoản', khop: /^P2 .* sửa chính mình$/, ly_do: 'P2 tự sửa thông tin ở mục Tài khoản; máy chủ cho saveUser_ nhưng chặn tự đổi cấp và tự ngưng' },
];
const moi = lech.filter((x) => !DA_BIET.some((k) => k.luat === x.luat && k.khop.test(x.truong_hop)));
console.log(`Đã so ${soCa} trường hợp · lệch ${lech.length} · chưa giải thích ${moi.length}`);
const nhom = {};
moi.forEach((x) => { (nhom[x.luat] = nhom[x.luat] || []).push(x); });
Object.entries(nhom).forEach(([l, xs]) => {
  console.log(`\n■ ${l}: ${xs.length} chỗ lệch`);
  xs.slice(0, 15).forEach((x) => console.log(`  - ${x.truong_hop}: app=${x.app} · máy chủ=${x.may_chu}`));
  if (xs.length > 15) console.log(`  … và ${xs.length - 15} chỗ nữa`);
});
process.exit(moi.length ? 1 : 0);
