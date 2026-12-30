/* tests/checklist_mot_muc.test.js – Checklist mỗi mục một thẻ (web 4.18): chữ của checklist trước 4.9, SAG chấm sáng và chiều, một mục nhiều finding.
 * Vẽ bằng code của app, ghi bằng chính lệnh saveBatch của máy chủ (Google Sheets giả trong bộ nhớ).
 * Chạy: node tests/checklist_mot_muc.test.js */
'use strict';
process.env.TZ = 'Asia/Ho_Chi_Minh';
const fs = require('fs'), path = require('path'), vm = require('vm');
const { mayChu } = require('./phan_doi_theo_file.test.js');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const J = JSON.stringify;
let dung = 0, sai = 0;
const eq = (ten, a, b) => { const x = J(a), y = J(b); if (x === y) dung++; else { sai++; console.log(`SAI  ${ten}\n     nhận ${x}\n     cần  ${y}`); } };

/* ---------- máy chủ giả: sổ tháng 02/2027, một người có phiếu SAG và phiếu ATVSLĐ ---------- */
const s = mayChu({ cfg: { AUDIT_LOG: [] }, thang: { PHAN_CONG: [], PHIEU: [], KET_QUA: [], PHAT_HIEN: [] } }, '2027-02-10T16:00:00+07:00');
s.props['V3_MONTH_2027-02'] = 'thang';
const Sheet = s.ss.thang.sh.KET_QUA.constructor, goc = Sheet.prototype.getRange;
Sheet.prototype.getRange = function (r, c, h = 1, w = 1) { // thêm lệnh tìm chữ mà máy chủ dùng để lấy kết quả của một phiếu
  const o = goc.call(this, r, c, h, w), me = this;
  o.createTextFinder = (t) => ({ matchEntireCell() { return this; }, findAll: () => Array.from({ length: h }, (_, i) => r + i).filter((k) => String((me.v[k - 1] || [])[c - 1]) === t).map((k) => ({ getRow: () => k })) });
  return o;
};
const seed = JSON.parse(s.run('JSON.stringify(SEED_ITEMS.map(seedRow_))'));
const VAE = 'VAE00001', pid = (br) => `PC_20270210_D5_${br}_${VAE}`;
const cotPC = JSON.parse(s.run('JSON.stringify(MON.PHAN_CONG)'));
s.ss.thang.sh.PHAN_CONG.v = [cotPC].concat(['SAG', 'ATVSLD'].map((br) => { const o = { asg_id: pid(br), shift_date: '2027-02-10', team: 'Đội 5', branch: br, vaeco_id: VAE, full_name: 'Người 1', work_code: 'HC', active: 'TRUE' }; return cotPC.map((k) => o[k] || ''); }));
const guiLen = (records, phieus) => JSON.parse(s.run(`JSON.stringify(saveBatch_(${J({ records, phieus })}, ${J({ vaeco_id: VAE, full_name: 'Người 1', role: 'P3', team: 'Đội 5' })}))`));

/* ---------- app ---------- */
const rong = { querySelector: () => null, querySelectorAll: () => [], addEventListener() {} };
const cl = vm.createContext({ console, Date, document: rong, window: { addEventListener() {} }, navigator: {}, localStorage: { getItem: () => null, setItem() {} }, RENDER: {}, CSS: { escape: (x) => x },
  S: { user: { vaeco_id: VAE, full_name: 'Người 1', team: 'Đội 5', role: 'P3' }, view: '', dep: {}, master: { version: '4.15.2', items: [], teams: [{ code: 'Đội 5', name: 'Đội 5', sag: true, atvsld: true }], shifts: JSON.parse(s.run('JSON.stringify(SHIFT_CODES)')) } },
  setInterval() {}, setTimeout() {}, DB: { put: async () => {} }, NGHE: {}, micWrap: (x) => x, refreshCounts() {}, scheduleSync() {}, toast() {} });
['js/core/quyen.js', 'js/core/tien_ich.js', 'js/core/ma_ca.js', 'js/core/hang_muc.js'].forEach((f) => vm.runInContext(read(f), cl, { filename: f }));
vm.runInContext(read('js/core/dang_nhap.js').match(/^const itemsOf = [\s\S]*?;$/m)[0], cl);
['js/lib/photo.js', 'js/views/deploy.js', 'js/views/checklist.js'].forEach((f) => vm.runInContext(read(f), cl, { filename: f }));
const A = (e) => vm.runInContext(e, cl);
const phieu = (br, R = {}, items = null) => { // mở một phiếu như app mở, R: kết quả đã chấm
  cl.S.master.items = items || seed; cl._R = R;
  A(`Object.assign(DP, { ph: { phieu_id: '${pid(br)}', status: 'draft', asg: { branch: '${br}', team: 'Đội 5', shift_date: '2027-02-10', work_code: 'HC' } }, recs: _R, items: itemsOf('${br}', 'Đội 5') });
     DP.model = buildModel(DP.ph, DP.items, DP.recs)`);
  return A(`({ unit: DP.model.unit, tong: progress().total, phan: DP.model.phases.map((p) => p.key + ':' + linesOf(p).map((l) => l.id).join(',')) })`);
};
const r_ = (id, b, st = 'NIL') => ({ [id + '_' + b]: { item_id: id, buoi: b, status: st } });

