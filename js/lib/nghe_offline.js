/* lib/nghe_offline.js – Nói khi mất mạng: nghe bằng Whisper chạy ngay trên máy (v4.9; luôn bản chính xác, tự tải v4.10).
 *  Vào app khi có mạng → tự tải ngầm một lần: mô hình Whisper small (~245 MB, huggingface.co) + bộ chạy transformers.js
 *  + onnxruntime (~15 MB, cdn.jsdelivr.net), lưu ở Cache Storage. Tải dở thì lần sau tải tiếp (whisper_worker.js).
 *  Không tự tải khi máy bật Tiết kiệm dữ liệu, hoặc người dùng đã bấm "Xóa khỏi máy" ở màn Tài khoản.
 *  Cách nghe giống app Handy (github.com/cjpais/handy, MIT – chỉ lấy ý): bấm Nói → ghi âm; bấm Dừng → cắt bỏ đoạn im lặng
 *  hai đầu → Whisper đổi thành chữ → chèn vào chỗ con trỏ. Không có chữ hiện dần như nhận dạng của trình duyệt.
 *  Khi nào dùng (NGHE.shouldUse): đã tải xong và (mất mạng, hoặc trình duyệt không có nhận dạng, hoặc chọn "luôn nghe trên máy").
 *  Nhận dạng của trình duyệt báo lỗi mạng/không cho phép → giong_noi.js tự chuyển sang đây (NGHE.canFallback).
 *  Lưu đệm: thư viện ở cache NGHE_CACHE (sw.js, không bị xóa khi đổi phiên bản app); mô hình ở cache "transformers-cache". */
'use strict';

const NGHE_KEY = 'vaeco_nghe_offline';        // { ready: đã tải đủ, off: người dùng đã xóa khỏi máy, always: luôn nghe trên máy }
const NGHE_CACHE = 'giong-noi-offline-v1';    // trùng với sw.js, whisper_worker.js
const NGHE_FILE = 'https://huggingface.co/Xenova/whisper-small/resolve/main/onnx/decoder_model_merged_quantized.onnx'; // file tải sau cùng
const NGHE_MB = 260;
const NGHE_MAX_MS = 2 * 60 * 1000; // ghi tối đa 2 phút mỗi lần
/** Câu Whisper hay "bịa" khi nghe tiếng ồn/im lặng (học từ video YouTube tiếng Việt) → bỏ cả câu chứa chúng. */
const NGHE_BIA = /subscribe|ghiền mì gõ|đăng ký kênh|theo dõi kênh|video tiếp theo|like và share|bấm chuông|cảm ơn các bạn đã (theo dõi|xem|lắng nghe)/i;

