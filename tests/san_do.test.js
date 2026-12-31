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
/** Tab sơ đồ: nhãn Squad quanh Hangar 2, bảng check ở bên phải (dòng đợt hai nằm chung ô) */
const ve0 = () => { const v = Array.from({ length: 36 }, () => Array(86).fill('')), dat = (r, c, x) => { v[r][c] = x; };
  ['ITEM', 'A/C REG.', 'CHECK TYPE', 'CHECK DURATION', '', 'SQUAD'].forEach((x, i) => dat(1, 80 + i, x)); dat(2, 83, 'START'); dat(2, 84, 'FINISH');
  [['1', 'T001', 'T001-CHK\nBQDB 01 Mo', '08:00\n09/02/27\n25/01/27', '22:00\n12/02/27', 'Squad 2'], ['', '', '', '', '', ''], ['2', 'D-ABCD', 'X_1', '08:00\n10/02/27', '21:00\n16/02/2027', 'Squad 5'], ['3', 'A777', 'BQDB', '08:00\n30/06/26', '', 'Squad 3']]
    .forEach((d, r) => d.forEach((x, i) => dat(3 + r, 80 + i, x)));
  dat(17, 0, 'Squad 2'); dat(32, 37, 'HANGAR 2'); dat(25, 56, 'Squad 1'); dat(31, 56, 'Squad 3'); dat(29, 23, 'Squad 4'); dat(34, 27, 'Squad 2'); dat(34, 42, 'Squad 6'); dat(34, 47, 'Squad 5');
  return v; };
const goi = (reg, squad, tu, den) => ({ month: '2027-02', stt: 1, reg, wp: reg + '-CHK', wp_desc: '', start_date: `2027-02-${tu}`, end_date: `2027-02-${den}`, ca: 'Ngày', opr: 'HVN', squad, points: 1,
  days: Array.from({ length: den - tu + 1 }, (_, i) => String(+tu + i).padStart(2, '0') + 'X').join(' ') });
const HEAD = ['month', 'stt', 'reg', 'wp', 'wp_desc', 'start_date', 'end_date', 'ca', 'opr', 'squad', 'points', 'days'];
const dong = [goi('T001', 'Đội 1', '09', '12'), goi('A002', 'Đội 2', '08', '10'), goi('D-ABCD', 'Đội 2', '10', '14'), goi('D-ABCD', 'Đội 2', '15', '16'), goi('A003', 'Đội 2', '01', '05'), goi('A003', 'Đội 2', '20', '22'), goi('A004', 'Đội 2', '09', '11')];
const s = mayChu({ cfg: { PHAN_LICH: [HEAD].concat(dong.map((o) => HEAD.map((h) => o[h]))), PHAN_LICH_NAP: [['month', 'file_name', 'title', 'note', 'count', 'by', 'at'], ['2027-02', 'x', '', '', 6, '', '']], AUDIT_LOG: [], SETTINGS: [['key', 'value', 'note']] },
  bai: { 'PSM - Details': bang(), 'PSM - Drawing': ve0() } }, '2027-02-10T04:59:00+07:00');
const J = (e) => JSON.parse(s.run(`JSON.stringify(${e})`));
const tau = (doi) => J(`tauBetween_('2027-02-01', '2027-02-28', ${doi ? `['${doi}']` : 'null'})`);

