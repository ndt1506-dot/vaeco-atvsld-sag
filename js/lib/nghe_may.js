/* lib/nghe_may.js – Bộ nghe tiếng Việt chạy ngay trên máy: tiếng nói → chữ (v4.11, v4.12).
 * Module ES, chỉ js/lib/nghe_worker.js nạp (và tests/nghe_may.test.js). Không đụng tới giao diện, mạng hay bộ nhớ đệm.
 *   1. fbank()   âm thanh 16 kHz → phổ 80 dải, tính giống hệt lúc huấn luyện mô hình (Kaldi fbank).
 *   2. BoNghe    mô hình Zipformer (3 file ONNX) → 16 câu có thể đúng nhất, mỗi câu kèm điểm nghe.
 *   3. NguCanh   tiếng Việt thường: tần suất chuỗi 2–3 chữ (ngu_canh.bin) và các chữ đọc y như nhau (giẻ/dẻ/rẻ).
 *  Chọn câu hợp nghĩa trong các câu ở bước 2: nghe_chon.js. */

const SR = 16000;

/* ---------- 1. âm thanh → phổ ---------- */
const N_FFT = 512, WIN = 400, HOP = 160, MELS = 80;
const mel = (f) => 1127 * Math.log(1 + f / 700);
const WINDOW = Float64Array.from({ length: WIN }, (_, i) => (0.5 - 0.5 * Math.cos(2 * Math.PI * i / (WIN - 1))) ** 0.85); // cửa sổ "povey"
/** Mỗi dải mel: [vị trí đầu trong phổ, các trọng số] */
const BANKS = (() => {
  const lo = mel(20), d = (mel(SR / 2 - 400) - lo) / (MELS + 1), out = [];
  for (let b = 0; b < MELS; b++) {
    const left = lo + b * d, mid = left + d, right = mid + d, w = [];
    let from = -1;
    for (let i = 0; i < N_FFT / 2; i++) {
      const m = mel(i * SR / N_FFT);
      if (m <= left || m >= right) continue;
      if (from < 0) from = i;
      w.push(m <= mid ? (m - left) / d : (right - m) / d);
    }
    out.push([from, w]);
  }
  return out;
})();
const COS = Float64Array.from({ length: N_FFT / 2 }, (_, i) => Math.cos(2 * Math.PI * i / N_FFT));
const SIN = Float64Array.from({ length: N_FFT / 2 }, (_, i) => -Math.sin(2 * Math.PI * i / N_FFT));
const BITREV = Uint16Array.from({ length: N_FFT }, (_, i) => { let r = 0; for (let b = 1; b < N_FFT; b <<= 1) { r = (r << 1) | (i & 1); i >>= 1; } return r; });

function fft(re, im) { // số liệu vào đã xếp theo BITREV
  for (let n = 2; n <= N_FFT; n <<= 1) {
    const h = n >> 1, step = N_FFT / n;
    for (let i = 0; i < N_FFT; i += n) {
      for (let j = 0, k = 0; j < h; j++, k += step) {
        const p = i + j, q = p + h;
        const xr = re[q] * COS[k] - im[q] * SIN[k], xi = re[q] * SIN[k] + im[q] * COS[k];
        re[q] = re[p] - xr; im[q] = im[p] - xi;
        re[p] += xr; im[p] += xi;
      }
    }
  }
}
/** Float32Array 16 kHz (−1…1) → { data: T × 80, T } */
export function fbank(a) {
  const T = Math.floor((a.length + HOP / 2) / HOP), data = new Float32Array(T * MELS);
  const re = new Float64Array(N_FFT), im = new Float64Array(N_FFT), w = new Float64Array(WIN);
  for (let t = 0; t < T; t++) {
    const start = t * HOP + HOP / 2 - WIN / 2;
    let mean = 0;
    for (let i = 0; i < WIN; i++) {
      let s = start + i;
      while (s < 0 || s >= a.length) s = s < 0 ? -s - 1 : 2 * a.length - 1 - s; // soi gương ở hai đầu
      w[i] = a[s]; mean += a[s];
    }
    mean /= WIN;
    for (let i = 0; i < WIN; i++) w[i] -= mean;
    for (let i = WIN - 1; i > 0; i--) w[i] -= 0.97 * w[i - 1];
    w[0] -= 0.97 * w[0];
    re.fill(0); im.fill(0);
    for (let i = 0; i < WIN; i++) re[BITREV[i]] = w[i] * WINDOW[i];
    fft(re, im);
    for (let b = 0; b < MELS; b++) {
      const [from, ws] = BANKS[b];
      let e = 0;
      for (let i = 0; i < ws.length; i++) { const k = from + i; e += ws[i] * (re[k] * re[k] + im[k] * im[k]); }
      data[t * MELS + b] = Math.log(Math.max(e, 1.1920929e-7));
    }
  }
  return { data, T };
}

