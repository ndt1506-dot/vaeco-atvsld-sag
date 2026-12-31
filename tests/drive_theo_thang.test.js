/* tests/drive_theo_thang.test.js – Mỗi tháng một thư mục Drive <năm>/<tháng>/<năm>, chuyển dữ liệu cũ sang (máy chủ 4.19).
 * Chạy: node tests/drive_theo_thang.test.js   (Drive giả trong bộ nhớ, tên và mã đều bịa) */
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
let dung = 0, sai = 0;
const eq = (ten, a, b) => { const x = JSON.stringify(a), y = JSON.stringify(b); if (x === y) dung++; else { sai++; console.log(`SAI  ${ten}\n     nhận ${x}\n     cần  ${y}`); } };

function moi(ngay) {
  const N = {}, props = {}; let dem = 0, cam = () => false;
  const it = (a) => { let i = 0; return { hasNext: () => i < a.length, next: () => a[i++] }; };
  const nut = (name, cha, dir) => {
    const o = { id: 'n' + (++dem), name, cha, dir, rac: false };
    const con = (d, ten) => it(Object.values(N).filter((x) => x.cha === o && !x.rac && x.dir === d && (ten === undefined || x.name === ten)));
    Object.assign(o, { getId: () => o.id, getName: () => o.name, setName: (n) => { o.name = n; }, isTrashed: () => o.rac, setTrashed: (v) => { o.rac = v; },
      getParents: () => it(o.cha ? [o.cha] : []), getFolders: () => con(true), getFiles: () => con(false), getFoldersByName: (n) => con(true, n), getFilesByName: (n) => con(false, n),
      createFolder: (n) => nut(n, o, true), createFile: (b) => nut(b.name, o, false), setDescription() {}, getDescription: () => '{}',
      getBlob: () => ({ getContentType: () => 'image/jpeg', getBytes: () => [1] }),
      moveTo: (d) => { if (cam(o)) throw new Error('không có quyền'); o.cha = d; } });
    return (N[o.id] = o);
  };
  const goc = nut('VAECO_SAG_ATVSLD', null, true);
  props.V3_ROOT_ID = goc.id;
  const lay = (id) => { if (!N[id]) throw new Error('không thấy ' + id); return N[id]; };
  const ctx = vm.createContext({ console, Logger: { log() {} }, DriveApp: { getFolderById: lay, getFileById: lay },
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => (k in props ? props[k] : null), setProperty: (k, v) => { props[k] = v; }, getProperties: () => Object.assign({}, props) }) },
    Utilities: { base64Decode: () => [1, 2, 3], base64Encode: () => 'x', newBlob: (b, m, name) => ({ name }), formatDate: () => ngay },
  });
  const dir = path.join(__dirname, '..', 'apps-script');
  fs.readdirSync(dir).filter((f) => f.endsWith('.gs')).sort().forEach((f) => vm.runInContext(fs.readFileSync(path.join(dir, f), 'utf8'), ctx, { filename: f }));
  vm.runInContext(`audit_ = () => {}; ymd_ = () => '${ngay}'; now_ = () => '${ngay}T08:00:00';`, ctx);
  const duong = (x) => (x.cha && x.cha !== goc ? duong(x.cha) + ' > ' : '') + x.name;
  const song = (x) => !x.rac && (!x.cha || song(x.cha));
  const cay = () => Object.values(N).filter((x) => x !== goc && song(x) && !Object.values(N).some((y) => y.cha === x && !y.rac)).map(duong).sort();
  const dat = (d, dir) => d.split(' > ').reduce((p, n, i, a) => { const last = i === a.length - 1; const f = p.getFoldersByName(n); return !last || dir ? (f.hasNext() ? f.next() : p.createFolder(n)) : nut(n, p, false); }, goc);
  return { run: (e) => vm.runInContext(e, ctx), cay, dat, props, N, duong, cam: (f) => { cam = f; } };
}
const F = 'FD_PC_20270105_D5_SAG_VAE00001_SAG01_X', ME = "{ vaeco_id: 'VAE00001', role: 'P4_SAG', team: 'Đội 5' }";

