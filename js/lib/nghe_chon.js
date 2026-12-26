/* lib/nghe_chon.js – Bộ nghe trên máy: chọn chữ hợp nghĩa theo cách nói của từng người (v4.12).
 * Module ES, chỉ js/lib/nghe_worker.js nạp (và tests/nghe_may.test.js).
 *
 * Mô hình nghe (nghe_may.js) ghi đúng tiếng nó nghe được, nên giọng địa phương dễ thành chữ khác:
 *     nói "giẻ lau bị bẩn, thang dock chưa kéo vào"  →  mô hình ghi "rồi lâu bị bệnh thắng đốc chưa kéo vào".
 * File này so từng tiếng nghe được với những chữ đọc gần giống, rồi chọn cả câu có nghĩa nhất:
 *   1. tachAm      tách một tiếng thành 5 phần: âm đầu, đệm, âm chính, âm cuối, thanh.
 *   2. giaLech     mỗi phần hay bị nghe lệch sang phần nào (đếm sẵn trên giọng nhiều vùng). Lệch càng hay gặp thì giá càng rẻ.
 *   3. CauFinding  biết câu finding hay nói gì (cau_finding.txt) và tiếng Việt thường nói gì (NguCanh) → câu rẻ nhất.
 * Không phải nói chuyện finding thì giữ sát tiếng nghe được (xem "hai kiểu nói" ở lớp CauFinding). */

/* ---------- 1. tách tiếng thành âm ---------- */
const THANH = { '\u0300': 1, '\u0301': 2, '\u0309': 3, '\u0303': 4, '\u0323': 5 }; // huyền, sắc, hỏi, ngã, nặng
const AM_DAU = /^(ngh|ng|nh|kh|gh|gi|ph|th|tr|ch|qu|[bcdđghklmnprstvx])?(.*)$/;
const VAN = /^(iê|yê|ia|ya|uô|ua|ươ|ưa|oo|[aăâeêioôơuưy])(ch|ng|nh|[cmnptiyou])?$/;
const DAU_GOP = { qu: 'k', c: 'k', ngh: 'ng', gh: 'g' };
const CHINH_GOP = { yê: 'iê', ia: 'iê', ya: 'iê', ua: 'uô', ưa: 'ươ', y: 'i', oo: 'o' };
const CUOI_GOP = { i: 'j', y: 'j', o: 'w', u: 'w' };
const daTach = new Map();
/** "giẻ" → ['gi', 0, 'e', '', 3]; chữ không phải tiếng Việt → null */
export function tachAm(w) {
  let r = daTach.get(w);
  if (r === undefined) { r = tach(w); daTach.set(w, r); }
  return r;
}
function tach(w) {
  let thanh = 0;
  const tron = [...w.normalize('NFD')].filter((c) => { if (!THANH[c]) return true; thanh = THANH[c]; return false; }).join('').normalize('NFC');
  let [, dau = '', van] = tron.match(AM_DAU), dem = 0;
  if (dau === 'gi') { // "gì", "gìn", "giếng": chữ i vừa thuộc âm đầu vừa thuộc vần
    if (!van || /^(n|ng|p|t|m|c|ch|nh)$/.test(van)) van = 'i' + van;
    else if (van === 'êng') van = 'iêng';
  }
  if (dau === 'qu') dem = 1;
  dau = DAU_GOP[dau] || dau;
  if (/^(o[aăe]|u[âêơy])./.test(van) || /^(oa|oe|uê|uơ|uy)$/.test(van)) { dem = 1; van = van.slice(1); }
  const m = van.match(VAN);
  if (!m) return null;
  let chinh = CHINH_GOP[m[1]] || m[1], cuoi = m[2] || '';
  if (chinh === 'a' && /^(y|u|nh|ch)$/.test(cuoi)) chinh = 'ă'; // "tay", "tàu", "bánh", "sạch" đọc với a ngắn
  cuoi = CUOI_GOP[cuoi] || cuoi;
  return [dau, dem, chinh, cuoi, thanh];
}