const NGHI = 0.6;      // ngừng nói từ ngần này giây trở lên: hết một ý
const DOAN_MIN = 0.8;  // đoạn ngắn hơn thì ghép với đoạn bên cạnh
const DOAN_MAX = 20;   // đoạn dài hơn thì phải cắt (bộ nhớ mô hình cần tăng theo bình phương độ dài)
/** Cắt ở những chỗ người nói ngừng: mỗi lỗi thành một đoạn, mô hình nghe từng đoạn kỹ hơn nghe cả câu dài.
 *  Nói liền một mạch quá DOAN_MAX giây thì cắt ở chỗ nhỏ tiếng nhất. Không bỏ mẫu nào. */
export function catDoan(a) {
  const F = SR / 50, n = Math.floor(a.length / F), to = new Float32Array(n); // độ to từng khung 20 ms
  for (let i = 0; i < n; i++) { let s = 0; for (let j = i * F; j < (i + 1) * F; j++) s += a[j] * a[j]; to[i] = Math.sqrt(s / F); }
  const xep = to.slice().sort(), nguong = Math.max(xep[Math.floor(n * 0.1)] * 2.5, xep[Math.floor(n * 0.95)] * 0.06); // tiếng nền; lời nói
  const cat = [0];
  for (let i = 0, lang = 0; i <= n; i++) {
    if (i < n && to[i] < nguong) { lang++; continue; }
    const giua = Math.round((i - lang / 2) * F);
    if (i < n && lang * F >= NGHI * SR && giua - cat[cat.length - 1] >= DOAN_MIN * SR && a.length - giua >= DOAN_MIN * SR) cat.push(giua);
    lang = 0;
  }
  const out = [];
  cat.forEach((dau, k) => {
    const cuoi = k + 1 < cat.length ? cat[k + 1] : a.length;
    while (cuoi - dau > DOAN_MAX * SR) {
      let at = 0, low = Infinity;
      for (let i = Math.ceil((dau + 0.6 * DOAN_MAX * SR) / F); (i + 15) * F <= dau + DOAN_MAX * SR; i++) { // chỗ 0,3 giây nhỏ tiếng nhất
        let s = 0;
        for (let j = i; j < i + 15; j++) s += to[j];
        if (s < low) { low = s; at = Math.round((i + 7.5) * F); }
      }
      out.push(a.subarray(dau, at)); dau = at;
    }
    out.push(a.subarray(dau, cuoi));
  });
  return out;
}

/* ---------- 2. mô hình nghe ---------- */
const DIM = 512;       // cỡ vectơ của mô hình
const BLANK = 0, UNK = 2;
const BEAM = 16;       // số câu giữ song song
const TOK_MIN = -9;    // bỏ qua mẩu chữ quá khó xảy ra
const RO_MIN = -2;     // điểm nghe mỗi chữ thấp hơn mức này là tiếng ồn (đo được: lời nói thật từ −0,6 trở lên, tiếng ồn dưới −3)
/** Chỉ có tiếng ồn thì mô hình vẫn đoán bừa một hai chữ ("cảm ơn", "đây") nhưng điểm nghe rất thấp → coi như không có lời. */
export function coLoi(cau) {
  const [chu, diem] = cau.reduce((a, b) => (b[1] > a[1] ? b : a));
  return diem / chu.split(' ').length > RO_MIN;
}
const lse = (x, y) => Math.max(x, y) + Math.log1p(Math.exp(-Math.abs(x - y)));

