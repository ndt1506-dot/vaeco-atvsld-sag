/* Zone của từng người (web 4.19.0 / máy chủ 4.18.0): lệnh setZone, cột USERS.zone, vòng zone trên thẻ người.
 * Chạy: node tests/zone_ca_nhan.test.js */
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
const { mayChu } = require('./phan_doi_theo_file.test.js');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
let dung = 0, sai = 0;
const eq = (ten, a, b) => { const x = JSON.stringify(a), y = JSON.stringify(b); if (x === y) dung++; else { sai++; console.log(`SAI  ${ten}\n     nhận ${x}\n     cần  ${y}`); } };

/* ---------- Máy chủ ---------- */
const H = ['vaeco_id', 'full_name', 'team', 'to', 'role', 'active', 'pw_hash'];
const nguoi = [['VAE00011', 'Người 1', 'Đội 5', 'AVI', 'P4_SAG', 'TRUE', 'x'], ['VAE00012', 'Người 2', 'Đội 2', '1', 'P4_SAG', 'TRUE', 'x'], ['VAE00013', 'Người 3', 'SCCT', '3', 'P4_SAG', 'TRUE', 'x'],
  ['VAE00014', 'Người 4', 'PVBD', '', 'P4_SAG', 'TRUE', 'x'], ['VAE00015', 'Người 5', 'Đội 5', '', 'P3', 'TRUE', 'x'], ['VAE00016', 'Người 6', 'Đội 2', '', 'P2', 'TRUE', 'x']];
const s = mayChu({ cfg: { USERS: [H].concat(nguoi), AUDIT_LOG: [], SETTINGS: [['key', 'value', 'note']],
  TEAMS: [['code', 'name', 'to_rule', 'sag', 'atvsld', 'active'], ['Đội 5', 'Đội 5', 'zone', 'TRUE', 'TRUE', 'TRUE'], ['Đội 2', 'Đội 2', 'to2', 'TRUE', 'TRUE', 'TRUE'],
    ['SCCT', 'SCCT', 'to7', 'TRUE', 'TRUE', 'TRUE'], ['PVBD', 'PVBD', 'all', 'TRUE', 'TRUE', 'TRUE']] } }, '2027-01-05T09:00:00+07:00');
const goi = (b, me) => { try { return JSON.parse(s.run(`JSON.stringify(setZone_(${JSON.stringify(b)}, ${JSON.stringify(me)}))`)); } catch (e) { return { loi: e.message }; } };
const p1 = { vaeco_id: 'VAE09999', role: 'P1', team: 'PKT' }, p3d5 = { vaeco_id: 'VAE00015', role: 'P3', team: 'Đội 5' }, p2d2 = { vaeco_id: 'VAE00016', role: 'P2', team: 'Đội 2', mgr_teams: 'SCCT' };
const zoneCua = (id) => (s.rows('cfg', 'USERS').find((r) => r.vaeco_id === id) || {}).zone;

