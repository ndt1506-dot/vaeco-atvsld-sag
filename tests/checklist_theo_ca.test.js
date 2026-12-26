/* tests/checklist_theo_ca.test.js – Checklist theo ca (v4.9): app (js/core/hang_muc.js) phải khớp máy chủ (apps-script/).
 * Chạy: node tests/checklist_theo_ca.test.js   (không cần cài gì thêm, Node ≥ 18)
 * So danh mục hai bên, giờ ca của mọi mã, giờ mở / giờ khóa phiếu và các mốc nhắc trong ca (cả app lẫn máy chủ). Thoát mã 1 nếu có chỗ sai. */
'use strict';
process.env.TZ = 'Asia/Ho_Chi_Minh';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const ROOT = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
let pass = 0, fail = 0;
const eq = (name, a, b) => { const x = JSON.stringify(a), y = JSON.stringify(b); if (x === y) pass++; else { fail++; console.log(`SAI  ${name}\n     nhận ${x}\n     cần  ${y}`); } };

/* ---------- đồng hồ giả dùng chung ---------- */
let NOW = Date.now();
class FakeDate extends Date { constructor(...a) { if (a.length) super(...a); else super(NOW); } static now() { return NOW; } }
const at = (iso) => { NOW = new Date(iso + ':00+07:00').getTime(); return NOW; };

/* ---------- nạp máy chủ (dịch vụ Google thay bằng đồ giả) và app ---------- */
const stub = new Proxy(function () {}, { get: (t, k) => (k === Symbol.toPrimitive ? () => '' : stub), apply: () => stub, construct: () => stub });
const Utilities = { formatDate: (d, tz, f) => { const p = (n) => String(n).padStart(2, '0'); return f.replace('yyyy', d.getFullYear()).replace('MM', p(d.getMonth() + 1)).replace('dd', p(d.getDate())).replace('HH', p(d.getHours())).replace('H', d.getHours()).replace('mm', p(d.getMinutes())).replace('m', d.getMinutes()); } };
const sv = vm.createContext({ console, Date: FakeDate, Logger: { log() {} }, ContentService: stub, PropertiesService: stub, SpreadsheetApp: stub, DriveApp: stub,
  CacheService: stub, LockService: stub, ScriptApp: stub, Utilities, UrlFetchApp: stub, Session: stub });
fs.readdirSync(path.join(ROOT, 'apps-script')).filter((f) => f.endsWith('.gs')).sort().forEach((f) => vm.runInContext(read('apps-script/' + f), sv, { filename: f }));
const M = (e) => vm.runInContext(e, sv);
const cl = vm.createContext({ console, Date: FakeDate, S: { master: { version: '4.7.0', shifts: M('SHIFT_CODES') }, user: null }, document: {}, navigator: {} });
['js/core/quyen.js', 'js/core/tien_ich.js', 'js/core/ma_ca.js', 'js/core/hang_muc.js', 'js/lib/nhac_ca.js'].forEach((f) => vm.runInContext(read(f), cl, { filename: f }));
const A = (e) => vm.runInContext(e, cl);
const J = JSON.stringify;

/* 1. Danh mục hai bên giống hệt nhau, đủ số việc */
eq('danh mục app = SEED_ITEMS máy chủ', A('CHECKLIST'), M('SEED_ITEMS'));
const dem = (br, extra) => A('CHECKLIST').filter((x) => x[1] === br && (x[2] === 'P') === extra).reduce((n, x) => n + x[6].length, 0);
eq('số việc SAG / ATVSLĐ / phát sinh', [dem('SAG', false), dem('ATVSLD', false), dem('ATVSLD', true)], [33, 27, 8]);

/* 2. HANG_MUC kiểu cũ → dùng danh mục trong app; kiểu mới → theo máy chủ; mục riêng của đội giữ nguyên */
const n1 = A(`normItem({ item_id: 'SAG02', branch: 'SAG', team: '*', group: 'cũ', content: 'cũ', section: 'daily' })`);
eq('dòng cũ lấy nội dung mới', [n1.phase, n1.lines.length, n1.lines[0].id], ['D', 4, 'SAG02_1']);
const row = M('seedRow_(SEED_ITEMS[1])'); row.content = 'Một: việc a\nviệc b';
const n2 = A(`normItem(${J(row)})`);
eq('dòng mới theo máy chủ', [n2.phase, n2.lines.map((l) => l.text)], ['D', ['Một: việc a', 'việc b']]);
const n3 = A(`normItem({ item_id: 'SAGAB12CD', branch: 'SAG', team: 'Đội 5', group: 'x', content: 'dòng 1\\ndòng 2', section: 'daily' })`);
eq('mục riêng của đội', [n3.phase, n3.lines.length], ['G', 1]);
eq('nhãn tách riêng', A(`splitLabel('An toàn: tàu đã nối đất')`), { label: 'An toàn', text: 'tàu đã nối đất' });
eq('mã nhóm', [A(`groupIdOf('SAG02_1')`), M(`groupId_('SAG02_1')`), M(`groupId_('SAG02')`)], ['SAG02', 'SAG02', 'SAG02']);
A('CHECKLIST').forEach((x) => x[6].forEach((_, k) => { // mã ảnh gửi lên máy chủ phải hợp lệ
  const id = `FD_PC_20261225_D5_${x[1]}_VAE00001_${x[0]}_${k + 1}_${x[2]}`;
  if (!/^FD_PC_(\d{4})(\d{2})(\d{2})_([A-Z0-9]+)_(SAG|ATVSLD)_(VAE\d+)_[A-Za-z0-9_]+$/.test(id) || /^(FD_.+_[A-Z])_(\d+)$/.test(id)) eq('mã finding ' + id, 'sai', 'đúng');
}));

