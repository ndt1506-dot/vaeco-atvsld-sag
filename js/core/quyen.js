/* core/quyen.js – Vai trò và luật quyền phía máy (ROLES, canTake, canSetRole, myTeams…). Sửa luật quyền thì sửa cả apps-script/10_xac_thuc_quyen.gs. (tách từ core.js, v4.2) */
'use strict';

const APP_VERSION = '4.22.0';
const BR = { SAG: 'SAG', ATVSLD: 'ATVSLĐ' };
/* v4.1: bỏ cấp P4_ATVSLD – mọi thành viên P4_ATVSLD cũ là P3 (normRole đổi dữ liệu cũ) */
const ROLES = ['P1', 'P2', 'P3', 'P4_SAG'];
const normRole = (r) => (/^P4_?(ATVSL[DĐ]|A)$/i.test(String(r || '')) ? 'P3' : r);
/** đổi role / atv / home_role cũ (P4_ATVSLD) trong một đối tượng người dùng → P3 */
const fixRole = (u) => { if (u) ['role', 'atv', 'home_role'].forEach((k) => { if (u[k]) u[k] = normRole(u[k]); }); return u; };
const ROLE_SHORT = { P1: 'P1', P2: 'P2', P3: 'P3', P4_SAG: 'P4 · SAG' };
const ROLE_LABEL = { P1: 'P1 · Quản lý trung tâm', P2: 'P2 · Quản lý đội', P3: 'P3 · Nhóm SAG & ATVSLĐ', P4_SAG: 'P4 · Nhóm SAG' };
const ROLE_DESC = {
  P1: 'Lãnh đạo trung tâm, Phòng Kỹ thuật – xem, phân công, theo dõi, tra cứu, thống kê và quản trị toàn trung tâm.',
  P2: 'Đội trưởng, đội phó, zone manager, foreman, PPC – phân công, theo dõi và quản trị P2/P3/P4 trong đội mình.',
  P3: 'Nhóm SAG & ATVSLĐ của đội – phân công đội mình, thực hiện SAG và ATVSLĐ được giao.',
  P4_SAG: 'Thành viên đội – thực hiện SAG được giao, xem thông tin của đội mình.',
};
const ROLE_RANK = { P1: 1, P2: 2, P3: 3, P4_SAG: 4 };
const rankOf = (r) => ROLE_RANK[normRole(r)] || 4;
/** nhánh người có cấp này nhận được (v4.1.1): P3 cả hai; P4_SAG, P1, P2 nhận SAG; P1/P2 đồng thời thuộc P3 (atv) → cả SAG và ATVSLĐ */
const canTake = (role, br, atv) => { role = normRole(role); return ((role === 'P1' || role === 'P2') && (normRole(atv) === 'P3' || br === 'SAG')) || role === 'P3' || (role === 'P4_SAG' && br === 'SAG') || (!role && br === 'SAG'); };
/** quản trị (v4.1): P1 chỉnh P1–P4 · P2 chỉnh P2–P4 trong đội · P3, P4 không chỉnh gì */
const canSetRole = (me, r) => { me = normRole(me); return me === 'P1' || (me === 'P2' && rankOf(r) >= 2); };
/** cấp mình được đặt cho người khác */
const rolesBelow = (r) => ROLES.filter((x) => canSetRole(r, x));
/** đội mình quản lý (P2/P3 có thể quản thêm đội ở mgr_teams) */
const myTeams = () => [S.user.team].concat(String(S.user.mgr_teams || '').split(/[,;]/).map((x) => x.trim()).filter((x) => x && x !== S.user.team));
/** Khắc phục finding (v4.20 máy chủ): người báo và P1/P2/P3 của đội làm được mọi thao tác; người khác trong đội (P4) khắc phục finding đang mở,
 *  chỉ mở lại cái chính mình đã đóng. Khớp canFixFinding_ ở máy chủ. Máy chủ cũ chưa cho P4 thì giữ luật cũ. */
const canFixFinding = (f) => f.reported_by === S.user.vaeco_id || S.user.role === 'P1' || (myTeams().includes(f.team)
  && (S.user.role === 'P2' || S.user.role === 'P3' || (verGte(S.master.version, '4.20.0') && (f.fix_status !== 'CLOSED' || f.closed_by === S.user.vaeco_id))));
/** Mở lại phiếu đã nộp, mở phiếu quên nộp để làm bù (máy chủ 4.22): P1, P2, P3 của đội (P3 từ máy chủ 4.20) */
const canReopen = (team) => S.user.role === 'P1' || (myTeams().includes(team) && (S.user.role === 'P2' || (S.user.role === 'P3' && verGte(S.master.version, '4.20.0'))));
const DOW = ['', 'Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7', 'Chủ nhật'];
const DOW_S = ['', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];
const BUOI = { S: 'Buổi sáng', C: 'Buổi chiều', X: '' };
