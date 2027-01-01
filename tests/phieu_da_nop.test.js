/* tests/phieu_da_nop.test.js – Máy còn mục chờ gửi mà phiếu đã nộp ở nơi khác: lấy theo máy chủ, không báo đỏ mãi, không mất finding (web 4.18.3).
 * Chạy bằng dong_bo.js thật, máy chủ và bộ nhớ máy giả. Chạy: node tests/phieu_da_nop.test.js */
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
const J = JSON.stringify;
let dung = 0, sai = 0;
const eq = (ten, a, b) => { if (J(a) === J(b)) dung++; else { sai++; console.log(`SAI  ${ten}\n     nhận ${J(a)}\n     cần  ${J(b)}`); } };
const LOI = 'Phiếu đã nộp – nhờ P1/P2 mở lại nếu cần sửa', KEY = { records: 'record_id', phieus: 'phieu_id' };

function may(phieu, recs, sv) { // sv: {status, records} trên máy chủ
  const kho = { records: {}, phieus: {}, cache: {} }, bao = [], goi = [];
  const put = (st, o) => { kho[st][o[KEY[st]]] = JSON.parse(J(o)); };
  put('phieus', Object.assign({ phieu_id: 'P1', local_by: 'V1', updated_at: 't1' }, phieu));
  recs.forEach((r) => put('records', Object.assign({ record_id: 'P1_' + r.item_id, phieu_id: 'P1', local_by: 'V1', updated_at: 't1', photos: [] }, r)));
  const el = { classList: { toggle() {} }, setAttribute() {} };
  const c = vm.createContext({ console, setTimeout() {}, clearTimeout() {}, navigator: { onLine: true }, $: () => el, TPL: {}, apiUrl: () => 'x', rerender() {}, nowIso: () => 'nay', setting: () => 14,
    S: { user: { vaeco_id: 'V1' }, token: 't', meta: {}, dep: {}, view: 'info' }, toast: (m, k) => bao.push([m, k]),
    DB: { all: async (st) => Object.values(kho[st]).map((o) => JSON.parse(J(o))), get: async (st, k) => kho[st][k] && JSON.parse(J(kho[st][k])), put: async (st, o) => put(st, o), del: async (st, k) => { delete kho[st][k]; },
      byIndex: async (st, i, v) => Object.values(kho[st]).filter((o) => o.phieu_id === v).map((o) => JSON.parse(J(o))), kvSet: async () => {} },
    api: async (lenh, b) => {
      goi.push(lenh);
      if (lenh === 'phieuDetail') return { ok: true, phieu: { status: sv.status, submitted_at: '08:00', total: 18, done: 18 }, records: sv.records };
      const id = b.records.map((r) => r.record_id).concat(b.phieus.map((p) => p.phieu_id));
      return sv.status === 'submitted' ? { saved: [], rejected: id.map((x) => ({ id: x, error: LOI })) } : { saved: id, rejected: [] };
    } });
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'js/core/dong_bo.js'), 'utf8'), c);
  return { kho, bao, goi, sv, sync: (tay) => vm.runInContext(`syncNow(${!!tay})`, c), cho: () => c.S.pending };
}
const nil = (item_id, status = 'NIL') => ({ record_id: 'P1_' + item_id, status, note: '' });

(async () => {
  // 1. Như ảnh chủ app gửi: phiếu nộp ở máy khác, máy này còn dở
  let m = may({ status: 'draft', sync: 'pending', done: 13 }, [{ item_id: 'A', status: 'NIL', sync: 'pending' }, { item_id: 'B', status: 'NIL', sync: 'pending' }, { item_id: 'C', status: '', sync: 'pending' }], { status: 'submitted', records: [nil('A'), nil('C')] });
  await m.sync();
  eq('nhận trạng thái đã nộp', [m.kho.phieus.P1.status, m.kho.phieus.P1.sync, m.kho.phieus.P1.submitted_at, m.kho.phieus.P1.done], ['submitted', 'synced', '08:00', 18]);
  eq('kết quả theo máy chủ, mục máy chủ không có thì bỏ', Object.values(m.kho.records).map((r) => [r.item_id, r.status, r.sync]), [['A', 'NIL', 'synced'], ['C', 'NIL', 'synced']]);
  eq('hết mục chờ, không báo đỏ', [m.cho(), m.bao.map((x) => x[1])], [0, ['ok']]);
  const n = m.goi.length; await m.sync();
  eq('lần sau không gửi lại, không báo lại', [m.goi.length - n, m.bao.length], [0, 1]);

  // 2. Nộp rồi mất mạng lúc nhận trả lời
  m = may({ status: 'submitted', submitted_at: '07:59', sync: 'pending' }, [{ item_id: 'A', status: 'NIL', sync: 'synced' }], { status: 'submitted', records: [nil('A')] });
  await m.sync();
  eq('nộp rồi mà chưa nhận trả lời: coi là đã gửi', [m.kho.phieus.P1.sync, m.cho(), m.bao.map((x) => x[1])], ['synced', 0, ['ok']]);

  // 3. Finding chưa lên máy chủ: giữ, báo một lần, mở lại phiếu thì tự gửi
  m = may({ status: 'draft', sync: 'pending' }, [{ item_id: 'A', status: 'FINDING', note: 'Sàn bẩn', sync: 'pending' }, { item_id: 'B', status: 'FINDING', note: 'Thiếu nhãn', sync: 'pending' }], { status: 'submitted', records: [nil('A'), { record_id: 'P1_B', status: 'FINDING', note: 'Thiếu nhãn' }] });
  await m.sync(); await m.sync();
  eq('giữ finding máy chủ chưa có', [m.kho.records.P1_A.status, m.kho.records.P1_A.note, m.kho.records.P1_A.sync, m.kho.records.P1_B.sync, m.cho()], ['FINDING', 'Sàn bẩn', 'error', 'synced', 1]);
  eq('chỉ báo đỏ một lần', m.bao.map((x) => x[1]), ['err']);
  await m.sync(true);
  eq('bấm đồng bộ thì nói rõ', [m.bao.length, /Báo nhanh/.test(m.bao[1][0])], [2, true]);
  m.sv.status = 'draft'; await m.sync();
  eq('mở lại phiếu: tự gửi', [m.kho.records.P1_A.sync, m.cho()], ['synced', 0]);

  // 4. Bình thường không đổi
  m = may({ status: 'draft', sync: 'pending' }, [{ item_id: 'A', status: 'NIL', sync: 'pending' }], { status: 'draft', records: [] });
  await m.sync(true);
  eq('phiếu chưa nộp: gửi như cũ', [m.goi, m.cho(), m.bao[0][1]], [['saveBatch'], 0, 'ok']);
  console.log(sai ? `${sai} kiểm tra SAI, ${dung} đúng` : `Phiếu đã nộp: ${dung} kiểm tra đúng`);
  process.exit(sai ? 1 : 0);
})();
