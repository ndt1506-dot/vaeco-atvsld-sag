/* lib/giong_noi.js – Nút micro: nói thay gõ ở các ô ghi chú (v4.8; mở rộng v4.8.1).
 *  Bấm 🎤 → Web Speech API (vi-VN) ghi chữ vào ô; bấm lần nữa = dừng.
 *  v4.8.1 – ý tưởng lấy từ app Handy (github.com/cjpais/handy, giấy phép MIT; chỉ lấy ý, không chép mã):
 *   - Nghe liên tục tới khi bấm Dừng (như chế độ bật/tắt của Handy): ngắt câu thì tự nghe tiếp; chỉ tự dừng khi
 *     một lượt không nghe được gì, có lỗi, hoặc đã nghe đủ MIC_MAX_MS.
 *   - Chèn chữ đúng chỗ con trỏ đang đứng (không chỉ nối vào cuối).
 *   - Lệnh đọc dấu: "dấu chấm", "dấu phẩy", "dấu hỏi", "xuống dòng" (MIC_DAU).
 *   - Sửa từ chuyên môn bị nhận thành chữ thường (sag → SAG…), giống "từ riêng" của Handy (MIC_TU).
 *   - Rung nhẹ khi bắt đầu/dừng (máy có hỗ trợ).
 *  KHÔNG chặn theo navigator.onLine: Chrome Android giao việc nhận dạng cho dịch vụ giọng nói của máy
 *  (Speech Services by Google), có thể chạy khi mất mạng nếu máy đã tải gói tiếng Việt.
 *  Chỉ khi nhận dạng báo lỗi / trình duyệt không hỗ trợ → mở ô nhập + bàn phím, nhắc bấm micro trên bàn phím
 *  (trang web không có cách nào bấm hộ micro của Gboard). */
'use strict';

const MIC = { rec: null, ta: null, wrap: null, before: '', after: '', cur: 0, got: false, stopping: false, timer: 0, t0: 0 };
const MIC_START_MS = 6000;        // đã bắt đầu mà máy không mở được micro
const MIC_STOP_MS = 5000;         // đã bấm dừng mà máy không trả kết quả cuối
const MIC_MAX_MS = 3 * 60 * 1000; // nghe liên tục tối đa 3 phút rồi tự dừng
const MIC_SEL = new WeakMap();    // ô → [đầu, cuối] vùng chọn lần cuối người dùng đặt con trỏ
const micApi = () => window.SpeechRecognition || window.webkitSpeechRecognition;

/** Từ chuyên môn: máy nhận dạng hay trả chữ thường → viết lại cho đúng. Thêm từ: thêm một dòng [mẫu, chữ đúng]. */
const micW = (w) => new RegExp(`(^|[^\\p{L}\\p{N}])(?:${w})(?=$|[^\\p{L}\\p{N}])`, 'giu');
const MIC_TU = [
  [micW('sag'), 'SAG'], [micW('atvsl[dđ]'), 'ATVSLĐ'], [micW('fod'), 'FOD'], [micW('gse'), 'GSE'],
  [micW('apu'), 'APU'], [micW('ppe'), 'PPE'], [micW('vaeco'), 'VAECO'], [micW('gpu'), 'GPU'], [micW('aog'), 'AOG'],
  [micW('msds'), 'MSDS'], [micW('mek'), 'MEK'],
];
/** Lệnh đọc dấu. Chỉ nhận cụm có chữ "dấu" (để "chấm công", "phẩy" trong số đo không bị đổi). */
const MIC_DAU = [
  [micW('dấu chấm hỏi|dấu hỏi'), '?'], [micW('dấu chấm'), '.'], [micW('dấu phẩy'), ','], [micW('xuống dòng'), '\n'],
];

/** Bọc một ô <textarea> để có nút micro ở góc dưới */
const micWrap = (textarea) => `<div class="mic-wrap">${textarea}<button class="mic-btn no-print" data-mic type="button" aria-label="Nói để nhập chữ" aria-pressed="false">
  <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3"/></svg><span class="mic-l">Nói</span></button><span class="mic-hint no-print" role="status"></span></div>`;

