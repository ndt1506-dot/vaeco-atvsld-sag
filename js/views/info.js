/* THÔNG TIN CHUNG: ma trận đội × cả tháng (kéo ngang; tự cuộn để hôm qua là cột đầu, hôm nay cột thứ 2) – thẻ phiếu và finding báo nhanh */
'use strict';

const INFO = { date: null, team: null, data: null };

RENDER.info = async function () {
  INFO.date = INFO.date || ymd();
  INFO.team = INFO.team || (isP1() ? 'ALL' : S.user.team);
  const v = $('#view-info');
  v.innerHTML = `
    <div id="pushBanner"></div>
    <div class="mx-bar">
      <div class="mx-nav">
        <button class="btn ghost small" id="mxPrev" type="button" aria-label="Tháng trước">‹</button>
        <button class="btn ghost small" id="mxNow" type="button">Hôm nay</button>
        <button class="btn ghost small" id="mxNext" type="button" aria-label="Tháng sau">›</button>
        ${dtIn('date', 'infoDate', INFO.date, 'mx-date', 'aria-label="Chọn ngày"')}
        <span class="mx-range" id="mxRange"></span>
      </div>
      <div class="mx-nav">
        ${isP1() ? `<div class="mx-team">${teamSelect('infoTeam', INFO.team)}</div>` : ''}
        <button class="btn outline small" id="infoReload" type="button">Làm mới</button>
      </div>
    </div>
    ${LICH_SVG}<div class="mx-tools"><button class="mx-lg" id="mxLg" type="button" aria-expanded="false" aria-controls="mxLegend">Chú thích${svgIc('mui')}</button><button class="mx-san hidden" id="mxSan" type="button">${svgIc('do')}Sơ đồ sân đỗ</button></div>
    <div class="mx-legend hidden" id="mxLegend">
      <span>${stIcon('st-good')}Xong</span><span>${stIcon('st-doing', 60)}Đang làm (%)</span><span>${stIcon('st-todo')}Chưa làm</span><span>${stIcon('st-finding', 2)}Số finding</span><span><i class="lg-tre"></i>Quá ngày chưa nộp</span>
      <span><i class="st-ic lg-un">${svgIc('nhom')}</i>Chưa phân</span>
      <span class="lg-tau hidden"><i class="tau-b"></i>Tàu VNA</span><span class="lg-luf hidden"><i class="tau-b luf"></i>Tàu LUF</span><span class="lg-tau hidden"><i class="tau-no"></i>Không có tàu</span><span class="lg-do hidden">${svgIc('do')}Vị trí đỗ</span></div>
    <div id="infoBoard"><p class="muted">Đang tải…</p></div>`;
  const setDate = (d) => { INFO.date = d; setDt($('#infoDate'), d); loadBoard(); };
  $('#infoDate').addEventListener('change', (e) => setDate(e.target.value || ymd()));
  const shiftMonth = (k) => { const [y, m] = INFO.date.split('-').map(Number); const d = new Date(y, m - 1 + k, 1); return ymd(d); };
  $('#mxPrev').addEventListener('click', () => setDate(shiftMonth(-1)));
  $('#mxNext').addEventListener('click', () => setDate(shiftMonth(1)));
  $('#mxNow').addEventListener('click', () => setDate(ymd()));
  if (isP1()) $('#infoTeam').addEventListener('change', (e) => { INFO.team = e.target.value; loadBoard(); });
  $('#infoReload').addEventListener('click', () => loadBoard(true));
  $('#mxLg').addEventListener('click', () => { const mo = !$('#mxLegend').classList.toggle('hidden'); $('#mxLg').setAttribute('aria-expanded', mo); });
  $('#mxSan').addEventListener('click', openSanDo);
  renderPushBanner();
  loadBoard();
};

async function loadBoard(fresh) {
  const box = $('#infoBoard');
  if (!box) return;
  try { await cached('board', { date: INFO.date, team: INFO.team, range: 'month' }, boardMonth, { slot: 'infoBoard', box: '#infoBoard', fresh: fresh === true }); } catch (e) {
    if ($('#infoBoard')) $('#infoBoard').innerHTML = `<div class="empty"><b>${e.kind === 'OFFLINE' ? 'Đang offline' : 'Không tải được'}</b><p class="muted small">${esc(e.message)}</p></div>`;
  }
}
/** Máy chủ cũ (chưa triển khai lại Apps Script) chỉ trả 1 tuần: vẽ ngay cả tháng (ô trống),
 *  rồi tải thêm các tuần còn lại của tháng và ghép vào. */
function boardMonth(j) {
  if (!j || j.range === 'month') return drawBoard(j);
  const tok = (INFO.tok = (INFO.tok || 0) + 1);
  const date = INFO.date, team = INFO.team;
  const first = date.slice(0, 8) + '01';
  const [y, m] = date.split('-').map(Number);
  const n = new Date(y, m, 0).getDate();
  const all = Array.from({ length: n }, (_, i) => addDays(first, i));
  const merged = { ok: true, monday: first, from: first, to: all[n - 1], range: 'month', teams: j.teams || [], cells: {}, days: [] };
  const byDate = {};
  const add = (w) => {
    (w.days || []).forEach((d) => { if (d.date.slice(0, 7) === first.slice(0, 7)) byDate[d.date] = d; });
    Object.entries(w.cells || {}).forEach(([k, v]) => { if (k.split('|')[1].slice(0, 7) === first.slice(0, 7)) merged.cells[k] = v; });
    if (!merged.teams.length && w.teams) merged.teams = w.teams;
  };
  const draw = () => { merged.days = all.map((d) => byDate[d] || { date: d, dow: isoDow(d), duty: {} }); drawBoard(merged); };
  add(j); draw();
  const mondays = [];
  for (let d = addDays(first, 1 - isoDow(first)); d <= all[n - 1]; d = addDays(d, 7)) {
    const wk = Array.from({ length: 7 }, (_, i) => addDays(d, i)).filter((x) => x.slice(0, 7) === first.slice(0, 7));
    if (!wk.some((x) => byDate[x])) mondays.push(d);
  }
  if (!mondays.length) return;
  Promise.all(mondays.map((d) => api('board', { date: d, team }).catch(() => null))).then((ws) => {
    if (tok !== INFO.tok || INFO.date !== date || INFO.team !== team) return;
    ws.forEach((w) => w && add(w)); draw();
  });
}
function drawBoard(j) {
  const box = $('#infoBoard');
  if (!box) return;
  INFO.data = j;
  INFO.tiles = {};
  const today = ymd();
  const yday = addDays(today, -1);
  const last = j.days.length ? j.days[j.days.length - 1].date : addDays(j.monday, 6);
  const rng = $('#mxRange');
  if (rng) rng.textContent = j.days.length > 7 ? `Tháng ${j.monday.slice(5, 7)}/${j.monday.slice(0, 4)}` : `${fmtDate(j.monday)} – ${fmtDate(last)}`;
  const cls = (d) => `${d.date === today ? 'today' : ''} ${d.date === yday ? 'yday' : ''} ${d.dow >= 6 ? 'wkend' : ''}`;
  const head = j.days.map((d) => `<th class="${cls(d)}" data-d="${d.date}">${d.date === today ? '<i class="mx-today">Hôm nay</i>' : ''}<b>${DOW_S[d.dow]}</b><span>${fmtDate(d.date)}</span></th>`).join('');
  INFO.tau = [];
  const rows = j.teams.map((t) => { // mỗi đội một khối: hàng dải tàu ở trên (nếu có), hàng người ở dưới; giữa các đội có khoảng trống
    const tau = tauRow(j, t);
    const th = `<th class="mx-team-h" scope="rowgroup"${tau ? ' rowspan="2"' : ''}><i class="tm-bg" aria-hidden="true"></i><span class="tm">${svgIc('nhom')}<b>${esc(t.name)}</b></span></th>`;
    return `<tbody class="mx-doi">${tau ? `<tr>${th}${tau}</tr><tr>` : `<tr>${th}`}${teamDays(j, t, cls)}</tr></tbody>`;
  }).join(`<tbody class="mx-gap" aria-hidden="true"><tr><td colspan="${j.days.length + 1}"></td></tr></tbody>`);
  $$('.lg-tau').forEach((x) => x.classList.toggle('hidden', !j.tau || !j.tau.months.length));
  $$('.lg-luf').forEach((x) => x.classList.toggle('hidden', !INFO.tau.some((s) => s.luf)));
  const sd = j.tau && j.tau.do; // máy chủ dưới 4.17.1, chưa khai báo bảng sân đỗ, hoặc bản lưu quá 24 giờ thì không có nút
  if ($('#mxSan')) $('#mxSan').classList.toggle('hidden', !(sd && (sd.cho || []).length && Date.now() - new Date(sd.at) < 864e5));
  $$('.lg-do').forEach((x) => x.classList.toggle('hidden', !INFO.tau.some((s) => s.vt)));
  box.innerHTML = `<div class="mx-wrap"><table class="mx ${j.days.length > 7 ? 'mx-month' : ''}" style="--mx-days:${j.days.length}"><thead><tr><th class="mx-corner">Đội</th>${head}</tr></thead>${rows}</table></div>`;
  // cuộn ngang: hôm qua là cột ngày đầu tiên (ngay cạnh cột Đội) → hôm nay là cột thứ 2. Tháng khác: tới ngày đã chọn.
  const w = $('.mx-wrap', box);
  const target = $(`.mx th[data-d="${yday}"]`, box) || $('.mx th.today', box) || $(`.mx th[data-d="${INFO.date}"]`, box);
  const corner = $('.mx-corner', box);
  if (w && target) w.scrollLeft = Math.max(0, target.offsetLeft - (corner ? corner.offsetWidth : 0));
  bindBoardCards(box, Object.values(j.cells).flat().filter((c) => c.quick));
  $$('[data-pd]', box).forEach((b) => b.addEventListener('click', () => { if (!dragPan.moved) openPersonDay(INFO.tiles[b.dataset.pd]); }));
  $$('[data-na]', box).forEach((b) => b.addEventListener('click', () => { if (!dragPan.moved) openNA(b.dataset.na); }));
  $$('[data-tau]', box).forEach((b) => b.addEventListener('click', () => { if (!dragPan.moved) openTau(INFO.tau[b.dataset.tau]); }));
  centerTau(w);
  dragPan(w);
}
/** Tên tàu nằm giữa phần dải đang thấy: kéo ngang lịch thì tên đi theo, không ra khỏi dải */
function centerTau(w) {
  const corner = w && $('.mx-corner', w), bars = w ? $$('.tau-b, .tau-no', w) : [];
  if (!bars.length) return;
  let list = [], raf = 0;
  const place = () => {
    raf = 0;
    const from = w.scrollLeft + corner.offsetWidth, to = w.scrollLeft + w.clientWidth;
    list.forEach((x) => {
      const l = Math.max(x.l, from), r = Math.min(x.r, to);
      const dx = r > l ? Math.round(Math.max(-x.room, Math.min(x.room, (l + r - x.l - x.r) / 2))) : 0;
      if (dx !== x.dx) { x.dx = dx; x.el.style.transform = dx ? `translateX(${dx}px)` : ''; }
    });
  };
  const measure = () => {
    const x0 = w.getBoundingClientRect().left + w.clientLeft - w.scrollLeft;
    list = bars.map((b) => {
      const el = b.firstElementChild, r = b.getBoundingClientRect(), cut = b.matches('.goi-t, .goi-s') && getComputedStyle(b);
      const l = r.left - x0 + (cut ? parseFloat(cut.paddingLeft) : 0), e = r.right - x0 - (cut ? parseFloat(cut.paddingRight) : 0); // bỏ phần chia đôi
      return { el, l, r: e, room: Math.max(0, (e - l - el.offsetWidth) / 2 - 8) };
    });
    place();
  };
  measure();
  w.addEventListener('scroll', () => { if (!raf) raf = requestAnimationFrame(place); }, { passive: true });
  if (window.ResizeObserver) new ResizeObserver(measure).observe(w);
}

