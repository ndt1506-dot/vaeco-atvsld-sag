/* lib/nghe_offline.js – Bộ nghe tiếng Việt chạy ngay trên máy (v4.9 Whisper; v4.11 đổi sang Zipformer, chính xác và nhanh hơn).
 *  Vào app khi có mạng → tự tải ngầm một lần khoảng 90 MB: mô hình (huggingface.co), bộ chạy onnxruntime (cdn.jsdelivr.net) và
 *  bảng ngữ cảnh (ngu_canh.bin, cùng app). Tải dở thì lần sau tải tiếp (nghe_worker.js). Lưu ở cache NGHE_CACHE.
 *  Không tự tải khi máy bật Tiết kiệm dữ liệu, hoặc người dùng đã bấm "Xóa khỏi máy" ở màn Tài khoản.
 *  Bấm Nói → ghi âm; bấm Dừng → bỏ bớt im lặng hai đầu → mô hình đổi thành chữ → chèn vào chỗ con trỏ.
 *  Ghi âm (v4.12): MediaRecorder ghi ở luồng riêng của trình duyệt nên máy bận cũng không mất tiếng; tắt các bộ lọc tiếng của
 *  máy (chống vọng, chống ồn, tự chỉnh to nhỏ) vì chúng làm méo tiếng; nút chỉ hiện "Dừng" khi micro đã thật sự mở.
 *  Khi nào dùng (NGHE.shouldUse): đã tải xong thì luôn dùng, cả khi có mạng; trừ khi người dùng chọn "Có mạng thì dùng Google".
 *  Chưa tải xong thì dùng nhận dạng của trình duyệt (giong_noi.js); nhận dạng đó lỗi thì chuyển sang đây (NGHE.canFallback). */
'use strict';

const NGHE_KEY = 'vaeco_nghe_offline';        // { ready: tên kho đã tải đủ, ver: bản app lúc tải, off: người dùng đã xóa khỏi máy, google: có mạng thì dùng Google, thuCu: máy không đọc được file MediaRecorder,
                                              //   giong: máy nghe giọng người dùng này chắc tới đâu, trung bình các lần nói }
const NGHE_CACHE = 'giong-noi-offline-v2';    // trùng KHO trong nghe_worker.js
const NGHE_CU = ['transformers-cache', 'giong-noi-offline-v1', 'giong-noi-offline-khuc']; // mô hình Whisper 260 MB của bản 4.9–4.10
const NGHE_MB = 90;
const NGHE_MAX_MS = 2 * 60 * 1000; // ghi tối đa 2 phút mỗi lần
const NGHE_DUOI_MS = 250;          // bấm Dừng rồi vẫn thu thêm một nhịp: hay bấm khi chưa dứt tiếng cuối
const NGHE_NGHI_MS = 60 * 1000;    // không dùng thì trả lại bộ nhớ
const NGHE_MIC = { channelCount: 1, echoCancellation: false, noiseSuppression: false, autoGainControl: false };
const NGHE_KIEU = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/webm']; // kiểu file ghi âm: Android/Chrome, iPhone, còn lại
/** Mô-đun wasm nhỏ nhất có lệnh SIMD – máy không chạy được thì bộ nghe cũng không chạy được. */
const NGHE_SIMD = new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11]);