/* 1. Tháng mới: đủ cấu trúc, ảnh vào đúng chỗ, xem lại được đúng đội */
let s = moi('2027-01-05');
s.run("monthTree_('2027-01')");
eq('cấu trúc tháng mới', s.cay(), ['2027 > 1/2027 > Ảnh finding', '2027 > 1/2027 > Ảnh khắc phục']);
const r = s.run(`uploadPhoto_({ finding_id: '${F}', data: 'x', team: 'Đội 5' }, ${ME})`);
eq('ảnh finding', s.duong(s.N[r.file_id]), `2027 > 1/2027 > Ảnh finding > Đội 5 > SAG > ${F}_1.jpg`);
const kp = JSON.parse(s.run(`(() => { const f = { team: 'Đội 5', branch: 'SAG' }; fixPhotos_(f, '${F}', '2027-01', { fix_photos: [{ data: 'x' }] }, ${ME}); return f.fix_photos_json; })()`))[0].file_id;
eq('ảnh khắc phục', s.duong(s.N[kp]), `2027 > 1/2027 > Ảnh khắc phục > Đội 5 > SAG > ${F}_KP_1.jpg`);
const xem = (id, team) => { try { return s.run(`getPhoto_({ file_id: '${id}' }, { vaeco_id: 'VAE2', role: 'P3', team: '${team}' }).ok`); } catch (e) { return e.message.slice(0, 9); } };
eq('xem ảnh theo đội', [xem(r.file_id, 'Đội 5'), xem(kp, 'Đội 5'), xem(kp, 'Đội 4')], [true, true, 'FORBIDDEN']);
s.run("monthTree_('2027-02')");
eq('tháng sau cùng cấu trúc', s.cay().filter((x) => /2\/2027/.test(x)), ['2027 > 2/2027 > Ảnh finding', '2027 > 2/2027 > Ảnh khắc phục']);

/* 2. Chuyển dữ liệu cũ: tháng 12 đã đóng (Luu_tru), tháng 1 đang mở, tháng xa để nguyên */
const cu = () => {
  const t = moi('2027-01-01');
  t.props['V3_MONTH_2026-12'] = t.dat('Luu_tru > 2026 > So12').id;
  t.props['V3_MONTH_2027-01'] = t.dat('Thang > 2027 > Thang_01-2027 > So01').id;
  t.props['V3_MONTH_2027-12'] = t.dat('Thang > 2027 > Thang_12-2027 > So12xa').id;
  t.props.V3_PT_2026 = t.dat('PhanTich2026').id;
  t.dat('HeThong'); t.dat('Thang > 2026', true);
  ['Đội 4 > SAG > a_1.jpg', 'Đội 4 > SAG > a_KP_1.jpg', 'Đội 5 > ATVSLD > b_1.jpg'].forEach((x) => t.dat('Luu_tru > 2026 > Anh_2026-12 > ' + x));
  t.dat('Anh_Finding > 2026-12 > Đội 5 > ATVSLD > muon_1.jpg'); // ảnh ca đêm gửi sau khi đóng sổ
  t.dat('Anh_Finding > 2027-01 > Đội 5 > SAG > c_KP_2.jpg');
  return t;
};
const xong = ['2026 > 12/2026 > So12', '2026 > 12/2026 > Ảnh finding > Đội 4 > SAG > a_1.jpg', '2026 > 12/2026 > Ảnh finding > Đội 5 > ATVSLD > b_1.jpg',
  '2026 > 12/2026 > Ảnh finding > Đội 5 > ATVSLD > muon_1.jpg', '2026 > 12/2026 > Ảnh khắc phục > Đội 4 > SAG > a_KP_1.jpg', '2026 > PhanTich2026',
  '2027 > 1/2027 > So01', '2027 > 1/2027 > Ảnh khắc phục > Đội 5 > SAG > c_KP_2.jpg', 'HeThong', 'Thang > 2027 > Thang_12-2027 > So12xa'].sort();
s = cu();
const truoc = Object.values(s.N).filter((x) => !x.dir).map((x) => x.id);
let k = s.run('gomDriveTheoThang()');
const tep = () => s.cay().filter((x) => !/(Ảnh finding|SAG)$/.test(x));
eq('cây sau khi chuyển', tep(), xong);
eq('không lỗi, bỏ qua tháng xa', [k.loi, k.con_nua, k.bo_qua.length], [[], false, 1]);
eq('không tệp nào mất hay đổi mã', truoc.every((id) => s.N[id] && !s.N[id].rac), true);
k = s.run('gomDriveTheoThang()');
eq('chạy lại không đổi gì', [k.so, k.anh, tep()], [0, 0, xong]);

/* 3. Một tệp không có quyền chuyển: báo lỗi, vẫn làm phần còn lại, không bỏ thư mục còn tệp */
s = cu(); s.cam((o) => o.name === 'So12' || o.name === 'muon_1.jpg');
k = s.run('gomDriveTheoThang()');
eq('báo đúng tệp lỗi', k.loi.length, 2);
eq('tệp lỗi còn nguyên chỗ cũ', s.cay().filter((x) => /So12$|muon/.test(x)), ['Anh_Finding > 2026-12 > Đội 5 > ATVSLD > muon_1.jpg', 'Luu_tru > 2026 > So12']);
s.cam(() => false); s.run('gomDriveTheoThang()');
eq('có quyền rồi chạy lại thì xong', tep(), xong);

console.log(`${dung} đúng, ${sai} sai`);
process.exit(sai ? 1 : 0);