/* ================= v4.17.0 – DẢI TÀU (từ file phân lịch tháng P0 nạp, máy chủ 4.15) =================
 * Trên hàng người của mỗi đội có một hàng dải: mỗi tàu một dải dài đúng số ngày check (vàng, tàu LUF màu đen), trùng ngày thì xếp nhiều dòng; ngày đội không có tàu là dải xám.
 * Tháng chưa nạp file, hoặc đơn vị không nằm trong phân lịch (SCCT, PVBD, PKT) thì không vẽ dải. */
/** Tàu của Lufthansa (line LUF ở Đội 5): cột hãng trong file ghi DLH / VA-DLH, số đăng ký D-… */
const tauLuf = (r) => /DLH|LUF/i.test(r.opr || '') || /^D-/i.test(r.reg || '');
/** Số tàu để so phân lịch với bảng sân đỗ, khớp tauKey_ trong 36_phan_lich.gs */
const tauKey = (v) => String(v || '').toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/^VN(?=A\d)/, '');
function tauRow(j, t) {
  const tau = j.tau, n = j.days.length;
  if (!tau || !tau.months.length) return '';
  const mine = tau.rows.filter((r) => r.team === t.code && !/^BQDB/i.test(r.desc || '')); // tàu gửi bảo quản dài hạn, không phải đang check: không vẽ dải
  if (!mine.length && (!/^Đội \d/.test(t.code) || (tau.gop || {})[t.code])) return ''; // đội đang gộp sang đội khác (SETTINGS tau_gop): tàu đã hiện ở đội kia
  const at = Object.fromEntries(j.days.map((d, i) => [d.date, i]));
  // một tàu có nhiều gói công việc liền ngày hoặc trùng ngày → một dải
  const segs = [];
  uniq(mine.map((r) => r.reg || r.wp)).forEach((reg) => {
    const on = {};
    mine.filter((r) => (r.reg || r.wp) === reg).forEach((r) => r.days.forEach((d) => { if (d in at) (on[at[d]] = on[at[d]] || []).push(r); }));
    let s = null;
    for (let i = 0; i < n; i++) {
      if (!on[i]) { s = null; continue; }
      if (!s) { s = { reg, team: t.code, a: i, b: i, wps: [], luf: on[i].some(tauLuf) }; segs.push(s); }
      s.b = i;
      on[i].forEach((r) => { if (!s.wps.includes(r)) s.wps.push(r); });
    }
  });
  // Đội có hai line (Đội 5): mỗi line một dòng, VNA (vàng) sát hàng người, LUF (đen) ngay trên. Hai tàu cùng line gối nhau tối đa 3 ngày
  // thì chung dòng, những ngày gối nhau chia đôi: tàu trước nửa trên, tàu sau nửa dưới. Đội khác: dải dài nằm dưới, dải trùng ngày xếp lên trên.
  const twoLines = segs.some((s) => s.luf) && segs.some((s) => !s.luf);
  segs.sort((x, y) => x.luf - y.luf || (twoLines ? 0 : (y.b - y.a) - (x.b - x.a)) || x.a - y.a || y.b - x.b);
  const lanes = [];
  segs.forEach((s) => {
    s.cl = s.cr = 0; // số ngày gối với tàu trước / tàu sau trong cùng dòng
    const fits = (l) => {
      if (l.luf !== s.luf) return false;
      const p = l.last;
      if (twoLines && s.a <= p.b) return s.b > p.b && s.a > p.a + p.cl && p.b - s.a < 3; // mỗi tàu còn ít nhất một ngày không bị chia đôi
      for (let i = s.a; i <= s.b; i++) if (l[i]) return false;
      return true;
    };
    s.k = lanes.findIndex(fits);
    if (s.k < 0) s.k = lanes.push(Object.assign([], { luf: s.luf })) - 1;
    const l = lanes[s.k], p = l.last;
    if (twoLines && p && s.a <= p.b) s.cl = p.cr = p.b - s.a + 1;
    l.last = s;
    for (let i = s.a; i <= s.b; i++) l[i] = true;
  });
  const row = Math.max(1, lanes.length), co = j.days.map((d, i) => lanes.some((l) => l[i]));
  let h = '';
  segs.sort((x, y) => x.a - y.a || y.k - x.k).forEach((s) => {
    const main = s.wps.slice().sort((x, y) => y.days.length - x.days.length)[0]; // trên dải chỉ ghi tên tàu (ý chủ app); rê chuột thì thấy thêm gói dài nhất
    s.start = s.wps.map((r) => r.start).filter(Boolean).sort()[0] || j.days[s.a].date;
    s.end = s.wps.map((r) => r.end).filter(Boolean).sort().pop() || j.days[s.b].date;
    const dem = s.wps.every((r) => /^dem/.test(fold(r.ca)));
    s.vt = tau.do && Date.now() - new Date(tau.do.at) < 864e5 && s.start <= ymd() && s.end >= ymd() ? tau.do.vt[tauKey(s.reg)] || '' : ''; // vị trí hiện tại nên chỉ ghi ở dải đang check hôm nay
    s.vtAt = s.vt ? tau.do.at : '';
    const tip = [`Tàu ${s.reg}`, s.vt ? 'đang đỗ ' + s.vt : '', main.desc || main.wp, `${fmtDate(s.start)} – ${fmtDate(s.end)}`, dem ? 'ca đêm' : ''].filter(Boolean).join(' · ');
    const cls = ['tau-b', s.luf ? 'luf' : '', s.cl ? 'goi-t' : '', s.cr ? 'goi-s' : '', s.a === 0 && s.start < j.days[0].date ? 'truoc' : '', s.b === n - 1 && s.end > j.days[n - 1].date && !dem ? 'sau' : ''].filter(Boolean).join(' ');
    h += `<button class="${cls}" style="grid-column:${s.a + 1}/${s.b + 2};grid-row:${row - s.k}${s.cl || s.cr ? `;--n:${s.b - s.a + 1};--cl:${s.cl};--cr:${s.cr}` : ''}" data-tau="${INFO.tau.push(s) - 1}" type="button" title="${esc(tip)}" aria-label="${esc(tip)}"><span><b>${esc(s.reg)}</b>${s.vt ? `${svgIc('do')}<b>${esc(s.vt)}</b>` : ''}</span></button>`;
  });
  for (let i = 0; i < n;) {
    if (co[i] || !tau.months.includes(j.days[i].date.slice(0, 7))) { i++; continue; }
    let e = i;
    while (e + 1 < n && !co[e + 1] && tau.months.includes(j.days[e + 1].date.slice(0, 7))) e++;
    h += `<div class="tau-no" style="grid-column:${i + 1}/${e + 2};grid-row:${row}"><span>Không có tàu</span></div>`;
    i = e + 1;
  }
  const nay = at[ymd()];
  return `<td class="tau-td" colspan="${n}"><div class="tau">${nay >= 0 ? `<i class="tau-nay" style="grid-column:${nay + 1}/${nay + 2}" aria-hidden="true"></i>` : ''}${h}</div></td>`;
}
/** Bấm vào dải tàu → các gói công việc của tàu đó */
function openTau(s) {
  if (!s) return;
  openSheet({ title: `Tàu ${s.reg}`, meta: `${teamName(s.team)} · ${fmtDate(s.start)} – ${fmtDate(s.end)}`,
    body: (s.vt ? `<section class="pd-sec"><b class="tau-vt">${svgIc('do')}${esc(s.vt)}</b><p class="small muted">Vị trí đỗ, cập nhật lúc ${esc(s.vtAt.slice(11, 16))} ngày ${fmtDate(s.vtAt.slice(0, 10))}</p></section>` : '') + s.wps.map((r) => `<section class="pd-sec"><b>${esc(r.desc || r.wp)}</b>
      <p class="small muted">${[r.desc ? r.wp : '', r.start ? `${fmtDate(r.start)} – ${fmtDate(r.end || r.start)}` : '', r.ca ? 'Ca ' + r.ca.toLowerCase() : '', r.opr ? 'Hãng ' + r.opr : '', r.src ? 'Phân lịch ghi ' + r.src : ''].filter(Boolean).map(esc).join('<br>')}</p></section>`).join('') });
}

