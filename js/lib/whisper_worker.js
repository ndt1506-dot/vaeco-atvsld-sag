/* lib/whisper_worker.js – Web Worker chạy Whisper trên máy khi mất mạng (v4.9; tự tải + tải nối tiếp v4.10).
 * Nạp bằng new Worker('js/lib/whisper_worker.js', { type: 'module' }) từ js/lib/nghe_offline.js.
 * Thư viện: transformers.js 4.3.2 (Apache-2.0, đã gộp onnxruntime-web, MIT) tải từ cdn.jsdelivr.net, ghim đúng phiên bản;
 * onnxruntime chạy bản CPU/wasm 1 luồng, lưu ở cache LIB_CACHE (sw.js lấy ra khi offline).
 * (Không để thư viện trong repo: GitHub chặn đẩy vì bản nén có chuỗi giống khóa API – báo nhầm.)
 * Mô hình Whisper small bản q8 tải từ huggingface.co, lưu ở "transformers-cache" đúng địa chỉ mà transformers.js tìm.
 * File lớn tải từng khúc PART, lưu ngay từng khúc: tắt app hay mất mạng giữa chừng thì lần sau tải tiếp, không tải lại từ đầu.
 * Tin nhắn vào:  { type: 'fetch' } chỉ tải về máy, không nạp vào bộ nhớ → { type: 'progress', loaded, total } … { type: 'fetched' } | { type: 'error', message }
 *                { type: 'load' }  nạp sẵn mô hình đã tải (lỗi thì để 'run' báo)
 *                { type: 'run', id, audio: Float32Array (16 kHz mono) } → { type: 'text', id, text, ms } | { type: 'error', id, message } */
const MODEL = 'Xenova/whisper-small';
const TF = 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.3.2/dist/transformers.min.js';
// đúng bản onnxruntime-web mà transformers.js 4.3.2 gộp sẵn
const ORT_LIB = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.31.0-dev.20260914-8d85527a0/dist/';
const LIB_CACHE = 'giong-noi-offline-v1';       // trùng NGHE_CACHE trong sw.js và nghe_offline.js
const MODEL_CACHE = 'transformers-cache';       // tên mặc định của transformers.js
const PART_CACHE = 'giong-noi-offline-khuc';    // các khúc đang tải dở, ghép xong thì xóa
const PART = 8 * 1024 * 1024;
const HF = `https://huggingface.co/${MODEL}/resolve/main/`;
const LIBS = [TF, ORT_LIB + 'ort-wasm-simd-threaded.mjs', ORT_LIB + 'ort-wasm-simd-threaded.wasm'];
const SMALL = ['config.json', 'generation_config.json', 'preprocessor_config.json', 'tokenizer.json', 'tokenizer_config.json'];
const BIG = ['onnx/encoder_model_quantized.onnx', 'onnx/decoder_model_merged_quantized.onnx'];

/* ---------- tải về máy ---------- */
async function getOk(url, opt) {
  const res = await fetch(url, opt);
  if (!res.ok) throw new Error(`Không tải được ${url.split('/').pop()} (${res.status})`);
  return res;
}
/** Tải 1 file nhỏ vào cache nếu chưa có */
async function keep(cache, url) {
  if (await cache.match(url)) return;
  const res = await getOk(url);
  await cache.put(url, new Response(await res.blob(), { headers: { 'Content-Type': res.headers.get('Content-Type') || 'application/octet-stream' } }));
}
/** Dung lượng file (đọc từ Content-Range của khúc 1 byte) */
async function sizeOf(url) {
  const res = await getOk(url, { headers: { Range: 'bytes=0-0' } });
  const n = Number((res.headers.get('Content-Range') || '').split('/')[1]);
  if (res.body) await res.body.cancel();
  if (res.status !== 206 || !n) throw new Error('Máy chủ mô hình không cho tải từng khúc');
  return n;
}
async function fetchAll() {
  const lib = await caches.open(LIB_CACHE), mc = await caches.open(MODEL_CACHE), pc = await caches.open(PART_CACHE);
  for (const u of LIBS) await keep(lib, u);
  for (const f of SMALL) await keep(mc, HF + f);
  const todo = [];
  for (const f of BIG) if (!(await mc.match(HF + f))) todo.push({ url: HF + f, size: await sizeOf(HF + f) });
  const total = todo.reduce((s, x) => s + x.size, 0);
  let loaded = 0;
  for (const { url, size } of todo) {
    const keys = [];
    for (let a = 0; a < size; a += PART) {
      const b = Math.min(size, a + PART) - 1, key = `${url}?khuc=${size}-${a}`;
      keys.push(key);
      if (!(await pc.match(key))) {
        const res = await getOk(url, { headers: { Range: `bytes=${a}-${b}` } });
        const blob = await res.blob();
        if (blob.size !== b - a + 1) throw new Error('Khúc tải về bị thiếu');
        await pc.put(key, new Response(blob));
      }
      loaded += b - a + 1;
      postMessage({ type: 'progress', loaded, total });
    }
    const blobs = [];
    for (const k of keys) blobs.push(await (await pc.match(k)).blob());
    await mc.put(url, new Response(new Blob(blobs), { headers: { 'Content-Type': 'application/octet-stream', 'Content-Length': String(size) } }));
    for (const k of keys) await pc.delete(k);
  }
  await caches.delete(PART_CACHE);
}

/* ---------- nghe ---------- */
let loading = null;
function load() {
  if (!loading) {
    loading = import(TF).then(({ pipeline, env }) => {
      env.allowLocalModels = false;
      env.useBrowserCache = true;
      const ort = env.backends.onnx.wasm;
      ort.wasmPaths = { mjs: LIBS[1], wasm: LIBS[2] }; // bản CPU, không cần WebGPU
      ort.numThreads = 1; // không có cross-origin isolation → 1 luồng
      return pipeline('automatic-speech-recognition', MODEL, { dtype: 'q8', device: 'wasm' });
    }).catch((e) => { loading = null; throw e; });
  }
  return loading;
}

const why = (e) => String((e && e.message) || e);
self.onmessage = async ({ data }) => {
  if (data.type === 'fetch') {
    try { await fetchAll(); postMessage({ type: 'fetched' }); } catch (e) { postMessage({ type: 'error', message: why(e) }); }
  } else if (data.type === 'load') {
    load().catch(() => {});
  } else if (data.type === 'run') {
    const t0 = Date.now();
    try {
      const asr = await load();
      // chặn Whisper lặp chữ mãi khi nghe tiếng ồn: nói nhanh cũng không quá ~15 mẩu chữ mỗi giây
      const max_new_tokens = Math.min(440, 20 + Math.ceil(data.audio.length / 16000 * 15));
      const out = await asr(data.audio, { language: 'vietnamese', task: 'transcribe', chunk_length_s: 30, stride_length_s: 5, max_new_tokens });
      postMessage({ type: 'text', id: data.id, text: String((out && out.text) || '').trim(), ms: Date.now() - t0 });
    } catch (e) { postMessage({ type: 'error', id: data.id, message: why(e) }); }
  }
};
