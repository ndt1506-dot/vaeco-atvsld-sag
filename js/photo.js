/* Ảnh: nén về 30–60 KB tại máy, xem toàn màn hình (chụm 2 ngón để phóng to, xem kích thước gốc) */
'use strict';

const photoMaxKB = () => Number(setting('photo_max_kb', 60)) || 60;
const photoMaxEdge = () => Number(setting('photo_max_edge', 1024)) || 1024;
let webpOK = null;

function canvasToBlob(c, mime, q) { return new Promise((res) => c.toBlob(res, mime, q)); }
function blobToDataUrl(b) { return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(b); }); }

async function decodeImage(file) {
  if (window.createImageBitmap) {
    try { return await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch (e) { /* dùng <img> */ }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('Không đọc được ảnh')); i.src = url; });
    return img;
  } finally { setTimeout(() => URL.revokeObjectURL(url), 1000); }
}

/** Nén ảnh: cạnh dài ≤ 1024 px, giảm chất lượng/kích thước dần đến khi ≤ 60 KB. WebP nếu trình duyệt hỗ trợ, không thì JPEG. */
async function compressPhoto(file) {
  const img = await decodeImage(file);
  const ow = img.width || img.naturalWidth, oh = img.height || img.naturalHeight;
  const limit = photoMaxKB() * 1024;
  if (webpOK === null) {
    const t = document.createElement('canvas'); t.width = t.height = 2;
    const b = await canvasToBlob(t, 'image/webp', 0.5);
    webpOK = !!b && b.type === 'image/webp';
  }
  const mime = webpOK ? 'image/webp' : 'image/jpeg';
  let edge = photoMaxEdge();
  let best = null;
  for (let round = 0; round < 6; round++) {
    const sc = Math.min(1, edge / Math.max(ow, oh));
    const w = Math.max(1, Math.round(ow * sc)), h = Math.max(1, Math.round(oh * sc));
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, w, h);
    for (const q of [0.62, 0.52, 0.44, 0.37, 0.3]) {
      const blob = await canvasToBlob(c, mime, q);
      if (!blob) continue;
      best = { blob, w, h, q };
      if (blob.size <= limit) break;
    }
    if (best && best.blob.size <= limit) break;
    edge = Math.round(edge * 0.82);
    if (edge < 480) break;
  }
  if (img.close) img.close();
  const data = await blobToDataUrl(best.blob);
  return {
    data, mime: best.blob.type || mime,
    info: { orig_w: ow, orig_h: oh, orig_kb: Math.round(file.size / 1024), w: best.w, h: best.h, kb: Math.round(best.blob.size / 1024), q: best.q, name: (file.name || '').slice(0, 60) },
  };
}

/** Lấy ảnh để xem: ảnh trên máy → bộ nhớ đệm → tải từ máy chủ (Drive). */
async function photoData(p) {
  if (p.data) return { data: p.data, info: p.info || {} };
  if (!p.file_id) return null;
  const c = await DB.get('cache', p.file_id);
  if (c) return { data: c.data, info: c.info || p.info || {} };
  const j = await api('getPhoto', { file_id: p.file_id });
  const data = `data:${j.mime};base64,${j.data}`;
  const info = Object.assign({}, j.info || {}, p.info || {});
  await DB.put('cache', { key: p.file_id, data, info, t: Date.now() });
  return { data, info };
}
/** Số ảnh tối đa cho 1 finding (mỗi lần bấm "+ Ảnh" thêm 1 ảnh) */
const maxFindingPhotos = () => Number(setting('photos_per_finding', 10)) || 10;
/** Slot cho ảnh mới: luôn lớn hơn slot đang có (giữ thứ tự chụp) */
const nextPhotoSlot = (photos) => (photos || []).reduce((m, p) => Math.max(m, Number(p.slot) || 0), 0) + 1;
/** Danh sách ảnh của 1 dòng PHAT_HIEN từ máy chủ: photos_json (mới, nhiều ảnh) hoặc photo1_/photo2_ (cũ) */
function finPhotos(f) {
  if (!f) return [];
  if (f.photos_json) {
    try {
      const a = JSON.parse(f.photos_json);
      if (Array.isArray(a) && a.length) return a.filter((p) => p && p.file_id).map((p, i) => ({ slot: Number(p.slot) || i + 1, file_id: p.file_id, info: parseInfo(p.info) }));
    } catch (e) { /* dùng cột cũ */ }
  }
  return [1, 2].filter((n) => f['photo' + n + '_id']).map((n) => ({ slot: n, file_id: f['photo' + n + '_id'], info: parseInfo(f['photo' + n + '_info']) }));
}
const driveLink = (id) => 'https://drive.google.com/file/d/' + id + '/view';
function parseInfo(v) { if (!v) return {}; if (typeof v === 'object') return v; try { return JSON.parse(v); } catch (e) { return {}; } }

/** Gắn ảnh vào các <img data-fid> (tải dần) */
async function hydrateThumbs(root) {
  for (const img of $$('img[data-fid]', root)) {
    if (img.dataset.done) continue;
    img.dataset.done = '1';
    try {
      const r = await photoData({ file_id: img.dataset.fid });
      if (r) img.src = r.data;
    } catch (e) { img.alt = 'Không tải được ảnh'; img.classList.add('broken'); }
  }
}

/* ================= TRÌNH XEM ẢNH ================= */
const V = { scale: 1, x: 0, y: 0, fit: 1, orig: 1, w: 0, h: 0, ptrs: new Map(), pinch: null, lastTap: 0, info: {} };