/* 1. Phiếu mới: mỗi mục một thẻ, SAG hai lượt, ATVSLĐ một lần; mở sẵn từ đầu ngày */
const chin = [1, 2, 3, 4, 5, 6, 7, 8, 9].map((k) => 'SAG0' + k).join(), sag = { unit: 'mục', tong: 18, phan: ['S:' + chin, 'C:' + chin] };
eq('SAG', phieu('SAG'), sag);
eq('mở sẵn cả hai buổi từ 0h ngày làm', A(`DP.model.phases.map((p) => new Date(p.open + 7 * 36e5).toISOString().slice(0, 16))`), ['2027-02-10T00:00', '2027-02-10T00:00']);
eq('ATVSLĐ: 6 mục hằng ngày, 3 mục phát sinh không tính vào tổng', phieu('ATVSLD'), { unit: 'mục', tong: 6, phan: ['X:AT01,AT02,AT03,AT04,AT05,AT06', 'P:AT07,AT08,AT09'] });
eq('mục phát sinh ghi kết quả cùng cột với cả phiếu', A(`linesOf(DP.model.phases[1]).map((l) => l.key).join()`), 'AT07|X,AT08|X,AT09|X');
eq('sổ có dòng bản 4.9 – 4.17 đã sửa (ghi phần của ca): vẫn như thường', phieu('SAG', {}, seed.map((x) => Object.assign({}, x, x.item_id === 'SAG05' ? { sessions: 'K' } : {}))), sag);
eq('chấm dở, hoặc phiếu trước 4.9: cùng một kiểu', [phieu('SAG', r_('SAG01', 'S')), phieu('SAG', r_('SAG09', 'C', 'FINDING'))], [sag, sag]);

/* 2. Phiếu 4.9 – 4.17 đã chấm: mở ra đúng kiểu đó để xem và làm nốt */
const k49 = phieu('SAG', r_('SAG01_1', 'D')), a49 = phieu('ATVSLD', r_('AT01_1', 'D'));
eq('phiếu 4.9 – 4.17: từng việc nhỏ theo phần của ca', [k49.unit, k49.tong, k49.phan.map((x) => x[0]).join(''), k49.phan[0]], ['việc', 33, 'DGK', 'D:SAG01_1,SAG01_2,SAG02_1,SAG02_2,SAG02_3,SAG02_4']);
eq('phiếu ATVSLĐ 4.9 – 4.17', [a49.tong, a49.phan.map((x) => x[0]).join('')], [27, 'DGKP']);
eq('bỏ hết dấu chấm thì thành phiếu mới', phieu('SAG', r_('SAG01_1', 'D', '')), sag);

/* 3. Thẻ: nguyên văn chữ trong HANG_MUC, chữ trong [[ ]] màu đỏ, không lọt mã HTML */
const the = (id, b) => A(`itemHtml(lineByKey('${id}|${b}'), true)`);
phieu('SAG');
eq('chữ nhấn màu đỏ', /<span class="ckx-tx"><em class="hl">Kiểm tra việc chụp ảnh<\/em> đảm bảo tính đúng, đủ/.test(the('SAG01', 'S')) && !/\[\[|\]\]/.test(the('SAG01', 'S')), true);
eq('có phương pháp', /<b>Phương pháp:<\/b> Nhóm viber Chụp ảnh đối chiếu đầu ca, <em class="hl">nhắc nhở nếu chưa chụp<\/em>/.test(the('SAG01', 'S')), true);
phieu('SAG', {}, seed.map((x) => (x.item_id === 'SAG01' ? Object.assign({}, x, { content: '[[<img src=x>]] & "a"' }) : x)));
eq('chữ do Quản trị sửa hiện ngay, đã lọc HTML', the('SAG01', 'C').match(/<span class="ckx-tx">(.*?)<\/span>/)[1], '<em class="hl">&lt;img src=x&gt;</em> &amp; &quot;a&quot;');
phieu('ATVSLD');
eq('ATVSLĐ có thời lượng', /<b>Thời lượng:<\/b> 3 phút/.test(the('AT01', 'X')), true);

