/* tests/nhan_luc_atvsld.test.js – Ai được làm ATVSLĐ theo file nhân lực, đọc mỗi tuần một lần (máy chủ 4.14).
 * Chạy: node tests/nhan_luc_atvsld.test.js   (người và mã trong test đều bịa) */
'use strict';
process.env.TZ = 'Asia/Ho_Chi_Minh';
const { mayChu } = require('./phan_doi_theo_file.test.js');
let dung = 0, sai = 0;
const eq = (ten, a, b) => { const x = JSON.stringify(a), y = JSON.stringify(b); if (x === y) dung++; else { sai++; console.log(`SAI  ${ten}\n     nhận ${x}\n     cần  ${y}`); } };
const id = (n) => 'VAE' + String(n).padStart(5, '0');
const dau = ['vaeco_id', 'full_name', 'team', 'role', 'active', 'token_ver', 'home_team', 'home_role', 'atv', 'chuc_vu'];
const dong = Array.from({ length: 25 }, (_, i) => 1000 + i);
const users = [
  [id(1), 'Lê Văn Một', 'SCCT', 'P4_SAG', 'TRUE', '2'], [id(2), 'Người Cũ', 'SCCT', 'P3', 'TRUE', '1'], [id(3), 'Người Thay', 'SCCT', 'P4_SAG', 'TRUE', ''],
  [id(4), 'Trần Quản Lý', 'Đội 3', 'P2', 'TRUE', '', '', '', '', 'Foreman'], [id(5), 'Bùi Sếp', 'PKT', 'P1', 'TRUE', '', '', '', 'P3'],
  [id(6), 'Vũ Không Mã', 'Đội 5', 'P4_SAG', 'TRUE', '', 'PKT'], [id(7), 'Phạm Thị Yến', 'PKT', 'P3', 'TRUE'], [id(8), 'Đặng Thùy', 'Đội 5', 'P4_SAG', 'TRUE'],
  [id(9), 'Đội Tự Đặt', 'Đội 3', 'P3', 'TRUE', '4', 'Đội 1', 'P3'], [id(10), 'Đã Nghỉ', 'Đội 3', 'P3', 'FALSE'], [id(11), 'Phó Đội', 'Đội 2', 'P2', 'TRUE'],
].concat(dong.map((n) => [id(n), 'Người ' + n, 'Đội 5', 'P3', 'TRUE']));
const h1 = ['STT', 'ĐỊNH DANH', '', 'VỊ TRÍ'], h2 = ['', 'HỌ TÊN', 'MÃ NV', 'ĐƠN VỊ', 'TỔ', 'SAG', 'ATVSLD (Cần học ATVSLĐ nhóm 6): TOON', 'Phụ trách chung SAG/ATVSLĐ của đơn vị', 'Flow', 'Ghi chú', 'Đã học ATVSV N6'];
const r = (ten, ma, doi, x = 'x') => ['', ten, ma, doi, '', 'x', x];
const file = () => [h1, h2, r(' Lê Văn Một ', id(1), 'Đội 1'), r('Người Thay', id(2), 'Đội STR'), r('Trần Quản Lý', id(4), 'Đội 3'), r('Vũ Không Mã', '', 'PKT'),
  r('Phạm Thị Hải Yến', id(7), 'PKT'), r('Đặng Thuỳ', '', 'Đội 5'), r('Người Lạ', id(999), 'Đội 5'), r('Phó Đội', id(11), 'Đội 2', '')].concat(dong.map((n) => r('Người ' + n, id(n), 'Đội 5')));
const books = () => ({ cfg: { SETTINGS: [['key', 'value', 'note'], ['nhan_luc_id', 'nl', '']], USERS: [dau].concat(users.map((u) => dau.map((_, i) => u[i] || ''))),
  PHAN_CAP: [['vaeco_id', 'full_name', 'team', 'role'], [id(2), 'Người Cũ', 'SCCT', 'P3'], [id(4), 'Trần Quản Lý', 'Đội 3', 'P2'], [id(5), 'Bùi Sếp', 'PKT', 'P1'], [id(11), 'Phó Đội', 'Đội 2', 'P2']] }, nl: { 'Tổng hợp': file() } });
let s = mayChu(books(), '2026-12-29T10:00:00+07:00');
const u = (n) => { const x = s.rows('cfg', 'USERS').find((y) => y.vaeco_id === id(n)); return [x.role, x.atv, x.token_ver]; };
const log = () => s.ss.cfg.sh.AUDIT_LOG.v.map((x) => x[3]).filter(Boolean);