const NGHE = {
  w: null, runs: {}, runId: 0,
  dl: null,    // { loaded, total } khi đang tải
  err: '',     // lý do lần tải gần nhất hỏng
  rec: null,   // phiên ghi âm: { ta, wrap, before, after, stream, chunks, timer, dangThu, mr | ctx + proc + sr }
  busy: null,  // ô đang chờ đổi chữ
  idle: 0,     // hẹn giờ trả bộ nhớ

  cfg() { try { return JSON.parse(localStorage.getItem(NGHE_KEY)) || {}; } catch (e) { return {}; } },
  save(c) { localStorage.setItem(NGHE_KEY, JSON.stringify({ ...this.cfg(), ...c })); },
  supported() {
    return !!(window.Worker && window.WebAssembly && WebAssembly.validate(NGHE_SIMD) && window.caches && window.DecompressionStream
      && navigator.mediaDevices && navigator.mediaDevices.getUserMedia
      && (window.AudioContext || window.webkitAudioContext) && window.OfflineAudioContext);
  },
  ready() { return this.cfg().ready === NGHE_CACHE && this.supported(); },
  shouldUse() { return this.ready() && !(this.cfg().google && navigator.onLine && micApi()); },
  canFallback() { return this.ready(); },
  /** Câu nhắc thêm khi nghe bằng Google lúc bộ nghe còn đang tải, để không nhầm hai bên */
  dangTai() { return this.dl && !this.ready() ? `. Bộ nghe trên máy đang tải ${nghePct()}%, lượt này dùng Google.` : ''; },
  active(wrap) { return !!((this.rec && this.rec.wrap === wrap) || (this.busy && this.busy.wrap === wrap)); },
  /** Ô đang ghi âm hoặc đang đổi chữ? Đang ghi thì dừng để lấy chữ. Dùng trước khi lưu, tránh mất câu vừa nói. */
  pending(ta) {
    if (this.rec && this.rec.ta === ta) this.stop();
    return !!(this.busy && this.busy.ta === ta);
  },

  worker() {
    if (this.w) return this.w;
    const w = this.w = new Worker('js/lib/nghe_worker.js', { type: 'module' });
    w.onmessage = ({ data }) => {
      if (data.type === 'progress') { if (this.dl) { this.dl = { loaded: data.loaded, total: data.total }; ngheCardTick(); } return; }
      if (data.type === 'fetched') { this.save({ ready: NGHE_CACHE, ver: APP_VERSION }); this.dlEnd(''); return; }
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
  /** Trả lại bộ nhớ (vài trăm MB) khi không dùng: giữ mãi thì máy yếu dễ đóng app lúc mở camera chụp finding. */
  nghi() { if (!this.dl && !this.rec && !this.busy) this.kill(); },

  /** Gọi khi vào app và khi có mạng lại: chưa có bộ nghe thì tải ngầm; app vừa lên bản mới thì xem có file nào đổi để tải thêm. */
  async auto() {
    if (window.caches) NGHE_CU.forEach((k) => caches.delete(k));
    if (!this.supported() || !navigator.onLine || this.dl) return;
    const c = this.cfg();
    if (c.off || (navigator.connection && navigator.connection.saveData)) return;
    if (c.ready === NGHE_CACHE) {
      if (!(await caches.has(NGHE_CACHE))) this.save({ ready: false }); // trình duyệt đã dọn bộ nhớ đệm
      else if (c.ver === APP_VERSION) return;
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
    this.nghi();
    renderNgheCard($('#ngheCard'));
  },
  /** Xóa mô hình + thư viện khỏi máy, không tự tải lại nữa. */
  async remove() {
    this.cancel(); this.kill();
    this.dl = null; this.err = '';
    this.save({ ready: false, off: true });
    for (const k of [NGHE_CACHE, NGHE_CACHE + '-khuc', ...NGHE_CU]) await caches.delete(k);
  },

  /** Bắt đầu ghi âm cho một ô. before/after = chữ trước/sau con trỏ. */
  async start(ta, wrap, before, after) {
    this.cancel();
    clearTimeout(this.idle);
    const r = this.rec = { ta, wrap, before, after, chunks: [] };
    micUi(wrap, 'cho'); micHint(wrap, 'Đang mở micro, chờ một chút…');
    let stream;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: NGHE_MIC }); }
    catch (e) { this.fail(r, e && e.name === 'NotAllowedError' ? 'App chưa được phép dùng micro (bật trong cài đặt trang web của trình duyệt).' : 'Không mở được micro của máy.'); return; }
    r.stream = stream;
    if (this.rec !== r) { this.close(r); return; } // đã hủy trong lúc chờ quyền
    try { await ngheThu(r); } catch (e) { this.fail(r, 'Máy không mở được bộ ghi âm.'); return; }
    if (this.rec !== r) return;
    r.dangThu = true;
    micUi(wrap, true); micHint(wrap, 'Đang nghe… nói xong bấm Dừng');
    r.timer = setTimeout(() => { if (this.rec === r) this.stop(); }, NGHE_MAX_MS);
    this.worker().postMessage({ type: 'load' }); // nạp mô hình song song khi đang nói
  },
  /** Tắt micro và mọi thứ của phiên ghi âm */
  close(r) {
    r.closed = true;
    clearTimeout(r.timer);
    try { if (r.mr && r.mr.state !== 'inactive') r.mr.stop(); } catch (e) { /* đã dừng */ }
    try { r.proc && r.proc.disconnect(); } catch (e) { /* đã ngắt */ }
    try { r.stream && r.stream.getTracks().forEach((t) => t.stop()); } catch (e) { /* đã dừng */ }
    try { r.ctx && r.ctx.close(); } catch (e) { /* đã đóng */ }
  },
  fail(r, why) {
    if (this.rec !== r) { this.close(r); return; } // đã hủy trong lúc mở micro
    this.rec = null; this.close(r);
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
    if (!r.dangThu) { this.cancel(); return; } // micro chưa mở xong: coi như đổi ý
    this.rec = null;
    const job = this.busy = { ta: r.ta, wrap: r.wrap, cancelled: false };
    micUi(r.wrap, false);
    r.wrap.classList.add('busy');
    micHint(r.wrap, 'Đang đổi thành chữ…');
    await new Promise((ok) => setTimeout(ok, NGHE_DUOI_MS));
    let raw = null;
    try { raw = await ngheThuXong(r); } catch (e) { if (r.mr) this.save({ thuCu: true }); } // không đọc được file vừa ghi → lần sau ghi kiểu cũ
    this.close(r);
    micBuzz();
    if (job.cancelled) return;
    if (!raw) { this.done(job); micHint(r.wrap, 'Máy không đọc được đoạn vừa ghi. Bấm Nói để thử lại.'); return; }
    try {
      const audio = ngheCat(raw);
      if (!audio) { this.done(job); micHint(r.wrap, 'Chưa nghe được. Bấm Nói để thử lại.'); return; }
      const id = ++this.runId;
      const out = await new Promise((ok, no) => {
        this.runs[id] = { ok, no };
        this.worker().postMessage({ type: 'run', id, audio, giong: this.cfg().giong }, [audio.buffer]);
      });
      if (job.cancelled) return;
      this.done(job);
      const text = String(out.text || '').trim();
      if (!text) { micHint(r.wrap, 'Chưa nghe rõ. Bấm Nói để thử lại.'); return; }
      const { giong } = this.cfg();
      this.save({ giong: giong == null ? out.chac : 0.8 * giong + 0.2 * out.chac }); // quen dần giọng người dùng máy này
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
      this.save({ ready: false }); // lần sau dùng nhận dạng của trình duyệt; vào lại app thì kiểm tra và tải bù file thiếu
      micKeyboard(r.ta, r.wrap, navigator.onLine ? 'Bộ nghe trên máy bị lỗi.' : 'Bộ nghe trên máy chưa tải đủ, cần mạng để tải lại.');
    }
  },
  done(job) {
    job.wrap.classList.remove('busy');
    if (this.busy === job) this.busy = null;
    clearTimeout(this.idle);
    this.idle = setTimeout(() => this.nghi(), NGHE_NGHI_MS);
  },
};
document.addEventListener('visibilitychange', () => { if (document.hidden) NGHE.nghi(); });