/* 4. Một mục nhiều finding: ghi trong app, gửi lên máy chủ, xóa bớt một finding */
(async () => {
  phieu('SAG');
  await A(`(async () => { const l = lineByKey('SAG04|S');
    await putFinding(l, 0, 'Giẻ lau dính dầu', []); await putFinding(l, 0, 'Ốc vít thừa', []); await putFinding(l, 0, 'Dây hãm rơi', []);
    for (const k of ['SAG01|S', 'SAG02|S', 'SAG03|S', 'SAG04|C']) await saveRec(lineByKey(k), { status: 'NIL' }); })()`);
  eq('mục đã đỏ: số finding, nút thêm, vuốt là thêm finding', [(the('SAG04', 'S').match(/<b>Finding \d<\/b>/g) || []).length, /＋ Thêm finding</.test(the('SAG04', 'S')), /ckx-under[\s\S]*?Thêm finding/.test(the('SAG04', 'S')), /<b>3<\/b>/.test(the('SAG04', 'S'))], [3, true, true, true]);
  eq('buổi chiều của cùng mục là chỗ chấm riêng', /is-ok/.test(the('SAG04', 'C')) && !/Finding/.test(the('SAG04', 'C')), true);
  eq('tiến độ: mục nhiều finding tính là một mục', A('progress()'), { nil: 4, fin: 1, done: 5, total: 18 });
  const recs = () => A('Object.values(DP.recs)').map((r) => ({ record_id: r.record_id, phieu_id: r.phieu_id, item_id: r.item_id, item_group: r.item_group, item_content: r.item_content, buoi: r.buoi, status: r.status, note: r.note,
    created_at: '2027-02-10T15:00:00+07:00', updated_at: '2027-02-10T15:30:00+07:00', findings: r.findings, photos: r.photos }));
  const gui = () => { const p = A('progress()'), j = guiLen(recs(), [{ phieu_id: pid('SAG'), status: 'draft', total: p.total, done: p.done }]); return [j.ok, j.rejected.length]; };
  eq('máy chủ nhận hết', gui(), [true, 0]);
  const p1 = () => { const p = s.rows('thang', 'PHIEU')[0]; return [p.done, p.total, p.nil, p.finding, p.open_findings]; };
  eq('sổ PHIEU', p1(), ['5', '18', '4', '1', '3']);
  const F = () => s.rows('thang', 'PHAT_HIEN').map((f) => [f.finding_id.replace(`FD_${pid('SAG')}_`, ''), f.item_id, f.buoi, f.note, f.fix_status]);
  eq('sổ PHAT_HIEN: mỗi finding một dòng', F(), [['SAG04_S', 'SAG04', 'S', 'Giẻ lau dính dầu', 'OPEN'], ['SAG04_S_2', 'SAG04', 'S', 'Ốc vít thừa', 'OPEN'], ['SAG04_S_3', 'SAG04', 'S', 'Dây hãm rơi', 'OPEN']]);
  eq('chữ của mục lưu vào sổ không còn dấu [[ ]]', s.rows('thang', 'PHAT_HIEN')[0].item_content.slice(0, 27), 'Đảm bảo Thu gom sạch phoi k');
  await A(`(async () => { const l = lineByKey('SAG04|S'), r = recOf(l); await saveRec(l, findingsPatch(recFindings(r).filter((x) => x.n !== 2))); })()`);
  gui();
  eq('xóa finding 2: dòng đó thành VOID, hai finding kia giữ nguyên', [F().map((x) => x[4]), p1()[4]], [['OPEN', 'VOID', 'OPEN'], '2']);
  const dem = JSON.parse(s.run(`JSON.stringify(phieuDetail_({ phieu_id: '${pid('SAG')}' }, { role: 'P1', vaeco_id: 'VAE00009' }))`));
  eq('xem phiếu: 5 kết quả, 2 finding', [dem.records.length, dem.findings.length], [5, 2]);
  const R = {}; dem.records.forEach((r) => { R[r.item_id + '_' + r.buoi] = r; });
  eq('mở lại từ máy chủ', [phieu('SAG', R), A('progress()').done], [sag, 5]);
  eq('thống kê gộp chung mã mục với phiếu 4.9', s.run(`[groupId_('SAG04'), groupId_('SAG04_2')]`), ['SAG04', 'SAG04']);

  console.log(sai ? `${sai} chỗ sai` : `Checklist mỗi mục một thẻ: ${dung} kiểm tra đúng`);
  process.exit(sai ? 1 : 0);
})().catch((e) => { console.log(e); process.exit(1); });
