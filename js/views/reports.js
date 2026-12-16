/* TRA CỨU · THỐNG KÊ · XUẤT CSV */
'use strict';

const RP = {
  l: { date_from: null, date_to: null, team: null, to: '', branch: '', state: '', vaeco_id: '' }, lRows: null, lTotal: 0,
  s: { date_from: null, date_to: null, team: null, to: '', branch: '' }, sData: null,
};
function toOptions(team, sel) {
  const tos = team && team !== 'ALL' ? (teamInfo(team).to_list || []) : uniq((S.master.teams || []).flatMap((t) => t.to_list || []));
  const list = tos.length ? tos : (S.master.zones || []).map((z) => z.to);
  return `<option value="">Tất cả tổ</option>${list.map((t) => `<option value="${esc(t)}" ${t === sel ? 'selected' : ''}>${esc(toLabel('', t))}</option>`).join('')}`;
}
const branchOptions = (sel) => `<option value="">SAG + ATVSLĐ</option><option value="SAG" ${sel === 'SAG' ? 'selected' : ''}>SAG</option><option value="ATVSLD" ${sel === 'ATVSLD' ? 'selected' : ''}>ATVSLĐ</option>`;
const netMsg = (e) => (e.kind === 'OFFLINE' || e.kind === 'NETWORK' ? 'Cần có mạng để xem dữ liệu' : e.message);

