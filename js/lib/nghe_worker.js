/* lib/nghe_worker.js – Web Worker của bộ nghe tiếng Việt trên máy: tải về, lưu, nạp và chạy (v4.11, v4.12).
 * Nạp bằng new Worker('js/lib/nghe_worker.js', { type: 'module' }) từ js/lib/nghe_offline.js. Phần nghe nằm ở nghe_may.js,
 * phần chọn chữ hợp nghĩa ở nghe_chon.js (kèm cau_finding.txt, sw.js lưu sẵn cùng app).
 * Mô hình: Zipformer tiếng Việt 68 triệu tham số, bản int8 (Apache-2.0, huggingface.co), ghim đúng commit.
 * Bộ chạy: onnxruntime-web bản CPU/wasm 1 luồng (MIT, cdn.jsdelivr.net), ghim đúng phiên bản.
 * File nào cũng so mã SHA-256 trước khi cất; tên trong kho là mã đó nên không lẫn file của hai nguồn.
 * Riêng bảng ngữ cảnh có tên cố định: app đổi bảng mới thì bảng cũ vẫn dùng được cho tới khi tải xong bảng mới.
 * File lớn tải từng khúc PART, lưu ngay từng khúc: tắt app hay mất mạng giữa chừng thì lần sau tải tiếp.
 * Tin nhắn vào:  { type: 'fetch' } chỉ tải về máy, không nạp vào bộ nhớ → { type: 'progress', loaded, total } … { type: 'fetched' } | { type: 'error', message }
 *                { type: 'load' }  nạp sẵn mô hình đã tải (lỗi thì để 'run' báo)
 *                { type: 'run', id, audio: Float32Array (16 kHz mono), giong } → { type: 'text', id, text, chac, ms } | { type: 'error', id, message }
 *                { type: 'sua', id, text, may, giong } soát câu của AI Google bằng câu máy nghe được → { type: 'text', id, text } | { type: 'error', id, message }
 *                giong, chac: độ chắc của giọng nói (doChac trong nghe_chon.js) */
import { BoNghe, NguCanh } from './nghe_may.js';
import { CauFinding, doChac } from './nghe_chon.js';

const KHO = 'giong-noi-offline-v2';       // trùng NGHE_CACHE trong nghe_offline.js; đổi mô hình thì đổi tên này ở cả hai nơi
const KHUC = KHO + '-khuc';               // các khúc đang tải dở, ghép xong thì xóa
const PART = 8 * 1024 * 1024;

