/* tests/mo_lai_phieu.test.js – P4 cùng đội khắc phục finding của người khác; P2/P3 mở lại phiếu đã nộp để ghi thêm finding (máy chủ 4.20).
 * Chạy lệnh thật của máy chủ trên Google Sheets giả.  Chạy: node tests/mo_lai_phieu.test.js   (người và mã đều bịa) */
'use strict';
process.env.TZ = 'Asia/Ho_Chi_Minh';
const { mayChu } = require('./phan_doi_theo_file.test.js');
const J = JSON.stringify;
let dung = 0, sai = 0;
const eq = (ten, a, b) => { const x = J(a), y = J(b); if (x === y) dung++; else { sai++; console.log(`SAI  ${ten}\n     nhận ${x}\n     cần  ${y}`); } };

const A = { vaeco_id: 'VAE00001', full_name: 'Người 1', role: 'P4_SAG', team: 'Đội 5' }; // người được phân công
const ai = (n, role, team = 'Đội 5') => ({ vaeco_id: 'VAE0000' + n, full_name: 'Người ' + n, role, team });
const pid = (d) => `PC_${d.replace(/-/g, '')}_D5_SAG_VAE00001`;
const s = mayChu({ cfg: { AUDIT_LOG: [], HANG_MUC: [], USERS: [], TEAMS: [], SETTINGS: [] }, thang: { PHAN_CONG: [], PHIEU: [], KET_QUA: [], PHAT_HIEN: [] } }, '2027-02-10T15:00:00+07:00');
s.props['V3_MONTH_2027-02'] = 'thang';
const Sheet = s.ss.thang.sh.KET_QUA.constructor, goc = Sheet.prototype.getRange;
Sheet.prototype.getRange = function (r, c, h = 1, w = 1) {
  const o = goc.call(this, r, c, h, w), me = this;
  o.createTextFinder = (t) => ({ matchEntireCell() { return this; }, findAll: () => Array.from({ length: h }, (_, i) => r + i).filter((k) => String((me.v[k - 1] || [])[c - 1]) === t).map((k) => ({ getRow: () => k })) });
  return o;
};
s.run('var DA_GUI = []; pushSend_ = (m) => { DA_GUI = DA_GUI.concat(m); return { sent: 0 }; }');
const cot = JSON.parse(s.run('JSON.stringify(MON.PHAN_CONG)'));
s.ss.thang.sh.PHAN_CONG.v = [cot].concat(['2027-02-10', '2027-02-28'].map((d) => { const o = { asg_id: pid(d), shift_date: d, team: 'Đội 5', branch: 'SAG', vaeco_id: A.vaeco_id, full_name: A.full_name, work_code: 'HC', active: 'TRUE' }; return cot.map((k) => o[k] || ''); }));
const goi = (fn, b, me) => { try { return JSON.parse(s.run(`JSON.stringify(${fn}(${J(b)}, ${J(me)}))`)); } catch (e) { return { loi: e.message }; } };
const rec = (d, it, st, at, notes = []) => ({ record_id: `${pid(d)}_${it}_S`, phieu_id: pid(d), item_id: it, buoi: 'S', status: st, note: notes[0] || '', updated_at: at, findings: notes.length ? notes.map((note, i) => ({ n: i + 1, note })) : undefined });
const cham = (d, at, recs, st = 'submitted') => { const j = goi('saveBatch_', { records: recs, phieus: [{ phieu_id: pid(d), status: st, submitted_at: st === 'submitted' ? at : '', total: 18, done: 18 }] }, A); return j.loi || j.rejected.map((x) => x.error.slice(0, 12)); };
const P = (d) => s.rows('thang', 'PHIEU').find((x) => x.phieu_id === pid(d));
const F = () => s.rows('thang', 'PHAT_HIEN').map((f) => [f.note, f.fix_status, f.closed_by]);
const d1 = '2027-02-10', fid = `FD_${pid(d1)}_SAG04_S`;

