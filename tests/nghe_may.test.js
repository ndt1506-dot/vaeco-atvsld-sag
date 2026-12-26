/* tests/nghe_may.test.js – Bộ nghe tiếng Việt trên máy: phần tính toán của js/lib/nghe_may.js, cách chọn chữ của js/lib/nghe_chon.js,
 * bảng ngu_canh.bin và file cau_finding.txt.
 * Chạy: node tests/nghe_may.test.js   (không cần mạng, không cần cài gì thêm, Node ≥ 18)
 * Không chạy mô hình (90 MB tải từ mạng); mô hình thử trên trình duyệt. Thoát mã 1 nếu có chỗ sai. */
'use strict';
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const crypto = require('crypto');
const ROOT = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
let pass = 0, fail = 0;
const eq = (name, a, b) => { const x = JSON.stringify(a), y = JSON.stringify(b); if (x === y) pass++; else { fail++; console.log(`SAI  ${name}\n     nhận ${x}\n     cần  ${y}`); } };

(async () => {
  const nap = (p) => import('data:text/javascript;base64,' + Buffer.from(read(p)).toString('base64'));
  const { fbank, catDoan, coLoi, NguCanh } = await nap('js/lib/nghe_may.js');
  const { CauFinding, tachAm, giaLech, dauCu, doChac } = await nap('js/lib/nghe_chon.js');
  const worker = read('js/lib/nghe_worker.js'), page = read('js/lib/nghe_offline.js'), sw = read('sw.js');

  /* ---------- các file khớp nhau ---------- */
  const bin = fs.readFileSync(path.join(ROOT, 'js/lib/ngu_canh.bin'));
  const [, size, hash] = worker.match(/NGU_CANH = file\(new URL\('ngu_canh\.bin', import\.meta\.url\)\.href, (\d+), '(\w+)'\)/) || [];
  eq('ngu_canh.bin: dung lượng ghi trong nghe_worker.js', Number(size), bin.length);
  eq('ngu_canh.bin: mã SHA-256 ghi trong nghe_worker.js', hash, crypto.createHash('sha256').update(bin).digest('hex'));
  eq('tên kho hai bên', (worker.match(/KHO = '([^']+)'/) || [])[1], (page.match(/NGHE_CACHE = '([^']+)'/) || [])[1]);
  for (const f of ['nghe_offline.js', 'nghe_worker.js', 'nghe_may.js', 'nghe_chon.js', 'cau_finding.txt']) eq(`sw.js lưu sẵn ${f}`, sw.includes(`'./js/lib/${f}'`), true);

  /* ---------- phổ âm thanh: số mẫu tính bằng thư viện gốc kaldi-native-fbank ---------- */
  const tone = Float32Array.from({ length: 8000 }, (_, i) => 0.3 * Math.sin(2 * Math.PI * 440 * i / 16000) + 0.1 * Math.sin(2 * Math.PI * 3000 * i / 16000));
  const { data, T } = fbank(tone);
  eq('số khung', T, 50);
  for (const [t, b, v] of [[0, 10, -0.939], [10, 5, -10.457], [10, 14, 3.325], [25, 40, -15.241], [25, 55, -4.134], [49, 79, -6.165]]) eq(`phổ khung ${t} dải ${b}`, Math.abs(data[t * 80 + b] - v) < 0.002, true);

  /* ---------- cắt đoạn dài ở chỗ lặng ---------- */
  const dai = new Float32Array(50 * 16000).fill(0.1);
  dai.fill(0, 15 * 16000, 15.5 * 16000); // lặng ở giây 15
  const doan = catDoan(dai);
  eq('không mất mẫu nào', doan.reduce((n, d) => n + d.length, 0), dai.length);
  eq('mỗi đoạn không quá 20 giây', doan.every((d) => d.length <= 20 * 16000), true);
  eq('cắt đúng chỗ lặng', Math.abs(doan[0].length / 16000 - 15.25) < 0.2, true);
  eq('câu ngắn giữ nguyên', catDoan(new Float32Array(16000)).length, 1);
  const noi = new Float32Array(8 * 16000).fill(0.1);
  noi.fill(0.001, 3 * 16000, 4 * 16000); // ngừng 1 giây giữa hai lỗi
  noi.fill(0.001, 6 * 16000, 6.3 * 16000); // lấy hơi 0,3 giây
  eq('ngừng lâu thì cắt, lấy hơi thì không', catDoan(noi).map((d) => (d.length / 16000).toFixed(1)), ['3.5', '4.5']);

  /* ---------- tiếng ồn không thành chữ ---------- */
  eq('lời nói rõ', coLoi([['kính bảo hộ bị xước', -2.1], ['kính bảo hộ bị sước', -2.4]]), true);
  eq('chỉ có tiếng ồn', coLoi([['cảm ơn', -7.4], ['tôi', -3.4], ['thế', -3.6]]), false);

  /* ---------- tách âm, mức nghe lệch ---------- */
  eq('tách âm', ['giẻ', 'gì', 'giếng', 'quét', 'nguyên', 'khoang', 'tàu', 'bánh', 'xoong', 'ở', 'cargo'].map(tachAm), [
    ['gi', 0, 'e', '', 3], ['gi', 0, 'i', '', 1], ['gi', 0, 'iê', 'ng', 2], ['k', 1, 'e', 't', 2], ['ng', 1, 'iê', 'n', 0], ['kh', 1, 'a', 'ng', 0],
    ['t', 0, 'ă', 'w', 1], ['b', 0, 'ă', 'nh', 2], ['x', 0, 'o', 'ng', 0], ['', 0, 'ơ', '', 3], null]);
  const lech = (nghe, noi) => giaLech(tachAm(nghe), tachAm(noi));
  eq('đọc y như nhau thì không mất gì', lech('hoá', 'hóa'), 0);
  eq('"bệnh" gần "bẩn" hơn "bàn chân" gần "bẩn"', lech('bệnh', 'bẩn') < lech('chân', 'bẩn'), true);

  /* ---------- file kiến thức finding ---------- */
  const txt = read('js/lib/cau_finding.txt'), MUC = ['từ nước ngoài', 'vật : tình trạng', 'đánh số', 'chỗ', 'mở đầu', 'câu'], sai = [];
  let muc = '';
  txt.split('\n').forEach((l, k) => {
    if (!l || l[0] === '#') return;
    const m = l.match(/^\[(.+)\]$/);
    if (m) { muc = m[1]; if (!MUC.includes(muc)) sai.push(`dòng ${k + 1}: không có mục [${muc}]`); return; }
    const cap = muc === 'từ nước ngoài' || muc === 'vật : tình trạng';
    if (cap !== (l.split(' : ').length === 2) || l !== l.toLowerCase() || /\|\||\|$|^\||\t| {2}/.test(l)) sai.push(`dòng ${k + 1}: ${l.slice(0, 50)}`);
  });
  eq('cau_finding.txt viết đúng cách', sai, []);

  /* ---------- chọn câu hợp nghĩa ---------- */
  const raw = zlib.gunzipSync(bin), buf = () => raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length);
  const bo = new CauFinding(txt, new NguCanh(buf()));
  eq('số chữ còn trong mức cho phép', bo.id.size < 16384, true);
  /** Mỗi đoạn là một câu nghe được, hoặc danh sách [[câu, điểm nghe], …]. -0,3 mỗi chữ = giọng địa phương, nghe hơi khó */
  const sua = (...doan) => bo.chon(doan.map((d) => (typeof d === 'string' ? [[d, -0.3 * d.split(' ').length]] : d)));
  const GIONG = { // máy nghe thành → phải viết
    'dẻ lau bị bẩn': 'giẻ lau bị bẩn', 'rẻ lau bị bệnh': 'giẻ lau bị bẩn', 'rễ lâu bị bệnh': 'giẻ lau bị bẩn',
    'thắng đốc chưa được kéo vào': 'thang dock chưa được kéo vào', 'san bị bệnh': 'sàn bị bẩn',
    'rẻ lau bị bệnh san bị bệnh tăng đốc chưa kéo vào': 'giẻ lau bị bẩn, sàn bị bẩn, thang dock chưa kéo vào',
    'cửa buồng cao gô chưa đóng': 'cửa buồng cargo chưa đóng', 'sàn hăng ga chơn chượt': 'sàn hangar trơn trượt', 'chưa nên rào chắn': 'chưa lên rào chắn',
    'rẻ nau để bừa trên sàn': 'giẻ lau để bừa trên sàn', 'nốp xe thang bị mòn': 'lốp xe thang bị mòn', 'người nao động không đội mũ': 'người lao động không đội mũ',
    'dây lối đất bị đứt': 'dây nối đất bị đứt', 'kính bảo hộ bị sước': 'kính bảo hộ bị xước', 'hoá chất không có nhãn': 'hóa chất không có nhãn',
  };
  for (const [a, b] of Object.entries(GIONG)) eq(`"${a}"`, sua(a), b);
  for (const s of ['giá rẻ hơn', 'chị ấy ra chợ mua rau', 'quý khách vui lòng chờ', 'nắp hộp dụng cụ bị hỏng', 'chưa lắp nắp che an toàn', 'da tay bị khô', 'dầu loang trên nền nhà', 'hôm nay trời mưa to', 'đã báo cáo giám đốc']) eq(`giữ nguyên "${s}"`, sua(s), s);
  /* ---------- soát câu của AI Google ---------- */
  const MAY = 'giẻ lau bị bẩn, sàn bị bẩn, thang dock chưa kéo vào';
  eq('chữ sai mà máy cũng nghe ra chữ đúng thì sửa', bo.sua('Rẻ lau bị bệnh, sàn bị bệnh, thang đốc chưa kéo vào.', MAY, -0.36), 'Giẻ lau bị bẩn, sàn bị bẩn, thang dock chưa kéo vào.');
  eq('câu đúng thì giữ nguyên', bo.sua('Giẻ lau bị bẩn, sàn bị bẩn, thang dock chưa kéo vào.', MAY, -0.36), 'Giẻ lau bị bẩn, sàn bị bẩn, thang dock chưa kéo vào.');
  eq('giữ số, chữ hoa, dấu câu', bo.sua('Cửa buồng cao gô (VN-A321) chưa đóng, thiếu 2 cọc tiêu!', 'cửa buồng cargo vn a ba hai một chưa đóng, thiếu hai cọc tiêu', -0.3), 'Cửa buồng cargo (VN-A321) chưa đóng, thiếu 2 cọc tiêu!');
  eq('máy nghe ra chữ khác thì tin Google', bo.sua('Ống khí nén bị xì ở đầu nối.', 'ống khí nén bị dài ở đầu nối', -0.36), 'Ống khí nén bị xì ở đầu nối.');
  const RE_LAU = [['rồi lâu bị bệnh', -2.3], ['rất là lâu bị bệnh', -2.6], ['dễ lo bị bệnh', -3.1], ['dễ lâu bị bệnh', -4.6], ['rồi lâu bị bận', -10]]; // mô hình nghe không chắc: nhiều câu gần bằng điểm nhau
  eq('nghe không rõ thì sửa nhiều', sua(RE_LAU), 'giẻ lau bị bẩn');
  eq('nghe rất rõ thì ít sửa', sua([['sao nhà cửa lại bừa bộn như thế này', -0.4]]), 'sao nhà cửa lại bừa bộn như thế này');
  eq('người vốn có giọng khó nghe thì lần này nghe rõ vẫn sửa', [bo.chon([[['san bị bệnh', -0.1]]]), bo.chon([[['san bị bệnh', -0.1]]], -0.5)], ['sàn bị bệnh', 'sàn bị bẩn']);
  eq('ngừng giữa hai lỗi thì có dấu phẩy', sua(RE_LAU, 'thắng đốc chưa được kéo vào', 'sàn có vết dầu mỡ', 'ơi', 'chưa lên rào chắn'), 'giẻ lau bị bẩn, thang dock chưa được kéo vào, sàn có vết dầu mỡ, chưa lên rào chắn');
  eq('chọn câu hợp nghĩa', sua([['cửa thoát hiểm bị chậm', -1], ['cửa thoát hiểm bị chặn', -1.6]]), 'cửa thoát hiểm bị chặn');
  eq('độ chắc của giọng', [doChac([[['một hai', -1], ['một', -3]], [['ba bốn', -3]]]), doChac([])], [-1, 0]);
  eq('không có lời', [bo.chon([]), sua([['', -0.5]])], ['', '']);
  eq('đặt dấu kiểu cũ', ['hoá', 'thuỷ', 'quý', 'khoẻ', 'toàn'].map(dauCu), ['hóa', 'thủy', 'quý', 'khỏe', 'toàn']);
  eq('thiếu cau_finding.txt vẫn chạy', new CauFinding('', new NguCanh(buf())).chon([[['dẻ lau bị bẩn', -1]]]), 'giẻ lau bị bẩn');

  console.log(`${pass} đúng, ${fail} sai`);
  process.exit(fail ? 1 : 0);
})();