/* ================= v4.16.0 – LỊCH THEO MẪU CHỦ APP (29/12/2026) =================
 * Ô đội × ngày: mỗi người một thẻ trắng: dấu trạng thái + tên, dưới là từng nhánh (SAG chữ xanh, ATVSLĐ chữ xám), đang làm thì kèm % đã chấm. Tổ/zone, mã ca: rê chuột hoặc bấm vào thẻ.
 * Thẻ đỏ = còn finding đang mở, số trong vòng đỏ là số finding. "Chưa phân" và "Không áp dụng" là ô màu có hình minh họa,
 * cao bằng cả hàng; hàng thấp thì chỉ còn dải chữ. Các ngày "Không áp dụng" liền nhau cùng lý do gộp thành một ô dài.
 * Bấm thẻ → bảng chi tiết: finding, ảnh, khắc phục của người đó trong ngày. */
/** Hình vẽ dùng chung cho lịch (vẽ tay, không cần tải file): <symbol> đặt một lần ở hàng chú thích, chỗ khác gọi bằng svgIc() */
const LICH_SVG = `<svg width="0" height="0" class="svg-kho" aria-hidden="true">
  <symbol id="lv-nhom" viewBox="0 0 24 16"><circle cx="12" cy="4" r="3.3"/><path d="M5.9 15.6c0-4 2.5-6.6 6.1-6.6s6.1 2.6 6.1 6.6z"/><circle cx="4.5" cy="5.6" r="2.3"/><circle cx="19.5" cy="5.6" r="2.3"/><path d="M.3 14.4c0-3.2 1.7-5.2 4.2-5.2.8 0 1.4.2 2 .5-1.3 1.2-2.1 2.8-2.2 4.7zM23.7 14.4c0-3.2-1.7-5.2-4.2-5.2-.8 0-1.4.2-2 .5 1.3 1.2 2.1 2.8 2.2 4.7z"/></symbol>
  <symbol id="lv-do" viewBox="0 0 53.3 64"><path fill-rule="evenodd" d="M2.7 63.4C-0.2 61.7 -0.2 56.5 2.5 50.7C5.2 44.9 11.3 37.7 18.0 32.1C20.7 29.9 20.5 29.9 21.5 31.5C22.3 33.0 22.4 33.0 23.0 32.4C23.3 32.0 23.4 31.6 23.3 30.3L23.2 28.7L25.4 26.7C26.7 25.6 27.8 24.7 27.9 24.7C28.2 24.7 28.5 25.2 30.7 29.4C32.6 33.1 32.9 33.3 33.7 31.3C34.0 30.5 34.0 30.6 33.1 23.8L32.6 20.1L34.9 17.7C37.5 15.1 38.1 14.2 38.0 13.0C37.8 11.0 34.7 12.5 30.6 16.4L29.5 17.5L24.2 16.8L18.8 16.1L18.1 16.7C17.0 17.5 17.1 17.6 21.3 19.7C23.5 20.8 25.2 21.8 25.2 21.9C25.1 22.0 24.2 23.2 23.0 24.5L20.9 26.9L19.3 26.8C17.9 26.6 17.6 26.7 17.1 27.1C16.8 27.4 16.6 27.7 16.8 27.7C16.9 27.8 17.6 28.2 18.3 28.6L19.6 29.3L19.0 29.7C13.2 33.5 7.4 38.2 3.1 42.5L-0.0 45.8L0.1 24.7L0.1 3.7L0.7 2.6C1.0 2.0 1.8 1.2 2.3 0.8L3.4 0.1L18.8 0.1C35.3 -0.0 36.1 0.0 39.4 1.2C55.4 6.7 58.1 29.3 43.9 38.7C39.8 41.5 37.9 41.9 29.1 42.1C18.9 42.3 19.5 41.7 19.5 52.3C19.5 64.1 19.6 64.0 9.8 64.0C3.7 64.0 3.7 64.0 2.7 63.4z"/></symbol>
  <symbol id="lv-tich" viewBox="0 0 16 16"><path d="M3.2 8.6l3.2 3.2 6.4-7" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></symbol>
  <symbol id="lv-cheo" viewBox="0 0 16 16"><path d="M5 5l6 6M11 5l-6 6" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/></symbol>
  <symbol id="lv-loa" viewBox="0 0 24 24"><path d="M3.5 9.2h4.3l8.7-4.9v14.4l-8.7-4.9H3.5c-.8 0-1.5-.7-1.5-1.5v-1.6c0-.8.7-1.5 1.5-1.5zM5 15h3.2l1.2 4.3c.2.6-.3 1.2-.9 1.2H7.1c-.4 0-.8-.3-.9-.7z"/><path d="M19 8.2c1.1.8 1.7 1.9 1.7 3.3s-.6 2.5-1.7 3.3" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/></symbol>
  <symbol id="lv-nghi" viewBox="0 0 24 16"><path d="M1 1.5v13M1 11.5h22M23 14.5V8.6c0-1.7-1.3-3-3-3h-9v5.9" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/><circle cx="6" cy="7.3" r="2.2"/></symbol>
  <symbol id="lv-mui" viewBox="0 0 16 16"><path d="M3.5 6l4.5 4.5L12.5 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></symbol>
  <symbol id="lv-song" viewBox="0 0 200 100" preserveAspectRatio="none"><path d="M0 72C40 28 86 22 128 40s56 8 72-4v64H0z" opacity=".45"/><path d="M20 100c30-46 66-58 104-46s56 10 76 0v46z" opacity=".6"/></symbol>
  <symbol id="lv-bang" viewBox="0 0 60 64"><g fill="none" stroke="currentColor" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round"><path d="M17 9H10a4 4 0 0 0-4 4v43a4 4 0 0 0 4 4h32a4 4 0 0 0 4-4v-8M35 9h7a4 4 0 0 1 4 4v18"/><path d="M13 24l2.5 2.5 4-5M13 36l2.5 2.5 4-5M13 48l2.5 2.5 4-5M26 24h12M26 36h9M26 48h5"/></g><path d="M18 5.5h4a4 4 0 0 1 8 0h4c1 0 1.8.8 1.8 1.8V12c0 1-.8 1.8-1.8 1.8H18c-1 0-1.8-.8-1.8-1.8V7.3c0-1 .8-1.8 1.8-1.8zM37 45.5l14.5-14.5a3 3 0 0 1 4.2 0l1.3 1.3a3 3 0 0 1 0 4.2L42.5 51l-7 1.5z"/></symbol>
  <symbol id="lv-giuong" viewBox="0 0 72 60"><path d="M5 22v36M67 58V46M5 50h62" fill="none" stroke="currentColor" stroke-width="5" stroke-linecap="round"/><circle cx="16.5" cy="36" r="6"/><path d="M26 43V33c0-2 1.5-3.5 3.5-3.5H57c6 0 10 4.5 10 10V43zM8 45h59v5H8z"/><path d="M33 14h7l-7 8.5h7M44 5h8.5L44 15.5h8.5M57 2.5h5.5L57 9.5h5.5" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></symbol>
  <symbol id="lv-bay" viewBox="0 0 120 84"><path d="M2 82C34 74 62 58 84 34" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" opacity=".55"/><g transform="rotate(-27 66 42)"><path d="M18 43c10-4 44-7.5 70-7.5 12 0 20 2.8 20 6.3 0 3.7-8 6.2-18 6.2H38c-9 0-16-1.6-20-5z"/><path d="M20 42.5L12 22h8.5L36 39.5zM21 45l-10 6.5 7 .8L36 47.5zM60 36.5L46 17h7.5L78 35.8zM56 46L32 68h9.5L79 46.5z"/><path d="M50 56.5c0-1.6 1.3-2.8 3-2.8h8c1.5 0 2.6 1.1 2.6 2.6S62.5 59 61 59h-8c-1.7 0-3-1-3-2.5z"/></g></symbol>
</svg>`;
const svgIc = (n, c = '') => `<svg class="lv ${c}" aria-hidden="true"><use href="#lv-${n}"/></svg>`;
const BR_ORDER = ['ATVSLD', 'SAG'];
/** Gom thẻ phiếu + finding báo nhanh của 1 ô lịch (đội × ngày) theo người */
function personTiles(cards) {
  const by = new Map();
  cards.forEach((c) => {
    const id = String(c.quick ? c.reported_by : c.vaeco_id || '').toUpperCase();
    if (!by.has(id)) by.set(id, { key: '', id, name: '', team: c.team, date: c.shift_date, asg: [], quick: [] });
    const p = by.get(id);
    if (c.quick) { p.quick.push(c); p.name = p.name || c.reported_name || c.reported_by; } else { p.asg.push(c); p.name = c.full_name || p.name; }
  });
  const list = [...by.values()];
  list.forEach((p) => {
    p.key = `${p.team}|${p.date}|${p.id}`;
    const src = p.asg[0] || p.quick[0] || {};
    p.vt = viTriLabel(src) || teamName(p.team);
    p.code = (p.asg.find((a) => a.work_code) || {}).work_code || '';
    p.to = src.to || '';
    (INFO.tiles = INFO.tiles || {})[p.key] = p;
  });
  const rule = (p) => teamInfo(p.team).to_rule;
  return list.sort((x, y) => toOrder(rule(x), (x.asg[0] || x.quick[0] || {}).to) - toOrder(rule(y), (y.asg[0] || y.quick[0] || {}).to)
    || x.vt.localeCompare(y.vt, 'vi', { numeric: true }) || nameCmp(x.name, y.name));
}
/** Số liệu 1 nhánh của 1 người: phiếu (nếu được phân công) + báo nhanh */
function branchSum(p, b) {
  const a = p.asg.find((x) => x.branch === b) || null;
  const q = p.quick.filter((x) => x.branch === b);
  // open_findings, fixed_findings đếm từng finding; máy chủ dưới 4.15.2 không có fixed_findings thì suy từ số mục không đạt (một mục nhiều finding thì thiếu)
  const op = a ? a.open_findings || 0 : 0;
  const finFix = !a ? 0 : a.fixed_findings != null ? a.fixed_findings : Math.max((a.finding || 0) - op, 0), fin = op + finFix;
  const qFix = q.filter((x) => x.fix_status === 'CLOSED').length;
  const st = !a ? 'Không phân công – chỉ báo nhanh' : a.state === 'good' ? 'All good' : a.status === 'submitted' ? 'Đã nộp' : a.done > 0 ? `Đang làm ${a.done}/${a.total || '?'}` : 'Chưa làm';
  return { a, q, fin, finFix, qn: q.length, qFix, st, open: (fin - finFix) + (q.length - qFix) };
}
/** Finding đến từ đâu: trong phiếu → "2 vấn đề", ngoài phiếu → "1 báo nhanh" (chữ do chủ app chọn) */
const srcOf = (v, q) => [v ? `${v} vấn đề` : '', q ? `${q} báo nhanh` : ''].filter(Boolean);
const openSrc = (x) => srcOf(x.fin - x.finFix, x.qn - x.qFix); // đang mở: chữ đỏ
const fixSrc = (x) => srcOf(x.finFix, x.qFix); // đã khắc phục: chữ xanh (v4.17.3, ý chủ app)
/** Đã qua hạn điền mà phiếu chưa nộp (chưa làm, làm dở, làm xong chưa ký nộp) → thẻ viền đỏ. Ca đêm tính theo giờ khóa phiếu, không phải 0 giờ. */
const isLate = (p) => p.asg.some((a) => a.status !== 'submitted' && dayState(a) === 'past');
/** Dấu trạng thái (v): tích trên nền xanh = xong · vòng tròn đầy dần theo % đã chấm (v) = đang làm · vòng rỗng = chưa làm · vòng đỏ có số (v) = finding đang mở */
const stIcon = (st, v) => `<i class="st-ic ${st}"${st === 'st-doing' ? ` style="--p:${v}%"` : ''} aria-hidden="true">${st === 'st-good' ? svgIc('tich') : st === 'st-finding' ? v : ''}</i>`;
/** % đã chấm: một phiếu; nhiều phiếu thì lấy trung bình. Chưa nộp thì cao nhất là 99 (đủ việc mà chưa ký nộp vẫn là đang làm) */
const pctOf = (a) => (a.status === 'submitted' ? 100 : a.done > 0 ? Math.max(1, Math.min(99, Math.round((100 * a.done) / (a.total || a.done)))) : 0);
const donePct = (l) => Math.round(l.reduce((n, a) => n + pctOf(a), 0) / (l.length || 1));
/** Trạng thái một nhánh của một người (x = branchSum) */
const brState = (x) => (x.open > 0 ? 'st-finding' : !x.a || x.a.status === 'submitted' ? 'st-good' : x.a.done > 0 ? 'st-doing' : 'st-todo');
/** Trạng thái cả thẻ: còn finding mở → đỏ; mọi phiếu đã nộp → xong; có phiếu đang chấm → đang làm; còn lại chưa làm */
function tileState(p) {
  const l = BR_ORDER.map((b) => branchSum(p, b));
  if (l.some((x) => x.open > 0)) return 'st-finding';
  if (p.asg.every((a) => a.status === 'submitted')) return 'st-good';
  return p.asg.some((a) => a.done > 0) ? 'st-doing' : 'st-todo';
}
/** Đuôi nghề trong tên ở bảng chấm công ("Nguyễn Văn A - MECH") – lịch không cần, trừ khi cùng ô có hai người trùng tên */
const bareName = (n) => String(n || '').replace(/\s*-\s*(MECH?|ME\s*\d+|B\d\S*|PPC)\s*$/i, '');
/** Các ô của một đội: ngày thường mỗi ngày một ô, ngày "Không áp dụng" liền nhau cùng lý do thì một ô dài */
function teamDays(j, t, cls) {
  const cardsOf = (d) => j.cells[t.code + '|' + d.date] || [];
  const naOf = (d) => (cardsOf(d).length ? null : (j.na || {})[t.code + '|' + d.date]);
  let h = '';
  for (let i = 0; i < j.days.length;) {
    const d = j.days[i], na = naOf(d);
    let n = 1;
    if (na) {
      const same = (x) => { const m = naOf(x); return m && m.reason === na.reason && (m.note || '') === (na.note || ''); };
      while (i + n < j.days.length && same(j.days[i + n])) n++;
      h += `<td class="na-td ${n === 1 ? cls(d) : ''}" colspan="${n}">${naBar(j, t, j.days.slice(i, i + n))}</td>`;
    } else {
      const cards = cardsOf(d), duty = (d.duty || {})[t.code];
      h += `<td class="${cls(d)}">${duty ? `<div class="mx-duty">${esc(duty)}</div>` : ''}${cards.some((c) => !c.quick) ? '' : emptyDay(j, t, d, !cards.length)}${dayPeople(personTiles(cards))}</td>`;
    }
    i += n;
  }
  return h;
}
/** Line của người Đội 5 (LUF / VNA, đặt trong Quản trị); đội khác không chia line */
const lineOf = (p) => { const l = p.team === 'Đội 5' ? (userById(p.id) || {}).line : ''; return l === 'LUF' || l === 'VNA' ? l : ''; };
function dayPeople(ps) {
  const bare = ps.map((p) => bareName(p.name));
  return ps.map((p) => {
    const st = tileState(p), nm = bareName(p.name);
    const say = [];
    const brs = BR_ORDER.map((b) => ({ b, x: branchSum(p, b) })).filter(({ x }) => x.a || x.qn).map((o) => Object.assign(o, { s: brState(o.x), run: !!o.x.a && o.x.a.status !== 'submitted' && o.x.a.done > 0 }));
    const rows = brs.map(({ b, x, s, run }) => {
      const pct = run ? donePct([x.a]) + '%' : '';
      say.push(BR[b] + (x.a ? '' : ' (báo nhanh)') + ': ' + [x.open ? openSrc(x).join(' + ') + ' đang mở' : '', fixSrc(x).length ? fixSrc(x).join(' + ') + ' đã khắc phục' : '', run ? `đang làm ${x.a.done}/${x.a.total || '?'} (${pct})` : s === 'st-todo' ? 'chưa làm' : x.a && x.a.status === 'submitted' ? 'đã nộp' : '', x.a ? lamBuText(x.a) : ''].filter(Boolean).join(', '));
      const mo = openSrc(x), xong = fixSrc(x), nhom = (c, l) => `<span class="${c}">${l.map((t) => `<span>${t}</span>`).join(' + ')}</span>`;
      const right = x.a ? pctOf(x.a) + '%' : '<i>Không phân công</i>'; // cùng dòng với tên nhánh luôn có tiến trình: chưa làm 0%, đã nộp 100%; không được phân mà có báo nhanh thì ghi rõ (v4.17.9, ý chủ app)
      const nguon = [mo.length ? nhom('mo', mo) : '', xong.length ? nhom('xong', xong) : '', x.a && x.a.lam_bu_at ? '<span class="bu">Làm bù</span>' : ''].filter(Boolean); // dưới dòng tiến trình, bên phải, mỗi màu một dòng: đang mở rồi đã khắc phục
      return `<span class="psn-b"><span class="${b === 'SAG' ? 'sag' : 'atv'}">${BR[b]}</span><em>${right}</em>${nguon.map((h) => `<em class="src">${h}</em>`).join('')}</span>`;
    }).join('');
    const late = isLate(p), line = lineOf(p); // góc thẻ: LUF đen, VNA vàng, cùng màu với dải tàu
    const z = zoneOf(p.id, p.team, p.to); // v4.19.0: vòng zone cạnh tên (N/A khi chưa có; PVBD, PKT không có; SCCT ghi tổ)
    const tip = [p.name, line ? 'line ' + line : '', z.v ? zoneTip(z.v) : '', p.vt, p.code ? 'ca ' + p.code : '', late ? 'quá ngày chưa nộp phiếu' : ''].concat(say).filter(Boolean).join(' · ');
    return `<button class="psn ${st}${late ? ' tre' : ''}${line ? ' goc-' + line.toLowerCase() : ''}" data-pd="${esc(p.key)}" type="button" title="${esc(tip)}" aria-label="${esc(tip)}">
      <span class="psn-n">${stIcon(st, st === 'st-doing' ? donePct(p.asg) : brs.reduce((n, o) => n + o.x.open, 0))}<b>${esc(bare.filter((x) => x === nm).length > 1 ? p.name : nm)}</b>${zoneBadge(z)}</span>${rows}</button>`;
  }).join('');
}
/** Bảng chi tiết 1 người trong 1 ngày: từng nhánh – phiếu (finding + ảnh tải từ máy chủ) và báo nhanh */
async function openPersonDay(p) {
  if (!p) return;
  const shift = p.code ? ` · Ca ${p.code}${shiftText(p.code) ? ' (' + shiftText(p.code) + ')' : ''}` : '';
  const body = BR_ORDER.filter((b) => p.asg.some((a) => a.branch === b) || p.quick.some((f) => f.branch === b)).map((b) => {
    const x = branchSum(p, b);
    return `<section class="pd-sec"><div class="pd-h"><span class="tag ${b === 'SAG' ? 'sag' : 'atv'}">${BR[b]}</span><b>${esc(x.st)}</b>
        ${x.a ? `<button class="btn ghost small" data-ph-open="${esc(x.a.asg_id)}" type="button">Xem cả phiếu</button>` : ''}</div>
      ${x.a && x.fin ? `<div class="pd-fin" data-load="${esc(x.a.asg_id)}"><p class="muted small">Đang tải finding…</p></div>` : x.a ? '<p class="muted small">Không có finding trong phiếu.</p>' : ''}
      ${x.q.length ? `<h4 class="pd-sub">Báo nhanh</h4>${x.q.map((f) => finBox(f)).join('')}` : ''}</section>`;
  }).join('');
  openSheet({ title: p.name, meta: `${DOW[isoDow(p.date)]} ${fmtDate(p.date)} · ${teamName(p.team)}${lineOf(p) ? ' · Line ' + lineOf(p) : ''} · ${p.vt}${shift}`, body, wide: true });
  const n = sheetN;
  const sb = $('#sheetBody');
  const wire = (root) => {
    hydrateThumbs(root);
    $$('img[data-ph]', root).forEach((img) => img.addEventListener('click', () => openViewer(JSON.parse(img.dataset.ph))));
  };
  wire(sb);
  $$('[data-ph-open]', sb).forEach((bt) => bt.addEventListener('click', () => openPhieuSheet(bt.dataset.phOpen)));
  const wireFix = (root, list) => $$('[data-qf]', root).forEach((bt) => bt.addEventListener('click', () => { const f = list.find((x) => x.finding_id === bt.dataset.qf); if (f) openQuickFinding(f); }));
  wireFix(sb, p.quick);
  for (const box of $$('[data-load]', sb)) {
    try {
      const j = await api('phieuDetail', { phieu_id: box.dataset.load });
      if (sheetN !== n) return;
      const fs = j.findings || [];
      box.innerHTML = fs.length ? fs.map((f) => finBox(f)).join('') : '<p class="muted small">Không có finding.</p>';
      wire(box); wireFix(box, fs);
    } catch (e) { if (sheetN === n) box.innerHTML = `<p class="bad small">${esc(e.message)}</p>`; }
  }
}
/** Khung 1 finding (checklist hoặc báo nhanh): hạng mục, mô tả, ảnh, khắc phục; nút mở bảng khắc phục */
function finBox(f) {
  const ph = finPhotos(f), fp = parseFixPhotos(f.fix_photos_json);
  const th = (list, alt) => (list.length ? `<div class="thumbs">${list.map((x) => `<img class="thumb" data-fid="${esc(x.file_id)}" data-ph='${esc(JSON.stringify(x))}' alt="${alt}">`).join('')}</div>` : '');
  return `<div class="fcard ${f.fix_status === 'CLOSED' ? 'closed' : ''}">
    <div class="fc-h"><b>${esc(f.item_group || f.item_id || '')}</b>${f.buoi && f.buoi !== 'X' ? ` <span class="pill gray">${esc(buoiLabel(f.buoi))}</span>` : ''}
      <span class="pill ${f.fix_status === 'CLOSED' ? 'ok' : 'bad'}">${f.fix_status === 'CLOSED' ? 'Đã khắc phục' : 'Đang mở'}</span><span class="muted small">${fmtTime(f.reported_at)}</span></div>
    <p>${esc(f.note || '(không mô tả)')}</p>${th(ph, 'Ảnh finding')}
    ${f.fix_note ? `<p class="small"><b>Khắc phục:</b> ${esc(f.fix_note)}${f.closed_at ? ` · ${fmtTime(f.closed_at)}` : ''}</p>` : ''}${fp.length ? `<div class="small"><b>Ảnh khắc phục:</b></div>${th(fp, 'Ảnh khắc phục')}` : ''}
    <div class="row-btns"><button class="btn ghost small" data-qf="${esc(f.finding_id)}" type="button">Chi tiết / khắc phục</button></div></div>`;
}

