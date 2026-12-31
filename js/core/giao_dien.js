/* core/giao_dien.js – Toast, bảng trượt (sheet), hộp xác nhận, nút Quay lại. (tách từ core.js, v4.2) */
'use strict';

/* ---------- toast / sheet ---------- */
let toastT;
function toast(msg, kind = '') {
  const t = $('#toast');
  t.textContent = msg;
  t.className = 'toast show ' + kind;
  clearTimeout(toastT);
  toastT = setTimeout(() => t.classList.remove('show'), kind === 'err' ? 5000 : 2800);
}

let sheetOnClose = null;
let sheetN = 0; // tăng mỗi lần mở bảng – dữ liệu về muộn chỉ vẽ vào đúng bảng đã yêu cầu
/* ---------- nút Quay lại (Android / trình duyệt) ----------
 * Mỗi trang và mỗi bảng trượt là 1 bước trong lịch sử: Quay lại đóng bảng đang mở, rồi về trang trước.
 * Ở trang đầu tiên: bấm Quay lại 1 lần hiện nhắc, bấm thêm lần nữa trong 2 giây mới thoát app. */
const HNAV = { skip: 0, queued: null, exitAt: 0 };
const appOpen = () => !!S.user && !!S.token && !$('#app').classList.contains('hidden');
function navInit() {
  history.replaceState({ guard: 1 }, '', location.pathname + location.search);
  HNAV.skip = 0; HNAV.queued = null;
}
window.addEventListener('popstate', (e) => {
  if (HNAV.skip) {
    HNAV.skip--;
    if (!HNAV.skip && HNAV.queued) { const v = HNAV.queued; HNAV.queued = null; go(v); }
    return;
  }
  if (!appOpen()) return;
  if ($('#sheet').classList.contains('open')) { sheetClose(true); return; }
  const st = e.state || {};
  if (st.v) { if (st.v !== S.view || !!st.mau !== TPL.on) go(st.v, { hist: false, mau: !!st.mau }); return; }
  // đã lùi quá trang đầu tiên
  if (Date.now() - HNAV.exitAt < 2000) { history.back(); return; }
  HNAV.exitAt = Date.now();
  toast('Bấm Quay lại lần nữa để thoát app');
  history.pushState({ v: S.view }, '', '#' + S.view);
});

function openSheet({ title, meta = '', body = '', foot = '', wide = false, onClose = null }) {
  sheetN++;
  if (!$('#sheet').classList.contains('open') && appOpen()) history.pushState({ v: S.view, sheet: 1 }, '', location.hash || '#' + S.view);
  $('#sheetTitle').textContent = title;
  $('#sheetMeta').textContent = meta;
  $('#sheetBody').innerHTML = body;
  $('#sheetFoot').innerHTML = foot;
  $('#sheetFoot').classList.toggle('hidden', !foot);
  $('#sheet').classList.toggle('wide', wide);
  $('#sheet').classList.remove('sd-rong'); // chỉ sơ đồ sân đỗ dùng khổ rộng này
  $('#sheet').classList.add('open');
  $('#backdrop').classList.add('open');
  document.body.classList.add('locked');
  $('#sheetBody').scrollTop = 0;
  $('#sheetBody').classList.remove('is-stale');
  sheetOnClose = onClose;
}
function closeSheet() { sheetClose(false); }
function sheetClose(fromHistory) {
  const wasOpen = $('#sheet').classList.contains('open');
  micEnd(true); // đóng bảng → tắt micro
  if (wasOpen && !fromHistory && history.state && history.state.sheet) { HNAV.skip++; history.back(); }
  $('#sheet').classList.remove('open');
  $('#backdrop').classList.remove('open');
  document.body.classList.remove('locked');
  const f = sheetOnClose; sheetOnClose = null;
  if (f) f();
}
async function confirmBox(msg, okLabel = 'Đồng ý', danger = false) {
  return new Promise((res) => {
    openSheet({
      title: 'Xác nhận', body: `<p class="confirm-text">${esc(msg)}</p>`,
      foot: `<button class="btn ghost" data-c="0" type="button">Hủy</button><button class="btn ${danger ? 'danger-solid' : 'primary'}" data-c="1" type="button">${esc(okLabel)}</button>`,
      onClose: () => res(false),
    });
    $$('#sheetFoot [data-c]').forEach((b) => b.addEventListener('click', () => {
      sheetOnClose = null; closeSheet(); res(b.dataset.c === '1');
    }, { once: true }));
  });
}

/* ---------- ô ngày dd/mm/yy (dtIn trong tien_ich.js) ---------- */
const dtOf = (e) => (e.target.closest && e.target.closest('.dt') && e.target.matches('input') ? e.target : null);
const dtOpen = (el) => { try { el.showPicker(); } catch (x) { /* trình duyệt cũ: bấm biểu tượng lịch */ } };
['input', 'change'].forEach((n) => document.addEventListener(n, (e) => { const el = dtOf(e); if (el) setDt(el, el.value); }, true));
document.addEventListener('click', (e) => { const el = dtOf(e); if (el && matchMedia('(hover: hover)').matches) dtOpen(el); }); // điện thoại tự mở bảng chọn
document.addEventListener('keydown', (e) => { // chữ gốc của ô đang bị che nên không cho gõ từng phần; phím nào cũng mở bảng chọn
  const el = dtOf(e);
  if (!el || e.key === 'Tab' || e.key === 'Escape' || e.ctrlKey || e.metaKey || e.altKey) return;
  e.preventDefault(); dtOpen(el);
});
