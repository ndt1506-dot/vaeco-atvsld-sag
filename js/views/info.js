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
        <input class="input mx-date" type="date" id="infoDate" value="${INFO.date}" aria-label="Chọn ngày">
        <span class="mx-range" id="mxRange"></span>
      </div>
      <div class="mx-nav">
        ${isP1() ? `<div class="mx-team">${teamSelect('infoTeam', INFO.team)}</div>` : ''}
        <button class="btn outline small" id="infoReload" type="button">Làm mới</button>
      </div>
    </div>
    <div class="legend small mx-legend"><span class="lgd st-good">All good</span><span class="lgd st-finding">Finding</span><span class="lgd st-doing">Đang làm</span><span class="lgd st-todo">Chưa làm</span>
      <span class="tag sag">SAG</span><span class="tag atv">ATVSLĐ</span></div>
    <div id="infoBoard"><p class="muted">Đang tải…</p></div>`;
  const setDate = (d) => { INFO.date = d; $('#infoDate').value = d; loadBoard(); };
  $('#infoDate').addEventListener('change', (e) => setDate(e.target.value || ymd()));
  const shiftMonth = (k) => { const [y, m] = INFO.date.split('-').map(Number); const d = new Date(y, m - 1 + k, 1); return ymd(d); };
  $('#mxPrev').addEventListener('click', () => setDate(shiftMonth(-1)));
  $('#mxNext').addEventListener('click', () => setDate(shiftMonth(1)));
  $('#mxNow').addEventListener('click', () => setDate(ymd()));
  if (isP1()) $('#infoTeam').addEventListener('change', (e) => { INFO.team = e.target.value; loadBoard(); });
  $('#infoReload').addEventListener('click', () => loadBoard(true));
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
  const today = ymd();
  const yday = addDays(today, -1);
  const last = j.days.length ? j.days[j.days.length - 1].date : addDays(j.monday, 6);
  const rng = $('#mxRange');
  if (rng) rng.textContent = j.days.length > 7 ? `Tháng ${j.monday.slice(5, 7)}/${j.monday.slice(0, 4)}` : `${fmtDate(j.monday)} – ${fmtDate(last)}`;
  const cls = (d) => `${d.date === today ? 'today' : ''} ${d.date === yday ? 'yday' : ''} ${d.dow >= 6 ? 'wkend' : ''}`;
  const head = j.days.map((d) => `<th class="${cls(d)}" data-d="${d.date}"><b>${DOW_S[d.dow]}</b><span>${fmtDate(d.date)}</span>${d.date === today ? '<i class="mx-today">Hôm nay</i>' : ''}</th>`).join('');
  const rows = j.teams.map((t) => `<tr><th class="mx-team-h" scope="row">${esc(t.name)}</th>${j.days.map((d) => {
    const cards = j.cells[t.code + '|' + d.date] || [];
    const duty = d.duty[t.code];
    return `<td class="${cls(d)}">${duty ? `<div class="mx-duty">${esc(duty)}</div>` : ''}${cards.map((c) => (c.quick ? quickCard(c) : boardCard(c))).join('')}</td>`;
  }).join('')}</tr>`).join('');
  box.innerHTML = `<div class="mx-wrap"><table class="mx ${j.days.length > 7 ? 'mx-month' : ''}" style="--mx-days:${j.days.length}"><thead><tr><th class="mx-corner">Đội</th>${head}</tr></thead><tbody>${rows}</tbody></table></div>`;
  // cuộn ngang: hôm qua là cột ngày đầu tiên (ngay cạnh cột Đội) → hôm nay là cột thứ 2. Tháng khác: tới ngày đã chọn.
  const w = $('.mx-wrap', box);
  const target = $(`.mx th[data-d="${yday}"]`, box) || $('.mx th.today', box) || $(`.mx th[data-d="${INFO.date}"]`, box);
  const corner = $('.mx-corner', box);
  if (w && target) w.scrollLeft = Math.max(0, target.offsetLeft - (corner ? corner.offsetWidth : 0));
  bindBoardCards(box, Object.values(j.cells).flat().filter((c) => c.quick));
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
  const sess = a.branch === 'SAG' ? ['S', 'C'] : ['X'];
  const R = {};
  (j.records || []).forEach((r) => { R[r.item_id + '_' + (r.buoi || 'X')] = r; });
  const F = {};
  (j.findings || []).forEach((f) => { F[f.record_id] = f; });
  const extraIds = uniq((j.records || []).map((r) => r.item_id)).filter((id) => !items.some((i) => i.item_id === id));
  const allItems = items.concat(extraIds.map((id) => { const r = j.records.find((x) => x.item_id === id); return { item_id: id, stt: '', group: r.item_group, content: '', section: 'daily' }; }));
  const isMine = S.user.vaeco_id === a.vaeco_id;
  const canMgr = isP1() || (S.user.role === 'P2' && myTeams().includes(a.team));
  // v4.2.2: đóng / mở lại finding – P1, P2, P3 của đội (như canManageTeam_ máy chủ); mở lại phiếu vẫn chỉ P1/P2 (canMgr)
  const canFix = isP1() || ((S.user.role === 'P2' || S.user.role === 'P3') && myTeams().includes(a.team));
  const cell = (it, b) => {
    const r = R[it.item_id + '_' + b];
    const s = r ? r.status : '';
    return `<td class="${s === 'FINDING' ? 'c-f' : s === 'NIL' ? 'c-n' : 'c-e'}">${s === 'FINDING' ? 'FINDING' : s === 'NIL' ? 'NIL' : '–'}</td>`;
  };
  const finHtml = (j.findings || []).map((f) => {
    const can = canFix || f.reported_by === S.user.vaeco_id;
    const photos = finPhotos(f);
    return `<div class="fcard ${f.fix_status === 'CLOSED' ? 'closed' : ''}" data-fid="${esc(f.finding_id)}">
      <div class="fc-h"><b>${esc(f.item_group || f.item_id)}</b>${f.buoi && f.buoi !== 'X' ? ` <span class="pill gray">${f.buoi === 'S' ? 'Sáng' : 'Chiều'}</span>` : ''}
        <span class="pill ${f.fix_status === 'CLOSED' ? 'ok' : 'bad'}">${f.fix_status === 'CLOSED' ? 'Đã khắc phục' : 'Đang mở'}</span>
        <span class="muted small">${fmtTime(f.reported_at)}</span></div>
      <p>${esc(f.note || '(không mô tả)')}</p>
      ${photos.length ? `<div class="thumbs">${photos.map((p) => `<img class="thumb" data-fid="${esc(p.file_id)}" data-ph='${esc(JSON.stringify(p))}' alt="Ảnh finding">`).join('')}</div>` : ''}
      ${f.fix_note ? `<p class="small"><b>Khắc phục:</b> ${esc(f.fix_note)}${f.closed_at ? ` · ${fmtTime(f.closed_at)} · ${esc(userName(f.closed_by))}` : ''}</p>` : ''}
      ${(() => { const fp = parseFixPhotos(f.fix_photos_json); return fp.length ? `<div class="small"><b>Ảnh khắc phục:</b></div><div class="thumbs">${fp.map((p) => `<img class="thumb" data-fid="${esc(p.file_id)}" data-ph='${esc(JSON.stringify(p))}' alt="Ảnh khắc phục">`).join('')}</div>` : ''; })()}
      ${can ? `<div class="row-btns">${f.fix_status === 'CLOSED' ? '<button class="btn ghost small" data-fx="OPEN" type="button">Mở lại finding</button>'
        : '<input class="input fx-note" maxlength="1000" placeholder="Nội dung khắc phục (không bắt buộc)"><button class="btn primary small" data-fx="CLOSED" type="button">Đã khắc phục</button>'}</div>` : ''}
    </div>`;
  }).join('');
  $('#sheetTitle').textContent = `${BR[a.branch]} · ${a.full_name}`;
  $('#sheetMeta').textContent = `${DOW[isoDow(a.shift_date)]} ${fmtDate(a.shift_date)} · ${teamName(a.team)}${a.zone ? ' · ' + zoneLabel(a.zone) : a.to ? ' · ' + toLabel(teamInfo(a.team).to_rule, a.to) : ''}`;
  $('#sheetBody').innerHTML = `
    <div class="kv">
      <div><span>Trạng thái</span><b class="${a.state === 'finding' ? 'bad' : a.state === 'good' ? 'ok-text' : ''}">${esc(stateText(a))}</b></div>
      <div><span>Tiến độ</span><b>${a.done}/${a.total || '?'}</b></div>
      <div><span>Nộp lúc</span><b>${a.submitted_at ? fmtTime(a.submitted_at) : '—'}</b></div>
      <div><span>Ca làm</span><b>${esc(a.work_code || '—')}</b></div>
    </div>
    ${a.co && a.co.length ? `<p class="small">Cùng kiểm tra: ${a.co.map((x) => esc(x.full_name)).join(', ')}</p>` : ''}
    ${finHtml ? `<h3>Finding</h3>${finHtml}` : ''}
    <h3>Kết quả từng mục</h3>
    <div class="tbl-wrap"><table class="tbl res-tbl"><thead><tr><th>#</th><th>Hạng mục</th>${sess.map((b) => `<th>${b === 'S' ? 'Sáng' : b === 'C' ? 'Chiều' : 'Kết quả'}</th>`).join('')}</tr></thead>
      <tbody>${allItems.map((it) => `<tr><td>${it.stt || ''}</td><td>${esc(it.group)}${it.section === 'extra' ? ' <span class="muted small">(phát sinh)</span>' : ''}</td>${sess.map((b) => cell(it, b)).join('')}</tr>`).join('')}</tbody></table></div>`;
  $('#sheetFoot').innerHTML = [
    isMine ? '<button class="btn primary" id="psOpen" type="button">Mở checklist</button>' : '',
    canMgr && a.status === 'submitted' && a.shift_date === ymd() ? '<button class="btn outline" id="psReopen" type="button">Mở lại phiếu cho sửa</button>' : '',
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
    try { await api('reopenPhieu', { phieu_id: pid }); toast('Đã mở lại – người kiểm tra sửa được phiếu', 'ok'); openPhieuSheet(pid, true); refreshAfterChange(); } catch (e) { toast(e.message, 'err'); }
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