/* ================= v4.4.0 – KÉO NGANG BẰNG CHUỘT (máy tính) =================
 * Giữ chuột trái trên lịch rồi kéo để cuộn ngang/dọc như kéo trên điện thoại. Kéo quá 6px thì không tính là bấm vào ô. */
function dragPan(el) {
  if (!el || el.dataset.pan) return;
  el.dataset.pan = '1';
  let st = null;
  el.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'mouse' || e.button !== 0 || e.target.closest('input,select,textarea')) return;
    st = { x: e.clientX, y: e.clientY, l: el.scrollLeft, t: el.scrollTop, id: e.pointerId };
    dragPan.moved = false;
  });
  el.addEventListener('pointermove', (e) => {
    if (!st || e.pointerId !== st.id) return;
    const dx = e.clientX - st.x, dy = e.clientY - st.y;
    if (!dragPan.moved && Math.abs(dx) + Math.abs(dy) < 6) return;
    if (!dragPan.moved) { dragPan.moved = true; el.classList.add('panning'); try { el.setPointerCapture(st.id); } catch (err) { /* bỏ qua */ } }
    el.scrollLeft = st.l - dx; el.scrollTop = st.t - dy;
    e.preventDefault();
  });
  const end = () => { if (!st) return; st = null; el.classList.remove('panning'); setTimeout(() => { dragPan.moved = false; }, 0); };
  el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
  // kéo xong thì chặn cú bấm ngay sau đó (không mở nhầm ô)
  el.addEventListener('click', (e) => { if (dragPan.moved) { e.stopPropagation(); e.preventDefault(); } }, true);
}