const NGHE = {
  w: null, runs: {}, runId: 0,
  dl: null,    // { loaded, total } khi đang tải
  err: '',     // lý do lần tải gần nhất hỏng
  rec: null,   // phiên ghi âm: { ta, wrap, before, after, stream, ctx, proc, chunks, sr, timer, t0 }
  busy: null,  // ô đang chờ Whisper đổi chữ

  cfg() { try { return JSON.parse(localStorage.getItem(NGHE_KEY)) || {}; } catch (e) { return {}; } },
  save(c) { localStorage.setItem(NGHE_KEY, JSON.stringify({ ...this.cfg(), ...c })); },
  supported() {
    return !!(window.Worker && window.WebAssembly && window.caches && navigator.mediaDevices && navigator.mediaDevices.getUserMedia
      && (window.AudioContext || window.webkitAudioContext) && window.OfflineAudioContext);
  },
  ready() { return this.cfg().ready === true && this.supported(); },
  shouldUse() { return this.ready() && (!!this.cfg().always || !navigator.onLine || !micApi()); },
  canFallback() { return this.ready(); },
  active(wrap) { return !!((this.rec && this.rec.wrap === wrap) || (this.busy && this.busy.wrap === wrap)); },
  /** Ô đang ghi âm hoặc đang đổi chữ? Đang ghi thì dừng để lấy chữ. Dùng trước khi lưu, tránh mất câu vừa nói. */
  pending(ta) {
    if (this.rec && this.rec.ta === ta) this.stop();
    return !!(this.busy && this.busy.ta === ta);
  },

  worker() {
    if (this.w) return this.w;
    const w = this.w = new Worker('js/lib/whisper_worker.js', { type: 'module' });
    w.onmessage = ({ data }) => {
      if (data.type === 'progress') { if (this.dl) { this.dl = { loaded: data.loaded, total: data.total }; ngheCardTick(); } return; }
      if (data.type === 'fetched') { this.save({ ready: true }); this.dlEnd(''); return; }
      const r = data.id != null && this.runs[data.id];
      if (r) { delete this.runs[data.id]; data.type === 'text' ? r.ok(data) : r.no(new Error(data.message)); return; }
      if (data.type === 'error') this.dlEnd(data.message);
    };
    w.onerror = (e) => {
      const err = (e && e.message) || 'Không chạy được bộ nghe trên máy';
      Object.values(this.runs).forEach((r) => r.no(new Error(err))); this.runs = {};
      this.kill();
      if (this.dl) this.dlEnd(err);
    };
    return w;
  },
  kill() { if (this.w) { this.w.terminate(); this.w = null; } },

  /** Gọi khi vào app và khi có mạng lại: chưa có mô hình thì tải ngầm. */
  async auto() {
    if (!this.supported() || !navigator.onLine || this.dl) return;
    const c = this.cfg();
    if (c.off || (navigator.connection && navigator.connection.saveData)) return;
    if (c.ready) { // trình duyệt có thể đã dọn bộ nhớ đệm → tải lại
      const hit = await (await caches.open('transformers-cache')).match(NGHE_FILE);
      if (hit) return;
      this.save({ ready: false });
    }
    this.download();
  },
  /** Tải về máy (tiếp phần còn dở). Tiến độ xem ở thẻ màn Tài khoản. */
  async download() {
    if (this.dl) return;
    this.dl = { loaded: 0, total: 0 }; this.err = '';
    this.save({ off: false });
    try {
      if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
      this.worker().postMessage({ type: 'fetch' });
    } catch (e) { this.dlEnd(e.message); return; }
    renderNgheCard($('#ngheCard'));
  },
  dlEnd(err) {
    this.dl = null; this.err = err;
    renderNgheCard($('#ngheCard'));
  },
  /** Xóa mô hình + thư viện khỏi máy, không tự tải lại nữa. */
  async remove() {
    this.cancel(); this.kill();
    this.dl = null; this.err = '';
    this.save({ ready: false, off: true });
    for (const k of ['transformers-cache', NGHE_CACHE, 'giong-noi-offline-khuc']) await caches.delete(k);
  },

  /** Bắt đầu ghi âm cho một ô. before/after = chữ trước/sau con trỏ. */
  async start(ta, wrap, before, after) {
    this.cancel();
    const AC = window.AudioContext || window.webkitAudioContext;
    const r = this.rec = { ta, wrap, before, after, chunks: [], t0: Date.now() };
    micUi(wrap, true); micHint(wrap, 'Đang mở micro…');
    try { r.ctx = new AC(); } catch (e) { this.fail(r, 'Máy không mở được bộ ghi âm.'); return; }
    let stream;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true } }); }
    catch (e) { this.fail(r, e && e.name === 'NotAllowedError' ? 'App chưa được phép dùng micro (bật trong cài đặt trang web của trình duyệt).' : 'Không mở được micro của máy.'); return; }
    if (this.rec !== r) { stream.getTracks().forEach((t) => t.stop()); return; } // đã hủy trong lúc chờ quyền
    r.stream = stream;
    try { await r.ctx.resume(); } catch (e) { /* đã chạy */ }
    r.sr = r.ctx.sampleRate;
    const src = r.ctx.createMediaStreamSource(stream);
    r.proc = r.ctx.createScriptProcessor(4096, 1, 1);
    r.proc.onaudioprocess = (e) => { if (this.rec === r) r.chunks.push(new Float32Array(e.inputBuffer.getChannelData(0))); };
    src.connect(r.proc); r.proc.connect(r.ctx.destination);
    r.timer = setTimeout(() => { if (this.rec === r) this.stop(); }, NGHE_MAX_MS);
    micBuzz();
    micHint(wrap, 'Đang nghe trên máy (không cần mạng)… nói xong bấm Dừng');
    this.worker().postMessage({ type: 'load' }); // nạp mô hình song song khi đang nói
  },
  /** Dừng ghi âm. Ngừng micro ngay; trả lại các mẫu âm thanh đã ghi. */
  close(r) {
    clearTimeout(r.timer);
    try { r.proc && r.proc.disconnect(); } catch (e) { /* đã ngắt */ }
    try { r.stream && r.stream.getTracks().forEach((t) => t.stop()); } catch (e) { /* đã dừng */ }
    try { r.ctx && r.ctx.close(); } catch (e) { /* đã đóng */ }
    let n = 0; r.chunks.forEach((c) => { n += c.length; });
    const all = new Float32Array(n); let o = 0;
    r.chunks.forEach((c) => { all.set(c, o); o += c.length; });
    return all;
  },
  fail(r, why) {
    if (this.rec === r) { this.rec = null; this.close(r); }
    micUi(r.wrap, false);
    micKeyboard(r.ta, r.wrap, why);
  },
  /** Hủy ghi âm, không đổi chữ (rời màn, đóng bảng, bấm Nói ô khác). Lượt đang đổi chữ vẫn chạy; ô đã mất thì bỏ kết quả. */
  cancel() {
    const r = this.rec;
    if (r) { this.rec = null; this.close(r); micUi(r.wrap, false); micHint(r.wrap, ''); }
  },
  /** Người dùng tự gõ vào ô → bỏ ghi âm / kết quả sắp về của ô đó (giữ chữ vừa gõ). */
  typed(ta) {
    if (this.rec && this.rec.ta === ta) this.cancel();
    const j = this.busy;
    if (j && j.ta === ta) { j.cancelled = true; this.done(j); }
  },
  /** Bấm Dừng → đổi giọng nói thành chữ. */
  async stop() {
    const r = this.rec;
    if (!r) return;
    this.rec = null;
    const raw = this.close(r);
    micUi(r.wrap, false); micBuzz();
    const job = this.busy = { ta: r.ta, wrap: r.wrap, cancelled: false };
    r.wrap.classList.add('busy');
    micHint(r.wrap, 'Đang đổi thành chữ trên máy, có thể mất gần một phút…');
    try {
      const audio = ngheCat(await ngheTo16k(raw, r.sr || 16000));
      if (!audio) { this.done(job); micHint(r.wrap, 'Chưa nghe được. Bấm Nói để thử lại.'); return; }
      const id = ++this.runId;
      const out = await new Promise((ok, no) => {
        this.runs[id] = { ok, no };
        this.worker().postMessage({ type: 'run', id, audio }, [audio.buffer]);
      });
      if (job.cancelled) return;
      this.done(job);
      const text = ngheLoc(out.text);
      if (!text) { micHint(r.wrap, 'Chưa nghe rõ. Bấm Nói để thử lại.'); return; }
      if (!r.ta.isConnected) return;
      const t = micText(r.before, text, r.after, r.ta.maxLength);
      r.ta.value = t.text;
      MIC_SEL.set(r.ta, [t.pos, t.pos]);
      try { r.ta.setSelectionRange(t.pos, t.pos); } catch (e) { /* ô không đặt được con trỏ */ }
      r.ta.dispatchEvent(new Event('input', { bubbles: true })); // để checklist tự lưu
      micHint(r.wrap, '');
    } catch (e) {
      if (job.cancelled) return;
      this.done(job);
      micKeyboard(r.ta, r.wrap, navigator.onLine ? 'Bộ nghe trên máy bị lỗi.' : 'Bộ nghe trên máy chưa tải đủ, cần mạng để tải lại.');
    }
  },
  done(job) { job.wrap.classList.remove('busy'); if (this.busy === job) this.busy = null; },
};