export class BoNghe {
  /** ort: onnxruntime-web; enc, dec, join: InferenceSession; tokens: nội dung tokens.txt */
  constructor(ort, { enc, dec, join }, tokens) {
    Object.assign(this, { ort, enc, dec, join, decMemo: new Map() });
    this.tok = []; // mẩu chữ; mẩu bắt đầu bằng ▁ là đầu một chữ mới
    tokens.trim().split('\n').forEach((l) => { const i = l.lastIndexOf(' '); this.tok[+l.slice(i + 1)] = l.slice(0, i).toLowerCase(); });
  }
  /** Âm thanh 16 kHz → các đoạn có lời nói, mỗi đoạn là các câu có thể đúng (rỗng nếu chỉ có tiếng ồn) */
  async nghe(audio) {
    const doan = [];
    for (let a of catDoan(audio)) {
      if (a.length < SR / 2) { const x = new Float32Array(SR / 2); x.set(a); a = x; }
      const cau = await this.cauCoThe(a);
      if (coLoi(cau)) doan.push(cau);
    }
    return doan;
  }
  async decOut(a, b) { // chỉ phụ thuộc 2 mẩu chữ cuối → nhớ lại
    const k = a * 65536 + b;
    let v = this.decMemo.get(k);
    if (!v) {
      if (this.decMemo.size > 2000) this.decMemo.clear();
      v = (await this.dec.run({ y: new this.ort.Tensor('int64', BigInt64Array.of(BigInt(a), BigInt(b)), [1, 2]) })).decoder_out.data;
      this.decMemo.set(k, v);
    }
    return v;
  }
  /** Tìm kiếm chùm: trả [[câu, điểm nghe], …], câu nghe rõ nhất đứng trước. Mỗi câu đang ghép giữ:
   *  ys các mẩu chữ, k khóa để gộp câu trùng, s điểm nghe. Ở đây chỉ xét tiếng nghe được; nghĩa để nghe_chon.js lo:
   *  trộn sớm thì chữ nghe lệch nhưng hiếm gặp bị loại mất trước khi được sửa. */
  async cauCoThe(audio) {
    const { Tensor } = this.ort, V = this.tok.length;
    const { data, T } = fbank(audio);
    const r = await this.enc.run({ x: new Tensor('float32', data, [1, T, MELS]), x_lens: new Tensor('int64', BigInt64Array.of(BigInt(T)), [1]) });
    const E = r.encoder_out.data, n = Number(r.encoder_out_lens.data[0]);
    let hyps = [{ ys: [-1, BLANK], k: '', s: 0 }];
    for (let t = 0; t < n; t++) {
      const H = hyps.length, e = new Float32Array(H * DIM), d = new Float32Array(H * DIM), frame = E.subarray(t * DIM, (t + 1) * DIM);
      for (let h = 0; h < H; h++) { const y = hyps[h].ys; e.set(frame, h * DIM); d.set(await this.decOut(y[y.length - 2], y[y.length - 1]), h * DIM); }
      const L = (await this.join.run({ encoder_out: new Tensor('float32', e, [H, DIM]), decoder_out: new Tensor('float32', d, [H, DIM]) })).logit.data;
      const next = new Map();
      for (let h = 0; h < H; h++) {
        const o = h * V, x = hyps[h];
        let max = -Infinity, sum = 0;
        for (let i = 0; i < V; i++) if (L[o + i] > max) max = L[o + i];
        for (let i = 0; i < V; i++) sum += Math.exp(L[o + i] - max);
        const z = max + Math.log(sum);
        for (let i = 0; i < V; i++) {
          const p = L[o + i] - z;
          if (p < TOK_MIN && i !== BLANK) continue;
          const g = i === BLANK || i === UNK ? { ...x, s: x.s + p } : { ys: [...x.ys, i], k: `${x.k},${i}`, s: x.s + p };
          const co = next.get(g.k);
          if (co) co.s = lse(co.s, g.s); else next.set(g.k, g);
        }
      }
      hyps = [...next.values()].sort((x, y) => y.s - x.s).slice(0, BEAM);
    }
    return hyps.map((x) => [x.ys.slice(2).map((i) => this.tok[i]).join('').replace(/▁/g, ' ').trim(), x.s]);
  }
}

