/* tests/nghe_may.test.js – Bộ nghe tiếng Việt trên máy (v4.11): phần tính toán của js/lib/nghe_may.js và bảng ngu_canh.bin.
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
  const { fbank, catDoan, coLoi, NguCanh, dauCu } = await import('data:text/javascript;base64,' + Buffer.from(read('js/lib/nghe_may.js')).toString('base64'));
  const worker = read('js/lib/nghe_worker.js'), page = read('js/lib/nghe_offline.js'), sw = read('sw.js');

  /* ---------- các file khớp nhau ---------- */
  const bin = fs.readFileSync(path.join(ROOT, 'js/lib/ngu_canh.bin'));
  const [, size, hash] = worker.match(/NGU_CANH = file\(new URL\('ngu_canh\.bin', import\.meta\.url\)\.href, (\d+), '(\w+)'\)/) || [];
  eq('ngu_canh.bin: dung lượng ghi trong nghe_worker.js', Number(size), bin.length);
  eq('ngu_canh.bin: mã SHA-256 ghi trong nghe_worker.js', hash, crypto.createHash('sha256').update(bin).digest('hex'));
  eq('tên kho hai bên', (worker.match(/KHO = '([^']+)'/) || [])[1], (page.match(/NGHE_CACHE = '([^']+)'/) || [])[1]);
  for (const f of ['nghe_offline.js', 'nghe_worker.js', 'nghe_may.js']) eq(`sw.js lưu sẵn ${f}`, sw.includes(`'./js/lib/${f}'`), true);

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

  /* ---------- tiếng ồn không thành chữ ---------- */
  eq('lời nói rõ', coLoi([['kính bảo hộ bị xước', -2.1], ['kính bảo hộ bị sước', -2.4]]), true);
  eq('chỉ có tiếng ồn', coLoi([['cảm ơn', -7.4], ['tôi', -3.4], ['thế', -3.6]]), false);

  /* ---------- ngữ cảnh ---------- */
  const raw = zlib.gunzipSync(bin);
  const ctx = new NguCanh(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length));
  const sua = (s) => ctx.chon([[s, -1]]);
  const DOC_GIONG = { // nghe ra → phải viết thành
    'dẻ lau bị bẩn': 'giẻ lau bị bẩn', 'rẻ lau bị bẩn': 'giẻ lau bị bẩn', 'xẻ lau bị bẩn': 'giẻ lau bị bẩn', 'rẻ nau để bừa trên sàn': 'giẻ lau để bừa trên sàn',
    'nốp xe thang bị mòn': 'lốp xe thang bị mòn', 'người nao động không đội mũ': 'người lao động không đội mũ', 'dây lối đất bị đứt': 'dây nối đất bị đứt',
    'kính bảo hộ bị sước': 'kính bảo hộ bị xước', 'xàn nhà chơn chượt': 'sàn nhà trơn trượt', 'hoá chất không có nhãn': 'hóa chất không có nhãn',
  };
  for (const [a, b] of Object.entries(DOC_GIONG)) eq(`"${a}"`, sua(a), b);
  for (const s of ['giá rẻ hơn', 'chị ấy ra chợ mua rau', 'quý khách vui lòng chờ', 'nắp hộp dụng cụ bị hỏng', 'chưa lắp nắp che an toàn', 'da tay bị khô', 'dầu loang trên nền nhà']) eq(`giữ nguyên "${s}"`, sua(s), s);
  eq('chọn câu hợp nghĩa', ctx.chon([['cửa thoát hiểm bị chậm', -1], ['cửa thoát hiểm bị chặn', -1.6]]), 'cửa thoát hiểm bị chặn');
  eq('điểm nghe chênh nhiều thì theo điểm nghe', ctx.chon([['anh ấy bị bệnh', -1], ['anh ấy bị bẩn', -9]]), 'anh ấy bị bệnh');
  eq('không có lời', [ctx.chon([['', -0.5], ['à', -7]]), ctx.chon([])], ['', '']);
  eq('đặt dấu kiểu cũ', ['hoá', 'thuỷ', 'quý', 'khoẻ', 'toàn'].map(dauCu), ['hóa', 'thủy', 'quý', 'khỏe', 'toàn']);

  console.log(`${pass} đúng, ${fail} sai`);
  process.exit(fail ? 1 : 0);
})();