eq('cột zone tự thêm vào USERS', s.ss.cfg.sh.USERS.v[0].includes('zone'), false); // chưa đọc thì chưa thêm
eq('P1 đặt zone 128 cho người Đội 5', goi({ vaeco_id: 'VAE00011', zone: '128' }, p1).zone, '128');
eq('cột zone có trong USERS sau khi lưu', s.ss.cfg.sh.USERS.v[0].includes('zone'), true);
eq('giá trị lưu là chữ 128 (không thành số)', String(zoneCua('VAE00011')).replace(/^'/, ''), '128');
eq('nhận "Zone 567", chữ thường "avi"', [goi({ vaeco_id: 'VAE00011', zone: 'Zone 567' }, p1).zone, goi({ vaeco_id: 'VAE00011', zone: 'avi' }, p1).zone], ['567', 'AVI']);
eq('N/A', goi({ vaeco_id: 'VAE00012', zone: 'n/a' }, p2d2).zone, 'N/A');
eq('zone lạ bị từ chối', /128, 34, 567, AVI/.test(goi({ vaeco_id: 'VAE00011', zone: '99' }, p1).loi), true);
eq('SCCT ghi tổ', [goi({ vaeco_id: 'VAE00013', zone: '2' }, p1).zone, goi({ vaeco_id: 'VAE00013', zone: 'Tổ 7' }, p2d2).zone], ['Tổ 2', 'Tổ 7']);
eq('SCCT không nhận zone 128', /SCCT/.test(goi({ vaeco_id: 'VAE00013', zone: '128' }, p1).loi), true);
eq('PVBD không ghi zone', /PVBD/.test(goi({ vaeco_id: 'VAE00014', zone: '128' }, p1).loi), true);
eq('PVBD xóa trống thì được', goi({ vaeco_id: 'VAE00014', zone: '' }, p1).zone, '');
eq('P3 sửa người đội mình', goi({ vaeco_id: 'VAE00011', zone: '34' }, p3d5).zone, '34');
eq('P3 không sửa người đội khác', /FORBIDDEN/.test(goi({ vaeco_id: 'VAE00012', zone: '34' }, p3d5).loi), true);
eq('P2 sửa người ở đội quản lý thêm (mgr_teams)', goi({ vaeco_id: 'VAE00013', zone: '1' }, p2d2).zone, 'Tổ 1');
eq('xóa trống = theo bảng chấm công', goi({ vaeco_id: 'VAE00011', zone: '' }, p1).zone, '');
eq('không đổi cột Tổ của bảng chấm công', (s.rows('cfg', 'USERS').find((r) => r.vaeco_id === 'VAE00011') || {}).to, 'AVI');
eq('ghi nhật ký setZone', s.ss.cfg.sh.AUDIT_LOG.v.some((r) => r[3] === 'setZone'), true);
eq('lệnh setZone cho P1, P2, P3', JSON.parse(s.run('JSON.stringify(routes_().setZone.roles)')), ['P1', 'P2', 'P3']);
goi({ vaeco_id: 'VAE00011', zone: '567' }, p1);
eq('danh sách tài khoản (userPub_) có zone', JSON.parse(s.run("JSON.stringify(userPub_(cfg_('USERS').rows.find((r) => r.vaeco_id === 'VAE00011')))")).zone, '567');
eq('saveUser_ lưu zone ở form Quản trị', (() => { s.run("saveUser_({ mode: 'edit', user: { vaeco_id: 'VAE00011', zone: 'AVI' } }, { vaeco_id: 'VAE09999', role: 'P1', team: 'PKT' })"); return String(zoneCua('VAE00011')); })(), 'AVI');
eq('saveUser_ không gửi zone thì giữ nguyên', (() => { s.run("saveUser_({ mode: 'edit', user: { vaeco_id: 'VAE00011', phone: '1' } }, { vaeco_id: 'VAE09999', role: 'P1', team: 'PKT' })"); return String(zoneCua('VAE00011')); })(), 'AVI');
eq('chuyển sang PVBD thì bỏ zone', (() => { s.run("saveUser_({ mode: 'edit', user: { vaeco_id: 'VAE00011', team: 'PVBD' } }, { vaeco_id: 'VAE09999', role: 'P1', team: 'PKT' })"); return String(zoneCua('VAE00011')); })(), '');

/* ---------- App ---------- */
const users = [{ vaeco_id: 'VAE00021', team: 'Đội 5', to: 'AVI', zone: '' }, { vaeco_id: 'VAE00022', team: 'Đội 5', to: 'AVI', zone: '128' }, { vaeco_id: 'VAE00023', team: 'Đội 2', to: '1', zone: '' },
  { vaeco_id: 'VAE00024', team: 'SCCT', to: '3', zone: '' }, { vaeco_id: 'VAE00025', team: 'SCCT', to: '', zone: '' }, { vaeco_id: 'VAE00026', team: 'PVBD', to: '', zone: '' },
  { vaeco_id: 'VAE00027', team: 'PKT', to: '', zone: '128' }, { vaeco_id: 'VAE00028', team: 'Đội 5', to: '128', zone: 'N/A' }, { vaeco_id: 'VAE00029', team: 'SCCT', to: '3', zone: 'Tổ 5' }];
const teams = [['Đội 5', 'zone'], ['Đội 2', 'to2'], ['SCCT', 'to7'], ['PVBD', 'all'], ['PKT', 'all']].map(([code, r]) => ({ code, name: code, to_rule: r }));
const cl = vm.createContext({ console, Date, document: {}, navigator: {}, RENDER: {}, S: { user: { role: 'P3', team: 'Đội 5', mgr_teams: '' }, master: { version: '4.18.0', users, teams, shifts: {} } } });
['js/core/quyen.js', 'js/core/tien_ich.js', 'js/core/ma_ca.js', 'js/core/hang_muc.js'].forEach((f) => vm.runInContext(read(f), cl, { filename: f }));
vm.runInContext(read('js/core/dang_nhap.js').match(/^const userById = .*$/m)[0], cl);
vm.runInContext(read('js/views/info.js'), cl, { filename: 'info.js' });
const z = (id, team, to = '') => vm.runInContext(`zoneOf(${JSON.stringify(id)}, ${JSON.stringify(team)}, ${JSON.stringify(to)}).v`, cl);
eq('theo bảng chấm công', z('VAE00021', 'Đội 5'), 'AVI');
eq('zone đặt tay thắng bảng chấm công', z('VAE00022', 'Đội 5'), '128');
eq('Đội 2 ghi Tổ 1 → chưa có zone → N/A', z('VAE00023', 'Đội 2'), 'N/A');
eq('SCCT ghi tổ', z('VAE00024', 'SCCT'), 'Tổ 3');
eq('SCCT chưa ghi tổ → không có vòng (không N/A)', z('VAE00025', 'SCCT'), '');
eq('PVBD, PKT không có vòng', [z('VAE00026', 'PVBD'), z('VAE00027', 'PKT')], ['', '']);
eq('N/A đặt tay thắng bảng chấm công', z('VAE00028', 'Đội 5'), 'N/A');
eq('SCCT tổ đặt tay', z('VAE00029', 'SCCT'), 'Tổ 5');
eq('người không có trong danh sách: lấy cột Tổ của phân công', [z('VAE00099', 'Đội 5', 'Zone 34'), z('VAE00099', 'Đội 5', '')], ['34', 'N/A']);
eq('vòng đen chữ trắng', vm.runInContext("zoneBadge({ v: '567' })", cl), '<i class="zb" title="Zone 567">567</i>');
eq('N/A viền xám, Tổ chữ nhỏ', [vm.runInContext("zoneBadge({ v: 'N/A' })", cl), vm.runInContext("zoneBadge({ v: 'Tổ 1' })", cl)],
  ['<i class="zb na" title="Chưa có zone">N/A</i>', '<i class="zb to" title="Tổ 1">Tổ 1</i>']);
eq('lựa chọn zone theo đội', vm.runInContext("[zoneCho('Đội 5'), zoneCho('SCCT').length, zoneCho('PVBD')]", cl), [['128', '34', '567', 'AVI', 'N/A'], 7, []]);
eq('P3 Đội 5 sửa được Đội 5, không sửa Đội 2, PVBD', vm.runInContext("[canZone('Đội 5'), canZone('Đội 2'), canZone('PVBD')]", cl), [true, false, false]);
cl.S.master.version = '4.17.2';
eq('máy chủ cũ: chỉ xem, không sửa', vm.runInContext("canZone('Đội 5')", cl), false);
cl.S.user = { role: 'P4_SAG', team: 'Đội 5' }; cl.S.master.version = '4.18.0';
eq('P4 không sửa', vm.runInContext("canZone('Đội 5')", cl), false);
/* Thẻ người trên Thông tin chung: vòng nằm ngay sau tên */
const the = (id, team, to) => vm.runInContext(`dayPeople(personTiles([{ asg_id: 'A', vaeco_id: '${id}', full_name: 'Trịnh Xuân Hải', team: '${team}', to: '${to}', branch: 'ATVSLD', shift_date: '2027-01-05', status: '', done: 0, total: 9 }]))`, cl);
eq('thẻ có vòng zone sau tên', /<b>Trịnh Xuân Hải<\/b><i class="zb" title="Zone AVI">AVI<\/i><\/span>/.test(the('VAE00021', 'Đội 5', 'AVI')), true);
eq('thẻ N/A', /<i class="zb na"/.test(the('VAE00023', 'Đội 2', '1')), true);
eq('thẻ PVBD không có vòng', /class="zb/.test(the('VAE00026', 'PVBD', '')), false);

console.log(`Zone từng người: ${dung} đúng, ${sai} sai`);
process.exit(sai ? 1 : 0);
