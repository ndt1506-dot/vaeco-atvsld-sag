/* SƠ ĐỒ SÂN ĐỖ (4.18.3): bảng mở từ Thông tin chung, vẽ theo cách bố trí ở tab "PSM - Drawing" của bảng SÂN ĐỖ (không đúng tỷ lệ thật).
 * Dữ liệu: board.tau.do = {at, cho: [[vị trí, số tàu, đơn vị quản lý, giờ đến, ghi chú]…], lich: [[số tàu, đội, bắt đầu, kết thúc, loại check, giờ bắt đầu, giờ kết thúc]…],
 * doc: {trai, phai, duoi: [đội…]}}, máy chủ đọc mỗi giờ (36_phan_lich.gs). */
'use strict';

/** Chỗ đỗ: [tên trong bảng (bỏ dấu, bỏ ký tự lạ), chữ trên sơ đồ, x, y, rộng, cao]. Thêm chỗ mới thì thêm dòng; chỗ không có ở đây vẫn hiện trong danh sách bên dưới. */
const SD_CHO = [
  ['1b', '1B', 35, 22], ['13v', '13V', 205, 22], ['14v', '14V', 375, 22], ['15v', '15V', 545, 22], ['16v', '16V · Bãi nổ máy', 715, 22, 158], ['10t', '10T', 922, 22],
  ['1h', '1H', 120, 96], ['12t', '12T/14T', 205, 96], ['2h', '2H', 290, 96], ['13t', '13T/15T', 375, 96], ['3h23v', '3H/23V', 460, 96],
  ['12v', '12V', 35, 170], ['6t', '6T', 205, 170], ['7t', '7T', 375, 170],
  ['20v', '20V', 590, 236], ['8t', '8T', 675, 170], ['5v', '5V', 760, 96], ['4v', '4V', 760, 170], ['9t', '9T', 838, 133],
  ['17s', '17S', 922, 96], ['9h', '9H', 922, 170], ['18s19s20s21s', '18-21S', 922, 244], ['7v', '7V', 922, 318], ['22s', '22S', 922, 392], ['4t', '4T', 922, 466],
  ['1t', '1T', 270, 318], ['2t', '2T', 420, 292], ['5t', '5T', 675, 310], ['3t', '3T', 760, 310], ['11t', '11T', 838, 310],
  ['1d', '1D', 306, 398], ['2d', '2D', 386, 398], ['3d', '3D', 466, 398], ['4d', '4D', 546, 398], ['5d', '5D', 626, 398], ['6d', '6D', 706, 398],
  ['hangar1', 'Hangar 1', 47, 356, 110, 78],
  ['1l12l1', '1L1/2L1', 280, 512], ['1l22l2', '1L2/2L2', 362, 512], ['3l14l1', '3L1/4L1', 280, 584], ['3l24l2', '3L2/4L2', 362, 584],
  ['l3', 'L3', 466, 512, 76, 134], ['l4', 'L4', 546, 512, 76, 134], ['l5', 'L5', 626, 512, 76, 134], ['l6', 'L6', 706, 512, 76, 134], // dài suốt hangar (chủ app)
  ['bairua', 'Bãi rửa', 922, 560],
];
/** Tên trong bảng → mã chỗ đỗ. "Cắm đầu L3" là tàu nằm ở L3; "16V Bãi Nổ Máy" → 16v */
const sdKey = (v) => fold(v).replace(/[^a-z0-9]/g, '').replace(/^camda?u(?=l\d)/, '').replace(/^16v.*/, '16v');
const SD_BAY = 'M21 16v-2l-8-5V3.5C13 2.7 12.3 2 11.5 2S10 2.7 10 3.5V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5z';
const sdLoai = (o) => (/^inop$/i.test(o.reg) ? 'inop' : /line/i.test(o.dv) ? 'line' : /base/i.test(o.dv) ? 'base' : 'khac');
const SD_TEN = { base: 'Base', line: 'Line', khac: 'Khác', inop: 'Đang khóa (INOP)' };

