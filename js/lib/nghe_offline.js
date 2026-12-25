/* lib/nghe_offline.js – Chế độ "Nói khi mất mạng": nghe bằng Whisper chạy ngay trên máy (v4.9).
 *  Tùy chọn, mặc định TẮT. Bật ở màn Tài khoản → tải một lần: bộ chạy transformers.js + onnxruntime (~15 MB, cdn.jsdelivr.net)
 *  + mô hình Whisper (từ huggingface.co). Sau đó nghe được khi không có mạng.
 *  Cách nghe giống app Handy (github.com/cjpais/handy, MIT – chỉ lấy ý): bấm Nói → ghi âm; bấm Dừng → cắt bỏ đoạn im lặng
 *  hai đầu → Whisper đổi thành chữ → chèn vào chỗ con trỏ. Không có chữ hiện dần như nhận dạng của trình duyệt.
 *  Khi nào dùng (NGHE.shouldUse): đã tải xong và (mất mạng, hoặc trình duyệt không có nhận dạng, hoặc chọn "luôn nghe trên máy").
 *  Nhận dạng của trình duyệt báo lỗi mạng/không cho phép → giong_noi.js tự chuyển sang đây (NGHE.canFallback).
 *  Lưu đệm: thư viện ở cache NGHE_CACHE (sw.js, không bị xóa khi đổi phiên bản app); mô hình ở cache "transformers-cache". */
'use strict';

const NGHE_KEY = 'vaeco_nghe_offline';
const NGHE_CACHE = 'giong-noi-offline-v1';   // trùng với sw.js
const NGHE_LIB_MB = 15;                       // transformers.min.js + ort-wasm bản CPU (cdn.jsdelivr.net)
const NGHE_MODELS = {
  base: { id: 'Xenova/whisper-base', name: 'Gọn', mb: 75, note: 'Nhanh hơn, hợp máy tầm trung; sai nhiều hơn với tiếng Việt.' },
  small: { id: 'Xenova/whisper-small', name: 'Chính xác hơn', mb: 245, note: 'Đúng hơn rõ rệt nhưng chậm, cần máy mạnh và nhiều bộ nhớ.' },
};
const NGHE_MAX_MS = 2 * 60 * 1000; // ghi tối đa 2 phút mỗi lần
/** Câu Whisper hay "bịa" khi nghe tiếng ồn/im lặng (học từ video YouTube tiếng Việt) → bỏ cả câu chứa chúng. */
const NGHE_BIA = /subscribe|ghiền mì gõ|đăng ký kênh|theo dõi kênh|video tiếp theo|like và share|bấm chuông|cảm ơn các bạn đã (theo dõi|xem|lắng nghe)/i;

