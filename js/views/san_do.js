/* SƠ ĐỒ SÂN ĐỖ (4.18.3): bảng mở từ Thông tin chung, vẽ theo cách bố trí ở tab "PSM - Drawing" của bảng SÂN ĐỖ (không đúng tỷ lệ thật).
 * Dữ liệu: board.tau.do = {at, cho: [[vị trí, số tàu, đơn vị quản lý, giờ đến, ghi chú]…], lich: {số tàu: [[đội, bắt đầu, kết thúc]…]}}, máy chủ đọc mỗi giờ (36_phan_lich.gs). */
'use strict';

/** Chỗ đỗ: [tên trong bảng (bỏ dấu, bỏ ký tự lạ), chữ trên sơ đồ, x, y, rộng, cao]. Thêm chỗ mới thì thêm dòng; chỗ không có ở đây vẫn hiện trong danh sách bên dưới. */
const SD_CHO = [
  ['1b', '1B', 35, 22], ['13v', '13V', 205, 22], ['14v', '14V', 375, 22], ['15v', '15V', 545, 22], ['16v', '16V · Bãi nổ máy', 715, 22, 158], ['10t', '10T', 922, 22],
  ['1h', '1H', 120, 96], ['12t', '12T/14T', 205, 96], ['2h', '2H', 290, 96], ['13t', '13T/15T', 375, 96], ['3h23v', '3H/23V', 460, 96],
  ['12v', '12V', 35, 170], ['6t', '6T', 205, 170], ['7t', '7T', 375, 170],
  ['20v', '20V', 590, 236], ['8t', '8T', 675, 170], ['5v', '5V', 760, 96], ['4v', '4V', 760, 170], ['9t', '9T', 838, 133],
  ['17s', '17S', 922, 96], ['9h', '9H', 922, 170], ['18s19s20s21s', '18-21S', 922, 244], ['7v', '7V', 922, 318], ['22s', '22S', 922, 392], ['4t', '4T', 922, 466],
  ['1t', '1T', 270, 318], ['2t', '2T', 420, 292], ['5t', '5T', 675, 310], ['3t', '3T', 760, 310], ['11t', '11T', 838, 310],
  ['1d', '1D', 396, 398], ['2d', '2D', 476, 398], ['3d', '3D', 556, 398], ['4d', '4D', 636, 398], ['5d', '5D', 716, 398], ['6d', '6D', 796, 398],
  ['hangar1', 'Hangar 1', 47, 356, 110, 78],
  ['1l12l1', '1L1/2L1', 370, 512], ['1l22l2', '1L2/2L2', 452, 512], ['3l14l1', '3L1/4L1', 370, 584], ['3l24l2', '3L2/4L2', 452, 584],
  ['l3', 'L3', 556, 584], ['l4', 'L4', 636, 512], ['l5', 'L5', 716, 584], ['l6', 'L6', 796, 512],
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
    // các đợt check chưa xong của tàu này, lấy ở phân lịch tháng: [đội, bắt đầu, kết thúc]
    o.lich = o.loai === 'inop' ? [] : o.reg.split(/[\s,;/]+/).flatMap((r) => (d.lich || {})[tauKey(r)] || []);
    o.check = o.lich.some((x) => x[1] <= ymd() && x[2] >= ymd());
    return o;
  });
}
function sdSvg(list) {
  const o = SD_CHO.map(([key, ten, x, y, w = 76, h = 62]) => {
    const co = list.filter((t) => t.key === key), t = co[0];
    const nhan = `<text class="sd-ten" x="${x + 7}" y="${y + 14}"${ten.length > 5 && w < 100 ? ' textLength="42" lengthAdjust="spacingAndGlyphs"' : ''}>${esc(ten)}</text>`;
    if (!t) return `<g class="sd-o"><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="9"/>${nhan}</g>`;
    const reg = co.map((c) => c.reg).join(' ');
    return `<g class="sd-o co ${t.loai}${t.check ? ' dang-check' : ''}" data-sd="${t.i}" tabindex="0" role="button" aria-label="${esc(`${ten}: ${reg}`)}"><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="9"/>
      ${t.loai === 'inop' ? '' : `<path class="sd-bay" transform="translate(${x + w - 25} ${y + 3}) scale(.92)" d="${SD_BAY}"/>`}${nhan}
      <text class="sd-reg" x="${x + w / 2}" y="${y + h - 11}" text-anchor="middle"${reg.length > 7 ? ` textLength="${w - 12}" lengthAdjust="spacingAndGlyphs"` : ''}>${esc(reg)}</text></g>`;
  }).join('');
  return `<svg class="sd-svg" viewBox="0 0 1018 672" role="group" aria-label="Sơ đồ sân đỗ">
    <defs><pattern id="sdSoc" width="10" height="10" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="10" height="10" fill="#5A3A3A"/><rect width="5" height="10" fill="#734545"/></pattern></defs>
    <g class="sd-nha"><rect x="28" y="318" width="148" height="132" rx="12"/><text x="102" y="342" text-anchor="middle">HANGAR 1</text>
      <rect x="354" y="476" width="534" height="184" rx="14"/><text x="621" y="498" text-anchor="middle">HANGAR 2</text><path d="M542 506V654M714 506V654"/></g>
    <g class="sd-lan"><path d="M20 262H560Q575 262 575 277V366Q575 384 593 384H900Q918 384 918 366V20"/><path d="M196 262V470Q196 486 212 486H330"/></g>
    ${o}</svg>`;
}
function sdTin(t) {
  const dong = [t.loai === 'inop' ? 'Chỗ đỗ đang khóa' : `Quản lý: ${t.dv || 'chưa ghi'}`, t.den ? `Vào vị trí: ${t.den}` : '', t.note].filter(Boolean);
  const o = (ten, v) => `<div><dt>${ten}</dt><dd>${esc(v)}</dd></div>`;
  const lich = t.lich.map((x) => `<dl class="sd-lich">${o('Bắt đầu', fmtDate(x[1]))}${o('Kết thúc', fmtDate(x[2]))}${o('Đội', teamName(x[0]))}</dl>`).join('');
  return `<div class="sd-dau"><b>${esc(t.reg)}</b><span class="sd-vt">${svgIc('do')}${esc(t.vt)}</span><small>${dong.map(esc).join(' · ')}</small></div>
    ${lich || (t.loai === 'inop' ? '' : '<p class="muted small">Tàu này không có trong phân lịch tháng.</p>')}`;
}
function openSanDo() {
  const d = INFO.data && INFO.data.tau && INFO.data.tau.do;
  if (!d || !d.cho) return;
  const list = sdDoc(d), bay = list.filter((t) => t.loai !== 'inop');
  const chip = (t) => `<button type="button" class="sd-chip ${t.loai}${t.check ? ' dang-check' : ''}" data-sd="${t.i}"><b>${esc(t.reg)}</b><span>${esc(t.vt)}</span></button>`;
  const dem = Object.keys(SD_TEN).map((k) => [k, list.filter((t) => t.loai === k).length]).filter((x) => x[1]);
  openSheet({ title: 'Sơ đồ sân đỗ', meta: `${bay.length} tàu · cập nhật ${fmtTime(d.at)}`, wide: true, body: `<div class="sd">
    <div class="sd-chu">${dem.map(([k, n]) => `<span><i class="${k}"></i>${SD_TEN[k]} <b>${n}</b></span>`).join('')}${list.some((t) => t.check) ? '<span><i class="dang-check"></i>Đang check hôm nay</span>' : ''}</div>
    <div class="sd-khung"><div class="sd-nen">${sdSvg(list)}<div class="sd-tin hidden" aria-live="polite"></div></div></div>
    <p class="muted small">Bấm vào một tàu để xem thời gian check và đội.</p>
    <div class="sd-ds">${bay.slice().sort((a, b) => a.reg.localeCompare(b.reg, 'vi', { numeric: true })).map(chip).join('')}</div></div>` });
  $('#sheet').classList.add('sd-rong');
  const box = $('.sd'), khung = $('.sd-khung', box), tin = $('.sd-tin', box);
  const dong = () => { tin.classList.add('hidden'); $$('.chon', box).forEach((x) => x.classList.remove('chon')); };
  /** Ô thông tin nổi cạnh chỗ đỗ: dưới chỗ đỗ, sát đáy sơ đồ thì lên trên; luôn nằm trong phần sơ đồ đang thấy. cuon = bấm từ danh sách: đưa chỗ đỗ vào giữa màn hình. */
  const chon = (i, cuon) => {
    $$('[data-sd]', box).forEach((x) => x.classList.toggle('chon', x.dataset.sd === String(i)));
    tin.innerHTML = sdTin(list[i]);
    tin.classList.remove('hidden');
    const n = $('.sd-nen', box).getBoundingClientRect(), g = $(`.sd-o[data-sd="${i}"]`, box), vw = khung.clientWidth;
    const r = g ? g.getBoundingClientRect() : { left: n.left + khung.scrollLeft + vw / 2, width: 0, top: n.bottom, bottom: n.bottom }; // chỗ đỗ lạ, không có trên sơ đồ
    const giua = r.left - n.left + r.width / 2, trai = cuon && g ? Math.max(0, Math.min(n.width - vw, giua - vw / 2)) : khung.scrollLeft;
    const w = tin.offsetWidth, h = tin.offsetHeight, duoi = r.bottom - n.top + 10;
    tin.style.left = `${Math.max(trai + 8, Math.min(trai + vw - w - 8, giua - w / 2))}px`;
    tin.style.top = `${Math.max(8, duoi + h + 8 <= n.height ? duoi : r.top - n.top - h - 10)}px`;
    if (cuon) (g || tin).scrollIntoView({ block: 'center', inline: 'center', behavior: 'smooth' });
  };
  box.addEventListener('click', (e) => {
    const t = e.target.closest('[data-sd]');
    if (t && !t.matches('.chon')) chon(t.dataset.sd, t.matches('.sd-chip')); else if (t || !e.target.closest('.sd-tin')) dong();
  });
  box.addEventListener('keydown', (e) => { const t = e.target.closest('.sd-o[data-sd]'); if (t && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); chon(t.dataset.sd); } });
}
