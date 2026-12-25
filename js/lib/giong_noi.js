/* lib/giong_noi.js – Nút micro: nói để điền mô tả finding (v4.8).
 *  Bấm 🎤 → Web Speech API (vi-VN) ghi chữ vào ô; bấm lần nữa = dừng. Nói tiếp thì chữ nối vào sau.
 *  KHÔNG chặn theo navigator.onLine: Chrome Android giao việc nhận dạng cho dịch vụ giọng nói của máy
 *  (Speech Services by Google), có thể chạy khi mất mạng nếu máy đã tải gói tiếng Việt.
 *  Chỉ khi nhận dạng báo lỗi / trình duyệt không hỗ trợ → mở ô nhập + bàn phím, nhắc bấm micro trên bàn phím
 *  (trang web không có cách nào bấm hộ micro của Gboard). */
'use strict';

const MIC = { rec: null, ta: null, wrap: null, base: '', got: false, stopping: false, timer: 0 };
const MIC_START_MS = 6000; // đã bắt đầu mà máy không mở được micro
const MIC_STOP_MS = 5000;  // đã bấm dừng mà máy không trả kết quả cuối
const micApi = () => window.SpeechRecognition || window.webkitSpeechRecognition;

/** Bọc một ô <textarea> để có nút micro ở góc dưới */
const micWrap = (textarea) => `<div class="mic-wrap">${textarea}<button class="mic-btn no-print" data-mic type="button" aria-label="Nói để điền mô tả" aria-pressed="false">
  <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3"/></svg><span class="mic-l">Nói</span></button><span class="mic-hint no-print" role="status"></span></div>`;

function micHint(wrap, text) { const h = wrap && wrap.querySelector('.mic-hint'); if (h) h.textContent = text || ''; }
function micUi(wrap, on) {
  if (!wrap) return;
  wrap.classList.toggle('on', on);
  const b = wrap.querySelector('[data-mic]');
  b.setAttribute('aria-pressed', String(on));
  b.setAttribute('aria-label', on ? 'Dừng nói' : 'Nói để điền mô tả');
  b.querySelector('.mic-l').textContent = on ? 'Dừng' : 'Nói';
}

/** Ghép các đoạn nhận dạng. Một số máy Android trả đoạn sau lặp lại cả đoạn trước ("cửa", "cửa hỏng") → lấy đoạn dài hơn. */
function micJoin(results) {
  let s = '';
  for (let i = 0; i < results.length; i++) {
    const t = String((results[i][0] || {}).transcript || '').trim();
    if (!t) continue;
    if (t.toLowerCase().startsWith(s.toLowerCase())) s = t;
    else s += ' ' + t;
  }
  return s;
}
function micText(base, said, max) {
  if (!said) return base;
  const head = base.replace(/[ \t]+$/, '');
  const cap = !head || /[.!?\n]$/.test(head);
  const out = head + (head && !head.endsWith('\n') ? ' ' : '') + (cap ? said.charAt(0).toUpperCase() + said.slice(1) : said);
  return max > 0 ? out.slice(0, max) : out;
}

/** Kết thúc phiên nói. cancel = bỏ luôn, không chờ kết quả cuối (chữ đã hiện vẫn giữ). */
function micEnd(cancel) {
  const { rec, wrap } = MIC;
  if (!rec) return;
  clearTimeout(MIC.timer);
  if (!cancel) {
    MIC.stopping = true;
    micHint(wrap, 'Đang xử lý…');
    MIC.timer = setTimeout(() => micEnd(true), MIC_STOP_MS);
    try { rec.stop(); } catch (e) { micEnd(true); }
    return;
  }
  Object.assign(MIC, { rec: null, ta: null, wrap: null });
  micUi(wrap, false); micHint(wrap, '');
  try { rec.abort(); } catch (e) { /* đã dừng */ }
}

/** Không nhận dạng được trong app → mở bàn phím để dùng micro của bàn phím */
function micKeyboard(ta, wrap, why) {
  if (!ta.isConnected) return;
  ta.focus();
  ta.setSelectionRange(ta.value.length, ta.value.length);
  micHint(wrap, `${why} Bấm micro trên bàn phím (Gboard) để nói.`);
  wrap.querySelector('.mic-hint').scrollIntoView({ block: 'nearest' });
}
function micWhy(err) {
  if (err === 'not-allowed') return 'App chưa được phép dùng micro (bật trong cài đặt trang web của Chrome).';
  if (!navigator.onLine) return 'Đang mất mạng, máy chưa có gói giọng nói tiếng Việt ngoại tuyến.';
  return 'Chưa dùng được nhận dạng giọng nói trong app.';
}

function micStart(ta, wrap) {
  micEnd(true);
  $$('.mic-hint').forEach((h) => { h.textContent = ''; });
  const Api = micApi();
  if (!Api) { micKeyboard(ta, wrap, 'Trình duyệt này không có nhận dạng giọng nói.'); return; }
  const rec = new Api();
  rec.lang = 'vi-VN'; rec.interimResults = true; rec.continuous = false; rec.maxAlternatives = 1;
  const live = () => MIC.rec === rec;
  const fail = (err) => { micEnd(true); micKeyboard(ta, wrap, micWhy(err)); };
  rec.onstart = () => { if (live()) MIC.timer = setTimeout(() => { if (live()) fail('timeout'); }, MIC_START_MS); };
  rec.onaudiostart = () => { if (live() && !MIC.stopping) { clearTimeout(MIC.timer); micHint(wrap, 'Đang nghe… nói mô tả finding'); } };
  rec.onresult = (e) => {
    if (!live()) return;
    if (!ta.isConnected) { micEnd(true); return; }
    const said = micJoin(e.results);
    if (!said) return;
    MIC.got = true;
    if (!MIC.stopping) clearTimeout(MIC.timer);
    ta.value = micText(MIC.base, said, ta.maxLength);
    ta.scrollTop = ta.scrollHeight;
    ta.dispatchEvent(new Event('input', { bubbles: true })); // để checklist tự lưu như khi gõ
  };
  rec.onerror = (e) => {
    if (!live()) return;
    if (e.error === 'no-speech' || (MIC.got && e.error !== 'not-allowed')) return; // onend lo phần còn lại, giữ chữ đã có
    fail(e.error);
  };
  rec.onend = () => {
    if (!live()) return;
    const got = MIC.got;
    micEnd(true);
    if (!got) micHint(wrap, 'Chưa nghe được. Bấm Nói để thử lại.');
  };
  Object.assign(MIC, { rec, ta, wrap, base: ta.value, got: false, stopping: false });
  ta.blur(); // hạ bàn phím, tránh tranh micro
  micUi(wrap, true); micHint(wrap, 'Đang mở micro…');
  try { rec.start(); } catch (e) { fail('start'); }
}

document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-mic]');
  if (!b) return;
  e.preventDefault(); // nút nằm trong <label>
  const wrap = b.closest('.mic-wrap');
  if (MIC.rec && MIC.wrap === wrap) { micEnd(false); return; }
  micStart(wrap.querySelector('textarea'), wrap);
});
// tự gõ khi đang nói → dừng nghe, giữ nguyên chữ vừa gõ
document.addEventListener('input', (e) => {
  if (!e.isTrusted || !e.target.closest('.mic-wrap')) return;
  if (MIC.ta === e.target) micEnd(true);
  micHint(e.target.closest('.mic-wrap'), '');
});
document.addEventListener('visibilitychange', () => { if (document.hidden) micEnd(true); });