const NGHE = {
  w: null, runs: {}, runId: 0, dl: null, // dl = { loaded, total } khi đang tải
  rec: null,   // phiên ghi âm: { ta, wrap, before, after, stream, ctx, proc, chunks, sr, timer, t0 }
  busy: null,  // ô đang chờ Whisper đổi chữ

  cfg() { try { return { on: false, model: 'base', ready: '', always: false, ...JSON.parse(localStorage.getItem(NGHE_KEY) || '{}') }; } catch (e) { return { on: false, model: 'base', ready: '', always: false }; } },
  save(c) { localStorage.setItem(NGHE_KEY, JSON.stringify(c)); },
  supported() {
    return !!(window.Worker && window.WebAssembly && window.caches && navigator.mediaDevices && navigator.mediaDevices.getUserMedia
      && (window.AudioContext || window.webkitAudioContext) && window.OfflineAudioContext);
  },
  ready() { const c = this.cfg(); return c.on && c.ready === c.model && this.supported(); },
  shouldUse() { return this.ready() && (this.cfg().always || !navigator.onLine || !micApi()); },
  canFallback() { return this.ready(); },
  active(wrap) { return !!((this.rec && this.rec.wrap === wrap) || (this.busy && this.busy.wrap === wrap)); },

  worker() {
    if (this.w) return this.w;
    const w = this.w = new Worker('js/lib/whisper_worker.js', { type: 'module' });
    w.onmessage = ({ data }) => {
      if (data.type === 'progress') { if (this.onProgress) { this.dl = { loaded: data.loaded, total: data.total }; this.onProgress(this.dl); } return; } // chỉ báo % khi đang tải từ màn Tài khoản
      if (data.type === 'ready') { this.dl = null; this.onReady && this.onReady(data.model); return; }
      const r = data.id != null && this.runs[data.id];
      if (r) { delete this.runs[data.id]; data.type === 'text' ? r.ok(data) : r.no(new Error(data.message)); return; }
      if (data.type === 'error') { this.dl = null; this.onFail && this.onFail(new Error(data.message)); }
    };
    w.onerror = (e) => {
      const err = new Error((e && e.message) || 'Không chạy được bộ nghe trên máy');
      Object.values(this.runs).forEach((r) => r.no(err)); this.runs = {};
      this.dl = null; this.onFail && this.onFail(err);
      try { w.terminate(); } catch (x) { /* đã dừng */ } this.w = null;
    };
    return w;
  },

  /** Tải (hoặc nạp lại từ bộ nhớ đệm) mô hình. Gọi từ thẻ ở màn Tài khoản. */
  download(key, onProgress) {
    const m = NGHE_MODELS[key];
    const c = { ...this.cfg(), on: true, model: key };
    this.save(c);
    try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch (e) { /* trình duyệt không hỗ trợ */ }
    return new Promise((ok, no) => {
      this.onProgress = onProgress;
      this.onReady = () => { this.onReady = this.onFail = this.onProgress = this.onCancel = null; this.save({ ...this.cfg(), ready: key }); ok(); };
      this.onFail = (e) => { this.onReady = this.onFail = this.onProgress = this.onCancel = null; no(e); };
      this.onCancel = () => { this.onReady = this.onFail = this.onProgress = null; no(new Error('huy')); };
      this.dl = { loaded: 0, total: 0 };
      this.worker().postMessage({ type: 'load', model: m.id });
    });
  },
  /** Tắt và xóa mô hình + thư viện khỏi máy. */
  async remove() {
    this.cancel();
    if (this.w) { try { this.w.terminate(); } catch (e) { /* đã dừng */ } this.w = null; }
    if (this.onCancel) { const c = this.onCancel; this.onCancel = null; c(); }
    this.dl = null; this.onReady = this.onFail = this.onProgress = null;
    this.save({ ...this.cfg(), on: false, ready: '' });
    try { await caches.delete('transformers-cache'); await caches.delete(NGHE_CACHE); } catch (e) { /* bỏ qua */ }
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
    this.worker().postMessage({ type: 'load', model: NGHE_MODELS[this.cfg().model].id }); // nạp mô hình song song khi đang nói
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
    micHint(r.wrap, 'Đang đổi giọng nói thành chữ trên máy…');
    try {
      const audio = ngheCat(await ngheTo16k(raw, r.sr || 16000));
      if (!audio) { this.done(job); micHint(r.wrap, 'Chưa nghe được. Bấm Nói để thử lại.'); return; }
      const id = ++this.runId;
      const out = await new Promise((ok, no) => {
        this.runs[id] = { ok, no };
        this.worker().postMessage({ type: 'run', id, model: NGHE_MODELS[this.cfg().model].id, audio }, [audio.buffer]);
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
/** Bỏ câu Whisper hay bịa, dấu cách thừa. */
function ngheLoc(text) {
  return String(text || '').split(/(?<=[.!?])\s+/).filter((s) => s.trim() && !NGHE_BIA.test(s)).join(' ').replace(/\s+/g, ' ').trim();
}

/** Cập nhật thanh tải trên thẻ (nếu đang mở màn Tài khoản) mà không vẽ lại cả thẻ. */
function ngheCardTick() {
  const box = $('#ngheCard');
  if (!box || !NGHE.dl) return;
  const bar = $('.ng-bar i', box), txt = $('.ng-size', box);
  if (!bar || !txt) { renderNgheCard(box); return; }
  const { loaded, total } = NGHE.dl;
  bar.style.width = (total ? Math.min(100, Math.round(loaded * 100 / total)) : 0) + '%';
  txt.textContent = total ? `${(loaded / 1048576).toFixed(0)} / ${(total / 1048576).toFixed(0)} MB` : 'Đang chuẩn bị…';
}

/** Thẻ cài đặt ở màn Tài khoản */
function renderNgheCard(box) {
  if (!box) return;
  const c = NGHE.cfg();
  const head = '<h3>Nói khi mất mạng</h3><p class="small muted">Nút Nói thường cần mạng. Bật mục này để tải bộ nghe Whisper về máy một lần, sau đó nói được cả khi không có mạng (ví dụ trong hangar, sân đỗ).</p>';
  if (!NGHE.supported()) { box.innerHTML = head + '<p class="muted">Trình duyệt này không chạy được bộ nghe trên máy. Hãy dùng Chrome bản mới (Android) hoặc Safari iOS 16.4 trở lên.</p>'; return; }
  const mb = (b) => (b / 1048576).toFixed(0);
  if (NGHE.dl) {
    const { loaded, total } = NGHE.dl;
    const pct = total ? Math.min(100, Math.round(loaded * 100 / total)) : 0;
    box.innerHTML = head + `<p><b>Đang tải bộ nghe ${esc(NGHE_MODELS[c.model].name.toLowerCase())}…</b></p>
      <div class="ng-bar"><i style="width:${pct}%"></i></div>
      <p class="small muted"><span class="ng-size">${total ? `${mb(loaded)} / ${mb(total)} MB` : 'Đang chuẩn bị…'}</span> · Giữ app mở và nên dùng Wi-Fi. Vẫn dùng app bình thường trong lúc tải.</p>
      <button class="btn ghost small" id="ngStop" type="button">Hủy tải</button>`;
    $('#ngStop', box).addEventListener('click', async () => { await NGHE.remove(); toast('Đã hủy tải bộ nghe', 'ok'); renderNgheCard(box); });
    return;
  }
  if (NGHE.ready()) {
    const m = NGHE_MODELS[c.model];
    box.innerHTML = head + `<p class="ok-text">✓ Đã tải bộ nghe ${esc(m.name.toLowerCase())} (Whisper ${esc(c.model)}, khoảng ${m.mb + NGHE_LIB_MB} MB).</p>
      <p class="small muted">Khi mất mạng, bấm Nói → nói → bấm Dừng, đợi vài giây để máy đổi thành chữ.</p>
      <label class="ng-opt"><input type="checkbox" id="ngAlways" ${c.always ? 'checked' : ''}> <span>Luôn nghe trên máy, kể cả khi có mạng (riêng tư hơn, nhưng chậm hơn và không hiện chữ dần)</span></label>
      <button class="btn danger-outline small" id="ngOff" type="button">Tắt và xóa khỏi máy</button>`;
    $('#ngAlways', box).addEventListener('change', (e) => { NGHE.save({ ...NGHE.cfg(), always: e.target.checked }); });
    $('#ngOff', box).addEventListener('click', async () => {
      if (!(await confirmBox('Xóa bộ nghe khỏi máy? Muốn dùng lại phải tải lại.', 'Xóa', true))) return;
      await NGHE.remove(); toast('Đã tắt và xóa bộ nghe trên máy', 'ok'); renderNgheCard(box);
    });
    return;
  }
  const pick = c.model in NGHE_MODELS ? c.model : 'base';
  box.innerHTML = head + `<div class="ng-models">${Object.entries(NGHE_MODELS).map(([k, m]) => `<label class="ng-opt"><input type="radio" name="ngM" value="${k}" ${k === pick ? 'checked' : ''}>
      <span><b>${esc(m.name)}</b> · khoảng ${m.mb + NGHE_LIB_MB} MB<br><span class="small muted">${esc(m.note)}</span></span></label>`).join('')}</div>
    ${c.on && c.ready !== c.model ? '<p class="small bad">Lần tải trước chưa xong. Bấm tải để tiếp tục.</p>' : ''}
    <button class="btn primary" id="ngOn" type="button">Tải và bật</button>
    <p class="small muted">Chỉ tải một lần, nên dùng Wi-Fi. Tải từ huggingface.co và cdn.jsdelivr.net.</p>`;
  $('#ngOn', box).addEventListener('click', async () => {
    if (!navigator.onLine) { toast('Cần có mạng để tải bộ nghe lần đầu', 'warn'); return; }
    const key = ($('input[name="ngM"]:checked', box) || {}).value || 'base';
    const p = NGHE.download(key, ngheCardTick);
    renderNgheCard(box);
    try { await p; toast('Đã tải xong – nói được cả khi mất mạng', 'ok'); }
    catch (e) { NGHE.dl = null; if (e.message !== 'huy') toast('Tải bộ nghe chưa xong: ' + e.message, 'err'); }
    renderNgheCard($('#ngheCard'));
  });
}