/** Thẻ 1 phiếu (người được phân công) */
function boardCard(a, opt) {
  const full = opt === 'full';
  const st = STATE[a.state] || STATE.todo;
  const time = a.state === 'finding' && a.first_finding_at ? fmtHM(a.first_finding_at) : a.submitted_at ? fmtHM(a.submitted_at) : '';
  return `<button class="pcard ${st.cls}" data-asg="${esc(a.asg_id)}" type="button" title="${esc(a.full_name + ' · ' + BR[a.branch] + ' · ' + stateText(a))}">
    <div class="pc-top"><span class="tag ${a.branch === 'SAG' ? 'sag' : 'atv'}">${BR[a.branch]}</span>${full && a.zone ? `<span class="small">${esc(zoneLabel(a.zone))}</span>` : ''}${full && isP1() ? `<span class="small muted">${esc(teamName(a.team))}</span>` : ''}${time ? `<span class="pc-time">${time}</span>` : ''}</div>
    <div class="pc-name">${esc(a.full_name)}</div>
    <div class="pc-state">${esc(stateText(a))}</div></button>`;
}
function bindBoardCards(root, quickList) {
  $$('[data-asg]', root).forEach((b) => b.addEventListener('click', () => openPhieuSheet(b.dataset.asg)));
  const ql = quickList || [];
  $$('[data-fq]', root).forEach((b) => b.addEventListener('click', () => { const f = ql.find((x) => x.finding_id === b.dataset.fq); if (f) openQuickFinding(f); }));
}