/* ---------- 2. tiếng nào hay bị nghe lệch thành tiếng nào ---------- */
/** Đếm khi cho mô hình nghe câu đã biết trước, giọng máy nhiều vùng: "nói nghe:số lần …;" ('-' = không có phần đó). */
const DEM_LECH = [
  // âm đầu
  'k k:365 t:17 th:5 tr:3 v:3 kh:3 -:3 ch:1 h:1 đ:1 g:1 s:1 m:1;đ đ:331 l:11 b:5 n:3 r:3 t:3 m:2 ng:2;b b:279 đ:9 v:3 ng:3 m:1 th:1;kh kh:177 k:13 h:6 ph:5 th:2 n:1 -:1 d:1;ch ch:135 tr:40 k:7 r:4 th:1;'
    + 'h h:173 k:5 th:1 ng:1 nh:1 m:1 v:1;l l:165 g:1 gi:1 v:1 n:1 ch:1;th th:99 t:54 kh:2 k:2 ph:2 d:1 đ:1 s:1 h:1 b:1;tr tr:142 ch:15 k:2;t t:98 th:28 kh:5 k:5 d:2 ph:2 s:1 h:1 v:1 ng:1 -:1 đ:1;v v:131 b:4 l:3 ph:2 th:1 r:1 m:1 g:1;'
    + 's s:128 x:9 tr:1 h:1 gi:1 k:1 d:1;- -:71 k:6 h:4 t:2 ph:2 ng:1 v:1 m:1 l:1 đ:1;d d:74 r:4 l:3 v:2 x:2 k:1 ch:1 nh:1 g:1 s:1;n n:65 đ:2 m:1 l:1 ng:1 -:1;m m:68 n:2 b:1;gi gi:24 d:6 r:5 đ:5 g:5 l:4 ch:4 s:4 x:3 v:2 th:1 k:1 t:1;'
    + 'r r:38 gi:11 d:6 x:2 đ:2 g:2 n:1 l:1;x x:45 s:5 r:1;g g:22 gi:8 đ:3 v:2 l:2 th:1 k:1 m:1 h:1 t:1 d:1;ph ph:41 x:1;ng ng:34 n:2 nh:2 g:1 k:1 m:1;nh nh:38 n:1;p b:4 v:3 p:2 t:2 k:1 l:1',
  // âm đệm (o, u)
  '0 0:3104 1:14;1 1:114 0:9',
  // âm chính
  'a a:605 ă:33 â:9 o:3 ơ:2 ô:1 ê:1 e:1;ô ô:297 o:15 u:13 â:10 ơ:5 ă:3 ươ:2 uô:1 ư:1 i:1;i i:298 iê:13 ê:6 ư:3 â:2 ươ:1 ă:1 o:1;ă ă:167 a:50 ê:29 â:20 i:8 o:7 e:2 ư:1;o o:196 ô:47 a:9 â:8 ă:4 ơ:2 ươ:1;'
    + 'â â:168 ă:10 ê:8 u:7 ô:6 ơ:1 a:1 i:1 ươ:1 ư:1;ươ ươ:170 ư:17 iê:4 ơ:4 ô:2 ê:2 o:1;ê ê:174 â:4 a:2 i:2 iê:2 ươ:1 ơ:1 e:1;e e:132 ê:24 a:15 iê:4 ă:3 â:2 ơ:1 i:1;u u:155 ư:7 ô:5 â:3 uô:2 o:1;iê iê:149 i:5 ê:3 ư:1;'
    + 'ơ ơ:119 â:3 a:3 o:2 ô:1 ư:1;ư ư:63 iê:4 â:3 ươ:3 e:3 ê:2 ơ:2 i:1 ă:1;uô uô:36 u:4 ư:3 ô:3 ươ:1',
  // âm cuối
  '- -:1007 ng:69 n:19 j:14 w:11 t:5 m:4 c:2 p:1 nh:1 ch:1;ng ng:410 n:53 -:7 m:6 w:3 t:1 nh:1 c:1;n n:310 ng:52 m:6 nh:5 -:3 w:1 t:1 j:1;j j:287 -:21 n:10 ng:5 c:2 t:1 w:1 nh:1;w w:227 -:20 ng:8 j:4 m:3 c:2 t:2 nh:1;'
    + 'c c:146 t:17 ch:9 p:5 ng:3 w:2 -:2 n:2;t t:161 c:9 -:4 p:2 ch:2 nh:1 m:1;nh nh:102 n:17 j:1 m:1;m m:89 n:9 t:3 ng:1 -:1 nh:1;p p:27 c:6 t:4 -:2;ch ch:13 t:4 -:3 c:1',
  // thanh: 0 ngang, 1 huyền, 2 sắc, 3 hỏi, 4 ngã, 5 nặng
  '0 0:669 1:122 5:68 3:43 4:24 2:19;2 2:756 0:24 4:6 5:5 1:4 3:2;5 5:414 1:50 0:39 3:13 2:7 4:4;1 1:275 0:98 5:33 4:15 3:9 2:4;3 3:272 0:57 1:47 5:32 4:18 2:3;4 4:63 1:18 0:14 5:7 2:5 3:2',
].map((s) => new Map(s.split(';').map((dong) => {
  const [noi, ...nghe] = dong.split(' '), am = (x) => (x === '-' ? '' : x);
  return [am(noi), new Map(nghe.map((x) => { const [a, n] = x.split(':'); return [am(a), +n]; }))];
})));
const THEM = [40, 30, 40, 40, 30]; // đếm còn ít thì dựa thêm vào mức đọc gần nhau dưới đây, nặng bằng ngần này lần đếm
const cungNhom = (nhom, co, khong) => { const g = nhom.map((x) => x.split(' ')); return (a, b) => (g.some((x) => x.includes(a) && x.includes(b)) ? co : khong); };
/** Vị trí lưỡi [cao, ra sau, dài] của các âm chính: gần nhau thì hay lẫn */
const LUOI = { i: [3, -1, 0], ê: [2, -1, 0], e: [1, -1, 0], ư: [3, 0, 0], ơ: [2, 0, 0.5], â: [2, 0, 0], a: [0, 0, 0.5], ă: [0, 0, 0], u: [3, 1, 0], ô: [2, 1, 0], o: [1, 1, 0], iê: [2.5, -1, 0.7], ươ: [2.5, 0, 0.7], uô: [2.5, 1, 0.7] };
const GAN_NHAU = [
  cungNhom(['d gi r v', 's x', 'ch tr', 'l n', 't th đ', 'k g kh h', 'b m p v', 'ng nh n', 'ph h v', 'ch s x th', 'đ d gi l', 'tr s gi ch'], 0.03, 0.004),
  () => 0.03,
  (a, b) => { const x = LUOI[a], y = LUOI[b]; return x && y ? 0.12 * Math.exp(-x.reduce((s, v, i) => s + Math.abs(v - y[i]), 0)) : 0.002; },
  cungNhom(['n ng nh m', 't k c ch p', ' j w'], 0.05, 0.008),
  () => 0.05,
];
const LECH_MAX = 10; // lệch hơn mức này thì coi như không phải chữ đó
const daTinh = new Map();
/** −ln của (nói `noi` mà nghe thành `nghe`) so với (nói sao nghe vậy), cho phần thứ t */
function giaPhan(t, noi, nghe) {
  const key = `${t}${noi}>${nghe}`;
  let c = daTinh.get(key);
  if (c === undefined) {
    const d = DEM_LECH[t].get(String(noi)), dem = (x) => (d && d.get(String(x))) || 0;
    c = Math.max(0.1, -Math.log((dem(nghe) + THEM[t] * GAN_NHAU[t](noi, nghe)) / (dem(noi) + THEM[t] * 0.8)));
    daTinh.set(key, c);
  }
  return c;
}
/** Giá để tiếng nghe được `nghe` thật ra là chữ `noi` (cả hai đã tách âm); 0 nếu đọc y như nhau */
export function giaLech(nghe, noi) {
  let s = 0;
  for (let t = 0; t < 5; t++) if (nghe[t] !== noi[t]) { s += giaPhan(t, noi[t], nghe[t]); if (s > LECH_MAX) break; }
  return s;
}