/* 1. P4 cùng đội khắc phục finding của người khác */
eq('nộp phiếu có 1 finding', cham(d1, '2027-02-10T15:00:00+07:00', [rec(d1, 'SAG04', 'FINDING', '2027-02-10T14:00:00+07:00', ['Giẻ lau rơi'])]), []);
eq('P4 đội khác: không', /đội khác/.test(goi('updateFinding_', { finding_id: fid, fix_status: 'CLOSED' }, ai(6, 'P4_SAG', 'Đội 6')).loi), true);
eq('P4 cùng đội: được', goi('updateFinding_', { finding_id: fid, fix_status: 'CLOSED', fix_note: 'Đã nhặt' }, ai(2, 'P4_SAG')).ok, true);
eq('ghi đúng người khắc phục, phiếu hết finding mở', [F(), P(d1).open_findings], [[['Giẻ lau rơi', 'CLOSED', 'VAE00002']], '0']);
eq('P4 khác không ghi đè, không mở lại cái đã khắc phục', ['CLOSED', 'OPEN'].map((x) => /đã có người khắc phục/.test(goi('updateFinding_', { finding_id: fid, fix_status: x, fix_note: '' }, ai(3, 'P4_SAG')).loi)), [true, true]);
eq('người vừa đóng nhầm mở lại được', [goi('updateFinding_', { finding_id: fid, fix_status: 'OPEN' }, ai(2, 'P4_SAG')).ok, F()[0][1]], [true, 'OPEN']);
goi('updateFinding_', { finding_id: fid, fix_status: 'CLOSED', fix_note: 'Đã nhặt' }, ai(2, 'P4_SAG'));

/* 2. Mở lại phiếu cũ hơn 7 ngày: ai mở được */
s.at('2027-02-20T09:00:00+07:00');
eq('lệnh chỉ cho P1, P2, P3', s.run('routes_().reopenPhieu.roles.join()'), 'P1,P2,P3');
eq('P3 đội khác: không', /FORBIDDEN/.test(goi('reopenPhieu_', { phieu_id: pid(d1) }, ai(6, 'P3', 'Đội 6')).loi), true);
const them = [rec(d1, 'SAG04', 'FINDING', '2027-02-20T10:00:00+07:00', ['Giẻ lau rơi', 'Ốc vít thừa'])];
eq('chưa mở lại: không ghi thêm được', cham(d1, '2027-02-20T10:00:00+07:00', them), ['Phiếu đã nộp', 'Phiếu đã nộp']);
eq('P3 mở lại được', goi('reopenPhieu_', { phieu_id: pid(d1) }, ai(4, 'P3')).ok, true);
eq('phiếu về đang làm, giữ lần nộp đầu, hạn 24 giờ', [P(d1).status, P(d1).first_submitted_at, P(d1).reopened_by, P(d1).reopen_until], ['draft', '2027-02-10T15:00:00+07:00', 'VAE00004', '2027-02-21T09:00:00+07:00']);
eq('báo cho người được phân công', s.run('DA_GUI.map((m) => m.to + " " + m.title)'), ['VAE00001 Kiểm tra lại checklist SAG ngày 10/02/27']);
eq('mở lại lần nữa khi còn hạn: báo đang mở', /đang được mở lại/.test(goi('reopenPhieu_', { phieu_id: pid(d1) }, ai(5, 'P2')).loi), true);
const my = goi('master_', {}, A).my || [];
eq('phiếu cũ được gửi về máy người đó', my.map((x) => [x.asg_id, x.status, x.reopen_until]).slice(0, 1), [[pid(d1), 'draft', '2027-02-21T09:00:00+07:00']]);