/* ---------- 3. tiếng Việt thường ---------- */
const MAGIC = 0x334d4c56;            // "VLM3"
const LUI_2 = 1.2, LUI_3 = 0.9;      // phạt khi không có chuỗi 2 / 3 chữ, phải dùng tần suất của chuỗi ngắn hơn
const CHU_LA = 12;                   // giá của chữ không có trong bảng (tên riêng, tiếng nước ngoài)
/** Giá phải trả khi đổi sang chữ đọc giống. Càng nhỏ càng dễ đổi. Chỉnh trên giọng người thật nhiều vùng (CLAUDE.md). */
const GIA = {
  dgr: 0.6,  // d / gi / r
  sx: 0.7,   // s / x
  chtr: 0.6, // ch / tr
  ln: 0.8,   // l / n (nói ngọng)
  cuoi: 1.3, // n / ng, t / c ở cuối (miền Nam)
  hoiNga: 1.3, // dấu hỏi / ngã
  vd: 1.2,   // v / d (miền Nam)
  dgrsx: 2.5, // d, gi, r / s, x (chữ đầu câu nói nhẹ)
};
const HOI_NGA = (() => { const m = {}; ['ảã', 'ẳẵ', 'ẩẫ', 'ẻẽ', 'ểễ', 'ỉĩ', 'ỏõ', 'ổỗ', 'ởỡ', 'ủũ', 'ửữ', 'ỷỹ'].forEach(([a, b]) => { m[a] = b; m[b] = a; }); return m; })();
const AM_DAU = /^(ngh|ng|nh|kh|gh|gi|ph|th|tr|ch|qu|[bcdđghklmnprstvx])?(.*)$/;
const gi = (van) => (/^[iìíỉĩị]/.test(van) ? 'g' : 'gi') + van;
/** Các chữ đọc giống w (theo giọng vùng miền, nói ngọng): [[chữ, giá], …] */
function docGiong(w) {
  const [, dau = '', van] = w.match(AM_DAU), out = [];
  const add = (x, k) => { if (x !== w) out.push([x, GIA[k]]); };
  if (dau === 'd' || dau === 'r' || dau === 'gi') {
    const v = van || 'i'; // "gi" đứng một mình
    add('d' + v, 'dgr'); add('r' + v, 'dgr'); add(gi(v), 'dgr');
    add('s' + v, 'dgrsx'); add('x' + v, 'dgrsx');
  }
  if (dau === 's' || dau === 'x') { add('d' + van, 'dgrsx'); add('r' + van, 'dgrsx'); add(gi(van), 'dgrsx'); }
  if (dau === 's') add('x' + van, 'sx');
  if (dau === 'x') add('s' + van, 'sx');
  if (dau === 'ch') add('tr' + van, 'chtr');
  if (dau === 'tr') add('ch' + van, 'chtr');
  if (dau === 'l') add('n' + van, 'ln');
  if (dau === 'n') add('l' + van, 'ln');
  if (dau === 'v') { add('d' + van, 'vd'); add(gi(van), 'vd'); }
  if (dau === 'd') add('v' + van, 'vd');
  add([...w].map((c) => HOI_NGA[c] || c).join(''), 'hoiNga');
  if (/n$/.test(van)) add(w + 'g', 'cuoi');
  if (/ng$/.test(van)) add(w.slice(0, -1), 'cuoi');
  if (/t$/.test(van)) add(w.slice(0, -1) + 'c', 'cuoi');
  if (/c$/.test(van)) add(w.slice(0, -1) + 't', 'cuoi');
  return out;
}

export class NguCanh {
  /** buf: ArrayBuffer của ngu_canh.bin đã giải nén (tạo bằng tools/tao_ngu_canh.py) */
  constructor(buf) {
    const [magic, n, n2, n3, nw] = new Uint32Array(buf, 0, 5);
    if (magic !== MAGIC) throw new Error('File ngữ cảnh bị hỏng');
    let o = 20;
    const lay = (Kieu, len) => { const a = new Kieu(buf, o, len); o = (o + a.byteLength + 3) & ~3; return a; };
    this.o2 = lay(Uint32Array, n + 1);   // chữ v → khoảng các chuỗi "v w"
    this.o3 = lay(Uint32Array, n2 + 1);  // chuỗi "u v" → khoảng các chuỗi "u v w"
    this.w2 = lay(Uint16Array, n2); this.w3 = lay(Uint16Array, n3);
    this.p1 = lay(Uint8Array, n); this.p2 = lay(Uint8Array, n2); this.p3 = lay(Uint8Array, n3); // −ln xác suất × 14
    this.id = new Map(new TextDecoder().decode(new Uint8Array(buf, o, nw)).split('\n').map((w, i) => [w, i]));
    this.memo = new Map();
  }
  tim(a, lo, hi, x) { // vị trí của x trong đoạn đã xếp thứ tự, −1 nếu không có
    const end = hi;
    while (lo < hi) { const m = (lo + hi) >> 1; if (a[m] < x) lo = m + 1; else hi = m; }
    return lo < end && a[lo] === x ? lo : -1;
  }
  /** Độ "lạ" của chữ w khi đứng sau "u v" (−ln xác suất). 0 = ranh giới câu, 1 = chữ lạ. */
  gia(u, v, w) {
    if (w === 1) return CHU_LA;
    let lui = 0;
    const uv = u === 1 || v === 1 ? -1 : this.tim(this.w2, this.o2[u], this.o2[u + 1], v);
    if (uv >= 0 && this.o3[uv] < this.o3[uv + 1]) {
      const i = this.tim(this.w3, this.o3[uv], this.o3[uv + 1], w);
      if (i >= 0) return this.p3[i] / 14;
      lui = LUI_3;
    }
    const i = v === 1 ? -1 : this.tim(this.w2, this.o2[v], this.o2[v + 1], w);
    return lui + (i >= 0 ? this.p2[i] / 14 : LUI_2 + this.p1[w] / 14);
  }
  cachViet(w) { // w và các chữ đọc giống có trong bảng: [[chữ, số hiệu, giá], …]
    let c = this.memo.get(w);
    if (!c) {
      c = [[w, this.id.get(w) ?? 1, 0]];
      for (const [x, k] of docGiong(w)) if (this.id.has(x) && !c.some((y) => y[0] === x)) c.push([x, this.id.get(x), k]);
      this.memo.set(w, c);
    }
    return c;
  }
}
