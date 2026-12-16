/* views/bieu_do.js – Biểu đồ SVG cho mục Thống kê (v4.3.0). Không dùng thư viện ngoài.
 * Dùng dữ liệu lệnh stats sẵn có (đã lọc theo quyền ở máy chủ). Mỗi cột / thanh có <title> để rê chuột / nhấn giữ xem số.
 * Màu lấy từ biến CSS: --brand (đã nộp / số lượng), --brand-soft (chưa nộp), --fail (đang mở). */
'use strict';

const BD = {
  /** Cột chồng theo ngày: phần dưới = đã nộp, phần trên = chưa nộp. days = [{date, phieu, submitted}] */
  ngay(days, W = 640) {
    if (!days.length) return '<p class="muted">Chưa có dữ liệu.</p>';
    const H = 200, L = 30, R = 8, T = 10, B = 26;
    const max = niceMax(Math.max(1, ...days.map((d) => d.phieu)));
    const n = days.length, step = (W - L - R) / n, bw = Math.max(3, Math.min(22, step - 4));
    const y = (v) => T + (H - T - B) * (1 - v / max);
    const every = Math.ceil(n / Math.max(3, Math.floor((W - L) / 44))); // nhãn ngày thưa ra khi nhiều ngày / màn hẹp
    let s = gridY(max, y, L, W - R);
    days.forEach((d, i) => {
      const x = L + i * step + (step - bw) / 2, ok = d.submitted, todo = d.phieu - d.submitted;
      const tip = `${fmtDate(d.date)}: ${ok}/${d.phieu} phiếu đã nộp${d.finding ? ` · ${d.finding} finding` : ''}`;
      s += `<g class="bd-hit"><title>${esc(tip)}</title><rect x="${x - (step - bw) / 2}" y="${T}" width="${step}" height="${H - T - B}" fill="transparent"/>`;
      if (ok) s += barV(x, y(ok), bw, H - B - y(ok), 'bd-ok', !todo);
      if (todo) s += barV(x, y(d.phieu), bw, y(ok) - y(d.phieu) - (ok ? 2 : 0), 'bd-todo', true);
      s += '</g>';
      if (i % every === 0) s += `<text class="bd-ax" x="${x + bw / 2}" y="${H - 8}" text-anchor="middle">${fmtDM(d.date)}</text>`;
    });
    return svg(W, H, s, 'Số phiếu đã nộp và chưa nộp theo ngày') + legend([['bd-ok', 'Đã nộp'], ['bd-todo', 'Chưa nộp']]);
  },
  /** Cột đơn theo ngày (số finding). */
  findingNgay(days, W = 640) {
    if (!days.some((d) => d.finding)) return '<p class="ok-text">Không có finding trong khoảng này.</p>';
    const H = 150, L = 30, R = 8, T = 10, B = 26;
    const max = niceMax(Math.max(1, ...days.map((d) => d.finding)));
    const n = days.length, step = (W - L - R) / n, bw = Math.max(3, Math.min(22, step - 4));
    const y = (v) => T + (H - T - B) * (1 - v / max);
    const every = Math.ceil(n / Math.max(3, Math.floor((W - L) / 44)));
    let s = gridY(max, y, L, W - R);
    days.forEach((d, i) => {
      const x = L + i * step + (step - bw) / 2;
      s += `<g class="bd-hit"><title>${esc(`${fmtDate(d.date)}: ${d.finding} finding`)}</title><rect x="${x - (step - bw) / 2}" y="${T}" width="${step}" height="${H - T - B}" fill="transparent"/>`;
      if (d.finding) s += barV(x, y(d.finding), bw, H - B - y(d.finding), 'bd-f', true);
      s += '</g>';
      if (i % every === 0) s += `<text class="bd-ax" x="${x + bw / 2}" y="${H - 8}" text-anchor="middle">${fmtDM(d.date)}</text>`;
    });
    return svg(W, H, s, 'Số finding theo ngày');
  },
  /** Thanh ngang: rows = [{label, value, part?, tip}] – part = phần tô đậm (vd đang mở), value = tổng. fmt định dạng số ở cuối thanh. */
  ngang(rows, opt = {}) {
    if (!rows.length) return '<p class="muted">Chưa có dữ liệu.</p>';
    const max = opt.max || Math.max(1, ...rows.map((r) => r.value));
    return `<div class="bd-h" role="list">${rows.map((r) => {
      const w = Math.max(0, Math.min(100, (r.value / max) * 100)), p = r.part ? Math.min(w, (r.part / max) * 100) : 0;
      return `<div class="bd-hr" role="listitem" title="${esc(r.tip || '')}"><span class="bd-hl">${esc(r.label)}</span>
        <span class="bd-ht"><i class="${opt.cls || 'bd-ok'}" style="width:${w}%"></i>${p ? `<i class="bd-f bd-part" style="width:${p}%"></i>` : ''}</span>
        <b class="bd-hv">${opt.fmt ? opt.fmt(r) : r.value}</b></div>`;
    }).join('')}</div>${opt.legend ? legend(opt.legend) : ''}`;
  },
};

/** Trần trục đẹp: 1, 2, 5 × 10^n */
function niceMax(v) { const p = Math.pow(10, Math.floor(Math.log10(v))); return [1, 2, 5, 10].map((m) => m * p).find((m) => m >= v); }
function gridY(max, y, x0, x1) {
  let s = '';
  [0, 0.5, 1].filter((f) => Number.isInteger(max * f)).forEach((f) => { const v = max * f, yy = y(v);
    s += `<line class="bd-grid" x1="${x0}" x2="${x1}" y1="${yy}" y2="${yy}"/><text class="bd-ax" x="${x0 - 4}" y="${yy + 3}" text-anchor="end">${v}</text>`; });
  return s;
}
/** Cột đứng; đầu trên bo 4px khi là đoạn trên cùng, đáy vuông nằm trên trục. */
function barV(x, y, w, h, cls, top) {
  if (h <= 0) return '';
  const r = top ? Math.min(4, w / 2, h) : 0;
  return `<path class="${cls}" d="M${x},${y + h}V${y + r}${r ? `Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}` : `H${x + w}`}V${y + h}Z"/>`;
}
const svg = (W, H, inner, label) => `<svg class="bd-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(label)}">${inner}</svg>`;
const legend = (items) => `<p class="bd-lg">${items.map(([c, t]) => `<span><i class="${c}"></i>${esc(t)}</span>`).join('')}</p>`;