eq('chưa đặt san_do_id: tắt, app nhận như cũ', [J("docSanDo_()").skipped !== undefined, 'do' in tau()], [true, false]);
s.run("setSetting_('san_do_id', 'bai')");
eq('4:59 chưa quét', J('quetSanDo()').skipped, 'Ngoài giờ');
s.at('2027-02-10T05:00:00+07:00');
eq('5:00 quét', J('quetSanDo()'), { ok: true, tau: 4 });
eq('đọc đúng: khu không có chỗ đỗ, VN-, gạch nối, tàu ở hai chỗ, bỏ INOP và tàu đã kéo ra', (({ at, vt }) => ({ at, vt }))(tau().do), { at: '2027-02-10T05:00:00+07:00', vt: { T001: 'Hangar 1', A002: '1L1/2L1', DABCD: 'L3', A003: '3H/23V, 9H' } });
eq('sơ đồ: mọi chỗ có tàu và chỗ khóa', [tau('Đội 1').do.cho[0], tau().do.cho.map((c) => c[0] + ' ' + c[1])], [['Hangar 1', 'T001', 'Base', '25/12', 'thử'], ['Hangar 1 T001', '1L1/2L1 VN-A002', 'L3 D-ABCD', '1T INOP', '3H/23V A003', '9H A003']]);
const LICH = [['T001', 'Đội 2', '2027-02-09', '2027-02-12', 'T001-CHK', '08:00', '22:00'], ['T001', 'Đội 2', '2027-01-25', '', 'BQDB 01 Mo', '08:00', ''], ['D-ABCD', 'Đội 5', '2027-02-10', '2027-02-16', 'X_1', '08:00', '21:00'], ['A777', 'Đội 3', '2026-06-30', '', 'BQDB', '08:00', '']];
eq('thời gian check và đội lấy ở bảng check của tab sơ đồ', tau('Đội 1').do.lich, LICH);
eq('chỗ phòng DOC các đội quanh Hangar 2', tau().do.doc, { trai: ['Đội 4'], phai: ['Đội 1', 'Đội 3'], duoi: ['Đội 2', 'Đội 6', 'Đội 5'] });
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
s.ss.bai.sh['PSM - Drawing'].v = [['đổi kiểu']];
eq('tab sơ đồ đổi kiểu: vị trí vẫn cập nhật, check và DOC giữ bản cũ', [J('quetSanDo()').ok, tau().do.lich.length, tau().do.doc.trai], [true, 4, ['Đội 4']]);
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
bayGio = Date.parse('2027-02-10T13:30:00+07:00'); cl.DO = cu.do;
eq('đang check: có ngày kết thúc và chưa qua', vm.runInContext('sdDoc(DO).filter((t) => t.check).map((t) => t.reg)', cl), ['T001', 'D-ABCD']);
eq('DOC: đủ phòng, đúng tàu của đội, Hangar 1 theo tàu đang đỗ', [...vm.runInContext('sdDocs(sdDoc(DO), DO)', cl).matchAll(/<title>([^<]*)|y="475"[^>]*>([^<]*)/g)].map((m) => m[1] || m[2]),
  ['DOC Đội 4: không có tàu', 'DOC Đội 1: không có tàu', 'DOC Đội 3: A777', 'DOC Đội 2: T001', 'DOC Đội 6: không có tàu', 'DOC Đội 5: D-ABCD', 'DOC Đội 2']);
eq('mọi vị trí trong bảng đều có chỗ trên sơ đồ', vm.runInContext('TEN.filter((t) => !SD_CHO.some((c) => c[0] === sdKey(t)))', cl), []);
eq('không có hai ô đè nhau', vm.runInContext('SD_CHO.filter((a, i) => SD_CHO.some((b, k) => k > i && a[2] < b[2] + (b[4] || 76) && b[2] < a[2] + (a[4] || 76) && a[3] < b[3] + (b[5] || 62) && b[3] < a[3] + (a[5] || 62))).map((a) => a[1])', cl), []);
const nhin = (v, w, h) => { cl.V = [v, w, h]; const n = vm.runInContext('sdNhin(...V)', cl); return ['x', 'y', 'w', 'h'].map((k) => Math.round(n[k])); };
eq('mở ra thấy trọn sân đỗ, khung máy tính và khung vuông điện thoại', [nhin({ x: 0, y: 0, k: 1 }, 1018, 746), nhin({ x: 50, y: 50, k: .2 }, 360, 360)], [[0, 0, 1018, 746], [0, -136, 1018, 1018]]);
eq('phóng to: không kéo ra ngoài sân đỗ', [nhin({ x: 9999, y: -50, k: 2 }, 1018, 746), nhin({ x: 0, y: 0, k: 99 }, 1018, 746)[2]], [[509, 0, 509, 373], 170]);
console.log(sai ? `${sai} chỗ sai` : `Vị trí đỗ: ${dung} kiểm tra đúng`);
process.exit(sai ? 1 : 0);
