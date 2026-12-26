/* Dọn sổ (91_don_dep.gs), đọc cột ngày của NHAN_VIEN và chặn mở sổ tháng xa. Dữ liệu giả, sổ giả trong bộ nhớ.
 * Chạy: node tests/don_dep.test.js */
'use strict';
process.env.TZ = 'Asia/Ho_Chi_Minh';
const fs = require('fs'), path = require('path'), vm = require('vm');
const dir = path.join(__dirname, '..', 'apps-script');
let sai = 0, dung = 0;
const eq = (m, a, b) => { const x = JSON.stringify(a), y = JSON.stringify(b); if (x === y) dung++; else { sai++; console.log(`SAI ${m}\n  nhận ${x}\n  cần  ${y}`); } };
const loi = (f) => { try { f(); return ''; } catch (e) { return e.message; } };

class Sheet {
  constructor(name, rows) { this.name = name; this.d = rows || []; this.max = this.d.length; }
  getName() { return this.name; }
  getLastRow() { let n = this.d.length; while (n && this.d[n - 1].every((x) => x === '')) n--; return n; }
  getLastColumn() { return Math.max(0, ...this.d.map((r) => r.length)); }
  getMaxRows() { return this.max; }
  insertRowAfter() { this.max++; }
  deleteRows(a, n) { if (this.max - n < 2) throw new Error('không xóa hết dòng được'); this.d.splice(a - 1, n); this.max -= n; }
  appendRow(r) { this.d.push(r); this.max++; }
  setFrozenRows() {} setFrozenColumns() {}
  getRange(r, c, h = 1, w = 1) {
    const s = this, o = {
      getValues: () => Array.from({ length: h }, (_, i) => Array.from({ length: w }, (_, j) => (s.d[r - 1 + i] || [])[c - 1 + j] ?? '')),
      getDisplayValues: () => o.getValues().map((x) => x.map(String)),
      setValues: (v) => { v.forEach((x, i) => { while (s.d.length < r + i) { s.d.push([]); s.max = Math.max(s.max, s.d.length); } x.forEach((y, j) => { s.d[r - 1 + i][c - 1 + j] = y; }); }); return o; } };
    ['setFontWeight', 'setBackground', 'setFontColor', 'setNumberFormat'].forEach((k) => { o[k] = () => o; });
    return o;
  }
}
const files = {}, trash = [], props = {}, copies = [];
let taoMoi = 0;
class Book {
  constructor(id, sheets) { this.id = id; this.s = sheets; files[id] = this; }
  getId() { return this.id; } getUrl() { return 'https://so/' + this.id; } getSheets() { return this.s; }
  getSheetByName(n) { return this.s.find((x) => x.name === n) || null; }
  insertSheet(n) { const x = new Sheet(n); this.s.push(x); return x; }
  deleteSheet(x) { this.s.splice(this.s.indexOf(x), 1); }
}
const folder = { getFoldersByName: () => ({ hasNext: () => true, next: () => folder }), createFolder: () => folder, isTrashed: () => false, getUrl: () => 'https://thu' };
const pr = { getProperty: (k) => (k in props ? props[k] : null), setProperty: (k, v) => { props[k] = v; }, deleteProperty: (k) => { delete props[k]; }, getProperties: () => Object.assign({}, props) };
const p2 = (n) => String(n).padStart(2, '0');
const ctx = vm.createContext({ console, Logger: { log() {} }, CacheService: { getScriptCache: () => ({ get: () => null, getAll: () => ({}), put() {}, putAll() {}, remove() {} }) },
  PropertiesService: { getScriptProperties: () => pr }, LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
  Utilities: { formatDate: (d, tz, f) => f.replace(/'T'/, 'T').replace('yyyy', d.getFullYear()).replace('MM', p2(d.getMonth() + 1)).replace('dd', p2(d.getDate())).replace('HH', p2(d.getHours())).replace('mm', p2(d.getMinutes())).replace('ss', p2(d.getSeconds())).replace('XXX', '+07:00') },
  SpreadsheetApp: { openById: (id) => files[id], create: () => { taoMoi++; throw new Error('không được tạo sổ'); } },
  DriveApp: { getFolderById: () => folder, getFileById: (id) => ({ getName: () => id, makeCopy: () => copies.push(id), setTrashed: () => trash.push(id) }) } });
fs.readdirSync(dir).filter((f) => f.endsWith('.gs')).sort().forEach((f) => vm.runInContext(fs.readFileSync(path.join(dir, f), 'utf8'), ctx, { filename: f }));
const M = (e) => vm.runInContext(e, ctx);
const CFG = M('CFG'), MON = M('MON'), NV = M('NV_FIXED');
const bang = (n, cot, rows) => new Sheet(n, [cot.slice()].concat(rows.map((r) => cot.map((c) => (c in r ? r[c] : '')))));

