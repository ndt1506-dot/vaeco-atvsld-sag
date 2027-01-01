/* tests/phan_lich.test.js – Nạp file phân lịch tháng (web 4.15 / máy chủ 4.13): đọc .xlsx (hai form), lưu, chỉ P0 dùng được.
 * Chạy: node tests/phan_lich.test.js   (số tàu, số WP trong test đều bịa) */
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), zlib = require('zlib');
const { mayChu } = require('./phan_doi_theo_file.test.js');
const ROOT = path.join(__dirname, '..');
let dung = 0, sai = 0;
const eq = (ten, a, b) => { const x = JSON.stringify(a), y = JSON.stringify(b); if (x === y) dung++; else { sai++; console.log(`SAI  ${ten}\n     nhận ${x}\n     cần  ${y}`); } };

/* ---------- tạo file .xlsx giả ---------- */
function zip(files) {
  const loc = [], cen = []; let at = 0;
  Object.entries(files).forEach(([name, text], i) => {
    const n = Buffer.from(name), raw = Buffer.from(text), nen = i % 2 === 0, d = nen ? zlib.deflateRawSync(raw) : raw;
    const h = Buffer.alloc(30); h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(nen ? 8 : 0, 8); h.writeUInt32LE(d.length, 18); h.writeUInt32LE(raw.length, 22); h.writeUInt16LE(n.length, 26);
    const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(nen ? 8 : 0, 10); c.writeUInt32LE(d.length, 20); c.writeUInt32LE(raw.length, 24); c.writeUInt16LE(n.length, 28); c.writeUInt32LE(at, 42);
    loc.push(h, n, d); cen.push(c, n); at += 30 + n.length + d.length;
  });
  const cd = Buffer.concat(cen), e = Buffer.alloc(22); e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(Object.keys(files).length, 10); e.writeUInt32LE(cd.length, 12); e.writeUInt32LE(at, 16);
  const b = Buffer.concat([...loc, cd, e]); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length);
}
const A = (n) => { let s = ''; for (n++; n; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + (n - 1) % 26) + s; return s; };
const x = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
function xlsx(rows) {
  const ss = [];
  const sheet = rows.map((r, i) => `<row r="${i + 1}">${r.map((v, j) => (v === '' ? `<c r="${A(j)}${i + 1}" s="1"/>` : typeof v === 'number' ? `<c r="${A(j)}${i + 1}"><v>${v}</v></c>`
    : j % 2 ? `<c r="${A(j)}${i + 1}" t="s"><v>${ss.push(v) - 1}</v></c>` : `<c r="${A(j)}${i + 1}" t="inlineStr"><is><t xml:space="preserve">${x(v)}</t></is></c>`)).join('')}</row>`).join('');
  return zip({ 'xl/workbook.xml': '<workbook><sheets><sheet name="Bìa" sheetId="2" r:id="rId2"/><sheet name="Phan lich" sheetId="1" r:id="rId1"/></sheets></workbook>',
    'xl/_rels/workbook.xml.rels': '<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/><Relationship Target="/xl/worksheets/sheet2.xml" Id="rId2"/></Relationships>',
    'xl/worksheets/sheet1.xml': `<worksheet><sheetData>${sheet}</sheetData></worksheet>`, 'xl/worksheets/sheet2.xml': '<worksheet><sheetData/></worksheet>',
    'xl/sharedStrings.xml': `<sst>${ss.map((s) => `<si><r><t>${x(s.slice(0, 1))}</t></r><r><t>${x(s.slice(1))}</t></r></si>`).join('')}</sst>` });
}
const NG = Array.from({ length: 28 }, (_, i) => String(i + 1).padStart(2, '0'));
function bang(o = {}) {
  const row = (reg, wp, desc, ca, doi, ngay, diem) => [reg, wp, desc, 46419, 46421, ca, 'HVN', doi, ''].concat(NG.map((d) => ngay[d] || ''), [''], ['Đội 1', 'Đội 2', 'Chưa phân'].map((t) => (t === (doi || 'Chưa phân') && diem !== '' ? diem : '')));
  return [[o.title || 'PHÂN LỊCH ĐỘI THÁNG 2/2027'], ['Xuất bởi Admin · Bản nháp'], [],
    ['AC Reg.', 'WP No.', 'WP Desc.', 'Start Date\n(UTC+7)', 'End Date\n(UTC+7)', 'Ca', 'AC Opr.', 'Squad', ''].concat(NG.map((d) => `T2\n${d}/${o.thang || '02'}`), ['', 'Đội 1', 'Đội 2', 'Chưa phân']),
    row('T001', 'T001-CHK', 'ENG & <A>', 'Đêm', 'Đội 1', { '01': 'X' }, 1.4), row('T002', 'T002-CHK', 'C01', 'Ngày', 'Đội 2', { '02': 'X', '03': 'X*' }, 2),
    row('T003', 'T003-BASE', 'FORM', 'Ngày', '', { 28: '–' }, ''),
    ['Tổng điểm tháng', '', '', '', '', '', '', '', ''].concat(NG.map(() => ''), ['', 1.4, o.tong || 2, 0]), ['T999', 'dưới dòng tổng thì bỏ']];
}