/** Chi tiết 1 phiếu: kết quả từng mục, finding + ảnh, khắc phục, mở lại phiếu */
async function openPhieuSheet(pid, fresh) {
  openSheet({ title: 'Phiếu kiểm tra', meta: 'Đang tải…', body: '<p class="muted">Đang tải…</p>', wide: true });
  const n = sheetN;
  try { await cached('phieuDetail', { phieu_id: pid }, (j) => { if (sheetN === n) drawPhieuSheet(pid, j); }, { slot: 'phieuSheet', box: '#sheetBody', fresh: !!fresh }); } catch (e) { if (sheetN === n) $('#sheetBody').innerHTML = `<p class="bad">${esc(e.message)}</p>`; }
}
function drawPhieuSheet(pid, j) {
  if (!$('#sheet').classList.contains('open')) return;
  const a = j.assignment;
  const items = itemsOf(a.branch, a.team);
  const R = {};
  (j.records || []).forEach((r) => { r.buoi = r.buoi || 'X'; R[r.item_id + '_' + r.buoi] = r; });
  // dùng chung mô hình với màn chấm (checklist.js): mỗi mục một dòng, cột sáng / chiều; phiếu 4.9 – 4.17 thì từng việc theo phần của ca
  const model = buildModel({ asg: a, started_at: a.started_at }, items, R);
  const known = new Set(model.phases.flatMap(linesOf).map((l) => l.id + '_' + l.b));
  const gone = Object.keys(R).filter((k) => R[k].status && !known.has(k)).map((k) => R[k]); // việc đã bỏ khỏi danh mục
  const isMine = S.user.vaeco_id === a.vaeco_id;
  // Mở lại phiếu: đang trong ngày thì như cũ; qua ngày thì cần máy chủ 4.20 và sổ tháng chưa đóng (phiếu hôm qua luôn được)
  const nop = a.status === 'submitted', qua = dayState(a) === 'past', mayMoi = verGte(S.master.version, '4.20.0');
  const lamBu = !nop && qua && !a.first_submitted_at && (!a.reopened_at || !!a.lam_bu_at) && verGte(S.master.version, '4.22.0'); // quên nộp: mở để làm bù
  const coMoLai = canReopen(a.team) && (nop || lamBu || (qua && !!a.reopened_at)) && (!qua || mayMoi);
  const soDong = qua && a.shift_date.slice(0, 7) < ymd().slice(0, 7) && a.shift_date < addDays(ymd(), -1);
  const cell = (r) => { const st = r ? r.status : ''; return `<td class="${st === 'FINDING' ? 'c-f' : st === 'NIL' ? 'c-n' : 'c-e'}">${st === 'FINDING' ? 'Không đạt' : st === 'NIL' ? 'Đạt' : '–'}</td>`; };
  const ses = mainPhases(model), ex = model.phases.filter((p) => p.extra).flatMap((p) => p.groups).filter((g) => g.lines.some((l) => recOf(l, R).status));
  const mucRow = (it, ls) => `<tr><td>${it.stt ? it.stt + '. ' : ''}${esc(it.group)}</td>${ses.map((_, k) => (ls[k] ? cell(recOf(ls[k], R)) : '<td></td>')).join('')}</tr>`;
  const finHtml = (j.findings || []).map((f) => {
    const can = canFixFinding(f);
    const photos = finPhotos(f);
    return `<div class="fcard ${f.fix_status === 'CLOSED' ? 'closed' : ''}" data-fid="${esc(f.finding_id)}">
      <div class="fc-h"><b>${esc(f.item_group || f.item_id)}</b>${f.buoi && f.buoi !== 'X' ? ` <span class="pill gray">${esc(buoiLabel(f.buoi))}</span>` : ''}
        <span class="pill ${f.fix_status === 'CLOSED' ? 'ok' : 'bad'}">${f.fix_status === 'CLOSED' ? 'Đã khắc phục' : 'Đang mở'}</span>
        <span class="muted small">${fmtTime(f.reported_at)}</span></div>
      <p>${esc(f.note || '(không mô tả)')}</p>
      ${photos.length ? `<div class="thumbs">${photos.map((p) => `<img class="thumb" data-fid="${esc(p.file_id)}" data-ph='${esc(JSON.stringify(p))}' alt="Ảnh finding">`).join('')}</div>` : ''}
      ${f.fix_note ? `<p class="small"><b>Khắc phục:</b> ${esc(f.fix_note)}${f.closed_at ? ` · ${fmtTime(f.closed_at)} · ${esc(userName(f.closed_by))}` : ''}</p>` : ''}
      ${(() => { const fp = parseFixPhotos(f.fix_photos_json); return fp.length ? `<div class="small"><b>Ảnh khắc phục:</b></div><div class="thumbs">${fp.map((p) => `<img class="thumb" data-fid="${esc(p.file_id)}" data-ph='${esc(JSON.stringify(p))}' alt="Ảnh khắc phục">`).join('')}</div>` : ''; })()}
      ${can ? `<div class="row-btns">${f.fix_status === 'CLOSED' ? '<button class="btn ghost small" data-fx="OPEN" type="button">Mở lại finding</button>'
        : micWrap('<textarea class="input fx-note" rows="2" maxlength="1000" placeholder="Nội dung khắc phục (không bắt buộc)"></textarea>') + '<button class="btn primary small" data-fx="CLOSED" type="button">Đã khắc phục</button>'}</div>` : ''}
    </div>`;
  }).join('');
  $('#sheetTitle').textContent = `${BR[a.branch]} · ${a.full_name}`;
  $('#sheetMeta').textContent = `${DOW[isoDow(a.shift_date)]} ${fmtDate(a.shift_date)} · ${teamName(a.team)}${viTriLabel(a) ? ' · ' + viTriLabel(a) : ''}`;
  $('#sheetBody').innerHTML = `
    <div class="kv">
      <div><span>Trạng thái</span><b class="${a.state === 'finding' ? 'bad' : a.state === 'good' ? 'ok-text' : ''}">${esc(stateText(a))}</b></div>
      <div><span>Tiến độ</span><b>${a.done}/${a.total || '?'}</b></div>
      <div><span>Nộp lúc</span><b>${a.submitted_at ? fmtTime(a.submitted_at) : '—'}</b></div>
      <div><span>Ca làm</span><b>${esc(a.work_code || '—')}</b></div>
    </div>
    ${a.co && a.co.length ? `<p class="small">Cùng kiểm tra: ${a.co.map((x) => esc(x.full_name)).join(', ')}</p>` : ''}
    ${!nop && dangMoLai(a) ? `<p class="small"><b>${a.lam_bu_at ? 'Đang mở để làm bù' : 'Đang mở lại'}:</b> ${esc(userName(a.reopened_by))} mở lúc ${fmtTime(a.reopened_at)}, ${esc(a.full_name)} ${a.lam_bu_at ? 'nộp' : 'nộp lại'} trước ${fmtTime(a.reopen_until)}.</p>` : ''}
    ${a.lam_bu_at && (nop || !dangMoLai(a)) ? `<p class="small"><span class="pill warn">Làm bù</span> Phiếu không nộp đúng ngày. ${esc(userName(a.lam_bu_by))} mở cho làm bù lúc ${fmtTime(a.lam_bu_at)}${nop ? '' : ', đã hết hạn mà chưa nộp'}.</p>` : ''}
    ${coMoLai && soDong ? '<p class="small muted">Sổ tháng này đã đóng nên không mở lại phiếu được. Finding mới thì ghi bằng Báo nhanh.</p>' : ''}
    ${finHtml ? `<h3>Finding</h3>${finHtml}` : ''}
    <h3>Kết quả từng mục</h3>
    <div class="tbl-wrap"><table class="tbl res-tbl">${model.one ? `<thead><tr><th>Mục kiểm tra</th>${ses.map((p) => `<th>${BUOI_COT[p.key] || 'Kết quả'}</th>`).join('')}</tr></thead>
      <tbody>${ses.length ? ses[0].groups.map((g, i) => mucRow(g.it, ses.map((p) => p.groups[i].lines[0]))).join('') : ''}${ex.length ? `<tr class="res-ph"><th colspan="${ses.length + 1}">${PHASES.P}</th></tr>${ex.map((g) => mucRow(g.it, g.lines)).join('')}` : ''}</tbody>`
    : `<thead><tr><th>Việc kiểm tra</th><th>Kết quả</th></tr></thead>
      ${model.phases.filter((p) => !p.extra || linesOf(p).some((l) => (recOf(l, R)).status)).map((p) => `<tbody><tr class="res-ph"><th>${esc(p.name)}</th><th>${countOf(linesOf(p), R).done}/${linesOf(p).length}</th></tr>
        ${p.groups.map((g) => `<tr class="res-g"><td colspan="2">${g.it.stt ? g.it.stt + '. ' : ''}${esc(g.it.group)}</td></tr>${g.lines.map((l) => `<tr><td>${esc(l.text)}</td>${cell(recOf(l, R))}</tr>`).join('')}`).join('')}</tbody>`).join('')}`}
      ${gone.length ? `<tbody><tr class="res-ph"><th colspan="${model.one ? ses.length + 1 : 2}">Mục khác</th></tr>${gone.map((r) => `<tr><td>${esc(r.item_group || r.item_id)}${buoiLabel(r.buoi) ? ' · ' + esc(buoiLabel(r.buoi)) : ''}</td>${cell(r)}${model.one && ses.length > 1 ? '<td></td>' : ''}</tr>`).join('')}</tbody>` : ''}</table></div>`;
  $('#sheetFoot').innerHTML = [
    isMine ? '<button class="btn primary" id="psOpen" type="button">Mở checklist</button>' : '',
    coMoLai && !soDong ? `<button class="btn outline" id="psReopen" type="button">${lamBu ? 'Mở để làm bù' : 'Mở lại phiếu'}</button>` : '',
    '<button class="btn ghost" data-close-s="1" type="button">Đóng</button>',
  ].join('');
  $('#sheetFoot').classList.remove('hidden');
  hydrateThumbs($('#sheetBody'));
  $$('#sheetBody img[data-ph]').forEach((img) => img.addEventListener('click', () => openViewer(JSON.parse(img.dataset.ph))));
  $('#sheetFoot [data-close-s]').addEventListener('click', closeSheet);
  const op = $('#psOpen');
  if (op) op.addEventListener('click', () => { closeSheet(); openDeployDate(a.shift_date, a.branch); });
  const ro = $('#psReopen');
  if (ro) ro.addEventListener('click', async () => {
    if (mayMoi && !(await confirmBox(lamBu ? `Mở phiếu ngày ${fmtDate(a.shift_date)} để ${a.full_name} làm bù? Phiếu phải được ký nộp trong 24 giờ và sẽ ghi là làm bù, kèm tên bạn là người mở.`
      : `Mở lại phiếu để ${a.full_name} kiểm tra lại và ghi thêm finding? Phiếu phải được ký nộp lại trong 24 giờ.`, lamBu ? 'Mở để làm bù' : 'Mở lại phiếu'))) { openPhieuSheet(pid); return; }
    ro.disabled = true;
    try { await api('reopenPhieu', { phieu_id: pid }); toast(lamBu ? `Đã mở – ${a.full_name} làm bù được trong 24 giờ` : `Đã mở lại – ${a.full_name} ghi thêm finding được`, 'ok'); openPhieuSheet(pid, true); refreshAfterChange(); } catch (e) { ro.disabled = false; toast(e.message, 'err'); }
  });
  $$('#sheetBody [data-fx]').forEach((b) => b.addEventListener('click', async () => {
    const fid = b.closest('[data-fid]').dataset.fid;
    const ni = b.parentElement.querySelector('.fx-note');
    const note = ni ? ni.value.trim() : undefined;
    b.disabled = true;
    try { await api('updateFinding', { finding_id: fid, fix_status: b.dataset.fx, fix_note: note }); toast(b.dataset.fx === 'CLOSED' ? 'Đã đóng finding' : 'Đã mở lại finding', 'ok'); openPhieuSheet(pid, true); refreshAfterChange(); }
    catch (e) { b.disabled = false; toast(e.message, 'err'); }
  }));
}
function refreshAfterChange() {
  if (S.view === 'info') loadBoard(true);
  else if (S.view === 'deploy' && !S.dep.date && typeof renderMonitor === 'function') renderMonitor(true);
  else if (S.view === 'lookup' && typeof runLookup === 'function') runLookup();
}