/* ---------- sổ giả: A mẫu nguyên, B mẫu đã có người điền, C thật, D mẫu được phân công lại, E mẫu đã bỏ, G mẫu có finding được người thật sửa ---------- */
const now = M('ymOf_(ymd_())');
const pc = (id, by, up, act = true) => ({ asg_id: id, created_by: by, updated_by: up, active: act, shift_date: now + '-07', team: 'Đội 5', branch: 'SAG', vaeco_id: 'VAE1' });
const ph = (id, up) => ({ phieu_id: id, updated_by: up, status: 'submitted', shift_date: now + '-07' });
const kq = (id, n, z) => ({ record_id: id + n, phieu_id: id, status: 'NIL', created_at: now + (z ? '-07T01:00:00.000Z' : '-07T08:00:00+07:00') });
const V = 'VI_DU', N = 'VAE9';
new Book('thang', [
  new Sheet('NHAN_VIEN', [NV.concat(['06/12/26', '7/12/26', '10/12/26']), ['VAE1', 'Người A', 'Đội 5', '1', '', '', '', '', '', '', '', 'HC', 'HC', 'OFF']]),
  bang('PHAN_CONG', MON.PHAN_CONG, [pc('A', V, V), pc('B', V, V), pc('C', N, N), pc('D', V, N), pc('E', V, N, false), pc('G', V, V)]),
  bang('PHIEU', MON.PHIEU, [ph('A', V), ph('B', N), ph('C', N), ph('G', V)]),
  bang('KET_QUA', MON.KET_QUA, [kq('A', 1), kq('C', 1, 1), kq('A', 2), kq('A', 3), kq('B', 1, 1), kq('G', 1)]),
  bang('PHAT_HIEN', MON.PHAT_HIEN, [{ finding_id: 'fA', phieu_id: 'A', updated_by: V }, { finding_id: 'fG', phieu_id: 'G', updated_by: N }, { finding_id: 'nhanh', phieu_id: '', updated_by: N }])]);
new Book('trong', [new Sheet('NHAN_VIEN', [NV.slice()])].concat(Object.keys(MON).map((n) => bang(n, MON[n], []))));
new Book('xaCoDuLieu', [new Sheet('NHAN_VIEN', [NV.slice()]), bang('PHAN_CONG', MON.PHAN_CONG, [pc('Z', N, N)])]);
new Book('he', Object.keys(CFG).map((n) => bang(n, CFG[n], n === 'THANG' ? [{ month: now }, { month: '2090-01' }, { month: '2090-02' }] : [])).concat([new Sheet('DAU_MOI_P2', [['x'], ['y']])]));
Object.assign(props, { V3_ROOT_ID: 'r', V3_CONFIG_ID: 'he', ['V3_MONTH_' + now]: 'thang', 'V3_MONTH_2090-01': 'trong', 'V3_MONTH_2090-02': 'xaCoDuLieu' });
const cot = (n) => files.thang.getSheetByName(n).d.slice(1).map((r) => r[0]);

/* ---------- dọn ---------- */
const xem = JSON.parse(M('xemTruocDon()'));
eq('xem trước', xem, { thang: { [now]: { giu: ['B', 'D', 'G'], PHAT_HIEN: 1, KET_QUA: 3, PHIEU: 1, PHAN_CONG: 2 } }, so_trong: ['2090-01'], bang_bo: ['DAU_MOI_P2'] });
eq('xem trước không xóa gì', cot('PHAN_CONG').length, 6);
eq('chưa sao lưu thì không dọn', /Chưa sao lưu/.test(loi(() => M('donSo()'))), true);
M('saoLuuSo()');
eq('sao lưu đủ sổ', copies.slice().sort(), ['he', 'thang', 'trong', 'xaCoDuLieu']);
const xemCu = props.V3_DON_XEM; props.V3_DON_XEM = '{}';
eq('dữ liệu khác lần xem thì không dọn', /khác lần xem trước/.test(loi(() => M('donSo()'))), true);
eq('bị chặn thì chưa xóa gì', cot('KET_QUA').length, 6);
props.V3_DON_XEM = xemCu;
M('donSo()');
eq('phân công còn lại', cot('PHAN_CONG'), ['B', 'C', 'D', 'G']);
eq('phiếu còn lại', cot('PHIEU'), ['B', 'C', 'G']);
eq('kết quả còn lại', cot('KET_QUA'), ['C1', 'B1', 'G1']);
eq('finding còn lại', cot('PHAT_HIEN'), ['fG', 'nhanh']);
eq('chỉ bỏ sổ trống', [trash, 'V3_MONTH_2090-01' in props, 'V3_MONTH_2090-02' in props], [['trong'], false, true]);
eq('THANG', files.he.getSheetByName('THANG').d.slice(1).map((r) => String(r[0])), [now, '2090-02']);
eq('bỏ bảng cũ', files.he.getSheetByName('DAU_MOI_P2'), null);
eq('chạy lại thì hết việc', JSON.parse(M('xemTruocDon()')), { thang: {}, so_trong: [], bang_bo: [] });
const mot = new Sheet('x', [['h'], ['a'], ['b']]); ctx.mot = mot; M('xoaDong_(mot, [2, 3])');
eq('xóa hết dòng dữ liệu', mot.d, [['h']]);

/* ---------- cột ngày và tháng xa ---------- */
eq('đọc cả tiêu đề 7/12/26', M(`factsThang_('${now}')`).F_CHAM_CONG.map((r) => r.ngay), ['2026-12-06', '2026-12-07', '2026-12-10']);
eq('refreshRoster tháng xa', /chỉ mở trước tối đa một tháng/.test(loi(() => M(`refreshRoster_({ month: '2090-05' }, SYS)`))), true);
files.he.getSheetByName('TEAMS').d.push(['Đội 5', 'Đội 5', true, true, 'zone', 5, true]);
const g = loi(() => M(`grid_({ month: '2090-05', team: 'Đội 5' }, { role: 'P1', team: 'Đội 5', vaeco_id: 'VAE9' })`));
eq('lưới tháng xa mở được, không tạo sổ', [g, taoMoi], ['', 0]);
console.log(sai ? sai + ' chỗ sai' : dung + ' kiểm tra đúng');
process.exit(sai ? 1 : 0);