function micHint(wrap, text) { const h = wrap && wrap.querySelector('.mic-hint'); if (h) h.textContent = text || ''; }
/** on: false = tắt; 'cho' = micro đang mở, nói lúc này là mất chữ đầu câu; true = đang nghe */
function micUi(wrap, on) {
  if (!wrap) return;
  wrap.classList.toggle('on', on === true);
  wrap.classList.toggle('wait', on === 'cho');
  const b = wrap.querySelector('[data-mic]');
  b.setAttribute('aria-pressed', String(!!on));
  b.setAttribute('aria-label', on ? 'Dừng nói' : 'Nói để nhập chữ');
  b.querySelector('.mic-l').textContent = on === 'cho' ? 'Chờ' : on ? 'Dừng' : 'Nói';
}
const micBuzz = () => { try { if (navigator.vibrate) navigator.vibrate(25); } catch (e) { /* máy không rung được */ } };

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
/** Lời nói → chữ: đổi lệnh dấu, sửa từ chuyên môn, viết hoa sau dấu câu. */
function micClean(said) {
  let s = ` ${said} `;
  MIC_DAU.forEach(([re, to]) => { s = s.replace(re, (m, pre) => pre + to); });
  MIC_TU.forEach(([re, to]) => { s = s.replace(re, (m, pre) => pre + to); });
  s = s.replace(/ +([.,?])/g, '$1')            // bỏ cách trước dấu
    .replace(/([.,?])(?=\p{L})/gu, '$1 ')      // một cách sau dấu (không tách số như 1.000)
    .replace(/[ \t]*\n[ \t]*/g, '\n')
    .replace(/^ +| +$/g, '');
  return s.replace(/([.?!\n] *)(\p{Ll})/gu, (m, p, c) => p + c.toUpperCase());
}
/** Chèn lời nói vào giữa before và after (chỗ con trỏ). Trả { text, pos } – pos = con trỏ sau chữ vừa nói. */
function micText(before, said, after, max) {
  const head = before.replace(/[ \t]+$/, '');
  let mid = said ? micClean(said) : '';
  if (!mid) return { text: before + after, pos: before.length };
  if (!head || /[.!?\n]$/.test(head)) mid = mid.charAt(0).toUpperCase() + mid.slice(1);
  if (head && !head.endsWith('\n') && !/^[.,?\n]/.test(mid)) mid = ' ' + mid;
  if (after && !/^[\s.,?!]/.test(after) && !/\s$/.test(mid)) mid += ' ';
  if (max > 0 && head.length + mid.length + after.length > max) { // quá giới hạn ký tự của ô: cắt phần lời nói, giữ chữ cũ
    mid = mid.slice(0, Math.max(0, max - head.length - after.length));
  }
  return { text: head + mid + after, pos: head.length + mid.length };
}

/** Kết thúc phiên nói. cancel = bỏ luôn, không chờ kết quả cuối (chữ đã hiện vẫn giữ). */
function micEnd(cancel) {
  if (cancel && typeof NGHE !== 'undefined') NGHE.cancel(); // đang ghi âm cho bộ nghe trên máy (nghe_offline.js) → hủy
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
  micBuzz();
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
  if (err === 'not-allowed' || err === 'service-not-allowed') return 'App chưa được phép dùng micro (bật trong cài đặt trang web của trình duyệt).';
  if (err === 'audio-capture') return 'Không mở được micro của máy (có thể app khác đang dùng).';
  if (!navigator.onLine) return 'Đang mất mạng, máy chưa có gói giọng nói tiếng Việt ngoại tuyến.';
  return 'Chưa dùng được nhận dạng giọng nói trong app.';
}