/* ---------- nạp code app ---------- */
const cl = vm.createContext({ console, TextDecoder, DecompressionStream, Blob, Response, S: { user: null }, document: {}, navigator: {}, ROLES: ['P1', 'P2', 'P3', 'P4_SAG'] });
const doc = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
vm.runInContext(doc('js/core/tien_ich.js') + '\n' + doc('js/lib/doc_xlsx.js'), cl);
const doi = async (buf) => { cl.__b = buf; return vm.runInContext('readXlsx(__b).then(parsePhanLich)', cl); };
const loi = async (buf) => { try { await doi(buf); return ''; } catch (e) { return e.message; } };

(async () => {
  /* 1. Đọc file */
  const d = await doi(xlsx(bang()));
  eq('tháng', [d.month, d.rows.length], ['2027-02', 3]);
  eq('dòng đầu', d.rows[0], { reg: 'T001', wp: 'T001-CHK', desc: 'ENG & <A>', start: '2027-02-01', end: '2027-02-03', ca: 'Đêm', opr: 'HVN', squad: 'Đội 1', points: 1.4, days: [['01', 'X']] });
  eq('ký hiệu ngày', [d.rows[1].days, d.rows[2].days, d.rows[2].squad, d.rows[2].points], [[['02', 'X'], ['03', 'X*']], [['28', '–']], '', '']);
  eq('chỉ cảnh báo bản nháp', d.warn.length, 1);
  eq('tổng điểm lệch thì cảnh báo', (await doi(xlsx(bang({ tong: 5 })))).warn.length, 2);
  eq('cột ngày khác tháng tiêu đề', /cột ngày là tháng 03/.test(await loi(xlsx(bang({ thang: '03' })))), true);
  eq('file Excel khác', /AC Reg/.test(await loi(xlsx([['Bảng chấm công'], ['a', 'b']]))), true);
  eq('không phải Excel', /không phải file Excel/.test(await loi(new ArrayBuffer(100))), true);

  /* 1b. Form "Lịch khoán định kỳ" (web 4.18.4) */
  const khoan = (o = {}) => {
    const row = (reg, type, tu, den, ext, doi, ngay, diem, ghi) => [reg, type, '2.Check', tu, den, 'N/A', ext, '', '', '', doi, ''].concat(NG.map((n) => ngay[n] || ''), [''], ['Đội 1', 'Đội 2', 'Đội 3'].map((t) => (diem || {})[t] || ''), [ghi || '']);
    const het = Object.fromEntries(NG.map((n) => [n, 'E']));
    return [['Lịch khoán định kỳ'], [], ['Tháng', o.thang || 2], ['Năm', 2027], [11, '', '', 'Schedule'],
      ['A/C Reg.', 'Check Type', 'ĐK/ BQDB', 'From', 'To', 'T-off', 'Ext to', 'Total Days', 'Time Progress', 'Status', 'Squad', ''].concat(NG.map((n, i) => 46419 + i), [''], ['Đội 1', 'Đội 2', 'Đội 3'], ['Ghi chú']),
      row('', 'PHASE CHECK CA3', '', '', '', '', { '01': 1, '02': 1 }, { 'Đội 1': 1.4, 'Đội 2': 2.8 }),
      row('T101', 'BQDB', 46300, 46302, 46752, 'Đội 1', het), row('VJ T102', 'C02', 46419, 46421, '', 'Đội 1', { '01': 'x', '02': 'x', '03': 'x' }, { 'Đội 1': 3.3 }, 'Làm 02 ca'),
      row('D-TIVB', 'C2', 46418, 46420, 46422, 'Đội 2', { '01': 'x', '02': 'x', '03': 'E', '04': 'E' }, { 'Đội 2': 2 }), row('T103', 'BQDB', 46000, 46002, 46418, 'Đội 3', {}),
      row('WO ', 'SLOT CHO WO', '', '', '', 'Đội 1', {}), row('T350', 'PVBD', '', '', '', '', {}), row('', 'NL trung bình ngày', '', '', '', '', { '01': 5 }),
      Array(12).fill('').concat([7, 7]), Array(40).fill('').concat(['Tổng điểm Hangar Slot từng đơn vị', 4.7, o.tong || 4.8, 0])];
  };
  const k = await doi(xlsx(khoan()));
  eq('form khoán: tháng, tàu', [k.month, k.rows.map((r) => [r.reg, r.wp, r.opr, r.squad, r.points, r.days.length])], ['2027-02', [['', 'PHASE CHECK CA3', '', 'Đội 1', 1.4, 0], ['', 'PHASE CHECK CA3', '', 'Đội 2', 2.8, 0],
    ['T101', '', '', 'Đội 1', '', 28], ['T102', '', 'VJ', 'Đội 1', 3.3, 3], ['D-TIVB', '', '', 'Đội 2', 2, 4]]]);
  eq('form khoán: một dòng đầy đủ', k.rows[3], { reg: 'T102', wp: '', desc: 'C02 · Làm 02 ca', start: '2027-02-01', end: '2027-02-03', ca: '', opr: 'VJ', squad: 'Đội 1', points: 3.3, days: [['01', 'X'], ['02', 'X'], ['03', 'X']] });
  eq('form khoán: kéo dài thì lấy ngày Ext to', [k.rows[4].start, k.rows[4].end, k.rows[4].days[3]], ['2027-01-31', '2027-02-04', ['04', 'E']]);
  eq('form khoán: chỉ báo dòng không có số tàu', k.warn.map((w) => w.slice(0, 15)), ['PHASE CHECK CA3']);
  eq('form khoán: tổng điểm lệch', (await doi(xlsx(khoan({ tong: 9 })))).warn.length, 2);
  eq('form khoán: ô Tháng khác cột ngày', /cột ngày là tháng 02\/2027/.test(await loi(xlsx(khoan({ thang: 3 })))), true);

  /* 2. Máy chủ: chỉ P0 */
  const s = mayChu({ cfg: { PHAN_LICH: [], PHAN_LICH_NAP: [], AUDIT_LOG: [] } }, '2027-02-10T10:00:00+07:00');
  s.run('json_ = (o) => o; 0');
  const goi = (me, body) => { s.run(`auth_ = () => (${me}); 0`); return s.run(`doPost({ postData: { contents: ${JSON.stringify(JSON.stringify(Object.assign({ cv: '4.15.0' }, body)))} } })`); };
  const P0 = 'superUser_()', nguoi = (r) => `({ vaeco_id: 'VAE00001', full_name: 'Thử', team: 'Đội 1', role: '${r}' })`;
  const luu = (them) => Object.assign({ action: 'savePhanLich', file_name: 'thu.xlsx', title: d.title, note: d.note, month: d.month, rows: d.rows }, them);
  ['P1', 'P2', 'P3', 'P4_SAG'].forEach((r) => ['phanLich', 'savePhanLich'].forEach((a) => eq(`${r} bị chặn ở ${a}`, goi(nguoi(r), luu({ action: a })).code, 'FORBIDDEN')));
  eq('bị chặn thì không ghi gì', s.rows('cfg', 'PHAN_LICH').length, 0);
  eq('chỉ P0 có cờ p0', [s.run('publicUser_(superUser_()).p0'), s.run(`'p0' in publicUser_(${nguoi('P1')})`)], [true, false]);
  const j = goi(P0, luu());
  eq('lưu rồi đọc lại đúng như file', [j.ok, j.month, j.rows], [true, '2027-02', d.rows]);
  goi(P0, luu({ month: '2027-01' }));
  eq('nạp lại tháng 2 ít dòng hơn', goi(P0, luu({ rows: d.rows.slice(1, 2) })).rows, d.rows.slice(1, 2));
  eq('tháng 1 giữ nguyên', goi(P0, { action: 'phanLich', month: '2027-01' }).rows, d.rows);
  eq('mặc định là tháng này', [goi(P0, { action: 'phanLich' }).month, goi(P0, { action: 'phanLich' }).months.map((m) => [m.month, m.count])], ['2027-02', [['2027-02', 1], ['2027-01', 3]]]);
  eq('ngày sai bị từ chối', goi(P0, luu({ rows: [{ reg: 'T1', days: [['30', 'X']] }] })).ok, false);
  eq('dữ liệu cũ còn nguyên sau khi bị từ chối', goi(P0, { action: 'phanLich' }).rows.length, 1);

  /* 2b. Dải tàu ở Thông tin chung (máy chủ 4.15): đúng đội được xem, bỏ gói chưa phân đội và ngày ghi "–" */
  const tau = (tu, den, me) => JSON.parse(s.run(`JSON.stringify(tauBetween_('${tu}', '${den}', viewTeams_(${me}, 'ALL')))`));
  goi(P0, luu({ rows: d.rows.concat({ reg: 'T004', wp: 'T004-CHK', squad: 'Đội 2', ca: 'Ngày', days: [['27', 'X'], ['28', '–']] }) }));
  const gon = (t) => t.rows.map((r) => [r.team, r.reg, r.days]);
  eq('lãnh đạo thấy mọi đội', gon(tau('2027-02-01', '2027-02-28', P0)), [['Đội 1', 'T001', ['2027-02-01']], ['Đội 2', 'T002', ['2027-02-02', '2027-02-03']], ['Đội 2', 'T004', ['2027-02-27']]]);
  ['P2', 'P3', 'P4_SAG'].forEach((r) => eq(`${r} Đội 1 chỉ thấy tàu Đội 1`, gon(tau('2027-02-01', '2027-02-28', nguoi(r))), [['Đội 1', 'T001', ['2027-02-01']]]));
  eq('chỉ trả ngày trong khoảng đang xem', gon(tau('2027-02-03', '2027-02-09', P0)), [['Đội 2', 'T002', ['2027-02-03']]]);
  eq('tháng chưa nạp thì không có trong months', [tau('2027-02-22', '2027-03-07', P0).months, tau('2027-04-01', '2027-04-30', P0)], [['2027-02'], { months: [], rows: [], gop: {} }]);

  /* 2c. Đội tạm gộp (SETTINGS tau_gop, máy chủ 4.15.1): tàu ghi Đội 1 hiện ở Đội 2 */
  const gop = (v) => s.run(`setSetting_('tau_gop', '${v}'); delete MEMO.settings`);
  const nguon = (t) => t.rows.map((r) => [r.team, r.reg, r.src || '', r.days.length]);
  gop('Đội 1>Đội 2');
  eq('gộp: tàu chuyển sang đội kia, có ghi đội gốc', nguon(tau('2027-02-01', '2027-02-28', P0)), [['Đội 2', 'T001', 'Đội 1', 1], ['Đội 2', 'T002', '', 2], ['Đội 2', 'T004', '', 1]]);
  eq('gộp: người Đội 1 không còn thấy tàu ở đội mình, app biết đội nào đang gộp', [tau('2027-02-01', '2027-02-28', nguoi('P3')).rows, tau('2027-02-01', '2027-02-28', nguoi('P3')).gop], [[], { 'Đội 1': 'Đội 2' }]);
  gop('Đội 2>Đội 1 2027-02-03 2027-02-10');
  eq('gộp có ngày: chỉ đổi trong khoảng đó', nguon(tau('2027-02-01', '2027-02-28', P0)), [['Đội 1', 'T001', '', 1], ['Đội 2', 'T002', '', 1], ['Đội 1', 'T002', 'Đội 2', 1], ['Đội 2', 'T004', '', 1]]);
  eq('gộp ngoài khoảng đang xem thì không tính', tau('2027-02-20', '2027-02-28', P0).gop, {});
  gop('');
  eq('để trống thì như cũ', nguon(tau('2027-02-01', '2027-02-28', P0)).map((r) => r[0]), ['Đội 1', 'Đội 2', 'Đội 2']);

  eq('form khoán: lưu rồi đọc lại đúng như file', goi(P0, luu({ month: '2027-03', rows: k.rows })).rows, k.rows);

  /* 3. App: chỉ P0 thấy mục */
  const nav = doc('js/core/dieu_huong.js');
  vm.runInContext(nav.match(/const NAV = \[[\s\S]*?\n\];/)[0] + '\n' + nav.match(/function navItems\(\).*$/m)[0], cl);
  const thay = (u) => { cl.S.user = u; return vm.runInContext("navItems().some((n) => n.v === 'lich')", cl); };
  eq('mục trên thanh điều hướng', [thay({ role: 'P1', p0: true }), thay({ role: 'P1' }), thay({ role: 'P2' }), thay({ role: 'P4_SAG' })], [true, false, false, false]);

  console.log(sai ? `${sai} chỗ sai` : `Phân lịch: ${dung} kiểm tra đúng`);
  process.exit(sai ? 1 : 0);
})();