/* ================= v4.5.0 – Ô TRỐNG: "CHƯA PHÂN" HAY "KHÔNG ÁP DỤNG" (ý anh Sơn, 12/2026) =================
 * Ô đội × ngày không có phân công nào có 2 trường hợp:
 *  - Chưa phân: ô cam (từ hôm nay + 2 ngày trở về trước); ngày xa hơn chỉ chữ xám.
 *  - Không áp dụng: đội xác nhận (không có tàu bay, đội nghỉ, khác + ghi chú) → ô xanh / xám ghi lý do, các ngày liền nhau cùng lý do gộp làm một (v4.16).
 * P1 đánh dấu mọi đội; P2/P3 đội mình quản lý. Máy chủ chưa có lệnh setNA (j.na không có) → chỉ hiện "Chưa phân", không cho đánh dấu. */
const NA_REASONS = ['Không có tàu bay', 'Đội nghỉ', 'Khác'];
const canNA = (team) => !!S.user && (isP1() || ((S.user.role === 'P2' || S.user.role === 'P3') && myTeams().includes(team)));
const naAttr = (j, t, date) => (j.na && canNA(t.code) ? `data-na="${esc(t.code + '|' + date)}"` : 'disabled');
/** Ô màu có hình minh họa ("Chưa phân" / "Không áp dụng"). Hình chỉ hiện khi hàng đủ cao (container query trong styles.css) */
const fillBox = (kind, icon, pic, txt, more = '') => `<div class="fil ${kind}">${svgIc('song', 'fil-w')}${svgIc(pic, 'fil-p')}<div class="fil-h"><span>${icon}<b>${esc(txt)}</b></span>${more}</div></div>`;
const NA_KIND = { 'Không có tàu bay': ['nofly', 'cheo', 'bay'], 'Đội nghỉ': ['rest', 'nghi', 'giuong'] };
/** "Không áp dụng" của một hay nhiều ngày liền nhau; mỗi ngày một nút trong suốt để sửa đúng ngày đó */
function naBar(j, t, days) {
  const na = j.na[t.code + '|' + days[0].date];
  const txt = na.reason === 'Khác' && na.note ? na.note : na.reason + (na.note ? ' · ' + na.note : '');
  const [kind, ic, pic] = NA_KIND[na.reason] || ['other', 'loa', 'loa'];
  const tip = (d) => { const m = j.na[t.code + '|' + d.date]; const who = [m.by_name, m.at ? fmtTime(m.at) : ''].filter(Boolean).join(' · '); return `${fmtDate(d.date)} – Không áp dụng: ${txt}${who ? ' (' + who + ')' : ''}`; };
  return fillBox(kind + (days.length > 1 ? ' dai' : ''), svgIc(ic), pic, txt, days.length > 1 && canNA(t.code) ? svgIc('mui', 'fil-m') : '')
    + `<div class="na-days">${days.map((d) => `<button type="button" ${naAttr(j, t, d.date)} title="${esc(tip(d))}" aria-label="${esc(tip(d))}"></button>`).join('')}</div>`;
}
/** Ô chưa có ai: alone = cả ô trống (tô màu cả ô), không thì chỉ là dải chữ phía trên thẻ người báo nhanh */
function emptyDay(j, t, d, alone) {
  const na = j.na && j.na[t.code + '|' + d.date]; // ngày "Không áp dụng" nhưng có người báo nhanh
  if (na) return `<div class="na-one">${naBar(j, t, [d])}</div>`;
  const a = naAttr(j, t, d.date), today = ymd();
  const near = d.date <= addDays(today, 2);
  return `<button class="un-day ${alone ? 'full' : ''}" type="button" ${a} ${a === 'disabled' ? '' : 'title="Bấm nếu đội không áp dụng ngày này"'}>${near ? fillBox('un', svgIc('nhom'), d.date < today ? 'bang' : 'nhom', 'Chưa phân') : '<span class="un-far">Chưa phân</span>'}</button>`;
}
/** Các ngày trống liền sau (cùng đội, chưa phân, chưa đánh dấu) – để đánh dấu một lần cho cả đợt nghỉ */
function naRest(team, date) {
  const j = INFO.data, out = [];
  const i = j.days.findIndex((d) => d.date === date);
  for (let x = i + 1; x < j.days.length; x++) {
    const k = team + '|' + j.days[x].date;
    if ((j.cells[k] || []).some((c) => !c.quick)) break;
    if (!j.na[k]) out.push(j.days[x].date);
  }
  return out;
}
function openNA(k) {
  const j = INFO.data;
  if (!j || !j.na) return;
  const [team, date] = k.split('|');
  const tName = (j.teams.find((t) => t.code === team) || {}).name || team;
  const na = j.na[k];
  const rest = na ? [] : naRest(team, date);
  const meta = `${tName} · ${DOW_S[isoDow(date)]} ${fmtDate(date)}` + (na && na.by_name ? ` · ${na.by_name} đánh dấu${na.at ? ' lúc ' + fmtTime(na.at) : ''}` : '');
  openSheet({
    title: na ? 'Sửa "Không áp dụng"' : 'Đánh dấu "Không áp dụng"', meta,
    body: `<p class="muted small">Đội xác nhận ngày này không cần kiểm tra. Ô trên lịch sẽ hiện xám kèm lý do thay vì "Chưa phân".</p>
      <div class="na-opts">${NA_REASONS.map((r) => `<label class="na-opt"><input type="radio" name="naR" value="${esc(r)}" ${na && na.reason === r ? 'checked' : ''}> ${esc(r)}</label>`).join('')}</div>
      ${micWrap(`<textarea class="input na-note" id="naNote" maxlength="200" rows="2" placeholder="Ghi chú thêm (bắt buộc khi chọn Khác)">${esc(na ? na.note || '' : '')}</textarea>`)}
      ${rest.length ? `<label class="na-rest"><input type="checkbox" id="naRest"> <span>Áp dụng luôn cho ${rest.length} ngày trống liền sau (đến ${fmtDate(rest[rest.length - 1])})</span></label>` : ''}
      <p class="bad small" id="naErr"></p>`,
    foot: `${na ? '<button class="btn outline na-del" id="naDel" type="button">Bỏ đánh dấu</button>' : ''}<button class="btn ghost" data-close-s="1" type="button">Hủy</button><button class="btn primary" id="naSave" type="button">Lưu</button>`,
  });
  $$('#sheetFoot [data-close-s]').forEach((b) => b.addEventListener('click', closeSheet));
  $('#naSave').addEventListener('click', () => {
    const r = ($('input[name="naR"]:checked') || {}).value;
    const note = $('#naNote').value.trim();
    if (!r) { $('#naErr').textContent = 'Chọn một lý do.'; return; }
    if (r === 'Khác' && !note) { $('#naErr').textContent = 'Chọn "Khác" thì ghi rõ lý do.'; $('#naNote').focus(); return; }
    const dates = [date].concat($('#naRest') && $('#naRest').checked ? rest : []);
    saveNA(team, dates, { reason: r, note }, `Đã đánh dấu ${dates.length} ngày "Không áp dụng – ${r}"`);
  });
  if (na) $('#naDel').addEventListener('click', () => saveNA(team, [date], { clear: true }, 'Đã bỏ đánh dấu – ô trở lại "Chưa phân"'));
}
async function saveNA(team, dates, body, msg) {
  const j = INFO.data;
  const before = {};
  dates.forEach((d) => { before[d] = j.na[team + '|' + d] || null; });
  const btns = $$('#sheetFoot button');
  btns.forEach((b) => { b.disabled = true; });
  try {
    await api('setNA', Object.assign({ team, dates }, body));
  } catch (e) {
    btns.forEach((b) => { b.disabled = false; });
    const m = /Lệnh không hỗ trợ/.test(e.message) ? 'Máy chủ chưa cập nhật bản có "Không áp dụng" – cần triển khai lại Apps Script.' : e.message;
    if ($('#naErr')) $('#naErr').textContent = m; else toast(m, 'err');
    return;
  }
  const na = Object.assign({}, j.na);
  dates.forEach((d) => {
    const k = team + '|' + d;
    na[k] = body.clear ? null : { reason: body.reason, note: body.note || '', by: S.user.vaeco_id, by_name: S.user.full_name, at: new Date().toISOString() };
    if (!na[k]) Reflect.deleteProperty(na, k);
  });
  j.na = na;
  closeSheet();
  drawBoard(j);
  naUndoBar(msg, () => undoNA(team, before));
  loadBoard(true);
}
/** Hoàn tác: trả từng ngày về trạng thái trước (bỏ đánh dấu, hoặc đặt lại lý do cũ) */
async function undoNA(team, before) {
  try {
    const clear = Object.keys(before).filter((d) => !before[d]);
    if (clear.length) await api('setNA', { team, dates: clear, clear: true });
    for (const d of Object.keys(before).filter((x) => before[x])) await api('setNA', { team, dates: [d], reason: before[d].reason, note: before[d].note || '' });
    toast('Đã hoàn tác');
  } catch (e) { toast(e.message, 'err'); }
  loadBoard(true);
}
function naUndoBar(msg, undo) {
  let bar = $('#naUndo');
  if (!bar) { bar = document.createElement('div'); bar.id = 'naUndo'; bar.className = 'na-undo'; bar.setAttribute('role', 'status'); document.body.appendChild(bar); }
  bar.innerHTML = `<span>${esc(msg)}</span><button type="button">Hoàn tác</button>`;
  bar.classList.add('show');
  clearTimeout(naUndoBar.t);
  naUndoBar.t = setTimeout(() => bar.classList.remove('show'), 7000);
  $('button', bar).addEventListener('click', () => { bar.classList.remove('show'); undo(); }, { once: true });
}