/* 3. Người được phân công ghi thêm finding, nộp lại */
eq('người khác không điền thay', goi('saveBatch_', { records: them, phieus: [] }, ai(4, 'P3')).rejected.length, 1);
s.at('2027-02-20T10:00:00+07:00');
eq('ghi thêm và nộp lại', cham(d1, '2027-02-20T10:05:00+07:00', them), []);
eq('finding cũ giữ khắc phục, finding mới đang mở', [F(), P(d1).status, P(d1).open_findings], [[['Giẻ lau rơi', 'CLOSED', 'VAE00002'], ['Ốc vít thừa', 'OPEN', '']], 'submitted', '1']);
eq('nộp lại rồi thì khóa', cham(d1, '2027-02-20T10:10:00+07:00', them), ['Phiếu đã nộp', 'Phiếu đã nộp']);
eq('hết việc thì phiếu cũ không gửi về máy nữa', (goi('master_', {}, A).my || []).some((x) => x.asg_id === pid(d1)), false);

/* 4. Quá hạn 24 giờ thì khóa, P2 mở lại được lần nữa */
goi('reopenPhieu_', { phieu_id: pid(d1) }, ai(5, 'P2'));
s.at('2027-02-21T12:00:00+07:00');
eq('quá hạn: khóa', cham(d1, '2027-02-21T12:00:00+07:00', [Object.assign({}, them[0], { updated_at: '2027-02-21T12:00:00+07:00' })]), ['Đã qua ngày ', 'Đã qua ngày ']);
eq('mở lần nữa', goi('reopenPhieu_', { phieu_id: pid(d1) }, ai(5, 'P2')).ok, true);
eq('nộp lại', cham(d1, '2027-02-21T12:05:00+07:00', them), []);

/* 5. Sổ tháng đã đóng: khắc phục vẫn được, chỉ mở lại được phiếu của hôm qua */
s.at('2027-02-28T15:00:00+07:00');
const d2 = '2027-02-28';
cham(d2, '2027-02-28T15:00:00+07:00', [rec(d2, 'SAG01', 'NIL', '2027-02-28T14:00:00+07:00')]);
s.at('2027-03-01T08:00:00+07:00'); s.props['V3_CLOSED_2027-02'] = 'x';
eq('phiếu cũ trong sổ đã đóng: không', /đã đóng/.test(goi('reopenPhieu_', { phieu_id: pid(d1) }, ai(5, 'P2')).loi), true);
eq('phiếu hôm qua: được', goi('reopenPhieu_', { phieu_id: pid(d2) }, ai(5, 'P2')).ok, true);
s.at('2027-03-02T07:00:00+07:00');
eq('ảnh của phiếu đang mở lại qua được bước kiểm tra sổ đóng', [d2, d1].map((d) => /đã đóng/.test(goi('uploadPhoto_', { finding_id: `FD_${pid(d)}_SAG01_S`, slot: 1, data: '' }, A).loi)), [false, true]);
eq('ghi finding sau khi sổ đóng', cham(d2, '2027-03-02T07:05:00+07:00', [rec(d2, 'SAG01', 'FINDING', '2027-03-02T07:00:00+07:00', ['Thiếu ảnh'])]), []);
eq('khắc phục finding tháng đã đóng', goi('updateFinding_', { finding_id: `FD_${pid(d2)}_SAG01_S`, fix_status: 'CLOSED' }, ai(2, 'P4_SAG')).ok, true);