/* ================= TRA CỨU ================= */
RENDER.lookup = function () {
  const L = RP.l;
  L.date_to = L.date_to || ymd();
  L.date_from = L.date_from || addDays(L.date_to, -6);
  L.team = L.team || (isP1() ? 'ALL' : S.user.team);
  $('#view-lookup').innerHTML = `
    <div class="page-head"><div><h1>Tra cứu</h1><p class="muted small">Tìm phiếu kiểm tra theo ngày, đội, tổ, nhánh, trạng thái hoặc người kiểm tra.</p></div></div>
    <form id="lkForm" class="card">
      <div class="grid3">
        <label class="field"><span>Từ ngày</span><input type="date" class="input" id="lkFrom" value="${L.date_from}"></label>
        <label class="field"><span>Đến ngày</span><input type="date" class="input" id="lkTo" value="${L.date_to}"></label>
        <label class="field"><span>Đội</span>${teamSelect('lkTeam', L.team)}</label>
        <label class="field"><span>Tổ / Zone</span><select class="input" id="lkZone">${toOptions(L.team, L.to)}</select></label>
        <label class="field"><span>Nhánh</span><select class="input" id="lkBr">${branchOptions(L.branch)}</select></label>
        <label class="field"><span>Trạng thái</span><select class="input" id="lkSt">
          ${[['', 'Tất cả'], ['submitted', 'Đã nộp'], ['open', 'Chưa nộp'], ['finding', 'Có finding']].map(([k, l]) => `<option value="${k}" ${L.state === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
        <label class="field span2"><span>Người kiểm tra (mã VAE hoặc tên)</span><input class="input" id="lkId" value="${esc(L.vaeco_id)}" placeholder="VAE0… hoặc tên"></label>
      </div>
      <div class="row-btns"><button class="btn primary" type="submit">Tra cứu</button><button class="btn outline" id="lkCsv" type="button">Xuất CSV</button></div>
    </form>
    <div id="lkRes">${RP.lRows ? lookupList() : ''}</div>`;
  if (isP1()) $('#lkTeam').addEventListener('change', (e) => { $('#lkZone').innerHTML = toOptions(e.target.value, ''); });
  $('#lkForm').addEventListener('submit', (e) => { e.preventDefault(); readLookupForm(); runLookup(); });
  $('#lkCsv').addEventListener('click', () => { readLookupForm(); exportCsv('phieu', RP.l); });
  bindBoardCards($('#lkRes'));
  if (!RP.lRows) runLookup();
};
function readLookupForm() {
  Object.assign(RP.l, { date_from: $('#lkFrom').value, date_to: $('#lkTo').value, team: $('#lkTeam').value, to: $('#lkZone').value,
    branch: $('#lkBr').value, state: $('#lkSt').value, vaeco_id: $('#lkId').value.trim() });
}
async function runLookup() {
  const box = $('#lkRes');
  if (!box) return;
  box.innerHTML = '<p class="muted">Đang tra cứu…</p>';
  try {
    const j = await api('lookup', RP.l);
    RP.lRows = j.rows; RP.lTotal = j.total;
    box.innerHTML = lookupList();
    bindBoardCards(box);
  } catch (e) { box.innerHTML = `<p class="bad">${esc(netMsg(e))}</p>`; }
}
function lookupList() {
  const rows = RP.lRows || [];
  if (!rows.length) return '<div class="empty"><p>Không có phiếu phù hợp.</p></div>';
  const byDate = {};
  rows.forEach((r) => { (byDate[r.shift_date] = byDate[r.shift_date] || []).push(r); });
  return `<p class="small muted">${RP.lTotal} phiếu${RP.lTotal > rows.length ? ` (hiển thị ${rows.length})` : ''} · bấm vào phiếu để xem chi tiết</p>`
    + Object.keys(byDate).sort().reverse().map((d) => `<h3 class="sec-title">${DOW[isoDow(d)]} ${fmtDate(d)}</h3><div class="mon-grid">${byDate[d].map((c) => boardCard(c, 'full')).join('')}</div>`).join('');
}

/* ================= THỐNG KÊ ================= */
RENDER.stats = function () {
  const F = RP.s;
  F.date_to = F.date_to || ymd();
  F.date_from = F.date_from || ymd().slice(0, 8) + '01';
  F.team = F.team || (isP1() ? 'ALL' : S.user.team);
  $('#view-stats').innerHTML = `
    <div class="page-head"><div><h1>Thống kê</h1><p class="muted small">Tỉ lệ NIL / FINDING, tiến độ nộp phiếu và khắc phục finding.</p></div></div>
    <form id="stForm" class="card">
      <div class="grid3">
        <label class="field"><span>Từ ngày</span><input type="date" class="input" id="stFrom" value="${F.date_from}"></label>
        <label class="field"><span>Đến ngày</span><input type="date" class="input" id="stTo" value="${F.date_to}"></label>
        <label class="field"><span>Đội</span>${teamSelect('stTeam', F.team)}</label>
        <label class="field"><span>Tổ / Zone</span><select class="input" id="stZone">${toOptions(F.team, F.to)}</select></label>
        <label class="field"><span>Nhánh</span><select class="input" id="stBr">${branchOptions(F.branch)}</select></label>
      </div>
      <div class="row-btns">
        <button class="btn primary" type="submit">Xem thống kê</button>
        <button class="btn ghost small" type="button" data-q="7">7 ngày</button>
        <button class="btn ghost small" type="button" data-q="m">Tháng này</button>
        <button class="btn ghost small" type="button" data-q="pm">Tháng trước</button>
      </div>
    </form>
    <div id="stRes"><p class="muted">Đang tải…</p></div>`;
  if (isP1()) $('#stTeam').addEventListener('change', (e) => { $('#stZone').innerHTML = toOptions(e.target.value, ''); });
  $('#stForm').addEventListener('submit', (e) => { e.preventDefault(); readStatsForm(); runStats(); });
  $$('#stForm [data-q]').forEach((b) => b.addEventListener('click', () => {
    const t = ymd();
    if (b.dataset.q === '7') { $('#stFrom').value = addDays(t, -6); $('#stTo').value = t; }
    else if (b.dataset.q === 'm') { $('#stFrom').value = t.slice(0, 8) + '01'; $('#stTo').value = t; }
    else { const d = new Date(t.slice(0, 8) + '01T12:00:00'); d.setDate(0); $('#stTo').value = ymd(d); $('#stFrom').value = ymd(d).slice(0, 8) + '01'; }
    readStatsForm(); runStats();
  }));
  readStatsForm();
  runStats();
};
function readStatsForm() {
  Object.assign(RP.s, { date_from: $('#stFrom').value, date_to: $('#stTo').value, team: $('#stTeam').value, to: $('#stZone').value, branch: $('#stBr').value });
}
async function runStats() {
  const box = $('#stRes');
  box.innerHTML = '<p class="muted">Đang tải…</p>';
  try { await cached('stats', Object.assign({}, RP.s), drawStats, { slot: 'stats', box: '#stRes' }); } catch (e) { if ($('#stRes')) $('#stRes').innerHTML = `<p class="bad">${esc(netMsg(e))}</p>`; }
}
function drawStats(j) {
  const box = $('#stRes');
  if (!box) return;
  RP.sData = j;
  const k = j.kpi;
  const tile = (label, val, sub, cls = '') => `<div class="kpi ${cls}"><span>${label}</span><b>${val}</b>${sub ? `<small>${sub}</small>` : ''}</div>`;
  box.innerHTML = `
    <p class="small muted">${fmtDate(j.from)} → ${fmtDate(j.to)}</p>
    <div class="kpis">
      ${tile('Phiếu được phân công', k.phieu, `${k.submitted} đã nộp · ${k.todo} chưa làm`)}
      ${tile('Tỉ lệ nộp', pct(k.phieu ? k.submitted / k.phieu : null), '')}
      ${tile('Tỉ lệ NIL FINDING', pct(k.compliance), `${k.nil} NIL · ${k.finding} FINDING`, 'ok')}
      ${tile('Finding đang mở', k.open, `${k.closed}/${k.findings} đã khắc phục (${pct(k.closure)})`, k.open ? 'bad' : '')}
    </div>
    <div class="card"><h3>Tiến độ nộp phiếu theo ngày</h3><div id="bdNgay"></div></div>
    <div class="grid-2">
      <div class="card"><h3>Finding theo ngày</h3><div id="bdFNgay"></div></div>
      <div class="card"><h3>Tỉ lệ nộp theo tổ</h3><p class="small muted">Tổ nộp ít nhất ở trên cùng.</p>${BD.ngang(j.tos.filter((t) => t.phieu).sort((a, c) => a.submitted / a.phieu - c.submitted / c.phieu).map((t) => ({ label: teamName(t.team) + ' · ' + t.to, value: t.phieu ? t.submitted / t.phieu : 0, tip: `${t.submitted}/${t.phieu} phiếu đã nộp` })), { max: 1, fmt: (r) => pct(r.value) })}</div>
      <div class="card"><h3>Hạng mục hay có finding</h3>${BD.ngang(j.items.slice(0, 10).map((t) => ({ label: (t.group || t.item_id) + ' · ' + (BR[t.branch] || t.branch), value: t.findings, part: t.open, tip: `${t.findings} finding, ${t.open} đang mở` })), { fmt: (r) => r.part ? `${r.value} <small class="bad">(${r.part} mở)</small>` : r.value, legend: [['bd-ok', 'Đã khắc phục'], ['bd-f', 'Đang mở']] })}</div>
      <div class="card"><h3>Theo tổ – bảng chi tiết</h3>${tbl(['Đội', 'Tổ', 'Phiếu', 'Đã nộp', 'NIL', 'FINDING'], j.tos.map((t) => [esc(teamName(t.team)), esc(t.to), t.phieu, t.submitted, t.nil, t.finding ? `<b class="bad">${t.finding}</b>` : 0]))}</div>
      <div class="card"><h3>Hạng mục – bảng chi tiết</h3>${tbl(['Nhánh', 'Hạng mục', 'Finding', 'Đang mở'], j.items.slice(0, 15).map((t) => [BR[t.branch] || t.branch, esc(t.group || t.item_id), t.findings, t.open ? `<b class="bad">${t.open}</b>` : 0]))}</div>
      <div class="card"><h3>Theo người kiểm tra</h3>${tbl(['Người', 'Tổ', 'Phiếu', 'Đã nộp', 'FINDING'], j.people.slice(0, 40).map((p) => [`${esc(p.full_name)}<br><small class="muted">${esc(p.vaeco_id)}</small>`, esc(p.to), p.phieu, p.submitted, p.finding]))}</div>
    </div>
    <div class="card"><h3>Finding đang mở</h3>
      ${j.open.length ? `<div class="f-list">${j.open.map((f) => `<button class="f-row" ${f.phieu_id ? `data-asg="${esc(f.phieu_id)}"` : `data-fq="${esc(f.finding_id)}"`} type="button">
        <span class="tag ${f.branch === 'SAG' ? 'sag' : 'atv'}">${BR[f.branch]}</span>
        <span>${f.phieu_id ? '' : '<span class="pill bad">Báo nhanh</span> '}<b>${esc(f.item_group || f.item_id)}</b> · ${esc(String(f.note || '').slice(0, 140))}<br>
        <small class="muted">${fmtDate(f.shift_date)}${f.buoi && f.buoi !== 'X' ? (f.buoi === 'S' ? ' sáng' : ' chiều') : ''} · ${esc(teamName(f.team))}${f.zone ? ' · ' + esc(zoneLabel(f.zone)) : f.to ? ' · ' + esc(toLabel(teamInfo(f.team).to_rule, f.to)) : ''} · ${esc(f.reported_name || f.reported_by)}</small></span></button>`).join('')}</div>`
        : '<p class="ok-text">Không có finding đang mở.</p>'}</div>
    <div class="card"><h3>Xuất dữ liệu (CSV, mở bằng Excel)</h3><div class="row-btns">
      <button class="btn outline" data-x="phieu" type="button">Danh sách phiếu</button>
      <button class="btn outline" data-x="findings" type="button">Finding</button>
      <button class="btn outline" data-x="ketqua" type="button">Kết quả từng mục</button></div></div>`;
  drawDayCharts(j);
  bindBoardCards(box, j.open);
  $$('#stRes [data-x]').forEach((b) => b.addEventListener('click', () => exportCsv(b.dataset.x, RP.s)));
}
/** Biểu đồ theo ngày vẽ theo bề rộng thật của thẻ (chữ không bị co nhỏ trên điện thoại); vẽ lại khi xoay / đổi cỡ màn. */
function drawDayCharts(j) {
  const a = $('#bdNgay'), b = $('#bdFNgay');
  if (!a || !b) return;
  a.innerHTML = BD.ngay(j.days, Math.max(280, a.clientWidth));
  b.innerHTML = BD.findingNgay(j.days, Math.max(280, b.clientWidth));
}
window.addEventListener('resize', () => { clearTimeout(drawDayCharts.t); drawDayCharts.t = setTimeout(() => { if (RP.sData && $('#bdNgay')) drawDayCharts(RP.sData); }, 200); });
function tbl(head, rows) {
  if (!rows.length) return '<p class="muted">Chưa có dữ liệu.</p>';
  return `<div class="tbl-wrap"><table class="tbl"><thead><tr>${head.map((h) => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
}

async function exportCsv(kind, f) {
  toast('Đang chuẩn bị file…');
  let j;
  try { j = await api('exportData', Object.assign({}, f, { kind })); } catch (e) { toast(netMsg(e), 'err'); return; }
  const tag = `${f.date_from}_${f.date_to}`;
  if (kind === 'phieu') {
    downloadCsv(`phieu_${tag}.csv`, [['shift_date', 'Ngày'], [(r) => teamName(r.team), 'Đội'], ['branch', 'Nhánh'], ['zone', 'Zone'], ['to', 'Tổ'], ['vaeco_id', 'VAECO ID'], ['full_name', 'Họ tên'],
      ['work_code', 'Ca'], [(r) => (r.status === 'submitted' ? 'Đã nộp' : 'Chưa nộp'), 'Trạng thái'], ['done', 'Đã chấm'], ['total', 'Tổng mục'], ['nil', 'NIL'], ['finding', 'FINDING'], ['open_findings', 'Finding mở'], [(r) => fmtTime(r.submitted_at), 'Nộp lúc']], j.rows);
  } else if (kind === 'findings') {
    downloadCsv(`finding_${tag}.csv`, [['shift_date', 'Ngày'], [(r) => teamName(r.team), 'Đội'], ['branch', 'Nhánh'], ['zone', 'Zone'], ['to', 'Tổ'], [(r) => ({ S: 'Sáng', C: 'Chiều' }[r.buoi] || ''), 'Buổi'],
      ['item_group', 'Hạng mục'], ['note', 'Mô tả'], ['reported_name', 'Người báo'], [(r) => fmtTime(r.reported_at), 'Thời điểm'], [(r) => (r.fix_status === 'CLOSED' ? 'Đã khắc phục' : 'Đang mở'), 'Khắc phục'], ['fix_note', 'Nội dung khắc phục'],
      [(r) => finPhotos(r).length || '', 'Số ảnh'], [(r) => finPhotos(r).map((p) => driveLink(p.file_id)).join('\n'), 'Ảnh (link Drive)'], [(r) => (r.phieu_id ? 'Checklist' : 'Báo nhanh'), 'Nguồn']], j.rows);
  } else {
    downloadCsv(`ket_qua_${tag}.csv`, [['shift_date', 'Ngày'], [(r) => teamName(r.team), 'Đội'], ['branch', 'Nhánh'], ['zone', 'Zone'], ['to', 'Tổ'], ['vaeco_id', 'VAECO ID'], ['full_name', 'Họ tên'],
      ['item_id', 'Mã mục'], ['item_group', 'Hạng mục'], [(r) => ({ S: 'Sáng', C: 'Chiều' }[r.buoi] || ''), 'Buổi'], ['status', 'Kết quả'], ['note', 'Ghi chú'], [(r) => fmtTime(r.updated_at), 'Cập nhật']], j.rows);
  }
  toast(`Đã xuất ${j.rows.length} dòng`, 'ok');
}