/** Đổi tần số lấy mẫu về 16 kHz (Whisper cần 16 kHz). */
async function ngheTo16k(data, sr) {
  if (!data.length || sr === 16000) return data;
  const len = Math.max(1, Math.ceil(data.length * 16000 / sr));
  const oc = new OfflineAudioContext(1, len, 16000);
  const b = oc.createBuffer(1, data.length, sr);
  b.copyToChannel(data, 0);
  const s = oc.createBufferSource();
  s.buffer = b; s.connect(oc.destination); s.start();
  const out = await oc.startRendering();
  return new Float32Array(out.getChannelData(0));
}
/** Cắt im lặng hai đầu (khung 20 ms). Trả null nếu cả đoạn gần như im lặng – tránh Whisper "bịa" câu. */
function ngheCat(a) {
  const F = 320, n = Math.floor(a.length / F);
  if (n < 10) return null; // < 0,2 giây
  const rms = new Float32Array(n);
  let peak = 0;
  for (let i = 0; i < n; i++) {
    let s = 0;
    for (let j = i * F; j < (i + 1) * F; j++) s += a[j] * a[j];
    rms[i] = Math.sqrt(s / F); if (rms[i] > peak) peak = rms[i];
  }
  if (peak < 0.01) return null;
  const thr = Math.max(0.006, peak * 0.08);
  let first = 0, last = n - 1;
  while (first < n && rms[first] < thr) first++;
  while (last > first && rms[last] < thr) last--;
  const pad = 4000; // 0,25 giây
  return a.slice(Math.max(0, first * F - pad), Math.min(a.length, (last + 1) * F + pad));
}
/** Bỏ câu Whisper hay bịa, cụm lặp, dấu cách thừa. */
function ngheLoc(text) {
  return String(text || '').split(/(?<=[.!?])\s+/).filter((s) => s.trim() && !NGHE_BIA.test(s)).join(' ').replace(/\s+/g, ' ')
    .replace(/(?<=^|\s)(\S.{0,40}?)(?:\s+\1){3,}(?=\s|$)/g, '$1').trim(); // cụm lặp từ 4 lần trở lên → giữ 1
}

