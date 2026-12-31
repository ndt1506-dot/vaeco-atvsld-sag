/* tests/phan_doi_theo_file.test.js – Đội theo file danh sách lao động, lịch đi làm theo bảng chấm công, quét 0h mỗi ngày một lần (máy chủ 4.12).
 * Chạy: node tests/phan_doi_theo_file.test.js   (người và mã trong test đều bịa) */
'use strict';
process.env.TZ = 'Asia/Ho_Chi_Minh';
const fs = require('fs'), path = require('path'), vm = require('vm');
const ROOT = path.join(__dirname, '..');

/* ---------- Google Sheets giả trong bộ nhớ ---------- */
class Sheet {
  constructor(v) { this.v = v.map((r) => r.slice()); }
  getLastRow() { let n = this.v.length; while (n && !(this.v[n - 1] || []).some((c) => c !== '' && c != null)) n--; return n; }
  getLastColumn() { return this.v.reduce((m, r) => Math.max(m, (r || []).length), 0); }
  getRange(r, c, h = 1, w = 1) {
    const me = this, o = {};
    const get = () => Array.from({ length: h }, (_, i) => Array.from({ length: w }, (_, j) => { const x = (me.v[r - 1 + i] || [])[c - 1 + j]; return x == null ? '' : x; }));
    ['setFontWeight', 'setBackground', 'setFontColor', 'setNumberFormat'].forEach((k) => { o[k] = () => o; });
    return Object.assign(o, { getValues: get, getDisplayValues: () => get().map((x) => x.map(String)),
      setValues(a) { // Google Sheets thật báo lỗi khi dữ liệu không vừa khít vùng ghi
        const lech = a.find((row) => row.length !== w);
        if (a.length !== h || lech) throw new Error(`Số ${lech ? 'cột' : 'hàng'} trong dữ liệu không khớp với dải ô. Dữ liệu có ${lech ? lech.length : a.length} nhưng dải ô có ${lech ? w : h}.`);
        a.forEach((row, i) => { const t = me.v[r - 1 + i] = me.v[r - 1 + i] || []; row.forEach((x, j) => { t[c - 1 + j] = String(x == null ? '' : x).replace(/^'/, ''); }); }); return o; },
      clearContent() { for (let i = 0; i < h; i++) if (me.v[r - 1 + i]) for (let j = 0; j < w; j++) me.v[r - 1 + i][c - 1 + j] = ''; return o; } });
  }
  getDataRange() { return this.getRange(1, 1, Math.max(this.getLastRow(), 1), Math.max(this.getLastColumn(), 1)); }
  appendRow(a) { this.v[this.getLastRow()] = a.map(String); }
  clearContents() { this.v = []; }
  setFrozenRows() {} setFrozenColumns() {}
}
function mayChu(books, now) {
  const props = { V3_CONFIG_ID: 'cfg' }, trig = [];
  let NOW = new Date(now).getTime();
  class D extends Date { constructor(...a) { if (a.length) super(...a); else super(NOW); } static now() { return NOW; } }
  const ss = {};
  Object.keys(books).forEach((id) => {
    const sh = {}; Object.keys(books[id]).forEach((n) => { sh[n] = new Sheet(books[id][n]); });
    ss[id] = { sh, getSheetByName: (n) => sh[n] || null, insertSheet: (n) => (sh[n] = new Sheet([])), getSheets: () => Object.values(sh) };
  });
  const p2 = (n) => String(n).padStart(2, '0');
  const ctx = vm.createContext({ console, Date: D, Logger: { log() {} },
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => (k in props ? props[k] : null), setProperty: (k, v) => { props[k] = String(v); }, deleteProperty: (k) => { delete props[k]; } }) },
    CacheService: { getScriptCache: () => ({ get: () => null, getAll: () => ({}), put() {}, putAll() {}, remove() {}, removeAll() {} }) },
    LockService: { getScriptLock: () => ({ waitLock() {}, tryLock: () => true, releaseLock() {} }) },
    SpreadsheetApp: { openById: (id) => { if (!ss[id]) throw new Error('Không mở được ' + id); return ss[id]; } },
    Utilities: { formatDate: (d, tz, f) => f.replace("'T'", 'T').replace('yyyy', d.getFullYear()).replace('MM', p2(d.getMonth() + 1)).replace('dd', p2(d.getDate())).replace('HH', p2(d.getHours())).replace('mm', p2(d.getMinutes())).replace('ss', p2(d.getSeconds())).replace('XXX', '+07:00') },
    ScriptApp: { getProjectTriggers: () => trig.map((o) => ({ o, getHandlerFunction: () => o.fn })), deleteTrigger: (t) => trig.splice(trig.indexOf(t.o), 1),
      newTrigger: (fn) => { const o = { fn }, b = {}; ['timeBased', 'everyDays', 'atHour', 'nearMinute', 'inTimezone', 'everyMinutes', 'at'].forEach((k) => { b[k] = (x) => { if (x !== undefined) o[k] = x; return b; }; }); b.create = () => trig.push(o); return b; } } });
  const dir = path.join(ROOT, 'apps-script');
  fs.readdirSync(dir).filter((f) => f.endsWith('.gs')).sort().forEach((f) => vm.runInContext(fs.readFileSync(path.join(dir, f), 'utf8'), ctx, { filename: f }));
  const run = (e) => { vm.runInContext("Object.keys(MEMO).forEach((k) => { delete MEMO[k]; })", ctx); return vm.runInContext(e, ctx); };
  const rows = (id, tab) => { const v = ss[id].sh[tab].v, h = v[0]; return v.slice(1).filter((r) => r && r[0]).map((r) => { const o = {}; h.forEach((k, i) => { o[k] = r[i] || ''; }); return o; }); };
  return { run, rows, ss, props, trig, at: (t) => { NOW = new Date(t).getTime(); } };
}
module.exports = { mayChu };
if (require.main !== module) return;

let dung = 0, sai = 0;
const eq = (ten, a, b) => { const x = JSON.stringify(a), y = JSON.stringify(b); if (x === y) dung++; else { sai++; console.log(`SAI  ${ten}\n     nhận ${x}\n     cần  ${y}`); } };

const id = (n) => 'VAE' + String(n).padStart(5, '0');
const bcc = (list) => [['Tháng', '12'], ['Năm', '2026'], ['STT', 'Mã VAECO', 'Họ và Tên', 'Tổ'].concat(Array.from({ length: 31 }, (_, i) => String(i + 1)))]
  .concat(list.map((p, i) => [String(i + 1), id(p[0]), 'Người ' + p[0], p[1]].concat(Array.from({ length: 31 }, (_, d) => p[2](d + 1)))));
const lam = () => 'HC', nghi = () => 'OFF', den22 = (d) => (d <= 22 ? 'HC' : ''), tu23 = (d) => (d >= 23 ? 'C2_1' : '');
const link = (s) => s.padEnd(30, 'x');
const dong = Array.from({ length: 110 }, (_, i) => 1000 + i); // đủ đông để qua ngưỡng 100 người
const goc = [[1, 'Đội 1'], [2, 'Đội 1'], [3, 'Đội 4'], [4, 'Đội SCCT'], [5, 'PKT'], [6, 'Đội 5'], [7, 'Đội 1'], [8, 'Đội 2'], [9, 'MCC', 'Đội 2', '01/01/2026', '31/12/2026']].concat(dong.map((n) => [n, 'Đội 5']));
const lc = [ // mã, từ, đến, đơn vị đến
  [1, '15/11/2026', '', 'Đội 4'], [2, '15/11/2026', '', 'Đội 4'], [2, '1/12/2026', '31/12/2026', 'Đội 5'], [3, '15/11/2026', '', 'Đội 3'],
  [4, '01/12/2026', '31/12/2026', 'Đội 4'], [5, '20/10/2026', '20/01/2027', 'TCNL'], [6, '21/10/2026', '21/01/2027', 'PKT'], [6, '01/11/2026', '30/11/2026', 'PKT'],
  [8, '01/01/2027', 'TBD', 'Đội 6']];
const user = (n, team, role, them) => Object.assign({ vaeco_id: id(n), full_name: 'Người ' + n, team, role, active: 'TRUE', manual: 'FALSE', month_seen: '2026-12' }, them);
const dau = ['vaeco_id', 'full_name', 'team', 'to', 'role', 'active', 'manual', 'month_seen', 'mgr_teams', 'home_team'];
const users = [user(1, 'Đội 1', 'P2', { to: '128', mgr_teams: 'Đội 4' }), user(2, 'Đội 5', 'P4_SAG'), user(3, 'Đội 6', 'P4_SAG'), user(4, 'SCCT', 'P3'), user(5, 'PKT', 'P3'), user(6, 'Đội 5', 'P4_SAG'), user(7, 'Đội 1', 'P4_SAG'), user(8, 'Đội 5', 'P4_SAG')];
const books = () => ({
  cfg: { SETTINGS: [['key', 'value', 'note'], ['linkbcc_id', 'lk', ''], ['nhan_su_id', 'ns', ''], ['scan_teams', 'Đội 1, Đội 3, Đội 4, Đội 5, Đội 6', '']],
    USERS: [dau].concat(users.map((u) => dau.map((k) => u[k] || ''))), PHAN_CAP: [['vaeco_id', 'full_name', 'team', 'role'], [id(1), 'Người 1', 'Đội 1', 'P2'], [id(4), 'Người 4', 'SCCT', 'P3']] },
  lk: { LINKBCC: [['Đội', 'Lẻ', 'Chẵn']].concat([1, 3, 4, 5, 6].map((n) => ['ĐỘI ' + n, link('le' + n), link('chan' + n)])) },
  ns: { 'DS HAN Base (Current)': [['DANH SÁCH'], ['STT', 'Mã VAECO', 'Họ và tên', 'Đơn vị gốc', 'Đơn vị hiện tại', 'From', 'To']].concat(goc.map((g, i) => [String(i), id(g[0]), 'Người ' + g[0], g[1], g[2] || g[1], g[3] || '', g[4] || ''])),
    'Luân chuyển nội bộ': [['STT', 'Mã NV', 'From', 'To', 'Đơn vị tăng cường\n (Đơn vị đến)']].concat(lc.map((r) => ['', id(r[0]), r[1], r[2], r[3]]), [['', '', '', '', '']]) },
  [link('chan1')]: { 'Bảng chấm công': bcc([[1, '128', lam], [2, '34', lam], [7, 'AVI', lam]]) },
  [link('chan3')]: { 'Bảng chấm công': bcc([[3, '', den22]]) },
  [link('chan4')]: { 'Bảng chấm công': bcc([[1, '', nghi], [4, '', lam]]) },
  [link('chan5')]: { 'Bảng chấm công': bcc([[2, '128', nghi], [5, '', lam], [6, '567', lam]].concat(dong.map((n) => [n, '34', lam]))) },
  [link('chan6')]: { 'Bảng chấm công': bcc([[3, 'AVI', tu23]]) },
  t12: { NHAN_VIEN: [], NGUON: [], PHAN_CONG: [], PHIEU: [] },
});

/* 1. Đọc file: ai ở đội nào, vào ngày nào */
let s = mayChu(books(), '2026-12-29T10:00:00+07:00');
const o = (n, ngay) => s.run(`(() => { const r = roster_('${ngay}')['${id(n)}']; return [r.team, r.base, r.temp]; })()`);
eq('chuyển hẳn', o(1, '2026-12-29'), ['Đội 4', 'Đội 1', false]);
eq('chưa đến ngày chuyển', o(1, '2026-11-14'), ['Đội 1', 'Đội 1', false]);
eq('tăng cường có hạn', o(4, '2026-12-31'), ['Đội 4', 'SCCT', true]);
eq('hết hạn tăng cường → về đội gốc', o(4, '2027-01-01'), ['SCCT', 'SCCT', false]);
eq('hết hạn nhưng trước đó đã chuyển hẳn', [o(2, '2026-12-31'), o(2, '2027-01-01')], [['Đội 5', 'Đội 1', true], ['Đội 4', 'Đội 1', false]]);
eq('ra ngoài trung tâm', o(5, '2026-12-29'), ['', 'PKT', true]);
eq('dòng dưới hết hạn, dòng trên có hạn → đội gốc như file', o(6, '2026-12-29'), ['Đội 5', 'Đội 5', false]);
eq('dòng ghi trước cho tháng sau, To = TBD', [o(8, '2026-12-31')[0], o(8, '2027-01-01')], ['Đội 2', ['Đội 6', 'Đội 2', false]]);
eq('người đơn vị khác sang học, gõ thẳng ở tab danh sách', [o(9, '2026-12-29')[0], o(9, '2027-01-01')[0]], ['Đội 2', '']);

/* 2. Quét: mỗi người một đội theo file, lịch theo bảng chấm công */
s.props['V3_MONTH_2026-12'] = 't12';
s.run('dailyRefresh()');
const nv = s.rows('t12', 'NHAN_VIEN'), cua = (n) => nv.filter((r) => r['Mã VAECO'] === id(n));
const nguoi = (n) => cua(n).map((r) => [r['Đội'], r['Vai trò'], r['01/12/26'], r['30/12/26']]);
eq('bảng đội cũ còn chấm công cũng không kéo về', nguoi(1), [['Đội 4', 'Chính', 'OFF', 'OFF']]);
eq('lịch lấy ở bảng của đội theo file', nguoi(2), [['Đội 5', 'Tạm thời', 'OFF', 'OFF']]);
eq('bảng của đội để trống → lấy lịch ở bảng khác', nguoi(3), [['Đội 3', 'Chính', 'HC', 'C2_1']]);
eq('ngoài trung tâm → không vào danh sách', nguoi(5), []);
const u = (n) => { const r = s.rows('cfg', 'USERS').find((x) => x.vaeco_id === id(n)); return [r.team, r.role, r.mgr_teams, r.home_team]; };
eq('P2 theo đội mới, giữ cấp', u(1), ['Đội 4', 'P2', '', '']);
eq('P3 tăng cường nhớ đội gốc', u(4), ['Đội 4', 'P3', '', 'SCCT']);
eq('ngoài trung tâm: tài khoản giữ nguyên', u(5), ['PKT', 'P3', '', '']);
eq('không có ở bảng chấm công nào vẫn đúng đội', u(8), ['Đội 2', 'P4_SAG', '', '']);
eq('giữ zone cũ khi bảng đội mới chưa ghi', s.rows('cfg', 'USERS')[0].to, '128');
s.run('applyPhanCap_()');
eq('nạp PHAN_CAP không kéo về đội cũ', u(1), ['Đội 4', 'P2', '', '']);

/* 3. Một ngày quét một lần, lúc 0h */
s.trig.push({ fn: 'dailyRefresh', atHour: 12 }, { fn: 'dailyRefresh', atHour: 23 }, { fn: 'shiftReminder' });
s.run('datLichQuet()');
eq('lịch quét', s.trig, [{ fn: 'shiftReminder' }, { fn: 'dailyRefresh', everyDays: 1, atHour: 0, nearMinute: 15, inTimezone: 'Asia/Ho_Chi_Minh' }]);
eq('lượt thứ hai trong ngày', s.run('dailyRefresh()'), 'Hôm nay đã quét');
s.at('2026-12-30T00:10:00+07:00');
eq('sang ngày mới quét lại', typeof s.run('dailyRefresh()'), 'object');
s.at('2027-01-01T00:10:00+07:00');
eq('ngày 1 để monthClose quét', s.run('dailyRefresh()'), 'Ngày 1: monthClose (0:15) quét');

/* 3b. File danh sách lao động: mỗi tuần đọc một lần, thứ Hai */
s = mayChu(books(), '2026-12-29T10:00:00+07:00'); s.props['V3_MONTH_2026-12'] = 't12';
const doi = (n) => s.run(`roster_(ymd_())['${id(n)}'].team`);
const lcSheet = s.ss.ns.sh['Luân chuyển nội bộ'];
eq('đọc lần đầu', doi(7), 'Đội 1');
eq('cất bản đọc, không cất tên', [Number(s.props.V3_NHAN_SU_N) > 1, Object.keys(s.props).some((k) => /Người/.test(s.props[k])), Object.values(s.props).every((v) => Buffer.byteLength(v) < 9000)], [true, false, true]);
lcSheet.v.push(['', id(7), '01/12/2026', '', 'Đội 3']);
s.at('2026-12-30T00:10:00+07:00'); eq('trong tuần: chưa đọc lại', doi(7), 'Đội 1');
s.at('2027-01-01T00:20:00+07:00'); eq('trong tuần: hết hạn vẫn đúng ngày', doi(4), 'SCCT');
s.at('2027-01-03T23:50:00+07:00'); eq('Chủ nhật vẫn dùng bản cũ', doi(7), 'Đội 1');
s.at('2027-01-04T00:10:00+07:00'); eq('thứ Hai đọc lại', doi(7), 'Đội 3');
lcSheet.v.push(['', id(7), '02/01/2027', '', 'Đội 6']);
s.at('2027-01-05T09:00:00+07:00');
s.run("props_().deleteProperty(P + 'NHAN_SU_N')"); eq('đọc lại bằng tay', doi(7), 'Đội 6');
s.at('2027-01-11T00:10:00+07:00'); delete s.ss.ns.sh['Luân chuyển nội bộ']; eq('thứ Hai file lỗi: dùng bản tuần trước', doi(7), 'Đội 6');
s.ss.ns.sh['Luân chuyển nội bộ'] = lcSheet; lcSheet.v.push(['', id(7), '10/01/2027', '', 'Đội 4']);
s.at('2027-01-12T00:10:00+07:00'); eq('đêm sau tự đọc lại', doi(7), 'Đội 4');

/* 4. File lỗi → giữ đội đang ghi trong app; chưa khai báo file → cách cũ */
s = mayChu(books(), '2026-12-29T10:00:00+07:00'); s.props['V3_MONTH_2026-12'] = 't12'; delete s.ss.ns.sh['Luân chuyển nội bộ'];
s.run("buildMonth_('2026-12')");
eq('file lỗi', [u(1)[0], u(2)[0], u(3)[0]], ['Đội 1', 'Đội 5', 'Đội 6']);
eq('file lỗi có ghi nhật ký', s.rows('cfg', 'AUDIT_LOG').length > 0 || s.ss.cfg.sh.AUDIT_LOG.v.length > 0, true);
const b = books(); b.cfg.SETTINGS.splice(2, 1);
s = mayChu(b, '2026-12-29T10:00:00+07:00'); s.props['V3_MONTH_2026-12'] = 't12';
eq('chưa khai báo file', s.run("roster_('2026-12-29')"), null);
s.run("buildMonth_('2026-12')");
eq('chưa khai báo: P2 giữ đội như trước', u(1)[0], 'Đội 1');

console.log(`${dung} đúng, ${sai} sai`);
process.exit(sai ? 1 : 0);