const JSD = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.31.1/dist/';
const HF = 'https://huggingface.co/';
const file = (url, size, hash) => ({ url, size, hash });
const ORT_JS = file(JSD + 'ort.wasm.bundle.min.mjs', 77024, '51bd7168175767324ab0acfcfc4ca94a096a3826e3ebac9ccc4f195eb865f8dd');
const ORT_WASM = file(JSD + 'ort-wasm-simd-threaded.wasm', 14848852, '4b884c203b0fa48d057be3332c65513ff85aa3c5bddd6946acc0fab7ecda001d');
const NGU_CANH = file(new URL('ngu_canh.bin', import.meta.url).href, 3271980, '3fae2b4a6731c066a8b3e8e46a76ff4b174a97ef87d996828db95363c0edbca0');
const TEN_NGU_CANH = 'ngu-canh';
/** Nguồn mô hình, thử lần lượt: nguồn trước không còn file thì sang nguồn sau (cùng kiểu, cùng bảng chữ). */
const NGUON = [
  (() => { // bản tinh chỉnh chịu ồn, chính xác hơn
    const u = HF + 'doanhlt/cabin-asr-vi-zipformer-offline-r4/resolve/b4b52eb920c25612b190740fb9eb1a812f32df79/package/';
    return {
      tokens: file(u + 'tokens.txt', 25847, 'f536d03c2e95ebd2930cf0abec88e823bd17d3c1933da7ae6a82db3b80605e15'),
      join: file(u + 'joiner-epoch-12-avg-8.int8.onnx', 1033417, '757c0432dcffd92990d75f9c87b5eae5e9ec83a1405f3fcddf4ec1ff7dc36cbd'),
      dec: file(u + 'decoder-epoch-12-avg-8.onnx', 5165084, '9d4615fce4777dc7a225f266c5b3ec992706c12c35c4cecc28d67ec54ce22cc7'),
      enc: file(u + 'encoder-epoch-12-avg-8.int8.onnx', 72828389, '0b5d624905c88599136186fe26468d577baf852871e23541e2f85daf0b14fbbf'),
    };
  })(),
  (() => { // bản gốc VietASR
    const u = HF + 'zzasdf/viet_iter3_pseudo_label/resolve/e827965a37aab92a4455566fac49c0e80a23afef/';
    return {
      tokens: file(u + 'data/Vietnam_bpe_2000_new/tokens.txt', 25847, 'f536d03c2e95ebd2930cf0abec88e823bd17d3c1933da7ae6a82db3b80605e15'),
      join: file(u + 'exp/joiner-epoch-12-avg-8.int8.onnx', 1033417, '38ec49e1c18e4feb0cad4de13e25c83a866cf56f4a66f22e8ff579d591a69a46'),
      dec: file(u + 'exp/decoder-epoch-12-avg-8.onnx', 5165084, 'd1d27cca84c824a8acf5ce6edf0f2c0880cfe295d2e69b95134de1707e1d9998'),
      enc: file(u + 'exp/encoder-epoch-12-avg-8.int8.onnx', 70876129, 'b3abdef7a660fea7faf5e076b3c7613b0fc98406707103784d018189bb522124'),
    };
  })(),
];
const CHUNG = [ORT_JS, ORT_WASM, NGU_CANH];
const ten = (f) => new URL('bo-nghe/' + (f === NGU_CANH ? TEN_NGU_CANH : f.hash.slice(0, 16)), self.location.href).href; // tên trong kho

/* ---------- tải về máy ---------- */
async function getOk(url, opt) {
  const res = await fetch(url, opt);
  if (!res.ok) throw Object.assign(new Error(`Không tải được ${url.split('/').pop()} (${res.status})`), { status: res.status });
  return res;
}
async function dungMa(blob, f) {
  if (blob.size !== f.size) return false;
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', await blob.arrayBuffer()));
  return [...h].map((x) => x.toString(16).padStart(2, '0')).join('') === f.hash;
}
/** Tải một file vào kho (đã có thì thôi). them(n): báo vừa có thêm n byte. */
async function taiFile(kho, pc, f, them) {
  const cu = await kho.match(ten(f));
  if (cu && cu.headers.get('x-ma') === f.hash) { them(f.size); return; }
  let blob;
  const keys = [];
  if (f.size <= 2 * PART) {
    blob = await (await getOk(f.url, { cache: 'no-cache' })).blob(); // hỏi lại máy chủ, tránh nhận bản cũ còn trong bộ đệm trình duyệt
    them(f.size);
  } else {
    for (let a = 0; a < f.size; a += PART) {
      const n = Math.min(PART, f.size - a), key = `${ten(f)}?khuc=${a}`;
      keys.push(key);
      if (!(await pc.match(key))) {
        const b = await (await getOk(f.url, { headers: { Range: `bytes=${a}-${a + n - 1}` } })).blob();
        if (b.size !== n) throw new Error('Khúc tải về bị thiếu');
        await pc.put(key, new Response(b));
      }
      them(n);
    }
    const parts = [];
    for (const k of keys) parts.push(await (await pc.match(k)).blob());
    blob = new Blob(parts);
  }
  const ok = await dungMa(blob, f);
  if (ok) await kho.put(ten(f), new Response(blob, { headers: { 'x-ma': f.hash } }));
  for (const k of keys) await pc.delete(k); // sai mã thì lần sau tải lại từ đầu
  if (!ok) throw new Error(`File ${f.url.split('/').pop()} tải về bị sai`);
}
async function taiHet() {
  const kho = await caches.open(KHO), pc = await caches.open(KHUC);
  let loi;
  for (const n of NGUON) {
    const files = [...CHUNG, ...Object.values(n)], total = files.reduce((s, f) => s + f.size, 0);
    let loaded = 0;
    const them = (x) => { loaded += x; postMessage({ type: 'progress', loaded, total }); };
    try {
      for (const f of files) await taiFile(kho, pc, f, them);
      await caches.delete(KHUC);
      return;
    } catch (e) {
      loi = e;
      if (![401, 403, 404, 410].includes(e.status)) throw e; // lỗi mạng → để lần sau tải tiếp, không đổi nguồn
    }
  }
  throw loi;
}