/** Cập nhật thanh tải trên thẻ (nếu đang mở màn Tài khoản) mà không vẽ lại cả thẻ. */
const nghePct = () => (NGHE.dl && NGHE.dl.total ? Math.min(100, Math.round(NGHE.dl.loaded * 100 / NGHE.dl.total)) : 0);
const ngheSize = () => (NGHE.dl && NGHE.dl.total ? `${Math.round(NGHE.dl.loaded / 1048576)} / ${Math.round(NGHE.dl.total / 1048576)} MB` : 'Đang chuẩn bị…');
function ngheCardTick() {
  const bar = $('#ngheCard .ng-bar i');
  if (!bar) return;
  bar.style.width = nghePct() + '%';
  $('#ngheCard .ng-size').textContent = ngheSize();
}

/** Thẻ "Nói khi mất mạng" ở màn Tài khoản: tình trạng tải, xóa khỏi máy */
function renderNgheCard(box) {
  if (!box) return;
  const head = '<h3>Nói khi mất mạng</h3>';
  const drop = async () => {
    if (!(await confirmBox('Xóa bộ nghe khỏi máy? Khi mất mạng sẽ không dùng được nút Nói.', 'Xóa', true))) return;
    await NGHE.remove(); toast('Đã xóa bộ nghe khỏi máy', 'ok'); renderNgheCard($('#ngheCard'));
  };
  if (!NGHE.supported()) { box.innerHTML = head + '<p class="muted">Trình duyệt này không chạy được bộ nghe trên máy. Hãy dùng Chrome hoặc Safari bản mới.</p>'; return; }
  if (NGHE.dl) {
    box.innerHTML = head + `<p>Đang tải bộ nghe tiếng Việt về máy.</p>
      <div class="ng-bar"><i style="width:${nghePct()}%"></i></div>
      <p class="small muted"><span class="ng-size">${ngheSize()}</span> · Vẫn dùng app bình thường. Tắt giữa chừng thì lần sau tải tiếp.</p>`;
    return;
  }
  if (NGHE.ready()) {
    box.innerHTML = head + `<p class="ok-text">✓ Đã có trong máy (khoảng ${NGHE_MB} MB).</p>
      <p class="small muted">Khi mất mạng, bấm Nói, nói xong bấm Dừng rồi đợi máy đổi thành chữ.</p>
      <label class="ng-opt"><input type="checkbox" id="ngAlways" ${NGHE.cfg().always ? 'checked' : ''}> <span>Luôn nghe trên máy, kể cả khi có mạng (chậm hơn, chữ không hiện dần)</span></label>
      <button class="btn danger-outline small" id="ngOff" type="button">Xóa khỏi máy</button>`;
    $('#ngAlways', box).addEventListener('change', (e) => NGHE.save({ always: e.target.checked }));
    $('#ngOff', box).addEventListener('click', drop);
    return;
  }
  box.innerHTML = head + `<p>Chưa có bộ nghe tiếng Việt trong máy (khoảng ${NGHE_MB} MB).</p>
    ${NGHE.err ? `<p class="small bad">Lần tải trước chưa xong: ${esc(NGHE.err)}</p>` : ''}
    <button class="btn primary" id="ngOn" type="button">Tải về máy</button>`;
  $('#ngOn', box).addEventListener('click', () => {
    if (!navigator.onLine) { toast('Cần có mạng để tải lần đầu', 'warn'); return; }
    NGHE.download();
  });
}
