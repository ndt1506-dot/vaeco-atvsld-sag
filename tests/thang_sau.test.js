/* tests/thang_sau.test.js – Đọc trước tháng sau không đổi tài khoản đang dùng (máy chủ 4.17).
 * Chạy: node tests/thang_sau.test.js   (người và mã trong test đều bịa) */
'use strict';
process.env.TZ = 'Asia/Ho_Chi_Minh';
const { mayChu } = require('./phan_doi_theo_file.test.js');
let dung = 0, sai = 0;
const eq = (ten, a, b) => { const x = JSON.stringify(a), y = JSON.stringify(b); if (x === y) dung++; else { sai++; console.log(`SAI  ${ten}\n     nhận ${x}\n     cần  ${y}`); } };

const id = (n) => 'VAE' + String(n).padStart(5, '0'), link = (s) => s.padEnd(30, 'x');
const bcc = (thang, nam, list) => [['Tháng', String(thang)], ['Năm', String(nam)], ['STT', 'Mã VAECO', 'Họ và Tên', 'Tổ'].concat(Array.from({ length: 31 }, (_, i) => String(i + 1)))]
  .concat(list.map((n, i) => [String(i + 1), id(n), 'Người ' + n, '34'].concat(Array(31).fill('HC'))));
const dong = Array.from({ length: 110 }, (_, i) => 1000 + i);
const dau = ['vaeco_id', 'full_name', 'team', 'to', 'role', 'active', 'manual', 'month_seen', 'mgr_teams', 'home_team'];
const user = (n, team, home) => [id(n), 'Người ' + n, team, '34', 'P4_SAG', 'TRUE', 'FALSE', '2026-12', '', home || ''];
const books = () => ({
  cfg: { SETTINGS: [['key', 'value', 'note'], ['linkbcc_id', 'lk', ''], ['nhan_su_id', 'ns', ''], ['scan_teams', 'Đội 5, Đội 6', '']],
    USERS: [dau, user(1, 'Đội 5', 'Đội 6'), user(2, 'Đội 6')].concat(dong.map((n) => user(n, 'Đội 5'))),
    TEAMS: [['code', 'name', 'to_rule', 'sag', 'atvsld', 'active'], ['Đội 5', 'Đội 5', 'zone', 'TRUE', 'TRUE', 'TRUE'], ['Đội 6', 'Đội 6', 'zone', 'TRUE', 'TRUE', 'TRUE']] },
  lk: { LINKBCC: [['Đội', 'Lẻ', 'Chẵn']].concat([5, 6].map((n) => ['ĐỘI ' + n, link('le' + n), link('chan' + n)])) },
  ns: { 'DS HAN Base (Current)': [['STT', 'Mã VAECO', 'Họ và tên', 'Đơn vị gốc', 'Đơn vị hiện tại', 'From', 'To']].concat([[1, 'Đội 6'], [2, 'Đội 6'], [3, 'Đội 6']].concat(dong.map((n) => [n, 'Đội 5'])).map((g) => ['', id(g[0]), 'Người ' + g[0], g[1], g[1], '', ''])),
    'Luân chuyển nội bộ': [['STT', 'Mã NV', 'From', 'To', 'Đơn vị tăng cường\n (Đơn vị đến)'], ['', id(1), '01/12/2026', '31/12/2026', 'Đội 5']] }, // người 1 hết hạn tăng cường ngày 31/12
  [link('chan5')]: { 'Bảng chấm công': bcc(12, 2026, [1].concat(dong)) }, [link('chan6')]: { 'Bảng chấm công': bcc(12, 2026, [2]) },
  [link('le5')]: { 'Bảng chấm công': bcc(11, 2026, dong) }, [link('le6')]: { 'Bảng chấm công': bcc(1, 2027, [1, 2, 3]) }, // Đội 5 chưa chuyển bảng; người 3 mới vào
  t12: { NHAN_VIEN: [], NGUON: [], PHAN_CONG: [], PHIEU: [] },
  t01: { NHAN_VIEN: [], NGUON: [], PHAN_CONG: [], PHIEU: [] },
});
const P1 = "{ role: 'P1', team: 'Đội 5', vaeco_id: 'VAE99999' }";
const moi = (co01) => { const s = mayChu(books(), '2026-12-31T10:00:00+07:00'); s.props['V3_MONTH_2026-12'] = 't12'; if (co01) s.props['V3_MONTH_2027-01'] = 't01'; return s; };
const doi = (s, n) => { const r = s.rows('cfg', 'USERS').find((x) => x.vaeco_id === id(n)); return r && [r.team, r.home_team, r.month_seen]; };