function sdDoc(d) {
  return d.cho.map((c, i) => {
    const o = { i, vt: c[0], reg: c[1], dv: c[2] || '', den: c[3] || '', note: c[4] || '', key: sdKey(c[0]) };
    o.loai = sdLoai(o);
    const ks = o.reg.split(/[\s,;/]+/).map(tauKey);
    o.lich = o.loai === 'inop' ? [] : (d.lich || []).filter((x) => ks.includes(tauKey(x[0])));
    o.check = o.lich.some((x) => x[2] && x[2] <= ymd() && x[3] >= ymd()); // BQDB không có ngày kết thúc: không tính là đang check
    return o;
  });
}
const SD_W = 1018, SD_H = 746; // khổ sơ đồ
/** Phòng DOC của một đội: tên đội, dưới là các tàu của đội trong danh sách check. Rộng từ 130 thì ghi hai tàu một dòng; quá chỗ thì dòng cuối ghi còn bao nhiêu tàu. */
function sdDocO(doi, x, y, w, h, d) {
  const so = (doi.match(/\d+/) || [''])[0], regs = uniq((d.lich || []).filter((l) => l[1] === doi).map((l) => l[0]));
  const cot = w >= 130 ? 2 : 1, toi = Math.floor((h - 24) / 15) * cot;
  const ghi = regs.length > toi ? regs.slice(0, toi - 1).concat(`+${regs.length - toi + 1} tàu`) : regs;
  return `<g class="sd-doc d${so}"><title>${esc(`DOC ${teamName(doi)}: ${regs.join(', ') || 'không có tàu'}`)}</title><rect class="nen" x="${x}" y="${y}" width="${w}" height="${h}" rx="8"/>
    <path class="dau" d="M${x} ${y + 20}V${y + 8}q0-8 8-8H${x + w - 8}q8 0 8 8V${y + 20}z"/><text class="ten" x="${x + w / 2}" y="${y + 14.5}" text-anchor="middle">DOC ${esc(teamName(doi))}</text>
    ${ghi.map((r, i) => `<text x="${x + w * ((i % cot) + .5) / cot}" y="${y + 35 + 15 * Math.floor(i / cot)}" text-anchor="middle">${esc(r)}</text>`).join('') || `<text class="trong" x="${x + w / 2}" y="${y + 35}" text-anchor="middle">Không có tàu</text>`}</g>`;
}
function sdDocs(list, d) {
  const D = d.doc || {}, h1 = list.find((t) => t.key === 'hangar1' && t.lich.length), n = (D.duoi || []).length;
  const w = n ? Math.min(150, (534 - 12 * (n - 1)) / n) : 0, buoc = n > 1 ? (534 - w) / (n - 1) : 0;
  return (D.trai || []).slice(0, 2).map((t, i) => sdDocO(t, 174, 500 + 82 * i, 82, 74, d))
    .concat((D.phai || []).slice(0, 2).map((t, i) => sdDocO(t, 806, 492 + 84 * i, 82, 76, d)), (D.duoi || []).map((t, i) => sdDocO(t, 264 + buoc * i, 670, w, 62, d)),
      h1 ? `<g class="sd-doc d${(h1.lich[0][1].match(/\d+/) || [''])[0]}"><path class="dau" d="M28 460h148v14q0 8-8 8H36q-8 0-8-8z"/><text class="ten" x="102" y="475" text-anchor="middle">DOC ${esc(teamName(h1.lich[0][1]))}</text></g>` : '').join('');
}
function sdSvg(list, d) {
  const o = SD_CHO.map(([key, ten, x, y, w = 76, h = 62]) => {
    const co = list.filter((t) => t.key === key), t = co[0], dai = h > 100;
    const nhan = `<text class="sd-ten" x="${x + 7}" y="${y + 14}"${ten.length > 5 && w < 100 ? ' textLength="42" lengthAdjust="spacingAndGlyphs"' : ''}>${esc(ten)}</text>`;
    if (!t) return `<g class="sd-o"><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="9"/>${nhan}</g>`;
    const dong = dai ? co.map((c) => c.reg) : [co.map((c) => c.reg).join(' ')];
    const bay = dai ? `translate(${x + w / 2 - 26.5} ${y + 22}) scale(2.3)` : `translate(${x + w - 25} ${y + 3}) scale(.92)`;
    return `<g class="sd-o co ${t.loai}${co.some((c) => c.check) ? ' dang-check' : ''}" data-sd="${t.i}" data-k="${key}" tabindex="0" role="button" aria-label="${esc(`${ten}: ${dong.join(' ')}`)}"><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="9"/>
      ${t.loai === 'inop' ? '' : `<path class="sd-bay" transform="${bay}" d="${SD_BAY}"/>`}${nhan}
      ${dong.map((r, i) => `<text class="sd-reg" x="${x + w / 2}" y="${y + h - (dai ? 24 : 11) - 20 * (dong.length - 1 - i)}" text-anchor="middle"${r.length > 5 ? ` textLength="${w - 14}" lengthAdjust="spacingAndGlyphs"` : ''}>${esc(r)}</text>`).join('')}</g>`;
  }).join('');
  return `<svg class="sd-svg" viewBox="0 0 ${SD_W} ${SD_H}" role="group" aria-label="Sơ đồ sân đỗ">
    <defs><pattern id="sdSoc" width="10" height="10" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="10" height="10" fill="#5A3A3A"/><rect width="5" height="10" fill="#734545"/></pattern></defs>
    <g class="sd-nha"><rect x="28" y="318" width="148" height="132" rx="12"/><text x="102" y="342" text-anchor="middle">HANGAR 1</text>
      <rect x="264" y="476" width="534" height="184" rx="14"/><text x="531" y="498" text-anchor="middle">HANGAR 2</text><path d="M452 506V654"/></g>
    <g class="sd-lan"><path d="M20 262H560Q575 262 575 277V366Q575 384 593 384H900Q918 384 918 366V20"/><path d="M196 262V450Q196 468 212 468H254"/></g>
    ${o}${sdDocs(list, d)}</svg>`;
}
function sdTin(t) {
  const dong = [t.loai === 'inop' ? 'Chỗ đỗ đang khóa' : `Quản lý: ${t.dv || 'chưa ghi'}`, t.den ? `Vào vị trí: ${t.den}` : '', t.note].filter(Boolean);
  const luc = (ngay, gio) => (ngay ? fmtDate(ngay) + (gio ? `<small>${esc(gio)}</small>` : '') : 'Chưa ghi');
  const muc = (ten, v) => `<div><dt>${ten}</dt><dd>${v}</dd></div>`;
  const lich = t.lich.map((x) => `<dl class="sd-lich">${muc('Bắt đầu', luc(x[2], x[5]))}${muc('Kết thúc', luc(x[3], x[6]))}${muc('Đội', esc(teamName(x[1])))}</dl>${x[4] ? `<p class="sd-loai">${esc(x[4])}</p>` : ''}`).join('');
  return `<div class="sd-dau"><b>${esc(t.reg)}</b><span class="sd-vt">${svgIc('do')}${esc(t.vt)}</span><small>${dong.map(esc).join(' · ')}</small></div>
    ${lich || (t.loai === 'inop' ? '' : '<p class="muted small">Tàu này không có trong danh sách check của bảng SÂN ĐỖ.</p>')}`;
}
function openSanDo() {
  const d = INFO.data && INFO.data.tau && INFO.data.tau.do;
  if (!d || !d.cho) return;
  const list = sdDoc(d), bay = list.filter((t) => t.loai !== 'inop');
  const la = bay.filter((t) => !SD_CHO.some((c) => c[0] === t.key)); // chỗ đỗ lạ, chưa có trên sơ đồ
  const dem = Object.keys(SD_TEN).map((k) => [k, list.filter((t) => t.loai === k).length]).filter((x) => x[1]);
  openSheet({ title: 'Sơ đồ sân đỗ', meta: `${bay.length} tàu · cập nhật ${fmtTime(d.at)}`, wide: true, body: `<div class="sd">
    <div class="sd-chu">${dem.map(([k, n]) => `<span><i class="${k}"></i>${SD_TEN[k]} <b>${n}</b></span>`).join('')}${list.some((t) => t.check) ? '<span><i class="dang-check"></i>Đang check hôm nay</span>' : ''}</div>
    <div class="sd-nen"><div class="sd-khung">${sdSvg(list, d)}
      <div class="sd-nut"><button type="button" data-z="1.5" aria-label="Phóng to">+</button><button type="button" data-z="0.6667" aria-label="Thu nhỏ">−</button><button type="button" data-z="0" aria-label="Xem toàn bộ sân đỗ" class="hidden">Toàn bộ</button></div></div>
      <div class="sd-tin hidden" aria-live="polite"></div></div>
    ${la.length ? `<div class="sd-la"><span class="muted small">Chưa có trên sơ đồ:</span>${la.map((t) => `<button type="button" class="sd-chip ${t.loai}" data-sd="${t.i}"><b>${esc(t.reg)}</b><span>${esc(t.vt)}</span></button>`).join('')}</div>` : ''}
    <p class="muted small sd-nhac">Bấm vào một tàu để xem thời gian check và đội. Dùng hai ngón tay (hoặc lăn chuột) để phóng to, thu nhỏ; kéo để di chuyển.</p></div>` });
  $('#sheet').classList.add('sd-rong');
  const box = $('.sd'), khung = $('.sd-khung', box), tin = $('.sd-tin', box);
  let dang = null; // tàu đang mở thông tin
  const dong = () => { dang = null; tin.classList.add('hidden'); $$('.chon', box).forEach((x) => x.classList.remove('chon')); };
  /** Máy tính: ô thông tin nổi cạnh chỗ đỗ, luôn nằm trong khung, đi theo khi phóng / kéo. Điện thoại: nằm ngay dưới sơ đồ (CSS), không che chỗ đỗ. */
  const datTin = () => {
    if (!dang) return;
    const n = khung.getBoundingClientRect(), g = $(`.sd-o[data-k="${dang.key}"]`, box), r = g ? g.getBoundingClientRect() : { left: n.left + n.width / 2, width: 0, top: n.bottom, bottom: n.bottom };
    const w = tin.offsetWidth, h = tin.offsetHeight, duoi = r.bottom - n.top + 10, top = duoi + h + 8 <= n.height ? duoi : r.top - n.top - h - 10;
    tin.classList.toggle('khuat', !!g && (r.right < n.left || r.left > n.right || r.bottom < n.top || r.top > n.bottom)); // kéo tàu ra khỏi khung thì ẩn ô nổi
    tin.style.left = `${Math.max(8, Math.min(n.width - w - 8, r.left - n.left + r.width / 2 - w / 2))}px`;
    tin.style.top = `${Math.max(8, Math.min(n.height - h - 8, top))}px`;
  };
  const zoom = sdZoom(khung, datTin);
  const chon = (t) => {
    dang = t;
    $$('[data-sd]', box).forEach((x) => x.classList.toggle('chon', x.dataset.k === t.key || x.dataset.sd === String(t.i)));
    tin.innerHTML = list.filter((x) => x.key === t.key).map(sdTin).join(''); // một chỗ có hai tàu (L3 và Cắm đầu L3): hiện cả hai
    tin.classList.remove('hidden');
    datTin();
  };
  box.addEventListener('click', (e) => {
    const z = e.target.closest('[data-z]'), t = e.target.closest('[data-sd]');
    if (z) zoom.nut(Number(z.dataset.z));
    else if (zoom.vuaKeo()) return; // vừa kéo sơ đồ, không phải bấm
    else if (t && !t.matches('.chon')) chon(list[t.dataset.sd]);
    else if (t || !e.target.closest('.sd-tin')) dong();
  });
  box.addEventListener('keydown', (e) => { const t = e.target.closest('.sd-o[data-sd]'); if (t && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); chon(list[t.dataset.sd]); } });
}
/** Vùng nhìn của sơ đồ: v = {x, y, k} (k = 1 thấy trọn sân đỗ, tối đa 6), đổi bằng viewBox nên chữ luôn nét. khung: chỗ hiện sơ đồ, doi: gọi sau mỗi lần đổi. */
function sdNhin(v, rong, cao) {
  const ti = Math.min(rong / SD_W, cao / SD_H), k = Math.max(1, Math.min(6, v.k)), w = rong / ti / k, h = cao / ti / k;
  const giu = (a, dai, het) => (dai >= het ? (het - dai) / 2 : Math.max(0, Math.min(het - dai, a))); // không kéo ra ngoài sân đỗ
  return { x: giu(v.x, w, SD_W), y: giu(v.y, h, SD_H), k, w, h };
}
function sdZoom(khung, doi) {
  const svg = $('.sd-svg', khung), tay = new Map();
  let v = { x: 0, y: 0, k: 1 }, keo = false, moc = null;
  const ve = (m) => {
    const r = khung.getBoundingClientRect();
    if (!r.width || !r.height) return;
    v = sdNhin(m, r.width, r.height);
    svg.setAttribute('viewBox', [v.x, v.y, v.w, v.h].map((n) => n.toFixed(2)).join(' '));
    $('[data-z="0"]', khung).classList.toggle('hidden', v.k <= 1);
    doi();
  };
  /** Phóng thành k lần, giữ nguyên điểm sân đỗ (sx, sy) ở chỗ (px, py) của khung (phần 0–1) */
  const phong = (k, sx, sy, px, py) => { const r = khung.getBoundingClientRect(), n = sdNhin({ x: 0, y: 0, k }, r.width, r.height); ve({ k, x: sx - px * n.w, y: sy - py * n.h }); };
  const phan = (e) => { const r = khung.getBoundingClientRect(); return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height]; };
  /** Ghi lại chỗ các ngón tay đang đặt, để tính từ đó */
  const datMoc = () => {
    const a = [...tay.values()].slice(0, 2);
    if (!a.length) { moc = null; return; }
    const px = a.reduce((s, p) => s + p[0], 0) / a.length, py = a.reduce((s, p) => s + p[1], 0) / a.length;
    moc = { n: a.length, px, py, sx: v.x + px * v.w, sy: v.y + py * v.h, k: v.k, xa: a.length > 1 ? sdXa(a, khung) : 0 };
  };
  khung.addEventListener('pointerdown', (e) => {
    if (e.target.closest('.sd-nut') || (e.pointerType === 'mouse' && e.button)) return;
    if (!tay.size) keo = false;
    tay.set(e.pointerId, phan(e)); datMoc();
  });
  khung.addEventListener('pointermove', (e) => {
    if (!tay.has(e.pointerId) || !moc) return;
    tay.set(e.pointerId, phan(e));
    const a = [...tay.values()].slice(0, 2), px = a.reduce((s, p) => s + p[0], 0) / a.length, py = a.reduce((s, p) => s + p[1], 0) / a.length;
    if (!keo) {
      if (moc.n < 2 && Math.hypot((px - moc.px) * khung.clientWidth, (py - moc.py) * khung.clientHeight) < 6) return;
      keo = true;
      tay.forEach((_, id) => { try { khung.setPointerCapture(id); } catch (x) { /* ngón vừa nhấc */ } });
    }
    phong(Math.max(1, Math.min(6, moc.n > 1 ? moc.k * sdXa(a, khung) / Math.max(1, moc.xa) : moc.k)), moc.sx, moc.sy, px, py);
  });
  const tha = (e) => { if (tay.delete(e.pointerId)) datMoc(); };
  ['pointerup', 'pointercancel'].forEach((t) => khung.addEventListener(t, tha));
  khung.addEventListener('pointerleave', (e) => { if (!keo) tha(e); });
  khung.addEventListener('wheel', (e) => { e.preventDefault(); const p = phan(e); phong(Math.max(1, Math.min(6, v.k * Math.exp(-e.deltaY * (e.deltaMode ? .05 : .002)))), v.x + p[0] * v.w, v.y + p[1] * v.h, p[0], p[1]); }, { passive: false });
  khung.addEventListener('gesturestart', (e) => e.preventDefault()); // Safari: không phóng cả trang
  new ResizeObserver(() => { if (khung.isConnected) ve(v); }).observe(khung); // xoay máy, đổi cỡ cửa sổ
  ve(v);
  return { nut: (z) => (z ? phong(Math.max(1, Math.min(6, v.k * z)), v.x + v.w / 2, v.y + v.h / 2, .5, .5) : ve({ x: 0, y: 0, k: 1 })), vuaKeo: () => { const x = keo; keo = false; return x; } };
}
const sdXa = (a, khung) => Math.hypot((a[0][0] - a[1][0]) * khung.clientWidth, (a[0][1] - a[1][1]) * khung.clientHeight);