/* ---------- nạp và nghe ---------- */
let dangNap = null;
function nap() {
  if (!dangNap) {
    dangNap = (async () => {
      const kho = await caches.open(KHO);
      const co = async (fs) => { for (const f of fs) if (!(await kho.match(ten(f)))) return false; return true; };
      let bo = null;
      for (const n of NGUON) if (!bo && await co([...CHUNG, ...Object.values(n)])) bo = n;
      if (!bo) throw new Error('Chưa tải đủ bộ nghe');
      const doc = async (f) => (await kho.match(ten(f))).arrayBuffer();
      const js = URL.createObjectURL(new Blob([await doc(ORT_JS)], { type: 'text/javascript' }));
      const ort = await import(js);
      URL.revokeObjectURL(js);
      ort.env.wasm.wasmBinary = await doc(ORT_WASM);
      ort.env.wasm.numThreads = 1; // không có cross-origin isolation → 1 luồng
      const mo = async (f) => ort.InferenceSession.create(new Uint8Array(await doc(f)), { executionProviders: ['wasm'] });
      const enc = await mo(bo.enc), dec = await mo(bo.dec), join = await mo(bo.join);
      const gz = new Blob([await doc(NGU_CANH)]).stream().pipeThrough(new DecompressionStream('gzip'));
      const nguCanh = new NguCanh(await new Response(gz).arrayBuffer());
      const finding = await fetch(new URL('cau_finding.txt', import.meta.url)).then((r) => (r.ok ? r.text() : ''), () => ''); // thiếu file này vẫn nghe được, chỉ kém hơn
      return { may: new BoNghe(ort, { enc, dec, join }, new TextDecoder().decode(await doc(bo.tokens))), chon: new CauFinding(finding, nguCanh) };
    })().catch((e) => { dangNap = null; throw e; });
  }
  return dangNap;
}

const why = (e) => String((e && e.message) || e);
/** Hai tab cùng mở app: chỉ một tab tải, tab kia chờ rồi thấy đã đủ. */
const motMinh = (viec) => (navigator.locks ? navigator.locks.request(KHO, viec) : viec());
let hang = Promise.resolve(); // các lượt nghe chạy lần lượt
self.onmessage = ({ data }) => {
  if (data.type === 'fetch') {
    motMinh(taiHet).then(() => postMessage({ type: 'fetched' }), (e) => postMessage({ type: 'error', message: why(e) }));
  } else if (data.type === 'load') {
    nap().catch(() => {});
  } else if (data.type === 'run') {
    hang = hang.then(async () => {
      const t0 = Date.now();
      try {
        const { may, chon } = await nap(), doan = await may.nghe(data.audio);
        postMessage({ type: 'text', id: data.id, text: chon.chon(doan, data.giong), chac: doChac(doan), ms: Date.now() - t0 });
      } catch (e) { postMessage({ type: 'error', id: data.id, message: why(e) }); }
    });
  } else if (data.type === 'sua') {
    nap().then(({ chon }) => postMessage({ type: 'text', id: data.id, text: chon.sua(data.text, data.may, data.giong) }))
      .catch((e) => postMessage({ type: 'error', id: data.id, message: why(e) }));
  }
};
