/* Thẻ người trên Thông tin chung: số finding đang mở (đỏ) / đã khắc phục (xanh), viền đỏ khi quá ngày chưa nộp.
 * Lấy dữ liệu bằng chính lệnh board của máy chủ rồi vẽ bằng code của app.
 * Chạy: node tests/the_nguoi.test.js */
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
const { mayChu } = require('./phan_doi_theo_file.test.js');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
let dung = 0, sai = 0;
const eq = (ten, a, b) => { const x = JSON.stringify(a), y = JSON.stringify(b); if (x === y) dung++; else { sai++; console.log(`SAI  ${ten}\n     nhận ${x}\n     cần  ${y}`); } };

/* Máy chủ: sổ tháng 02/2027, Đội 2. Người số n có mã VAE000<10 + n>. */
const s = mayChu({ cfg: { AUDIT_LOG: [] }, thang: { PHAN_CONG: [], PHIEU: [], PHAT_HIEN: [] } }, '2027-02-10T03:00:00+07:00');
s.props['V3_MONTH_2027-02'] = 'thang';
const dem = JSON.parse(s.run('JSON.stringify(Object.keys(SHIFT_CODES).filter((k) => { const c = (SHIFT_CODES[k][1] || [])[0]; return c && c[1] < c[0] && c[1] >= 180; }))'))[0]; // ca tan sau 3 giờ sáng
const pc = (n, day, br) => `PC_202702${day}_D2_${br}_VAE000${10 + n}`;
const ghi = (tab, list) => {
  const h = JSON.parse(s.run(`JSON.stringify(MON.${tab})`));
  s.ss.thang.sh[tab].v = [h].concat(list.map((o) => h.map((k) => (o[k] === undefined ? '' : o[k]))));
};
const giao = [], phieu = [], tim = [];
const viec = (n, day, br, code, ph) => {
  const id = pc(n, day, br), chung = { shift_date: `2027-02-${day}`, team: 'Đội 2', branch: br, vaeco_id: `VAE000${10 + n}`, full_name: `Người ${n}` };
  giao.push(Object.assign({ asg_id: id, work_code: code, active: 'TRUE' }, chung));
  if (ph) phieu.push(Object.assign({ phieu_id: id, total: 9 }, chung, ph));
};
const finding = (n, day, br, st, trongPhieu) => tim.push({ finding_id: `F${tim.length + 1}`, phieu_id: trongPhieu ? pc(n, day, br) : '', shift_date: `2027-02-${day}`, team: 'Đội 2', branch: br,
  fix_status: st, reported_by: `VAE000${10 + n}`, reported_name: `Người ${n}` });

