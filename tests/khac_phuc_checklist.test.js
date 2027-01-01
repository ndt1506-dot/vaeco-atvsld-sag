/* Bảng chi tiết một người ở Thông tin chung: finding từ checklist cũng có nút "Chi tiết / khắc phục" như báo nhanh,
 * nút mở đúng finding, ô khắc phục hiện theo đúng quyền.
 * Chạy: node tests/khac_phuc_checklist.test.js */
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
let dung = 0, sai = 0;
const eq = (ten, a, b) => { const x = JSON.stringify(a), y = JSON.stringify(b); if (x === y) dung++; else { sai++; console.log(`SAI  ${ten}\n     nhận ${x}\n     cần  ${y}`); } };

/* Trang giả: mỗi vùng chỉ cần innerHTML, $$ dựng nút từ chính HTML đó và giữ lại hàm bấm */
const vung = () => ({ innerHTML: '', querySelectorAll(s) { return tim(s, this); }, dataset: {}, nut: [], addEventListener() {}, classList: { contains: () => true, toggle() {}, remove() {} } });
const o = { '#sheetBody': vung(), '#sheetFoot [data-qf]': vung() };
let tai = null;
const tim = (sel, root) => {
  const k = sel.match(/^\[data-(qf|load)\]$/); if (!k) return [];
  return [...root.innerHTML.matchAll(new RegExp(`data-${k[1]}="([^"]+)"`, 'g'))].map((m) => {
    const el = Object.assign(vung(), { dataset: { [k[1]]: m[1] }, addEventListener: (_, fn) => { el.bam = fn; root.nut.push(el); } });
    if (k[1] === 'load') tai = el;
    return el;
  });
};
const bang = [];
const cl = vm.createContext({ console, Date, document: { querySelector: (s) => o[s] || null, querySelectorAll: () => [] }, navigator: {}, RENDER: {}, S: { user: null, master: { users: [], teams: [], shifts: {} } } });
['js/core/quyen.js', 'js/core/tien_ich.js', 'js/core/ma_ca.js', 'js/core/hang_muc.js', 'js/lib/photo.js', 'js/views/info.js', 'js/views/quick.js'].forEach((f) => vm.runInContext(read(f), cl, { filename: f }));
['parseFixPhotos', 'parseInfo'].forEach((ten) => { const m = read('js/views/checklist.js').match(new RegExp(`^const ${ten} = .*$`, 'm')); if (m) vm.runInContext(m[0], cl); });
const F = (n, them) => Object.assign({ finding_id: `F${n}`, phieu_id: 'P1', team: 'Đội 2', branch: 'SAG', shift_date: '2027-02-09', item_group: 'Mục', note: `lỗi ${n}`, fix_status: 'OPEN', reported_by: 'VAE00011' }, them);
const trongPhieu = [F(1), F(2, { fix_status: 'CLOSED', fix_photos_json: '[{"slot":1,"file_id":"anhKP"}]' })];
Object.assign(cl, {
  bang, trongPhieu, nhanh: [F(3, { phieu_id: '' })],
  api: async () => ({ findings: trongPhieu }), hydrateThumbs() {}, closeSheet() {}, micWrap: (x) => x, sheetN: 1,
  openSheet(x) { bang.push(x); o['#sheetBody'].innerHTML = x.body; o['#sheetBody'].nut = []; },
});

(async () => {
  const mo = async (role, id, team) => {
    cl.S.user = { role, vaeco_id: id, team };
    await vm.runInContext("openPersonDay({ name: 'Người 1', date: '2027-02-09', team: 'Đội 2', vt: '', asg: [{ asg_id: 'P1', branch: 'SAG', state: 'finding', finding: 2, open_findings: 1, status: 'submitted', total: 9, done: 9 }], quick: nhanh })", cl);
  };
  await mo('P3', 'VAE00099', 'Đội 2');
  const than = o['#sheetBody'];
  eq('finding từ checklist có nút, đủ cả đang mở và đã khắc phục', tai.nut.map((b) => b.dataset.qf), ['F1', 'F2']);
  eq('báo nhanh vẫn có nút', than.nut.map((b) => b.dataset.qf), ['F3']);
  than.nut[0].bam();
  eq('tiêu đề báo nhanh', bang.at(-1).title, 'Báo nhanh · Mục');
  tai.nut[1].bam();
  eq('mở đúng finding đã khắc phục: có ảnh khắc phục và nút mở lại', [/lỗi 2/, /anhKP/, /data-fx="OPEN"/].map((r) => r.test(bang.at(-1).body)), [true, true, true]);
  const oKP = async (...u) => { await mo(...u); tai.nut[0].bam(); return [bang.at(-1).title, /data-fx="CLOSED"/.test(bang.at(-1).body)]; };
  eq('P3 cùng đội khắc phục được', await oKP('P3', 'VAE00099', 'Đội 2'), ['Checklist · Mục', true]);
  eq('người báo (P4) khắc phục được', await oKP('P4_SAG', 'VAE00011', 'Đội 2'), ['Checklist · Mục', true]);
  eq('máy chủ cũ: P4 khác chỉ xem', await oKP('P4_SAG', 'VAE00012', 'Đội 2'), ['Checklist · Mục', false]);
  cl.S.master.version = '4.20.0';
  eq('P4 khác cùng đội khắc phục được', await oKP('P4_SAG', 'VAE00012', 'Đội 2'), ['Checklist · Mục', true]);
  tai.nut[1].bam();
  eq('P4 không mở lại finding người khác đã khắc phục', /data-fx=/.test(bang.at(-1).body), false);
  eq('P4 đội khác chỉ xem', await oKP('P4_SAG', 'VAE00013', 'Đội 3'), ['Checklist · Mục', false]);
  eq('P2 đội khác chỉ xem', await oKP('P2', 'VAE00098', 'Đội 3'), ['Checklist · Mục', false]);
  console.log(sai ? `${sai} chỗ sai` : `Khắc phục finding checklist: ${dung} kiểm tra đúng`);
  process.exit(sai ? 1 : 0);
})();