/** Đặt dấu kiểu cũ như trong app: hoá → hóa, thuỷ → thủy (giữ "quý") */
const DAU_CU = (() => { const m = {}; ['oà òa', 'oá óa', 'oả ỏa', 'oã õa', 'oạ ọa', 'oè òe', 'oé óe', 'oẻ ỏe', 'oẽ õe', 'oẹ ọe', 'uỳ ùy', 'uý úy', 'uỷ ủy', 'uỹ ũy', 'uỵ ụy'].forEach((x) => { const [a, b] = x.split(' '); m[a] = b; }); return m; })();
export function dauCu(w) {
  const e = w.slice(-2);
  return DAU_CU[e] && !(e[0] === 'u' && w[w.length - 3] === 'q') ? w.slice(0, -2) + DAU_CU[e] : w;
}

/* ---------- 3. chọn câu ---------- */
const BAC = 16384; // số hiệu chữ nhỏ hơn mức này → gộp 2, 3 số hiệu thành một khóa
const TU_DEM = new Set('ờ à ơ ừ ừm ờm oi ôi ồ ơi ò ớ hờ ầ ừa'.split(' ')); // tiếng ngập ngừng, bỏ đi được
const SO_DEM = 'một|hai|ba|bốn|năm|sáu|bảy|tám|chín|mười'.split('|');
const SAU_SO = 'bị|chưa|không|để|có|hết|thiếu|quá|đang|đã'.split('|');
/** Trọng số, tính theo điểm nghe của mô hình (trọng số 1). Chỉnh trên giọng người thật và giọng máy nhiều vùng, xem CLAUDE.md. */
const W = {
  finding: 0.7,    // câu lạ so với cách nói finding
  lech: 0.5, lechRo: 0.9, // tiếng nghe lệch, khi mô hình nghe không rõ / nghe rất rõ (xem mucLech)
  thuong: 0.3,     // câu lạ, khi đang nói chuyện thường
  thuongMoiChu: 2, // khi đang nói chuyện thường, mỗi chữ trả thêm ngần này: ưu tiên hiểu là finding
  sangThuong: 3, veFinding: 1.5, // đổi kiểu nói giữa câu
  moiTieng: 3.6,   // thưởng cho mỗi tiếng nghe được, để câu nhiều tiếng không bị thiệt
  ngat: 1.8, ngatNghi: -1.5, // hết một lỗi, sang lỗi khác → dấu phẩy; rẻ hơn nếu người nói có ngừng ở đó
  boDem: 1, boChu: 14, // bỏ một tiếng ngập ngừng / một tiếng bất kỳ
  nuocNgoai: 0.4,  // "đốc" → dock
};
const THUONG_MIN = 0.02; // câu finding có chữ chưa gặp bao giờ: vẫn tính theo tiếng Việt thường ngần này
const LUI = 2, LUI_CHUNG = 0.6; // chuỗi chữ hiếm thì lùi về chuỗi ngắn hơn (Witten–Bell), cuối cùng về tiếng Việt thường
const KHONG_RO = -0.35, RAT_RO = -0.08; // điểm nghe trung bình mỗi chữ: dưới / trên mức này là nghe không rõ / rất rõ
const SO_CACH = 40;      // số chữ thử cho mỗi tiếng
const SO_CAU = [16, 14]; // số câu giữ song song cho mỗi kiểu nói
const HO = 12;           // câu đắt hơn câu rẻ nhất quá mức này thì bỏ sớm

