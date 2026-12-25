/* lib/whisper_worker.js – Web Worker chạy Whisper trên máy cho chế độ "Nói khi mất mạng" (v4.9).
 * Nạp bằng new Worker('js/lib/whisper_worker.js', { type: 'module' }) từ js/lib/nghe_offline.js.
 * Thư viện: transformers.js 4.3.2 (Apache-2.0, đã gộp onnxruntime-web, MIT) tải từ cdn.jsdelivr.net, ghim đúng phiên bản;
 * onnxruntime chạy bản CPU/wasm 1 luồng. sw.js lưu các file này ở cache riêng (NGHE_CDN) → lần sau chạy offline.
 * (Không để thư viện trong repo: GitHub chặn đẩy vì bản nén có chuỗi giống khóa API – báo nhầm.)
 * Mô hình tải từ huggingface.co lần đầu, transformers.js tự lưu vào Cache Storage "transformers-cache" → lần sau chạy offline.
 * Tin nhắn vào:  { type: 'load', model }              → ra { type: 'progress', loaded, total } … { type: 'ready' } | { type: 'error', message }
 *                { type: 'run', id, audio: Float32Array (16 kHz mono) } → ra { type: 'text', id, text, ms } | { type: 'error', id, message } */
import { pipeline, env } from 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.3.2/dist/transformers.min.js';

// đúng bản onnxruntime-web mà transformers.js 4.3.2 gộp sẵn
const LIB = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.31.0-dev.20260914-8d85527a0/dist/';
env.allowLocalModels = false;
env.useBrowserCache = true;
const ORT = env.backends.onnx && env.backends.onnx.wasm;
if (ORT) {
  ORT.wasmPaths = { mjs: LIB + 'ort-wasm-simd-threaded.mjs', wasm: LIB + 'ort-wasm-simd-threaded.wasm' }; // bản CPU, không cần WebGPU
  ORT.numThreads = 1; // không có cross-origin isolation → 1 luồng
}

let asr = null, model = '', loading = null;
const files = {}; // tên file → { loaded, total } để báo % tải

function load(name) {
  if (asr && model === name) return Promise.resolve();
  if (loading && model === name) return loading;
  model = name; asr = null;
  loading = pipeline('automatic-speech-recognition', name, {
    dtype: 'q8', device: 'wasm',
    progress_callback: (p) => {
      if (p.status !== 'progress' && p.status !== 'done') return;
      const f = files[p.file] = files[p.file] || { loaded: 0, total: 0 };
      if (p.total) f.total = p.total;
      f.loaded = p.status === 'done' ? (f.total || f.loaded) : (p.loaded || 0);
      let loaded = 0, total = 0;
      Object.values(files).forEach((x) => { loaded += x.loaded; total += x.total; });
      postMessage({ type: 'progress', loaded, total });
    },
  }).then((p) => { asr = p; loading = null; postMessage({ type: 'ready', model: name }); })
    .catch((e) => { loading = null; model = ''; throw e; });
  return loading;
}

self.onmessage = async ({ data }) => {
  if (data.type === 'load') {
    try { await load(data.model); } catch (e) { postMessage({ type: 'error', message: String(e && e.message || e) }); }
    return;
  }
  if (data.type === 'run') {
    const t0 = Date.now();
    try {
      await load(data.model);
      const out = await asr(data.audio, { language: 'vietnamese', task: 'transcribe', chunk_length_s: 30, stride_length_s: 5 });
      postMessage({ type: 'text', id: data.id, text: String(out && out.text || '').trim(), ms: Date.now() - t0 });
    } catch (e) { postMessage({ type: 'error', id: data.id, message: String(e && e.message || e) }); }
  }
};