viec(1, '09', 'SAG', 'HC', { status: 'submitted', done: 9, finding: 1, open_findings: 1 }); // một mục 3 finding: 1 mở, 2 đã khắc phục, thêm 1 dòng đã xóa
['OPEN', 'CLOSED', 'CLOSED', 'VOID'].forEach((x) => finding(1, '09', 'SAG', x, true));
viec(2, '09', 'ATVSLD', 'HC', { status: 'submitted', done: 9, finding: 1, open_findings: 0 }); // đã khắc phục hết
finding(2, '09', 'ATVSLD', 'CLOSED', true); finding(2, '09', 'SAG', 'CLOSED', false); // kèm báo nhanh đã khắc phục
finding(3, '09', 'ATVSLD', 'OPEN', false); finding(3, '09', 'SAG', 'CLOSED', false); // như hình chủ app gửi: chỉ có báo nhanh
viec(4, '09', 'SAG', 'HC'); // quá ngày, chưa làm
viec(5, '09', 'SAG', 'HC', { status: 'draft', done: 4 }); // quá ngày, làm dở
viec(6, '09', 'SAG', 'HC', { status: 'draft', done: 9 }); // quá ngày, làm xong chưa nộp
viec(7, '09', 'SAG', dem); // ca đêm: 3 giờ sáng hôm sau vẫn còn được điền
viec(8, '10', 'SAG', 'HC'); // hôm nay
viec(9, '09', 'SAG', 'HC', { status: 'submitted', done: 9 }); viec(9, '09', 'ATVSLD', 'HC'); // nộp một trong hai phiếu
const xongPhieu = { status: 'submitted', done: 9 };
viec(10, '09', 'ATVSLD', 'HC', xongPhieu); finding(10, '09', 'ATVSLD', 'OPEN', false); finding(10, '09', 'SAG', 'CLOSED', false); // được giao ATVSLĐ, báo nhanh cả hai nhánh
viec(11, '09', 'ATVSLD', 'HC', { status: 'draft', done: 4 }); viec(11, '09', 'SAG', 'HC');
viec(12, '09', 'ATVSLD', 'HC', Object.assign({ finding: 1, open_findings: 1 }, xongPhieu)); finding(12, '09', 'ATVSLD', 'OPEN', true); viec(12, '09', 'SAG', 'HC', xongPhieu);
viec(13, '09', 'ATVSLD', 'HC'); viec(13, '09', 'SAG', 'HC');
viec(14, '09', 'ATVSLD', 'HC', xongPhieu); viec(14, '09', 'SAG', 'HC', xongPhieu);
/* zone / tổ: 15 ghi trong phân công, 16 thuộc tổ, 17 phân công để trống nhưng tài khoản có zone, 18 tài khoản đã sang đội khác, 19 chỉ có báo nhanh, 20 không phải zone */
[[15, { to: '34', zone: 'Zone 34' }], [16, { to: '2', zone: 'Tổ 2' }], [17], [18], [20, { to: 'FM-PPC', zone: 'FM-PPC' }], [21, { to: 'AVI', zone: 'AVI' }]].forEach(([n, viTri]) => { viec(n, '09', 'SAG', 'HC', xongPhieu); Object.assign(giao[giao.length - 1], viTri); });
finding(19, '09', 'SAG', 'OPEN', false); tim[tim.length - 1].to = 'AVI';
ghi('PHAN_CONG', giao); ghi('PHIEU', phieu); ghi('PHAT_HIEN', tim);
const board = JSON.parse(s.run("JSON.stringify(board_({ date: '2027-02-10', range: 'month' }, { role: 'P1' }))"));
const o = (id) => Object.values(board.cells).flat().find((c) => c.asg_id === id) || {};
eq('máy chủ đếm từng finding đã khắc phục', [o(pc(1, '09', 'SAG')).fixed_findings, o(pc(2, '09', 'ATVSLD')).fixed_findings, o(pc(4, '09', 'SAG')).fixed_findings], [2, 1, 0]);

/* App: vẽ thẻ của từng người */
let bayGio = Date.parse('2027-02-10T03:00:00+07:00');
class D extends Date { constructor(...a) { if (a.length) super(...a); else super(bayGio); } static now() { return bayGio; } }
const cl = vm.createContext({ console, Date: D, document: {}, navigator: {}, RENDER: {}, S: { user: null, master: { version: '4.15.2', users: [], teams: board.teams, shifts: JSON.parse(s.run('JSON.stringify(SHIFT_CODES)')) } } });
['js/core/quyen.js', 'js/core/tien_ich.js', 'js/core/ma_ca.js', 'js/core/hang_muc.js'].forEach((f) => vm.runInContext(read(f), cl, { filename: f }));
vm.runInContext(read('js/core/dang_nhap.js').match(/^const userById = .*$/m)[0], cl);
vm.runInContext(read('js/views/info.js'), cl, { filename: 'info.js' });
cl.B = board;
cl.S.master.users = [[15, 'Đội 2', '128'], [17, 'Đội 2', '567'], [18, 'Đội 3', '1']].map(([n, team, to]) => ({ vaeco_id: `VAE000${10 + n}`, team, to }));
const the = (n, day = '09') => vm.runInContext(`dayPeople(personTiles(B.cells['Đội 2|2027-02-${day}'].filter((c) => (c.quick ? c.reported_by : c.vaeco_id) === 'VAE000${10 + n}')))`, cl);
const chu = (h) => [...h.matchAll(/<span class="(mo|xong)">(.*?)<\/span><\/span>/g)].map((m) => `${m[1]}: ${m[2].replace(/<[^>]*>/g, '')}`);
const vong = (h) => h.match(/st-ic (st-\w+)"[^>]*>(\d*)/).slice(1).join(' ').trim();
const phai = (h) => [...h.matchAll(/<span class="(sag|atv)">[^<]*<\/span>(?:<em>(.*?)<\/em>)?/g)].map((m) => `${m[1]} ${(m[2] || '').replace(/<[^>]*>/g, '')}`.trim());
const tre = (h) => /class="psn [^"]*\btre\b/.test(h);