/* 1. Đọc trước tháng 1: sổ tháng 1 theo đội mới, tài khoản giữ nguyên */
let s = moi(true);
s.run("buildMonth_('2026-12')");
s.run("buildMonth_('2027-01')");
eq('tài khoản giữ đội đang làm', doi(s, 1), ['Đội 5', 'Đội 6', '2026-12']);
const nv1 = s.rows('t01', 'NHAN_VIEN');
eq('sổ tháng 1 theo đội của tháng 1', nv1.filter((r) => r['Mã VAECO'] === id(1)).map((r) => [r['Đội'], r['04/01/27']]), [['Đội 6', 'HC']]);
eq('đội chưa chuyển bảng: có danh sách, chưa có lịch', nv1.filter((r) => r['Mã VAECO'] === id(1000)).map((r) => [r['Đội'], r['04/01/27']]), [['Đội 5', '']]);
eq('người mới có tài khoản để giao việc', doi(s, 3), ['Đội 6', '', '2027-01']);

/* 2. Sang tháng thì tài khoản chuyển đội */
s.at('2027-01-01T00:20:00+07:00');
s.run("buildMonth_('2027-01')");
eq('sang tháng 1 chuyển về đội gốc', doi(s, 1), ['Đội 6', '', '2027-01']);

/* 3. Tài khoản đã bị đổi nhầm: đọc lại tháng này thì về đúng đội */
s = moi(true);
s.ss.cfg.sh.USERS.v[1][2] = 'Đội 6';
s.run(`refreshRoster_({ month: '2026-12' }, ${P1})`);
eq('đọc lại tháng này trả về đúng đội', doi(s, 1)[0], 'Đội 5');

/* 4. Mỗi đêm đọc luôn tháng sau */
s = moi(true);
s.run('dailyRefresh()');
eq('0h đọc cả tháng sau', [s.rows('t12', 'NHAN_VIEN').length > 100, s.rows('t01', 'NHAN_VIEN').length > 100, s.rows('t01', 'NGUON').length], [true, true, 2]);
eq('0h không đổi tài khoản theo tháng sau', doi(s, 1)[0], 'Đội 5');
const nk = () => s.ss.cfg.sh.AUDIT_LOG.v.map((r) => r[3]);
eq('có ghi nhật ký', nk().indexOf('docThangSau') >= 0, true);
s = moi(true); s.ss.t01.sh.NHAN_VIEN.clearContents = () => { throw new Error('hỏng'); };
eq('tháng sau lỗi: tháng này vẫn quét xong', [typeof s.run('dailyRefresh()'), s.props.V3_SCAN_DAY, nk().indexOf('docThangSauLoi') >= 0], ['object', '2026-12-31', true]);

/* 4b. Trước ngày 28 không tự quét tháng sau, từ ngày 28 thì quét; nút "Đọc lại bảng chấm công" vẫn dùng được */
const quet = (ngay) => { const x = moi(true); x.at(ngay + 'T00:10:00+07:00'); x.run('dailyRefresh()'); return [x.rows('t12', 'NHAN_VIEN').length > 100, x.ss.t01.sh.NHAN_VIEN.getLastRow() > 100]; };
eq('ngày 27: chỉ quét tháng này', quet('2026-12-27'), [true, false]);
eq('ngày 28: quét cả tháng sau', quet('2026-12-28'), [true, true]);
s = moi(false); s.at('2026-12-27T10:00:00+07:00');
eq('ngày 27 mở tháng sau: không tạo sổ', [s.run(`grid_({ team: 'Đội 5', month: '2027-01' }, ${P1})`).ok, 'V3_MONTH_2027-01' in s.props], [true, false]);
s = moi(true); s.at('2026-12-27T10:00:00+07:00');
eq('ngày 27 bấm đọc lại tháng sau: vẫn đọc', s.run(`refreshRoster_({ month: '2027-01' }, ${P1})`).ok, true);

/* 5. Mở tháng xa: không tạo sổ, không đổi gì */
s = moi(false);
s.run("cfg_('USERS')"); // lần đọc đầu tự thêm cột còn thiếu
const truoc = JSON.stringify(s.ss.cfg.sh.USERS.v);
const g = s.run(`grid_({ team: 'Đội 5', month: '2027-12' }, ${P1})`);
eq('mở tháng 12/2027', [g.ok, g.source, 'V3_MONTH_2027-12' in s.props, JSON.stringify(s.ss.cfg.sh.USERS.v) === truoc], [true, null, false, true]);
let loi = ''; try { s.run(`refreshRoster_({ month: '2027-12' }, ${P1})`); } catch (e) { loi = e.message; }
eq('không đọc lại tháng xa', /Chỉ đọc được/.test(loi), true);

console.log(`${dung} đúng, ${sai} sai`);
process.exit(sai ? 1 : 0);