/** Bắt đầu thu tiếng vào r, xong khi đã thật sự thu. Rung ngay trước khi thu để tiếng rung không lẫn vào lời nói. */
function ngheThu(r) {
  const kieu = window.MediaRecorder && !NGHE.cfg().thuCu && NGHE_KIEU.find((k) => MediaRecorder.isTypeSupported(k));
  if (kieu) {
    return new Promise((ok, no) => {
      const m = r.mr = new MediaRecorder(r.stream, { mimeType: kieu, audioBitsPerSecond: 128000 });
      m.ondataavailable = (e) => { if (e.data && e.data.size) r.chunks.push(e.data); };
      m.onerror = (e) => no(e.error || new Error('MediaRecorder'));
      m.onstart = ok;
      micBuzz();
      m.start();
      setTimeout(ok, 1000); // có máy không báo đã bắt đầu
    });
  }
  // kiểu cũ: tiếng đi qua luồng chính của app, máy bận thì có thể mất từng đoạn ngắn
  r.ctx = new (window.AudioContext || window.webkitAudioContext)();
  r.sr = r.ctx.sampleRate;
  return r.ctx.resume().catch(() => {}).then(() => {
    micBuzz();
    const src = r.ctx.createMediaStreamSource(r.stream);
    r.proc = r.ctx.createScriptProcessor(4096, 1, 1);
    r.proc.onaudioprocess = (e) => { if (!r.closed) r.chunks.push(new Float32Array(e.inputBuffer.getChannelData(0))); };
    src.connect(r.proc); r.proc.connect(r.ctx.destination);
  });
}
/** Dừng thu → các mẫu âm thanh 16 kHz */
async function ngheThuXong(r) {
  if (r.mr) {
    if (r.mr.state !== 'inactive') await new Promise((ok, no) => { r.mr.onstop = ok; r.mr.stop(); setTimeout(() => no(new Error('Không dừng được bộ ghi âm')), 3000); });
    return ngheGiaiMa(new Blob(r.chunks, { type: r.mr.mimeType }));
  }
  let n = 0; r.chunks.forEach((c) => { n += c.length; });
  const all = new Float32Array(n); let o = 0;
  r.chunks.forEach((c) => { all.set(c, o); o += c.length; });
  return ngheTo16k(all, r.sr);
}
/** File ghi âm (webm, mp4) → các mẫu âm thanh 16 kHz */
async function ngheGiaiMa(blob) {
  const buf = await blob.arrayBuffer();
  let b;
  try { b = await new OfflineAudioContext(1, 1, 16000).decodeAudioData(buf.slice(0)); } // trình duyệt tự đổi về 16 kHz
  catch (e) { // máy không nhận 16 kHz → giải mã ở tần số của máy rồi đổi
    const c = new (window.AudioContext || window.webkitAudioContext)();
    try { b = await c.decodeAudioData(buf); } finally { c.close(); }
  }
  return ngheTo16k(b.getChannelData(0), b.sampleRate);
}
/** Đổi tần số lấy mẫu về 16 kHz (mô hình cần 16 kHz). */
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
/** Bỏ bớt im lặng hai đầu cho nhanh (khung 20 ms), chừa nửa giây để không mất âm nhẹ; tiếng thu nhỏ quá thì cho to lên.
 *  Trả null nếu không có tiếng gì. */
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
  if (peak < 0.0005) return null; // micro không ra tiếng; chỉ có tiếng ồn thì nghe_may.js tự loại
  const thr = Math.min(0.01, peak * 0.05); // không vượt 0,01: một tiếng động to không làm mất lời nói nhỏ
  let first = 0, last = n - 1;
  while (first < n && rms[first] < thr) first++;
  while (last > first && rms[last] < thr) last--;
  const pad = 8000, out = a.slice(Math.max(0, first * F - pad), Math.min(a.length, (last + 1) * F + pad));
  const to = Math.min(30, 0.1 / peak);
  if (to > 1) for (let i = 0; i < out.length; i++) out[i] *= to;
  return out;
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

/** Thẻ "Nghe giọng nói trên máy" ở màn Tài khoản: tình trạng tải, xóa khỏi máy */
function renderNgheCard(box) {
  if (!box) return;
  const head = '<h3>Nghe giọng nói trên máy</h3>';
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
      <p class="small muted">Nút Nói dùng được cả khi mất mạng: nói xong bấm Dừng, chữ sẽ hiện ra.</p>
      <label class="ng-opt"><input type="checkbox" id="ngGoogle" ${NGHE.cfg().google ? 'checked' : ''}> <span>Có mạng thì dùng Google (chữ hiện dần khi nói)</span></label>
      <button class="btn danger-outline small" id="ngOff" type="button">Xóa khỏi máy</button>`;
    $('#ngGoogle', box).addEventListener('change', (e) => NGHE.save({ google: e.target.checked }));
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
