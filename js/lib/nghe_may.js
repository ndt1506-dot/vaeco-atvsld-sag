/* lib/nghe_may.js – Bộ nghe tiếng Việt chạy ngay trên máy: tiếng nói → chữ (v4.11).
 * Module ES, chỉ js/lib/nghe_worker.js nạp (và tests/nghe_may.test.js). Không đụng tới giao diện, mạng hay bộ nhớ đệm.
 *   1. fbank()   âm thanh 16 kHz → phổ 80 dải, tính giống hệt lúc huấn luyện mô hình (Kaldi fbank).
 *   2. BoNghe    mô hình Zipformer (3 file ONNX) → vài câu có thể đúng nhất, mỗi câu kèm điểm nghe.
 *   3. NguCanh   bảng tần suất chuỗi 2–3 chữ (ngu_canh.bin): giúp bước 2 giữ lại câu có nghĩa (thử cả các chữ đọc giống nhau),
 *                rồi viết ra câu hợp nhất: "rẻ lau" → "giẻ lau", "nốp xe" → "lốp xe". */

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

/** Câu dài quá max giây → cắt ở chỗ lặng nhất (bộ nhớ mô hình cần tăng theo bình phương độ dài). */
export function catDoan(a, max = 20, min = 12) {
  const F = SR / 10, out = [];
  let s = 0;
  while (a.length - s > max * SR) {
    let at = s + max * SR, low = Infinity;
    for (let i = s + min * SR; i + 3 * F <= s + max * SR; i += F) {
      let e = 0;
      for (let j = i; j < i + 3 * F; j++) e += a[j] * a[j];
      if (e < low) { low = e; at = i + 1.5 * F; }
    }
    out.push(a.subarray(s, at)); s = at;
  }
  out.push(a.subarray(s));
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
  /** ort: onnxruntime-web; enc, dec, join: InferenceSession; tokens: nội dung tokens.txt; ctx: NguCanh */
  constructor(ort, { enc, dec, join }, tokens, ctx) {
    Object.assign(this, { ort, enc, dec, join, ctx, decMemo: new Map() });
    this.tok = []; // mẩu chữ; mẩu bắt đầu bằng ▁ là đầu một chữ mới
    tokens.trim().split('\n').forEach((l) => { const i = l.lastIndexOf(' '); this.tok[+l.slice(i + 1)] = l.slice(0, i).toLowerCase(); });
  }
  /** Âm thanh 16 kHz → câu chữ thường, không dấu câu ('' nếu không nghe thấy lời) */
  async nghe(audio) {
    const out = [];
    for (let a of catDoan(audio)) {
      if (a.length < SR / 2) { const x = new Float32Array(SR / 2); x.set(a); a = x; }
      const cau = await this.cauCoThe(a);
      if (coLoi(cau)) out.push(this.ctx.chon(cau));
    }
    return out.filter(Boolean).join(' ');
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
  /** Tìm kiếm chùm: trả [[câu, điểm nghe], …]. Mỗi câu đang ghép giữ:
   *  ys các mẩu chữ, k khóa để gộp câu trùng, s điểm nghe, st các cách viết của những chữ đã xong (NguCanh.them), w chữ đang ghép dở */
  async cauCoThe(audio) {
    const { Tensor } = this.ort, V = this.tok.length;
    const { data, T } = fbank(audio);
    const r = await this.enc.run({ x: new Tensor('float32', data, [1, T, MELS]), x_lens: new Tensor('int64', BigInt64Array.of(BigInt(T)), [1]) });
    const E = r.encoder_out.data, n = Number(r.encoder_out_lens.data[0]);
    let hyps = [{ ys: [-1, BLANK], k: '', s: 0, st: DAU_CAU, w: '' }];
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
        if (!x.xong) x.xong = x.w ? this.ctx.them(x.st, x.w) : x.st; // tính một lần, các khung sau dùng lại
        for (let i = 0; i < V; i++) {
          const p = L[o + i] - z;
          if (p < TOK_MIN && i !== BLANK) continue;
          let g;
          if (i === BLANK || i === UNK) g = { ...x, s: x.s + p };
          else if (this.tok[i][0] === '▁') g = { ys: [...x.ys, i], k: `${x.k},${i}`, s: x.s + p, st: x.xong, w: this.tok[i].slice(1) };
          else g = { ys: [...x.ys, i], k: `${x.k},${i}`, s: x.s + p, st: x.st, w: x.w + this.tok[i] };
          const co = next.get(g.k);
          if (co) co.s = lse(co.s, g.s); else next.set(g.k, g);
        }
      }
      hyps = [...next.values()].sort((x, y) => y.s - y.st[0].c - x.s + x.st[0].c).slice(0, BEAM);
    }
    return hyps.map((x) => [x.ys.slice(2).map((i) => this.tok[i]).join('').replace(/▁/g, ' ').trim(), x.s]);
  }
}