/** Mô hình nghe chắc tới đâu: điểm nghe trung bình mỗi chữ. 0 = chắc chắn; giọng địa phương, nói nhỏ, ồn thì thấp dần. */
export function doChac(doan) {
  let diem = 0, chu = 0;
  for (const cau of doan) { const [text, nghe] = cau.reduce((a, b) => (b[1] > a[1] ? b : a)); diem += nghe; chu += text.split(' ').length; }
  return chu ? diem / chu : 0;
}
const lay = (m, k) => m.get(k) || 0;
const gop = (ds, khoa) => { const m = new Map(); for (const [x, c] of ds) m.set(khoa(x), lay(m, khoa(x)) + c); return m; };
const nhan = (ds, k) => ds.map(([x, c]) => [x, c * k]);

/** Mỗi câu nghe được có thể gồm hai kiểu nói, đổi qua lại được giữa câu:
 *   0 = nói finding: được đổi sang chữ khác nếu đọc gần giống và hợp cách nói finding;
 *   1 = nói chuyện thường: chỉ đổi giữa các chữ đọc y như nhau (NguCanh.cachViet).
 *  Số hiệu chữ dùng chung với NguCanh: 0 = ranh giới câu, 1 = chữ lạ. */
export class CauFinding {
  /** text: nội dung cau_finding.txt ('' cũng chạy, khi đó chỉ còn kiểu nói thường); nguCanh: NguCanh */
  constructor(text, nguCanh) {
    this.nc = nguCanh;
    this.id = new Map(nguCanh.id); this.chu = [];
    for (const [w, i] of nguCanh.id) this.chu[i] = w;
    this.c1 = new Map(); this.c2 = new Map(); this.c3 = new Map(); // số lần gặp chuỗi 1, 2, 3 chữ
    this.nuocNgoai = new Map(); // số tiếng đọc → [[các chữ đúng, các tiếng đọc, âm của chúng], …]
    this.nhoCach = new Map(); this.nhoNuocNgoai = new Map();
    this.doc(text);
    this.n1 = [...this.c1.values()].reduce((a, b) => a + b, 0) || 1;
    this.sau1 = this.sau(this.c2); this.sau2 = this.sau(this.c3);
    this.vonTu = [...this.c1.keys()].filter((i) => i).map((i) => [i, tachAm(this.chu[i])]).filter((x) => x[1]);
  }
  /* --- đọc cau_finding.txt thành số lần gặp các chuỗi chữ --- */
  so(w) {
    let i = this.id.get(w);
    if (i === undefined) { i = this.id.size; this.id.set(w, i); this.chu[i] = w; }
    return i;
  }
  dem(u, v, w, c) { // thấy chữ w sau "u v" thêm c lần; u = undefined: v là đầu câu
    this.c1.set(w, lay(this.c1, w) + c);
    let k = v * BAC + w; this.c2.set(k, lay(this.c2, k) + c);
    if (u !== undefined) { k += u * BAC * BAC; this.c3.set(k, lay(this.c3, k) + c); }
  }
  /** Mỗi cụm trong A đứng ngay trước mỗi cụm trong B. A, B: [[cụm, số lần], …]. thieu: chữ đứng trước cụm chỉ có một chữ.
   *  Chỉ đếm chỗ nối, gộp theo chữ ở hai bên nên không phải ghép từng cặp. */
  noi(A, B, thieu = 0) {
    const dauB = gop(B, (b) => b[0]), cuoiA = gop(A, (a) => a[a.length - 1]);
    for (const [a, p] of A) for (const [x, q] of dauB) this.dem(a[0] === 0 ? undefined : a[a.length - 2] ?? thieu, a[a.length - 1], x, p * q);
    for (const [z, p] of cuoiA) for (const [b, q] of B) if (b.length > 1) this.dem(z, b[0], b[1], p * q);
  }
  trong(A) { for (const [a, c] of A) for (let i = 2; i < a.length; i++) this.dem(a[i - 2], a[i - 1], a[i], c); } // các chữ bên trong cụm
  doc(text) {
    const P = { 'từ nước ngoài': [], 'vật : tình trạng': [], 'đánh số': [], chỗ: [], 'mở đầu': [], câu: [] };
    let muc = null;
    for (const dong of text.normalize('NFC').toLowerCase().split('\n').map((x) => x.trim())) {
      const m = dong.match(/^\[(.+)\]$/);
      if (m) muc = P[m[1]]; else if (muc && dong && dong[0] !== '#') muc.push(dong);
    }
    const tach = (s) => s.split('|').map((x) => x.trim()).filter(Boolean).map((x) => x.split(/\s+/).map((w) => this.so(w)));
    const deu = (ds) => ds.map((x) => [x, 1 / ds.length]);
    const giam = (ds) => { const t = ds.reduce((s, _, i) => s + 1 / (i + 10), 0); return ds.map((x, i) => [x, 1 / (i + 10) / t]); }; // viết trước = hay gặp hơn
    const DAU = [[[0], 1]], HET = DAU;
    for (const dong of P['từ nước ngoài']) {
      const [w, doc = ''] = dong.split(' : '), dung = w.split(' ').map((x) => this.so(x));
      for (const d of doc.split('|')) {
        const tieng = d.trim().split(' '), n = tieng.length;
        if (!this.nuocNgoai.has(n)) this.nuocNgoai.set(n, []);
        this.nuocNgoai.get(n).push([dung, tieng, tieng.map(tachAm)]);
      }
    }
    const cho = deu(tach(P['chỗ'].join('|'))), mo = deu(tach(P['mở đầu'].join('|')));
    for (const dong of P['vật : tình trạng']) {
      const [vat, tinhTrang] = dong.split(' : ').map(tach), n = 60 + vat.length + tinhTrang.length;
      const V = nhan(giam(vat), n), T = giam(tinhTrang), Tn = nhan(T, n);
      this.noi(DAU, V); this.noi(mo, nhan(V, 0.25)); this.trong(nhan(V, 1.25)); // "giẻ lau …", "có giẻ lau …"
      this.noi(V, T); this.trong(Tn);                                         // "giẻ lau bị bẩn"
      this.noi(nhan(Tn, 0.7), HET, 1); this.noi(nhan(Tn, 0.3), cho, 1);       // hết, hoặc thêm chỗ: "… trên sàn"
    }
    if (mo.length) { const M = nhan(mo, 15 * mo.length); this.noi(DAU, M); this.trong(M); }
    if (cho.length) { const C = nhan(cho, 8 * cho.length); this.trong(C); this.noi(C, HET, 1); }
    const so = this.so('số');
    for (const v of tach(P['đánh số'].join('|'))) { // "bình chữa cháy số ba …"
      this.noi([[v, 12]], [[[so], 1]]);
      SO_DEM.forEach((x, i) => {
        const n = this.so(x), c = 12 / (i + 3);
        this.dem(v[v.length - 1], so, n, c); this.dem(so, n, 0, c / 2);
        SAU_SO.forEach((y) => this.dem(so, n, this.so(y), c / SAU_SO.length));
      });
    }
    for (const dong of P['câu']) {
      for (const ve of dong.split(/[,.;:()]+/)) {
        const a = [0, ...(ve.match(/[\p{L}\p{N}]+/gu) || []).map((w) => this.so(w)), 0];
        if (a.length > 2) for (let i = 1; i < a.length; i++) this.dem(a[i - 2], a[i - 1], a[i], 3);
      }
    }
  }
  sau(m) { // chuỗi đứng trước → [tổng số lần, số loại chữ theo sau]
    const r = new Map();
    for (const [k, c] of m) { const t = Math.floor(k / BAC), x = r.get(t); if (x) { x[0] += c; x[1]++; } else r.set(t, [c, 1]); }
    return r;
  }
  /* --- độ lạ của chữ w sau "u v" (−ln xác suất) --- */
  giaChung(u, v, w) { const n = this.nc.id.size, x = (i) => (i < n ? i : 1); return this.nc.gia(x(u), x(v), x(w)); }
  gia(u, v, w) {
    const chung = Math.exp(-this.giaChung(u, v, w));
    let p = (1 - LUI_CHUNG) * lay(this.c1, w) / this.n1 + LUI_CHUNG * chung;
    const a = this.sau1.get(v);
    if (a) {
      p = (lay(this.c2, v * BAC + w) + LUI * a[1] * p) / (a[0] + LUI * a[1]);
      const uv = u * BAC + v, b = this.sau2.get(uv);
      if (b) p = (lay(this.c3, uv * BAC + w) + LUI * b[1] * p) / (b[0] + LUI * b[1]);
    }
    return -Math.log((1 - THUONG_MIN) * p + THUONG_MIN * chung);
  }
  /** Mô hình nghe giọng này càng chắc (gần 0) thì càng ít sửa: giọng rõ mà sửa nhiều là làm sai câu của người nói. */
  mucLech(chac) {
    const ro = Math.min(1, Math.max(0, (chac - KHONG_RO) / (RAT_RO - KHONG_RO)));
    return Math.round(10 * (W.lech + (W.lechRo - W.lech) * ro)) / 10;
  }
  /* --- các chữ có thể là tiếng nghe được --- */
  cach(w, muc) { // [[số hiệu chữ, giá], …], giá thấp đứng trước; muc: giá nghe lệch (mucLech)
    const key = w + muc;
    let c = this.nhoCach.get(key);
    if (!c) {
      const m = new Map(this.nc.cachViet(w).map(([x, , k]) => [this.so(x), k])), am = tachAm(w), i0 = this.id.get(w);
      if (am) {
        for (const [i, a] of this.vonTu) {
          if (i === i0) continue;
          const k = giaLech(am, a);
          if (k <= LECH_MAX && muc * k < (m.get(i) ?? 99)) m.set(i, muc * k);
        }
      }
      c = [...m].sort((x, y) => x[1] - y[1]).slice(0, SO_CACH);
      this.nhoCach.set(key, c);
    }
    return c;
  }
  cachNuocNgoai(tieng) { // cả cụm tiếng này là một từ nước ngoài nào: [[các số hiệu chữ, giá], …]
    const key = tieng.join(' ');
    let r = this.nhoNuocNgoai.get(key);
    if (!r) {
      const m = new Map(), am = tieng.map(tachAm);
      for (const [dung, doc, amDoc] of this.nuocNgoai.get(tieng.length)) {
        let c = W.nuocNgoai;
        for (let i = 0; i < doc.length && c < 6; i++) if (doc[i] !== tieng[i]) c += am[i] && amDoc[i] ? W.lech * giaLech(am[i], amDoc[i]) : 99;
        const k = dung.join(',');
        if (c < 6 && !(m.has(k) && m.get(k)[1] <= c)) m.set(k, [dung, c]);
      }
      r = [...m.values()];
      this.nhoNuocNgoai.set(key, r);
    }
    return r;
  }
  /* --- ghép dần từng tiếng --- */
  /** Câu đang ghép: u, v = số hiệu hai chữ cuối; m = kiểu nói; c = tổng giá; chu = các chữ đã chọn (danh sách nối ngược).
   *  Thêm các câu ngắt ở đây: "giẻ lau bị bẩn" + "," + lỗi tiếp theo. */
  ngat(ds, gia = W.ngat) {
    if (!ds.ngat) {
      ds.ngat = ds.slice();
      for (const s of ds) if (s.v) ds.ngat.push({ u: 0, v: 0, m: s.m, c: s.c + gia + W.finding * this.gia(s.u, s.v, 0), chu: { x: ',', truoc: s.chu } });
    }
    return ds.ngat;
  }
  /** cac[i] = các câu đang ghép sau i tiếng đầu; tieng = các tiếng tới lúc này → các câu sau tiếng cuối */
  buoc(cac, tieng, muc) {
    const n = tieng.length, w = tieng[n - 1], next = [new Map(), new Map()];
    let re = Infinity; // giá của câu rẻ nhất tới lúc này
    const vao = (m, u, v, c, chu) => {
      const k = u * BAC + v, g = next[m].get(k);
      if (!g || c < g.c) next[m].set(k, { u, v, c, m, chu });
      if (c < re) re = c;
    };
    const them = (m, s, i, c, x) => { // thêm chữ số hiệu i (viết là x) vào câu s, giá trước khi tính ngữ cảnh là c
      if (c <= re + HO) vao(m, s.v, i, c + (m ? W.thuong * this.giaChung(s.u, s.v, i) : W.finding * this.gia(s.u, s.v, i)), { x, truoc: s.chu });
    };
    const cach = this.cach(w, muc), sat = this.nc.cachViet(w);
    for (const s of this.ngat(cac[n - 1])) {
      const c0 = s.c - W.moiTieng;
      for (const [i, k] of cach) them(0, s, i, c0 + k + (s.m ? W.veFinding : 0), this.chu[i]);
      for (const [x, i, k] of sat) them(1, s, i === 1 ? this.so(x) : i, c0 + k + W.thuongMoiChu + (s.m ? 0 : W.sangThuong), x);
    }
    for (const k of this.nuocNgoai.keys()) {
      if (k > n) continue;
      for (const [dung, gia] of this.cachNuocNgoai(tieng.slice(n - k))) {
        for (const s of this.ngat(cac[n - k])) {
          let { u, v, chu } = s, c = s.c + gia - W.moiTieng * k + (s.m ? W.veFinding : 0);
          for (const i of dung) { c += W.finding * this.gia(u, v, i); u = v; v = i; chu = { x: this.chu[i], truoc: chu }; }
          vao(0, u, v, c, chu);
        }
      }
    }
    for (const s of cac[n - 1]) vao(s.m, s.u, s.v, s.c + (TU_DEM.has(w) ? W.boDem : W.boChu) - W.moiTieng, s.chu); // bỏ tiếng này
    return this.giu(next);
  }
  giu(hai) { return hai.flatMap((m, i) => [...m.values()].sort((a, b) => a.c - b.c).slice(0, SO_CAU[i])); } // giữ các câu rẻ nhất của mỗi kiểu nói
  /** doan: mỗi đoạn (người nói ngừng giữa hai đoạn) là các câu mô hình nghe được [[câu, điểm nghe], …].
   *  giong: độ chắc quen thuộc của người nói này (doChac các lần trước), không có thì chỉ xét lần này.
   *  → cả bài nói, câu hợp nghĩa nhất; các lỗi khác nhau cách nhau bằng dấu phẩy */
  chon(doan, giong = 0) {
    const muc = this.mucLech(Math.min(giong, doChac(doan)));
    let ds = [{ u: 0, v: 0, m: 0, c: 0, chu: null }];
    for (const cau of doan) {
      this.ngat(ds, W.ngatNghi);
      const daGhep = new Map([['', ds]]), het = [new Map(), new Map()]; // các câu thường giống nhau phần đầu → chỉ ghép một lần
      for (const [text, nghe] of cau) {
        const cac = [ds], tieng = [];
        let key = '';
        for (const w of text.split(' ').filter(Boolean).map(dauCu)) {
          key += ' ' + w; tieng.push(w);
          if (!daGhep.has(key)) daGhep.set(key, this.buoc(cac, tieng, muc));
          cac.push(daGhep.get(key));
        }
        for (const s of cac[cac.length - 1]) {
          const k = s.u * BAC + s.v, c = s.c - nghe, g = het[s.m].get(k);
          if (!g || c < g.c) het[s.m].set(k, { ...s, c });
        }
      }
      ds = this.giu(het);
    }
    let best = null, re = Infinity;
    for (const s of ds) { const c = s.c + W.finding * this.gia(s.u, s.v, 0); if (c < re) { re = c; best = s.chu; } }
    const out = [];
    for (let x = best; x; x = x.truoc) out.unshift(x.x);
    return out.join(' ').replace(/ ,/g, ',').replace(/,$/, '');
  }
  /** Soát câu do máy khác nghe (AI của Google): chỉ thay chữ nào đổi rồi mới hợp nghĩa VÀ máy mình cũng nghe ra (may = câu máy mình chọn).
   *  Còn lại giữ nguyên, cả số, chữ hoa và dấu câu. */
  sua(text, may, giong) {
    const goc = text.split(/\s+/).filter(Boolean), tieng = goc.map((w) => dauCu(w.toLowerCase().replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '')));
    const tu = (s) => s.replace(/,/g, '').split(' '), co = new Set(tu(may)), out = [];
    for (const [i, x] of canh(tieng, tu(this.chon([[[tieng.join(' '), 0]]], giong)))) {
      if (i == null) { if (co.has(x)) out.push(x); continue; }
      if (x == null) { if (co.has(tieng[i])) out.push(goc[i]); continue; }
      if (x === tieng[i] || !co.has(x)) { out.push(goc[i]); continue; }
      out.push(goc[i].replace(/[\p{L}\p{N}](?:.*[\p{L}\p{N}])?/u, (w) => (w[0] === w[0].toLowerCase() ? x : x[0].toUpperCase() + x.slice(1))));
    }
    return out.join(' ');
  }
}
/** Khớp hai dãy chữ sao cho khác nhau ít nhất → [[vị trí trong a, chữ trong b], …], thiếu bên nào thì bên đó là null */
function canh(a, b) {
  const D = a.map(() => []);
  const d = (i, j) => (i < 0 ? j + 1 : j < 0 ? i + 1 : D[i][j]);
  for (let i = 0; i < a.length; i++) for (let j = 0; j < b.length; j++) D[i][j] = Math.min(d(i - 1, j - 1) + (a[i] !== b[j]), d(i - 1, j) + 1, d(i, j - 1) + 1);
  const r = [];
  let i = a.length - 1, j = b.length - 1;
  while (i >= 0 || j >= 0) {
    if (i >= 0 && j >= 0 && d(i, j) === d(i - 1, j - 1) + (a[i] !== b[j])) r.unshift([i--, b[j--]]);
    else if (i >= 0 && d(i, j) === d(i - 1, j) + 1) r.unshift([i--, null]);
    else r.unshift([null, b[j--]]);
  }
  return r;
}