/* 6. Phiếu quên nộp: mở để làm bù (4.22) */
const phanCong = (d, ma = 'HC', active = 'TRUE') => { const o = { asg_id: pid(d), shift_date: d, team: 'Đội 5', branch: 'SAG', vaeco_id: A.vaeco_id, full_name: A.full_name, work_code: ma, active }; s.ss.thang.sh.PHAN_CONG.v.push(cot.map((k) => o[k] || '')); };
delete s.props['V3_CLOSED_2027-02'];
['2027-02-15', '2027-02-16', '2027-02-18'].forEach((d) => phanCong(d)); phanCong('2027-02-17', 'HC', 'FALSE');
const b1 = '2027-02-15', b2 = '2027-02-16', mo = (d, me) => goi('reopenPhieu_', { phieu_id: pid(d) }, me);
s.at('2027-02-16T10:00:00+07:00');
cham(b2, '2027-02-16T10:00:00+07:00', [rec(b2, 'SAG01', 'NIL', '2027-02-16T09:00:00+07:00')], 'draft');
eq('còn trong ngày: không cần mở', /còn trong giờ điền/.test(mo(b2, ai(5, 'P2')).loi), true);
eq('chưa đến ngày: không mở', /còn trong giờ điền/.test(mo('2027-02-18', ai(5, 'P2')).loi), true);
eq('qua ngày chưa mở: không điền được', cham(b1, '2027-02-16T10:00:00+07:00', [rec(b1, 'SAG01', 'NIL', '2027-02-16T10:00:00+07:00')]).length, 2);
eq('không có phân công: báo không thấy', /Không tìm thấy/.test(mo('2027-02-14', ai(5, 'P1')).loi), true);
s.at('2027-02-18T09:00:00+07:00');
eq('P3 đội khác: không', /FORBIDDEN/.test(mo(b1, ai(6, 'P3', 'Đội 6')).loi), true);
eq('đã bỏ phân công: không', /không còn trong phân công/.test(mo('2027-02-17', ai(1, 'P1', 'PKT')).loi), true);
eq('bị từ chối thì không để lại dòng thừa', [P(b1), P('2027-02-17')].filter(Boolean).length, 0);
s.run('DA_GUI = []');
eq('P1 mở phiếu chưa làm mục nào', mo(b1, ai(7, 'P1', 'PKT')).ok, true);
eq('ghi dấu làm bù, người mở, hạn 24 giờ', ['status', 'lam_bu_at', 'lam_bu_by', 'reopen_until', 'first_submitted_at'].map((k) => P(b1)[k]), ['draft', '2027-02-18T09:00:00+07:00', 'VAE00007', '2027-02-19T09:00:00+07:00', '']);
eq('báo người được phân công', s.run('DA_GUI.map((m) => m.to + " " + m.title)'), ['VAE00001 Làm bù checklist SAG ngày 15/02/27']);
eq('P3 mở phiếu làm dở, giữ kết quả cũ', [mo(b2, ai(4, 'P3')).ok, P(b2).nil, P(b2).lam_bu_by], [true, '1', 'VAE00004']);
eq('làm bù và nộp', cham(b1, '2027-02-18T11:00:00+07:00', [rec(b1, 'SAG01', 'NIL', '2027-02-18T10:30:00+07:00')]), []);
eq('nộp xong vẫn mang dấu làm bù', [P(b1).status, P(b1).lam_bu_by, P(b1).submitted_at, !!P(b1).started_at], ['submitted', 'VAE00007', '2027-02-18T11:00:00+07:00', true]);
eq('máy nhận được dấu', goi('phieuDetail_', { phieu_id: pid(b1) }, A).assignment.lam_bu_by, 'VAE00007');
s.at('2027-02-18T12:00:00+07:00'); mo(b1, ai(4, 'P3'));
eq('mở lại sau khi đã nộp bù: dấu cũ giữ nguyên', [P(b1).lam_bu_by, P(b1).reopened_by, P(b1).first_submitted_at], ['VAE00007', 'VAE00004', '2027-02-18T11:00:00+07:00']);
s.at('2027-02-19T12:00:00+07:00');
eq('quá 24 giờ chưa nộp: khóa', cham(b2, '2027-02-19T12:00:00+07:00', []), ['Đã qua ngày ']);
eq('mở làm bù lần nữa', [mo(b2, ai(5, 'P2')).ok, P(b2).lam_bu_by], [true, 'VAE00005']);
s.props['V3_CLOSED_2027-02'] = 'x';
s.at('2027-03-02T08:00:00+07:00');
eq('sổ tháng đã đóng: không', /đã đóng/.test(mo(b2, ai(5, 'P2')).loi), true);

console.log(`${dung} đúng, ${sai} sai`);
process.exit(sai ? 1 : 0);