/* ---------- 3. chọn câu theo ngữ cảnh ---------- */
const MAGIC = 0x334d4c56;            // "VLM3"
const LUI_2 = 1.2, LUI_3 = 0.9;      // phạt khi không có chuỗi 2 / 3 chữ, phải dùng tần suất của chuỗi ngắn hơn
const CHU_LA = 12;                   // giá của chữ không có trong bảng (tên riêng, tiếng nước ngoài)
const W_NGU_CANH = 0.3, W_CHU = 1.1; // trọng số ngữ cảnh so với điểm nghe; bù cho câu nhiều chữ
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
/** Đặt dấu kiểu cũ như trong app: hoá → hóa, thuỷ → thủy (giữ "quý") */
const DAU_CU = (() => { const m = {}; ['oà òa', 'oá óa', 'oả ỏa', 'oã õa', 'oạ ọa', 'oè òe', 'oé óe', 'oẻ ỏe', 'oẽ õe', 'oẹ ọe', 'uỳ ùy', 'uý úy', 'uỷ ủy', 'uỹ ũy', 'uỵ ụy'].forEach((x) => { const [a, b] = x.split(' '); m[a] = b; }); return m; })();
export function dauCu(w) {
  const e = w.slice(-2);
  return DAU_CU[e] && !(e[0] === 'u' && w[w.length - 3] === 'q') ? w.slice(0, -2) + DAU_CU[e] : w;
}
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

const DAU_CAU = [{ u: 0, v: 0, c: 0, chu: null }]; // chưa có chữ nào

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
  /** Thêm một chữ vào câu. st: các cách viết tốt nhất tới lúc này, giá thấp đứng trước: [{ u, v: số hiệu hai chữ cuối, c: giá, chu: các chữ }] */
  them(st, w) {
    const next = new Map();
    for (const s of st) {
      for (const [x, id, k] of this.cachViet(dauCu(w))) {
        const c = s.c + k + W_NGU_CANH * this.gia(s.u, s.v, id) - W_CHU, key = s.v * 65536 + id, g = next.get(key);
        if (!g || c < g.c) next.set(key, { u: s.v, v: id, c, chu: { x, truoc: s.chu } });
      }
    }
    return [...next.values()].sort((a, b) => a.c - b.c).slice(0, 12);
  }
  /** Từ các câu có thể [[câu, điểm nghe], …] → câu hợp nghĩa nhất, đã sửa chữ đọc giống nhau */
  chon(cau) {
    let best = { s: -Infinity, chu: null };
    for (const [text, nghe] of cau) {
      const st = text.split(' ').filter(Boolean).reduce((a, w) => this.them(a, w), DAU_CAU);
      for (const s of st) {
        const d = nghe - s.c - (s.chu ? W_NGU_CANH * this.gia(s.u, s.v, 0) : 0);
        if (d > best.s) best = { s: d, chu: s.chu };
      }
    }
    const out = [];
    for (let x = best.chu; x; x = x.truoc) out.unshift(x.x);
    return out.join(' ');
  }
}