/* 3. Giờ ca và giờ khóa phiếu: mọi mã chấm công, hai bên như nhau */
for (const c of Object.keys(M('SHIFT_CODES')).concat('HC+C2_1', '')) {
  eq('giờ ca ' + c, A(`shiftSpan(${J(c)})`), M(`shiftSpan_(${J(c)})`));
  eq('giờ khóa ' + c, A(`phaseWindow({ shift_date: '2026-12-25', work_code: ${J(c)} }).close`), M(`fillClose_('2026-12-25', ${J(c)})`));
}
const mo = (code, start) => { const w = A(`phaseWindow({ shift_date: '2026-12-25', work_code: '${code}' }, ${J(start || '')})`); const f = (t) => (t === null ? null : new Date(t + 7 * 36e5).toISOString().slice(8, 16)); return [f(w.open.D), f(w.open.G), f(w.open.K), f(w.close)]; };
eq('HC', mo('HC'), ['25T00:00', '25T08:30', '25T12:30', '26T00:00']);
eq('HC + ca 2 nối liền', mo('HC+C2_2'), ['25T00:00', '25T08:30', '25T12:30', '26T00:00']);
eq('ca 3 22h-06h', mo('C3_1'), ['25T00:00', '25T23:00', '26T03:00', '26T07:00']);
eq('ca 18h-06h', mo('CC_5'), ['25T00:00', '25T19:00', '25T23:00', '26T07:00']);
eq('oncall chưa chấm', mo('OCC'), ['25T00:00', null, null, '26T00:00']);
eq('oncall đã chấm lúc 9:00', mo('OCC', '2026-12-25T02:00:00Z'), ['25T00:00', '25T10:00', '25T14:00', '26T00:00']);
A(`S.master.version = '4.6.0'`);
eq('máy chủ cũ, ca 3: mở kịp trước 24:00', mo('C3_1'), ['25T00:00', '25T23:00', '25T23:00', '26T00:00']);

/* 4. Máy chủ nhận / từ chối theo giờ */
const nhan = (code, luc) => { at(luc); return M(`dayRule_('2026-12-25', new Date().toISOString(), '${code}')`) === ''; };
eq('nhận phiếu', [nhan('HC', '2026-12-25T23:59'), nhan('HC', '2026-12-26T00:01'), nhan('C3_1', '2026-12-26T06:59'), nhan('C3_1', '2026-12-26T07:00'), nhan('HC', '2026-12-24T23:00')], [true, false, true, false, false]);

/* 5. Nhắc trong ca: quét mỗi 5 phút cả ngày, mỗi loại đúng một lần */
const nhac = (code, da_nop) => {
  const store = {}, out = [];
  sv.props_ = () => ({ getProperty: (k) => store[k] || null, setProperty: (k, v) => { store[k] = v; } });
  sv.needReplace_ = () => [];
  sv.asgBetween_ = (f, t) => ['2026-12-25'].filter((d) => d >= f && d <= t).map((d) => ({ asg_id: 'X', shift_date: d, team: 'Đội 5', branch: 'SAG', vaeco_id: 'VAE00001', work_code: code }));
  sv.phieuMap_ = () => (da_nop ? { X: { status: 'submitted' } } : {});
  sv.pushSend_ = (m) => { m.forEach((x) => out.push(new Date(NOW + 7 * 36e5).toISOString().slice(8, 16) + ' ' + x.title)); return { sent: m.length }; };
  for (let t = at('2026-12-25T00:02'); t < new Date('2026-12-26T12:00:00+07:00').getTime(); t += 5 * 60000) { NOW = t; M('shiftReminder()'); }
  return out;
};
eq('nhắc HC', nhac('HC'), ['25T07:32 Đã mở checklist đầu ca', '25T08:32 Đã mở checklist giữa ca', '25T12:32 Đã mở checklist cuối ca', '25T15:32 Còn 58 phút hết ca', '25T16:12 Còn 18 phút hết ca']);
eq('nhắc HC đã nộp', nhac('HC', true), []);
eq('nhắc ca 3 (qua nửa đêm)', nhac('C3_1'), ['25T21:32 Sắp vào ca C3_1 – SAG', '25T22:02 Đã mở checklist đầu ca', '25T23:02 Đã mở checklist giữa ca', '26T03:02 Đã mở checklist cuối ca', '26T05:02 Còn 58 phút hết ca', '26T05:42 Còn 18 phút hết ca']);
eq('nhắc oncall', nhac('OCC'), []);
/* App tự nhắc (nhac_ca.js) và máy chủ phải cùng mốc, mọi mã ca */
A(`S.master.version = '4.9.0'`);
Object.keys(M('SHIFT_CODES')).filter((c) => M('SHIFT_CODES')[c][0]).forEach((c) => {
  const app = A(`NHAC.marks({ shift_date: '2026-12-25', work_code: '${c}' })`).map((m) => m.kind + m.at).join();
  const start = new Date('2026-12-25T00:00:00+07:00').getTime(), seen = {};
  for (let m = 0; m < 2880; m++) M(`shiftRemindKinds_({ shift_date: '2026-12-25', work_code: '${c}' }, ${start + m * 60000})`).forEach((k) => { if (k !== 'T' && !seen[k]) seen[k] = start + m * 60000; });
  eq('mốc nhắc ' + c, app, 'DGCKR'.split('').filter((k) => seen[k]).map((k) => k + seen[k]).join());
});

console.log(`${pass} đúng, ${fail} sai`);
process.exit(fail ? 1 : 0);