async function openViewer(p) {
  const vw = $('#viewer');
  vw.classList.remove('hidden');
  document.body.classList.add('locked');
  $('#vwInfo').textContent = 'Đang tải ảnh…';
  $('#vwNote').textContent = '';
  const img = $('#vwImg');
  img.removeAttribute('src');
  try {
    const r = await photoData(p);
    if (!r) throw new Error('Không có ảnh');
    V.info = parseInfo(r.info);
    await new Promise((res, rej) => { img.onload = res; img.onerror = () => rej(new Error('Ảnh hỏng')); img.src = r.data; });
    V.w = img.naturalWidth; V.h = img.naturalHeight;
    const i = V.info;
    const ow = Number(i.orig_w) || V.w, oh = Number(i.orig_h) || V.h;
    V.orig = ow / V.w;
    $('#vwInfo').innerHTML = `Ảnh gốc <b>${ow}×${oh}</b>${i.orig_kb ? ` · ${i.orig_kb >= 1024 ? (i.orig_kb / 1024).toFixed(1) + ' MB' : i.orig_kb + ' KB'}` : ''} &nbsp;→&nbsp; lưu ${V.w}×${V.h}${i.kb ? ` · ${i.kb} KB` : ''}`;
    fitView();
  } catch (e) {
    $('#vwInfo').textContent = 'Không tải được ảnh: ' + e.message;
  }
}
function closeViewer() { $('#viewer').classList.add('hidden'); document.body.classList.remove('locked'); }

function stageSize() { const s = $('#vwStage'); return { W: s.clientWidth, H: s.clientHeight }; }
function applyView() {
  $('#vwImg').style.transform = `translate(${V.x}px, ${V.y}px) scale(${V.scale})`;
  const z = V.scale / V.orig;
  $('#vwZoom').textContent = `${Math.round(z * 100)}% kích thước gốc`;
  $('#vwNote').textContent = V.scale > V.fit * 1.05 && V.orig > 1 ? 'Ảnh được phóng về kích thước gốc; độ nét giới hạn theo bản đã nén.' : '';
}
function clampPan() {
  const { W, H } = stageSize();
  const iw = V.w * V.scale, ih = V.h * V.scale;
  V.x = iw <= W ? (W - iw) / 2 : Math.min(0, Math.max(W - iw, V.x));
  V.y = ih <= H ? (H - ih) / 2 : Math.min(0, Math.max(H - ih, V.y));
}
function fitView() {
  const { W, H } = stageSize();
  V.fit = Math.min(W / V.w, H / V.h);
  V.scale = V.fit;
  clampPan(); applyView();
}
function zoomAt(newScale, cx, cy) {
  const max = Math.max(V.orig * 2, V.fit * 8);
  newScale = Math.min(max, Math.max(V.fit * 0.8, newScale));
  V.x = cx - (cx - V.x) * (newScale / V.scale);
  V.y = cy - (cy - V.y) * (newScale / V.scale);
  V.scale = newScale;
  clampPan(); applyView();
}
function origView(cx, cy) {
  const { W, H } = stageSize();
  zoomAt(V.orig, cx ?? W / 2, cy ?? H / 2);
}

function bindViewer() {
  const st = $('#vwStage');
  const pt = (e) => { const r = st.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  st.addEventListener('pointerdown', (e) => {
    st.setPointerCapture(e.pointerId);
    V.ptrs.set(e.pointerId, pt(e));
    if (V.ptrs.size === 2) {
      const [a, b] = [...V.ptrs.values()];
      V.pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), s: V.scale };
    }
  });
  st.addEventListener('pointermove', (e) => {
    if (!V.ptrs.has(e.pointerId)) return;
    const prev = V.ptrs.get(e.pointerId), cur = pt(e);
    V.ptrs.set(e.pointerId, cur);
    if (V.ptrs.size === 2 && V.pinch) {
      const [a, b] = [...V.ptrs.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      zoomAt(V.pinch.s * d / V.pinch.d, (a.x + b.x) / 2, (a.y + b.y) / 2);
    } else if (V.ptrs.size === 1) {
      V.x += cur.x - prev.x; V.y += cur.y - prev.y;
      clampPan(); applyView();
    }
  });
  const end = (e) => {
    const p = V.ptrs.get(e.pointerId);
    V.ptrs.delete(e.pointerId);
    if (V.ptrs.size < 2) V.pinch = null;
    if (e.type === 'pointerup' && p && V.ptrs.size === 0) {
      const now = Date.now();
      if (now - V.lastTap < 300) {
        if (V.scale > V.fit * 1.1) fitView(); else origView(p.x, p.y);
        V.lastTap = 0;
      } else V.lastTap = now;
    }
  };
  st.addEventListener('pointerup', end);
  st.addEventListener('pointercancel', end);
  st.addEventListener('wheel', (e) => { e.preventDefault(); const p = pt(e); zoomAt(V.scale * (e.deltaY < 0 ? 1.15 : 1 / 1.15), p.x, p.y); }, { passive: false });
  $('#vwClose').addEventListener('click', closeViewer);
  $('#vwFit').addEventListener('click', fitView);
  $('#vwOrig').addEventListener('click', () => origView());
  window.addEventListener('resize', () => { if (!$('#viewer').classList.contains('hidden') && V.w) fitView(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('#viewer').classList.contains('hidden')) closeViewer(); });
}
