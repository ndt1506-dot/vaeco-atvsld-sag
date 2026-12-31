/* tests/san_do.test.js – Vị trí đỗ hiện tại của tàu trên dải tàu (web 4.18.3 / máy chủ 4.17.1).
 * Chạy: node tests/san_do.test.js   (số tàu, vị trí trong test đều bịa) */
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
const { mayChu } = require('./phan_doi_theo_file.test.js');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
let dung = 0, sai = 0;
const eq = (ten, a, b) => { const x = JSON.stringify(a), y = JSON.stringify(b); if (x === y) dung++; else { sai++; console.log(`SAI  ${ten}\n     nhận ${x}\n     cần  ${y}`); } };

const bang = (them = []) => [['', 'CLICK'], ['', '', 'Date:', '10/02/2027'], [],
  ['Seq. No.\nSTT', 'Parking Position\nVị trí đậu', '', 'Aircraft Reg.\nSố hiệu tàu bay', 'Towing Tractor', 'Est. Arrival Time', 'Est. Time for Departure', 'Control Center', 'Remark'],
  ['1', 'Hangar 1', '', 'T001', 'VAECO', '25/12', '', 'Base', 'thử'], ['2', 'Hangar 2', '1L1 / 2L1', 'VN-A002'], ['6', '', 'L3', 'D-ABCD '], ['7', '', 'L4', ''],
  ['12', 'Ngoài Hangar 2', '1T', 'INOP'], ['27', '', '3H/23V', 'A003'], ['28', '', '9H', 'A003'], ['-'], ['', '', '', 'A004', 'VAECO', '14:00', '23:30']].concat(them);
const goi = (reg, squad, tu, den) => ({ month: '2027-02', stt: 1, reg, wp: reg + '-CHK', wp_desc: '', start_date: `2027-02-${tu}`, end_date: `2027-02-${den}`, ca: 'Ngày', opr: 'HVN', squad, points: 1,
  days: Array.from({ length: den - tu + 1 }, (_, i) => String(+tu + i).padStart(2, '0') + 'X').join(' ') });
const HEAD = ['month', 'stt', 'reg', 'wp', 'wp_desc', 'start_date', 'end_date', 'ca', 'opr', 'squad', 'points', 'days'];
const dong = [goi('T001', 'Đội 1', '09', '12'), goi('A002', 'Đội 2', '08', '10'), goi('D-ABCD', 'Đội 2', '10', '14'), goi('D-ABCD', 'Đội 2', '15', '16'), goi('A003', 'Đội 2', '01', '05'), goi('A003', 'Đội 2', '20', '22'), goi('A004', 'Đội 2', '09', '11')];
const s = mayChu({ cfg: { PHAN_LICH: [HEAD].concat(dong.map((o) => HEAD.map((h) => o[h]))), PHAN_LICH_NAP: [['month', 'file_name', 'title', 'note', 'count', 'by', 'at'], ['2027-02', 'x', '', '', 6, '', '']], AUDIT_LOG: [], SETTINGS: [['key', 'value', 'note']] },
  bai: { 'PSM - Details': bang() } }, '2027-02-10T04:59:00+07:00');
const J = (e) => JSON.parse(s.run(`JSON.stringify(${e})`));
const tau = (doi) => J(`tauBetween_('2027-02-01', '2027-02-28', ${doi ? `['${doi}']` : 'null'})`);

eq('chưa đặt san_do_id: tắt, app nhận như cũ', [J("docSanDo_()").skipped !== undefined, 'do' in tau()], [true, false]);
s.run("setSetting_('san_do_id', 'bai')");
eq('4:59 chưa quét', J('quetSanDo()').skipped, 'Ngoài giờ');
s.at('2027-02-10T05:00:00+07:00');
eq('5:00 quét', J('quetSanDo()'), { ok: true, tau: 4 });
eq('đọc đúng: khu không có chỗ đỗ, VN-, gạch nối, tàu ở hai chỗ, bỏ INOP và tàu đã kéo ra', (({ at, vt }) => ({ at, vt }))(tau().do), { at: '2027-02-10T05:00:00+07:00', vt: { T001: 'Hangar 1', A002: '1L1/2L1', DABCD: 'L3', A003: '3H/23V, 9H' } });
eq('sơ đồ: mọi chỗ có tàu và chỗ khóa', [tau('Đội 1').do.cho[0], tau().do.cho.map((c) => c[0] + ' ' + c[1])], [['Hangar 1', 'T001', 'Base', '25/12', 'thử'], ['Hangar 1 T001', '1L1/2L1 VN-A002', 'L3 D-ABCD', '1T INOP', '3H/23V A003', '9H A003']]);
eq('thời gian check: mọi tàu trên sân, bỏ đợt đã xong, gộp gói liền ngày', tau('Đội 1').do.lich, { T001: [['Đội 1', '2027-02-09', '2027-02-12']], A002: [['Đội 2', '2027-02-08', '2027-02-10']], DABCD: [['Đội 2', '2027-02-10', '2027-02-16']], A003: [['Đội 2', '2027-02-20', '2027-02-22']] });
eq('thời gian check: đội đang tạm gộp ghi đội nhận', J("lichCho_([['1T', 'T001']], [{ from: 'Đội 1', to: 'Đội 4', start: '0000', end: '9999' }])"), { T001: [['Đội 4', '2027-02-09', '2027-02-12']] });
eq('chỉ gửi tàu của đội được xem', tau('Đội 1').do.vt, { T001: 'Hangar 1' });
['06', '12', '23'].forEach((h) => { s.at(`2027-02-10T${h}:59:00+07:00`); eq(h + ' giờ quét', J('quetSanDo()').ok, true); });
s.at('2027-02-11T00:30:00+07:00');
eq('lượt 0 giờ đêm vẫn quét', J('quetSanDo()').ok, true);
s.at('2027-02-11T01:00:00+07:00');
eq('1:00 thôi quét, vẫn giữ lượt 0 giờ', [J('quetSanDo()').skipped, tau().do.at.slice(11, 16)], ['Ngoài giờ', '00:30']);
s.run("setSetting_('san_do_gio', '5-12')");
s.at('2027-02-10T13:00:00+07:00');
eq('khung 5-12: 13 giờ không quét', J('quetSanDo()').skipped, 'Ngoài giờ');
s.at('2027-02-10T12:59:00+07:00');
eq('đổi khung giờ ở SETTINGS', J('quetSanDo()').ok, true);
s.ss.bai.sh['PSM - Details'].v = [['bảng đã đổi kiểu']];
eq('bảng đổi kiểu: báo lỗi, giữ vị trí cũ', [!!J('quetSanDo()').error, tau().do.vt.DABCD, s.rows('cfg', 'AUDIT_LOG').length > 0 || s.ss.cfg.sh.AUDIT_LOG.v.length > 0], [true, 'L3', true]);
const cu = tau();
s.at('2027-02-11T14:00:00+07:00');
eq('quá 24 giờ không đọc được: thôi hiện', 'do' in tau(), false);
s.run('datLichSanDo(); datLichSanDo()');
eq('chỉ một lịch, mỗi giờ', s.trig, [{ fn: 'quetSanDo', everyHours: 1 }]);