const k = s.run('nhanLuc_()');
eq('thêm', k.them.join(' '), [1, 3, 4, 6, 8].map(id).join(' '));
eq('bỏ', k.bo.join(' '), [2, 5, 9].map(id).join(' '));
eq('dòng không rõ là ai', k.khong_ro.join(), 'Người Lạ (VAE00999)');
eq('P4 thành P3, phải đăng nhập lại', u(1), ['P3', '', '3']);
eq('mã của người cũ, tên người mới → người mới', [u(2)[0], u(3)[0]], ['P4_SAG', 'P3']);
eq('P2 giữ cấp, thêm atv', u(4), ['P2', 'P3', '1']);
eq('P1 ngoài file: giữ cấp, bỏ atv', u(5), ['P1', '', '1']);
eq('tên khác một chút nhưng đúng mã → giữ', u(7), ['P3', '', '']);
eq('đội tự đặt mà ngoài file → P4', u(9), ['P4_SAG', '', '5']);
eq('tài khoản đã ngưng không đụng', u(10), ['P3', '', '']);
eq('không có dấu x', u(11), ['P2', '', '']);
eq('đội giữ nguyên', s.rows('cfg', 'USERS').slice(0, 11).map((x) => x.team), users.slice(0, 11).map((x) => x[2]));
eq('quyền theo luật chung', s.run("[canTake_('P3','ATVSLD',''), canTake_('P2','ATVSLD','P3'), canTake_('P4_SAG','ATVSLD','')]").join(), 'true,true,false');

/* Mỗi tuần một lần, thứ Hai */
s.ss.nl.sh['Tổng hợp'].v.push(r('Phó Đội', id(11), 'Đội 2'));
s.at('2027-01-03T00:10:00+07:00'); eq('trong tuần không đọc lại', s.run('nhanLuc_()'), 'Tuần này đã đọc');
s.at('2027-01-04T00:10:00+07:00'); s.run('nhanLuc_()'); eq('thứ Hai đọc lại', u(11), ['P2', 'P3', '1']);
eq('người không đổi thì không bị đăng xuất', u(1), ['P3', '', '3']);
s.ss.nl.sh['Tổng hợp'].v.pop(); s.run('docLaiNhanLuc()'); eq('đọc lại bằng tay', u(11), ['P2', '', '2']);

/* Nạp PHAN_CAP không phá danh sách */
s.run('applyPhanCap_()'); eq('nạp PHAN_CAP', [u(1)[0], u(2)[0], u(4)[1], u(5)[1]], ['P3', 'P4_SAG', 'P3', '']);

/* File lỗi → không đổi quyền ai, đêm sau đọc lại */
const tab = s.ss.nl.sh['Tổng hợp'], truoc = JSON.stringify(s.rows('cfg', 'USERS')), du = tab.v.slice();
s.at('2027-01-11T00:10:00+07:00');
tab.v = du.slice(0, 6); s.run('nhanLuc_()');
tab.v = du.map((x, i) => (i === 1 ? x.map((c) => (c === 'MÃ NV' ? 'Số thẻ' : c)) : x)); s.run('nhanLuc_()');
delete s.ss.nl.sh['Tổng hợp']; s.run('nhanLuc_()');
eq('file lỗi giữ quyền', JSON.stringify(s.rows('cfg', 'USERS')) === truoc, true);
eq('ghi nhật ký', [log().filter((x) => x === 'docNhanLucLoi').length, log().filter((x) => x === 'docNhanLuc').length], [3, 3]);
tab.v = du.concat([r('Phó Đội', id(11), 'Đội 2')]); s.ss.nl.sh['Tổng hợp'] = tab;
s.at('2027-01-12T00:10:00+07:00'); s.run('nhanLuc_()'); eq('đêm sau tự đọc lại', u(11)[1], 'P3');

/* Chưa khai báo file → không đụng gì */
const b = books(); b.cfg.SETTINGS.splice(1, 1); s = mayChu(b, '2026-12-29T10:00:00+07:00');
eq('chưa khai báo', [s.run('nhanLuc_()'), u(1)[0], u(9)[0]], [null, 'P4_SAG', 'P3']);
console.log(`${dung} đúng, ${sai} sai`);
process.exit(sai ? 1 : 0);