eq('đang mở và đã khắc phục trong cùng phiếu', [chu(the(1)), vong(the(1)), tre(the(1))], [['mo: 1 vấn đề', 'xong: 2 vấn đề'], 'st-finding 1', false]);
eq('đã khắc phục hết: chữ xanh, dấu xong', [chu(the(2)), vong(the(2))], [['xong: 1 vấn đề', 'xong: 1 báo nhanh'], 'st-good']);
eq('báo nhanh: một mở, một đã khắc phục', [chu(the(3)), vong(the(3)), tre(the(3))], [['mo: 1 báo nhanh', 'xong: 1 báo nhanh'], 'st-finding 1', false]);
eq('lời khi rê chuột', /ATVSLĐ \(báo nhanh\): 1 báo nhanh đang mở · SAG \(báo nhanh\): 1 báo nhanh đã khắc phục/.test(the(3)), true);
eq('nhánh có phiếu luôn ghi %; không được phân mà có báo nhanh thì ghi "Không phân công"', [phai(the(9)), phai(the(10)), phai(the(11)), phai(the(12))],
  [['atv 0%', 'sag 100%'], ['atv 100%', 'sag Không phân công'], ['atv 44%', 'sag 0%'], ['atv 100%', 'sag 100%']]);
eq('đã nộp thì ghi 100%, cả SAG và ATVSLĐ, kể cả thẻ một nhánh', [phai(the(14)), phai(the(1)), phai(the(2))], [['atv 100%', 'sag 100%'], ['sag 100%'], ['atv 100%', 'sag Không phân công']]);
eq('cả thẻ chưa làm: 0%; cả hai nhánh chỉ có báo nhanh: đều ghi "Không phân công"', [phai(the(13)), phai(the(4)), phai(the(3))], [['atv 0%', 'sag 0%'], ['sag 0%'], ['atv Không phân công', 'sag Không phân công']]);
const zone = (h) => (h.match(/<\/b><\/span><span class="psn-z">(.*?)<\/span><span class="psn-b">/) || [])[1] || '';
eq('zone / tổ ngay dưới tên: theo phân công, thiếu thì theo tài khoản cùng đội, không có thì để trống; FM-PPC không thêm chữ "Zone"', [15, 16, 17, 18, 19, 1, 20, 21].map((n) => zone(the(n))), ['Zone 34', 'Tổ 2', 'Zone 567', '', 'Zone AVI', '', 'FM-PPC', 'Zone AVI']);
eq('zone chữ đen', /\.psn-z \{[^}]*color: #000;/.test(read('styles.css')), true);
eq('quá ngày: chưa làm, làm dở, làm xong chưa nộp đều viền đỏ', [tre(the(4)), tre(the(5)), tre(the(6))], [true, true, true]);
eq('hai phiếu, một chưa nộp → viền đỏ', tre(the(9)), true);
eq('đã nộp, hôm nay: không viền đỏ', [tre(the(2)), tre(the(8, '10'))], [false, false]);
eq('ca đêm lúc 3 giờ sáng còn điền được: chưa viền đỏ', tre(the(7)), false);
bayGio = Date.parse('2027-02-10T12:00:00+07:00');
eq('ca đêm đến trưa hôm sau: viền đỏ', tre(the(7)), true);
Object.values(board.cells).flat().forEach((c) => { delete c.fixed_findings; });
eq('máy chủ cũ không có fixed_findings: suy từ số mục', [chu(the(1)), chu(the(2))], [['mo: 1 vấn đề'], ['xong: 1 vấn đề', 'xong: 1 báo nhanh']]);

console.log(sai ? `${sai} chỗ sai` : `Thẻ người: ${dung} kiểm tra đúng`);
process.exit(sai ? 1 : 0);