/** Mở một lượt nghe. Lượt đầu do người bấm; các lượt sau tự mở khi người nói ngắt câu (nghe liên tục). */
function micListen(ta, wrap, first) {
  const rec = new (micApi())();
  rec.lang = 'vi-VN'; rec.interimResults = true; rec.continuous = false; rec.maxAlternatives = 1;
  const live = () => MIC.rec === rec;
  const fail = (err) => {
    const { before, after } = MIC;
    micEnd(true);
    // nhận dạng của trình duyệt không chạy (mất mạng, bị chặn ở app iPhone…) mà đã tải bộ nghe → nghe trên máy
    if (/^(network|service-not-allowed|language-not-supported|timeout|start)$/.test(err) && typeof NGHE !== 'undefined' && NGHE.canFallback()) { NGHE.start(ta, wrap, before, after); return; }
    micKeyboard(ta, wrap, micWhy(err));
  };
  let heard = false, bad = false;
  rec.onstart = () => { if (live() && first) MIC.timer = setTimeout(() => { if (live()) fail('timeout'); }, MIC_START_MS); };
  rec.onaudiostart = () => { if (live() && !MIC.stopping) { clearTimeout(MIC.timer); micUi(wrap, true); micHint(wrap, 'Đang nghe… nói xong bấm Dừng' + (typeof NGHE !== 'undefined' ? NGHE.dangTai() : '')); } };
  rec.onresult = (e) => {
    if (!live()) return;
    if (!ta.isConnected) { micEnd(true); return; }
    const said = micJoin(e.results);
    if (!said) return;
    heard = true; MIC.got = true;
    if (!MIC.stopping) { clearTimeout(MIC.timer); micUi(wrap, true); } // có máy không báo onaudiostart
    const r = micText(MIC.before, said, MIC.after, ta.maxLength);
    ta.value = r.text;
    MIC.cur = r.pos;
    MIC_SEL.set(ta, [r.pos, r.pos]);
    try { ta.setSelectionRange(r.pos, r.pos); } catch (x) { /* ô không đặt được con trỏ */ }
    if (!MIC.after) ta.scrollTop = ta.scrollHeight;
    ta.dispatchEvent(new Event('input', { bubbles: true })); // để checklist tự lưu như khi gõ
  };
  rec.onerror = (e) => {
    if (!live()) return;
    if (e.error !== 'no-speech') bad = true;
    if (e.error === 'no-speech' || (MIC.got && e.error !== 'not-allowed')) return; // onend lo phần còn lại, giữ chữ đã có
    fail(e.error);
  };
  rec.onend = () => {
    if (!live()) return;
    if (heard && !bad && !MIC.stopping && ta.isConnected && Date.now() - MIC.t0 < MIC_MAX_MS) {
      // ngắt câu → nghe tiếp; chữ mới chèn sau chữ vừa nói
      MIC.before = ta.value.slice(0, MIC.cur); MIC.after = ta.value.slice(MIC.cur);
      try { micListen(ta, wrap, false); return; } catch (x) { /* không mở lại được → dừng, giữ chữ */ }
    }
    const got = MIC.got;
    micEnd(true);
    if (!got) micHint(wrap, 'Chưa nghe được. Bấm Nói để thử lại.');
  };
  MIC.rec = rec;
  rec.start();
}

function micStart(ta, wrap) {
  micEnd(true);
  $$('.mic-hint').forEach((h) => { h.textContent = ''; });
  const v = ta.value;
  const sel = MIC_SEL.get(ta) || [v.length, v.length];
  const a = Math.min(sel[0], v.length), b = Math.min(Math.max(sel[1], sel[0]), v.length);
  if (typeof NGHE !== 'undefined' && NGHE.shouldUse()) { ta.blur(); NGHE.start(ta, wrap, v.slice(0, a), v.slice(b)); return; } // bộ nghe trên máy
  if (!micApi()) { micKeyboard(ta, wrap, 'Trình duyệt này không có nhận dạng giọng nói.'); return; }
  Object.assign(MIC, { ta, wrap, before: v.slice(0, a), after: v.slice(b), cur: a, got: false, stopping: false, t0: Date.now() });
  ta.blur(); // hạ bàn phím, tránh tranh micro
  micUi(wrap, 'cho'); micHint(wrap, 'Đang mở micro, chờ một chút…');
  micBuzz();
  try { micListen(ta, wrap, true); } catch (e) { micEnd(true); micKeyboard(ta, wrap, micWhy('start')); }
}

document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-mic]');
  if (!b) return;
  e.preventDefault(); // nút nằm trong <label>
  const wrap = b.closest('.mic-wrap');
  if (typeof NGHE !== 'undefined' && NGHE.active(wrap)) { if (NGHE.rec && NGHE.rec.wrap === wrap) NGHE.stop(); return; } // đang đổi chữ thì bỏ qua
  if (MIC.rec && MIC.wrap === wrap) { micEnd(false); return; }
  micStart(wrap.querySelector('textarea'), wrap);
});
// nhớ chỗ con trỏ khi rời ô (bấm nút micro làm ô mất focus)
document.addEventListener('focusout', (e) => {
  const t = e.target;
  if (t && t.tagName === 'TEXTAREA' && MIC.ta !== t && t.closest('.mic-wrap')) MIC_SEL.set(t, [t.selectionStart, t.selectionEnd]);
});
// tự gõ khi đang nói → dừng nghe, giữ nguyên chữ vừa gõ
document.addEventListener('input', (e) => {
  if (!e.isTrusted || !e.target.closest('.mic-wrap')) return;
  if (MIC.ta === e.target) micEnd(true);
  if (typeof NGHE !== 'undefined') NGHE.typed(e.target);
  micHint(e.target.closest('.mic-wrap'), '');
});
document.addEventListener('visibilitychange', () => { if (document.hidden) micEnd(true); });