/* App */
let bayGio = Date.parse('2027-02-10T13:30:00+07:00');
class D extends Date { constructor(...a) { if (a.length) super(...a); else super(bayGio); } static now() { return bayGio; } }
const cl = vm.createContext({ console, Date: D, document: {}, navigator: {}, RENDER: {}, S: { user: null, master: { teams: [] } } });
['js/core/quyen.js', 'js/core/tien_ich.js', 'js/core/ma_ca.js', 'js/core/hang_muc.js', 'js/views/info.js', 'js/views/san_do.js'].forEach((f) => vm.runInContext(read(f), cl, { filename: f }));
const ve = (t, doi) => { cl.B = { days: Array.from({ length: 28 }, (_, i) => ({ date: '2027-02-' + String(i + 1).padStart(2, '0') })), tau: t };
  const h = vm.runInContext(`INFO.tau = []; tauRow(B, { code: '${doi}' })`, cl);
  return [...h.matchAll(/<span><b>([^<]*)<\/b>(?:<svg.*?#lv-do.*?<\/svg><b>([^<]*)<\/b>)?/g)].map((m) => [m[1], m[2] || '']); };
eq('Đội 2: ghi vị trí ở dải đang check hôm nay, dải đã xong / chưa tới và tàu đã kéo ra thì không', ve(cu, 'Đội 2').sort(), [['A002', '1L1/2L1'], ['A003', ''], ['A003', ''], ['A004', ''], ['D-ABCD', 'L3']]);
eq('Đội 1', ve(cu, 'Đội 1'), [['T001', 'Hangar 1']]);
eq('máy chủ cũ: chỉ tên tàu', ve(Object.assign({}, cu, { do: undefined }), 'Đội 1'), [['T001', '']]);
bayGio = Date.parse('2027-02-11T14:00:00+07:00');
eq('bản lưu trên máy quá 24 giờ (mất mạng): không ghi vị trí cũ', ve(cu, 'Đội 1'), [['T001', '']]);
['A662', 'VN-A662', ' a662 ', 'D-AIVB', 'VNA'].forEach((r) => eq('tauKey hai bên khớp: ' + r, vm.runInContext(`tauKey('${r}')`, cl), J(`tauKey_('${r}')`)));

const TEN = ['Hangar 1', '1L1/2L1', '3L1/4L1', '1L2/2L2', '3L2/4L2', 'L3', 'L4', 'L5', 'L6', 'Cắm đầu L3', 'Cắm đấu L5', '1T', '2T', '3T', '5T', '8T', '4D', '2D', '3D', '5D', '6D', '12V', '1H', '6T', '2H', '7T', '3H/23V',
  '20V', '16V Bãi Nổ Máy', '10T', '9T', '9H', '7V', '4T', 'Bãi rửa', '13V', '14V', '15V', '11T', '12T', '13T', '5V', '4V', '17S', '18S/19S/20S/21S', '22S', '1B'];
cl.TEN = TEN;
eq('mọi vị trí trong bảng đều có chỗ trên sơ đồ', vm.runInContext('TEN.filter((t) => !SD_CHO.some((c) => c[0] === sdKey(t)))', cl), []);
eq('không có hai ô đè nhau', vm.runInContext('SD_CHO.filter((a, i) => SD_CHO.some((b, k) => k > i && a[2] < b[2] + (b[4] || 76) && b[2] < a[2] + (a[4] || 76) && a[3] < b[3] + (b[5] || 62) && b[3] < a[3] + (a[5] || 62))).map((a) => a[1])', cl), []);
console.log(sai ? `${sai} chỗ sai` : `Vị trí đỗ: ${dung} kiểm tra đúng`);
process.exit(sai ? 1 : 0);
