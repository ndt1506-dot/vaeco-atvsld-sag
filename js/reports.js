/* PHÁT HIỆN · TRA CỨU · TỔNG QUAN & XUẤT BÁO CÁO CSV */
'use strict';

const R = {
  f: { status: 'NOT_CLOSED', team: '', zone_code: '', risk_level: '', part: '', mine: false, days: 90 }, fRows: null, fLoading: false,
  l: { date_from: null, date_to: null, team: '', zone_code: '', shift_code: '', aircraft: '', vaeco_id: '' }, lRows: null,
  o: { date_from: null, date_to: null, team: '', zone_code: '', shift_code: '', status: '' }, oData: null,
};
const teamOptions = (sel) => `<option value="">Tất cả đội</option>${teams().map((t) => `<option ${t === sel ? 'selected' : ''}>${esc(t)}</option>`).join('')}`;
const zoneOptions = (team, sel) => `<option value="">Tất cả Zone</option>${uniq(S.master.locations.filter((l) => !team || l.team === team).map((l) => l.zone_code)).map((z) => `<option ${z === sel ? 'selected' : ''}>${esc(z)}</option>`).join('')}`;
const shiftOptions = (sel) => `<option value="">Tất cả ca</option>${S.master.shifts.map((s) => `<option value="${esc(s.code)}" ${s.code === sel ? 'selected' : ''}>${esc(s.label)}</option>`).join('')}`;
const photosOf = (f) => (f.photos ? f.photos : [1, 2].filter((n) => f['photo' + n + '_id']).map((n) => ({ slot: n, file_id: f['photo' + n + '_id'], info: parseInfo(f['photo' + n + '_info']) })));

/* ================= PHÁT HIỆN ================= */
RENDER.findings = async function (soft) {
  const el = $('#view-findings');
  const F = R.f;
  if (!soft || !R.fRows) {
    R.fRows = (await DB.kvGet('findings_cache')) || [];
    if (navigator.onLine && S.token) loadFindings();
  }
  const local = (await DB.all('findings')).filter((f) => f.sync !== 'synced' && mine(f));
  const localIds = new Set(local.map((f) => f.finding_id));
  let rows = [...local.map((f) => ({ ...f, _local: true })), ...R.fRows.filter((f) => !localIds.has(f.finding_id))];
  if (F.status === 'NOT_CLOSED') rows = rows.filter((r) => r.fix_status !== 'CLOSED');
  else if (F.status !== 'ALL') rows = rows.filter((r) => r.fix_status === F.status);
  if (F.team) rows = rows.filter((r) => r.team === F.team);
  if (F.zone_code) rows = rows.filter((r) => r.zone_code === F.zone_code);
  if (F.risk_level) rows = rows.filter((r) => r.risk_level === F.risk_level);
  if (F.part) rows = rows.filter((r) => r.part === F.part);
  if (F.mine) rows = rows.filter((r) => r.reported_by === S.user.vaeco_id);
  rows.sort((a, b) => (String(a.reported_at) < String(b.reported_at) ? 1 : -1));
  const riskOrder = (r) => -RISKS.indexOf(r.risk_level);
  if (F.status === 'NOT_CLOSED') rows.sort((a, b) => riskOrder(a) - riskOrder(b));

  el.innerHTML = `
    <div class="page-head row"><div><h1>Phát hiện</h1><p class="muted">Theo dõi mục Fail và trạng thái khắc phục.${R.fLoading ? ' Đang tải…' : ''}</p></div>
      <button class="btn ghost small" id="fReload" type="button">Tải lại</button></div>
    <div class="chips">${[['NOT_CLOSED', 'Đang mở / xử lý'], ['CLOSED', 'Đã đóng'], ['ALL', 'Tất cả']].map(([k, l]) => `<button class="chip ${F.status === k ? 'active' : ''}" data-st="${k}" type="button">${l}</button>`).join('')}
      <label class="chip ${F.mine ? 'active' : ''}"><input type="checkbox" id="fMine" ${F.mine ? 'checked' : ''} hidden>Của tôi</label></div>
    <div class="filters">
      <select class="input" id="fTeam">${teamOptions(F.team)}</select>
      <select class="input" id="fZone">${zoneOptions(F.team, F.zone_code)}</select>
      <select class="input" id="fRiskF"><option value="">Mọi mức rủi ro</option>${RISKS.slice().reverse().map((r) => `<option ${r === F.risk_level ? 'selected' : ''}>${r}</option>`).join('')}</select>
      <select class="input" id="fPart"><option value="">ATVSLĐ + SAG</option><option value="ATVSLD" ${F.part === 'ATVSLD' ? 'selected' : ''}>ATVSLĐ</option><option value="SAG" ${F.part === 'SAG' ? 'selected' : ''}>SAG</option></select>
    </div>
    <p class="small muted">${rows.length} phát hiện${!navigator.onLine ? ' · đang offline, hiển thị dữ liệu tải lần trước' : ''}</p>
    <div class="f-list">${rows.map((f) => {
      const ph = photosOf(f)[0];
      return `<button type="button" class="f-card" data-fid="${esc(f.finding_id)}">
        ${ph ? (ph.data ? `<img class="f-thumb" src="${ph.data}" alt="">` : `<img class="f-thumb" data-fid="${esc(ph.file_id)}" alt="">`) : '<span class="f-thumb none">Không ảnh</span>'}
        <div class="f-main"><div class="fr-h"><b>${esc(f.title || f.item_content || f.item_id)}</b>${fixPill(f.fix_status)}</div>
          <p>${esc(String(f.description || '').slice(0, 160))}</p>
          <div class="f-tags">${riskPill(f.risk_level)}<span class="tag ${f.part === 'SAG' ? 'sag' : 'atv'}">${esc(PARTS[f.part] || f.part)}</span><span class="small muted">${esc(f.team)} · ${esc(f.zone_code)} · ${fmtDate(f.shift_date)}</span>${f._local ? '<span class="pill warn">Chưa gửi</span>' : ''}</div></div>
      </button>`;
    }).join('') || '<div class="empty"><p>Không có phát hiện phù hợp bộ lọc.</p></div>'}</div>`;
  $$('[data-st]', el).forEach((b) => b.addEventListener('click', () => { F.status = b.dataset.st; RENDER.findings(true); }));
  $('#fMine').addEventListener('change', (e) => { F.mine = e.target.checked; RENDER.findings(true); });
  $('#fTeam').addEventListener('change', (e) => { F.team = e.target.value; F.zone_code = ''; RENDER.findings(true); });
  $('#fZone').addEventListener('change', (e) => { F.zone_code = e.target.value; RENDER.findings(true); });
  $('#fRiskF').addEventListener('change', (e) => { F.risk_level = e.target.value; RENDER.findings(true); });
  $('#fPart').addEventListener('change', (e) => { F.part = e.target.value; RENDER.findings(true); });
  $('#fReload').addEventListener('click', () => loadFindings(true));
  $$('[data-fid].f-card', el).forEach((b) => b.addEventListener('click', () => findingDetail(rows.find((f) => f.finding_id === b.dataset.fid))));
  hydrateThumbs(el);
};
async function loadFindings(manual) {
  R.fLoading = true;
  try {
    const j = await api('listFindings', { date_from: addDays(ymd(), -R.f.days * 4), date_to: addDays(ymd(), 1), status: 'ALL', limit: 1000 });
    R.fRows = j.findings || [];
    await DB.kvSet('findings_cache', R.fRows);
    if (manual) toast(`Đã tải ${R.fRows.length} phát hiện`, 'ok');
  } catch (e) { if (manual) toast(e.message, 'err'); }
  R.fLoading = false;
  if (S.view === 'findings') RENDER.findings(true);
}

function findingDetail(f) {
  if (!f) return;
  const can = !f._local && (isMgr() || f.reported_by === S.user.vaeco_id);
  const ph = photosOf(f);
  openSheet({
    title: f.title || f.item_content || 'Phát hiện', meta: `${f.finding_id} · ${PARTS[f.part] || f.part} · ${f.team} · ${f.zone_code} · ${fmtDate(f.shift_date)} ${shiftShort(f.shift_code)}${f.aircraft ? ' · Tàu ' + f.aircraft : ''}`, wide: true,
    body: `
      <div class="f-tags">${fixPill(f.fix_status)}${riskPill(f.risk_level)}${truthy(f.stop_work) ? '<span class="pill bad">Đã yêu cầu ngừng việc</span>' : ''}</div>
      <dl class="dl">
        <dt>Hạng mục</dt><dd>${esc(f.item_id)} · ${esc(f.item_content || '')}</dd>
        <dt>Mô tả</dt><dd>${esc(f.description)}</dd>
        ${f.location ? `<dt>Vị trí / thiết bị</dt><dd>${esc(f.location)}</dd>` : ''}
        <dt>Người báo cáo</dt><dd>${esc(f.reported_name || f.reported_by)} (${esc(f.reported_by)}) · ${fmtTime(f.reported_at)}</dd>
        ${f.form2101_ref ? `<dt>Form 2101</dt><dd>${esc(f.form2101_ref)}</dd>` : f.part === 'ATVSLD' ? '<dt>Form 2101</dt><dd class="warn-text">Chưa nhập</dd>' : ''}
        ${f.performed_by ? `<dt>NLĐ liên quan</dt><dd>${esc(f.performed_by)} ${esc(userName(f.performed_by) !== f.performed_by ? '· ' + userName(f.performed_by) : '')}</dd>` : ''}
        ${f.closed_at ? `<dt>Đóng lúc</dt><dd>${fmtTime(f.closed_at)} · ${esc(f.closed_by)}</dd>` : ''}
      </dl>
      ${ph.length ? `<div class="thumbs big">${ph.map((p) => (p.data ? `<img class="thumb" src="${p.data}" data-ps="${p.slot}" alt="Ảnh ${p.slot}">` : `<img class="thumb" data-fid="${esc(p.file_id)}" data-ps="${p.slot}" alt="Ảnh ${p.slot}">`)).join('')}</div><p class="small muted">Chạm ảnh để xem toàn màn hình, phóng to bằng 2 ngón tay.</p>` : ''}
      <h4 class="sub-h">Khắc phục</h4>
      <label class="field"><span>Biện pháp khắc phục</span><textarea id="fdAct" class="input" rows="2" ${can ? '' : 'disabled'}>${esc(f.corrective_action || '')}</textarea></label>
      <label class="field"><span>Đơn vị / người xử lý</span><input id="fdOwner" class="input" value="${esc(f.fix_owner || '')}" ${can ? '' : 'disabled'}></label>
      ${isMgr() && can ? `<div class="field"><span>Mức rủi ro</span><div class="seg risk" id="fdRisk">${RISKS.map((r, i) => `<button type="button" class="r${i} ${f.risk_level === r ? 'on' : ''}" data-v="${r}">${r}</button>`).join('')}</div></div>` : ''}
      <div class="field"><span>Trạng thái xử lý</span><div class="seg fix" id="fdFix">${Object.keys(FIX).map((k) => `<button type="button" data-v="${k}" class="${(f.fix_status || 'OPEN') === k ? 'on' : ''}" ${can ? '' : 'disabled'}>${FIX[k]}</button>`).join('')}</div></div>
      ${f._local ? '<p class="note">Phát hiện chưa gửi lên hệ thống. Mở hồ sơ ca để sửa, hoặc bấm Đồng bộ.</p>' : !can ? '<p class="small muted">Chỉ người báo cáo hoặc U1/U2 được cập nhật khắc phục.</p>' : ''}`,
    foot: `${f._local ? '<button class="btn outline" id="fdOpen" type="button">Mở hồ sơ ca</button>' : ''}<button class="btn ghost" data-close type="button">Đóng</button>${can ? '<button class="btn primary" id="fdSave" type="button">Lưu cập nhật</button>' : ''}`,
  });
  hydrateThumbs($('#sheetBody'));
  $$('#sheetBody [data-ps]').forEach((img) => img.addEventListener('click', () => openViewer(ph.find((p) => String(p.slot) === img.dataset.ps))));
  $$('#fdRisk [data-v], #fdFix [data-v]').forEach((b) => b.addEventListener('click', () => $$('[data-v]', b.parentElement).forEach((x) => x.classList.toggle('on', x === b))));
  $$('#sheetFoot [data-close]').forEach((b) => b.addEventListener('click', closeSheet));
  const op = $('#fdOpen');
  if (op) op.addEventListener('click', () => { closeSheet(); openHoso(f.hoso_id, S.master.assignments.find((a) => a.asg_id === f.hoso_id)); });
  const sv = $('#fdSave');
  if (sv) sv.addEventListener('click', async () => {
    const patch = { corrective_action: $('#fdAct').value.trim(), fix_owner: $('#fdOwner').value.trim(), fix_status: ($('#fdFix .on') || {}).dataset?.v };
    const rk = $('#fdRisk .on');
    if (rk) patch.risk_level = rk.dataset.v;
    try {
      const j = await api('updateFinding', { finding_id: f.finding_id, shift_date: f.shift_date, patch });
      R.fRows = (R.fRows || []).map((x) => (x.finding_id === f.finding_id ? j.finding : x));
      await DB.kvSet('findings_cache', R.fRows);
      const loc = await DB.get('findings', f.finding_id);
      if (loc && loc.sync === 'synced') { Object.assign(loc, { fix_status: j.finding.fix_status, corrective_action: j.finding.corrective_action, fix_owner: j.finding.fix_owner, risk_level: j.finding.risk_level }); await DB.put('findings', loc); }
      closeSheet(); toast('Đã cập nhật phát hiện', 'ok'); RENDER.findings(true);
    } catch (e) { toast(e.kind === 'OFFLINE' || e.kind === 'NETWORK' ? 'Cần có mạng để cập nhật phát hiện' : e.message, 'err'); }
  });
}

/* ================= TRA CỨU ================= */
RENDER.lookup = function () {
  const el = $('#view-lookup');
  const L = R.l;
  L.date_to = L.date_to || ymd();
  L.date_from = L.date_from || addDays(L.date_to, -7);
  el.innerHTML = `
    <div class="page-head"><h1>Tra cứu ca đã kiểm tra</h1><p class="muted">Lọc theo đội, Zone, ca, tàu bay, ngày hoặc VAECO ID.</p></div>
    <form id="lkForm" class="card filters-card">
      <div class="grid3">
        <label class="field"><span>Từ ngày</span><input type="date" class="input" id="lkFrom" value="${L.date_from}"></label>
        <label class="field"><span>Đến ngày</span><input type="date" class="input" id="lkTo" value="${L.date_to}"></label>
        <label class="field"><span>Ca</span><select class="input" id="lkShift">${shiftOptions(L.shift_code)}</select></label>
        <label class="field"><span>Đội</span><select class="input" id="lkTeam">${teamOptions(L.team)}</select></label>
        <label class="field"><span>Zone</span><select class="input" id="lkZone">${zoneOptions(L.team, L.zone_code)}</select></label>
        <label class="field"><span>Tàu bay / Shop</span><input class="input" id="lkAc" value="${esc(L.aircraft)}" autocapitalize="characters"></label>
        <label class="field"><span>VAECO ID</span><input class="input" id="lkId" value="${esc(L.vaeco_id)}" autocapitalize="characters" placeholder="Người phụ trách"></label>
      </div>
      <button class="btn primary" type="submit">Tra cứu</button>
    </form>
    <div id="lkRes">${R.lRows ? lookupList(R.lRows) : ''}</div>`;
  $('#lkTeam').addEventListener('change', (e) => { $('#lkZone').innerHTML = zoneOptions(e.target.value, ''); });
  $('#lkForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    Object.assign(L, { date_from: $('#lkFrom').value, date_to: $('#lkTo').value, shift_code: $('#lkShift').value, team: $('#lkTeam').value, zone_code: $('#lkZone').value, aircraft: $('#lkAc').value.trim(), vaeco_id: $('#lkId').value.trim().toUpperCase() });
    $('#lkRes').innerHTML = '<p class="muted pad">Đang tra cứu…</p>';
    try { const j = await api('lookup', L); R.lRows = j.hosos; $('#lkRes').innerHTML = lookupList(j.hosos, j.total); bindLookup(); } catch (err) { $('#lkRes').innerHTML = `<p class="bad pad">${esc(err.kind === 'OFFLINE' || err.kind === 'NETWORK' ? 'Cần có mạng để tra cứu' : err.message)}</p>`; }
  });
  bindLookup();
};
function lookupList(rows, total) {
  if (!rows.length) return '<div class="empty"><p>Không tìm thấy ca phù hợp.</p></div>';
  return `<p class="small muted">${total || rows.length} ca${total > rows.length ? ` (hiển thị ${rows.length})` : ''}</p><div class="asg-list">${rows.map((h) => {
    const tot = (Number(h.atvsl_total) || 0) + (Number(h.sag_total) || 0), dn = (Number(h.atvsl_done) || 0) + (Number(h.sag_done) || 0);
    return `<button type="button" class="asg-card" data-h="${esc(h.hoso_id)}" data-d="${esc(h.shift_date)}">
      <div class="ac-top"><span class="team-pill">${esc(h.team)}</span><b class="ac-zone">${esc(h.zone_code)}</b><span class="grow"></span>${h.status === 'submitted' ? '<span class="pill ok">Đã nộp</span>' : '<span class="pill warn">Chưa nộp đủ</span>'}</div>
      <div class="ac-meta">${fmtDate(h.shift_date)} · ${esc(shiftShort(h.shift_code))}${h.aircraft ? ` · Tàu <b>${esc(h.aircraft)}</b>` : ''}</div>
      <div class="ac-people"><span>ATVSLĐ: ${esc(userName(h.atvsl_vaeco_id))}</span><span>SAG: ${esc(userName(h.sag_vaeco_id))}</span></div>
      <div class="ac-foot"><span>${dn}/${tot} mục đã chấm</span>${Number(h.fail) ? `<span class="pill bad">${h.fail} Fail</span>` : ''}</div></button>`;
  }).join('')}</div>`;
}
function bindLookup() {
  $$('#lkRes [data-h]').forEach((b) => b.addEventListener('click', () => hosoDetailSheet(b.dataset.h, b.dataset.d)));
}
async function hosoDetailSheet(id, date) {
  openSheet({ title: 'Chi tiết kết quả', meta: id, body: '<p class="muted pad">Đang tải…</p>', wide: true });
  let d;
  try { d = await api('hosoDetail', { hoso_id: id, shift_date: date }); } catch (e) { $('#sheetBody').innerHTML = `<p class="bad pad">${esc(e.message)}</p>`; return; }
  const h = d.hoso || { team: '', zone_code: '' };
  const recs = new Map(d.records.map((r) => [r.item_id, r]));
  const fins = new Map(d.findings.map((f) => [f.finding_id, f]));
  const hh = { team: h.team, zone_code: h.zone_code };
  const icon2 = (s) => (s === 'Pass' ? '<span class="st st-pass">Pass</span>' : s === 'Fail' ? '<span class="st st-fail">Fail</span>' : s === 'NIL' ? '<span class="st st-nil">NIL</span>' : '<span class="st">Chưa chấm</span>');
  const parts = ['SAG', 'ATVSLD'].filter((p) => itemsFor(hh, p).length || d.records.some((r) => r.part === p));
  $('#sheetTitle').textContent = `${h.zone_code} · ${fmtDate(h.shift_date)} ${shiftShort(h.shift_code)}`;
  $('#sheetMeta').textContent = `${h.team}${h.aircraft ? ' · Tàu ' + h.aircraft : ''} · ATVSLĐ: ${userName(h.atvsl_vaeco_id)} · SAG: ${userName(h.sag_vaeco_id)}`;
  $('#sheetBody').innerHTML = parts.map((p) => {
    const its = itemsFor(hh, p);
    const extra = d.records.filter((r) => r.part === p && !its.some((i) => String(i.item_id) === r.item_id));
    const st = p === 'SAG' ? h.sag_status : h.atvsl_status;
    return `<h3 class="sub-h">${PARTS[p]} <span class="pill ${st === 'submitted' ? 'ok' : 'warn'}">${st === 'submitted' ? 'Đã nộp' : 'Chưa nộp'}</span></h3>
      ${PHASES.map((ph) => {
        const list = [...its.filter((i) => i.phase === ph).map((i) => ({ i, r: recs.get(String(i.item_id)) })), ...extra.filter((r) => r.phase === ph).map((r) => ({ i: { item_id: r.item_id, group: r.item_group, content: '' }, r }))];
        if (!list.length) return '';
        return `<div class="dt-phase"><b>${ph}</b>${list.map(({ i, r }) => {
          const f = r && r.finding_id ? fins.get(r.finding_id) : null;
          return `<div class="dt-row">${icon2(r && r.status)}<div><b>${esc(i.group || i.item_id)}</b><span class="small muted">${esc(i.item_id)}${r ? ' · ' + esc(r.inspector_name || r.inspector_vaeco_id) : ''}</span>
            ${f ? `<div class="dt-f">${fixPill(f.fix_status)} ${riskPill(f.risk_level)} ${esc(f.description)}</div>` : ''}</div></div>`;
        }).join('')}</div>`;
      }).join('')}`;
  }).join('') + (d.findings.length ? `<p class="small muted">${d.findings.length} phát hiện trong ca.</p>` : '');
  $('#sheetFoot').classList.remove('hidden');
  $('#sheetFoot').innerHTML = '<button class="btn ghost" data-close type="button">Đóng</button><button class="btn primary" id="dtOpen" type="button">Mở checklist của ca</button>';
  $$('#sheetFoot [data-close]').forEach((b) => b.addEventListener('click', closeSheet));
  $('#dtOpen').addEventListener('click', async () => {
    const hs = await importHoso(d);
    closeSheet();
    if (hs) openHoso(hs.hoso_id, S.master.assignments.find((a) => a.asg_id === hs.hoso_id));
  });
}

/* ================= TỔNG QUAN ================= */
RENDER.overview = function () {
  const el = $('#view-overview');
  const O = R.o;
  O.date_to = O.date_to || ymd();
  O.date_from = O.date_from || (ymd().slice(0, 8) + '01');
  el.innerHTML = `
    <div class="page-head"><h1>Tổng quan kiểm tra</h1><p class="muted">Số liệu toàn đơn vị từ Google Sheets theo bộ lọc.</p></div>
    <details class="card filters-card" ${R.oData ? '' : 'open'}><summary><b>Bộ lọc</b> <span class="small muted">${fmtDate(O.date_from)} – ${fmtDate(O.date_to)}${O.team ? ' · ' + esc(O.team) : ''}${O.zone_code ? ' · ' + esc(O.zone_code) : ''}</span></summary>
      <div class="grid3">
        <label class="field"><span>Từ ngày</span><input type="date" class="input" id="ovFrom" value="${O.date_from}"></label>
        <label class="field"><span>Đến ngày</span><input type="date" class="input" id="ovTo" value="${O.date_to}"></label>
        <label class="field"><span>Ca</span><select class="input" id="ovShift">${shiftOptions(O.shift_code)}</select></label>
        <label class="field"><span>Đội</span><select class="input" id="ovTeam">${teamOptions(O.team)}</select></label>
        <label class="field"><span>Zone</span><select class="input" id="ovZone">${zoneOptions(O.team, O.zone_code)}</select></label>
        <label class="field"><span>Trạng thái ca</span><select class="input" id="ovSt"><option value="">Tất cả</option><option value="submitted" ${O.status === 'submitted' ? 'selected' : ''}>Đã nộp</option><option value="draft" ${O.status === 'draft' ? 'selected' : ''}>Chưa nộp đủ</option></select></label>
      </div>
      <button class="btn primary" id="ovGo" type="button">Xem tổng quan</button>
    </details>
    <div id="ovBody">${R.oData ? overviewBody(R.oData) : ''}</div>`;
  $('#ovTeam').addEventListener('change', (e) => { $('#ovZone').innerHTML = zoneOptions(e.target.value, ''); });
  $('#ovGo').addEventListener('click', loadOverview);
  bindExport();
  if (!R.oData && navigator.onLine) loadOverview();
};
async function loadOverview() {
  const O = R.o;
  Object.assign(O, { date_from: $('#ovFrom').value, date_to: $('#ovTo').value, shift_code: $('#ovShift').value, team: $('#ovTeam').value, zone_code: $('#ovZone').value, status: $('#ovSt').value });
  $('#ovBody').innerHTML = '<p class="muted pad">Đang tổng hợp…</p>';
  try { R.oData = await api('dashboard', O); RENDER.overview(); } catch (e) { $('#ovBody').innerHTML = `<p class="bad pad">${esc(e.kind === 'OFFLINE' || e.kind === 'NETWORK' ? 'Cần có mạng để xem tổng quan' : e.message)}</p>`; }
}
function overviewBody(d) {
  const k = d.kpi;
  return `
    <div class="kpis">
      <div class="kpi"><span>Hồ sơ ca</span><b>${k.hosos}</b></div>
      <div class="kpi"><span>Ca đã nộp</span><b>${k.submitted}</b><small>${k.hosos ? Math.round(k.submitted * 100 / k.hosos) : 0}% số hồ sơ</small></div>
      <div class="kpi ${k.fail ? 'bad' : ''}"><span>Mục Fail</span><b>${k.fail}</b><small>${k.pass} Pass · ${k.nil} NIL</small></div>
      <div class="kpi ${k.open ? 'warn' : ''}"><span>Phát hiện đang mở</span><b>${k.open}</b><small>${k.closed} đã đóng</small></div>
      <div class="kpi"><span>Tỷ lệ tuân thủ</span><b>${pct(k.compliance)}</b><small>Mục tiêu &gt; 95%</small></div>
      <div class="kpi"><span>Tỷ lệ đóng lỗi</span><b>${pct(k.closure)}</b><small>Mục tiêu 100%</small></div>
      <div class="kpi ${k.stop_work ? 'bad' : ''}"><span>Yêu cầu ngừng việc</span><b>${k.stop_work}</b></div>
    </div>
    <div class="grid-2">
      <div class="card"><h3>Tiến độ theo Zone</h3>${d.zones.map((z) => `<div class="zrow"><div><b>${esc(z.zone_code)}${z.sub_group ? ' · ' + esc(z.sub_group) : ''}</b><span class="small muted">${esc(z.team)} · ${z.done}/${z.total} mục đã chấm${z.fail ? ` · ${z.fail} Fail` : ''}</span></div><span class="pill ${z.submitted === z.hosos ? 'ok' : 'info'}">${z.submitted}/${z.hosos} ca đã nộp</span></div>`).join('') || '<p class="muted">Không có dữ liệu.</p>'}</div>
      <div class="card"><h3>Phát hiện theo mức rủi ro</h3>
        <table class="tbl"><thead><tr><th>Mức rủi ro</th><th class="num">Đang mở</th><th class="num">Đã đóng</th></tr></thead>
        <tbody>${Object.keys(d.risk).map((r) => `<tr><td>${esc(r)}</td><td class="num">${d.risk[r].open}</td><td class="num">${d.risk[r].closed}</td></tr>`).join('')}</tbody></table>
        <h3>Phân loại HIRA</h3>
        <table class="tbl"><thead><tr><th>Loại</th><th class="num">Tổng</th><th class="num">Đang mở</th></tr></thead>
        <tbody><tr><td>AVSLĐ / OSH</td><td class="num">${d.hira.ATVSLD.total}</td><td class="num">${d.hira.ATVSLD.open}</td></tr><tr><td>SAG</td><td class="num">${d.hira.SAG.total}</td><td class="num">${d.hira.SAG.open}</td></tr></tbody></table>
      </div>
    </div>
    <div class="card"><h3>Xuất báo cáo CSV</h3><p class="small muted">Mở bằng Excel, giữ dấu tiếng Việt. Số liệu theo bộ lọc đang áp dụng.</p>
      <div class="exp">
        <button class="exp-btn" data-exp="hoso" type="button"><b>Tổng hợp ca</b><span>Mỗi dòng một ca: người phụ trách, trạng thái nộp, số mục đã chấm, Pass/Fail/NIL, phát hiện mở/đóng.</span></button>
        <button class="exp-btn" data-exp="detail" type="button"><b>Chi tiết checklist</b><span>Mỗi dòng một hạng mục: checklist, giai đoạn, kết quả, VAECO ID, mã phát hiện. Mục bỏ trống ghi “Chưa chấm”.</span></button>
        <button class="exp-btn" data-exp="findings" type="button"><b>Danh sách phát hiện</b><span>Mỗi dòng một phát hiện: mã, hạng mục, rủi ro, trạng thái, mô tả, link ảnh Drive.</span></button>
      </div></div>`;
}
function bindExport() {
  $$('[data-exp]').forEach((b) => b.addEventListener('click', () => exportCsv(b.dataset.exp, b)));
}
async function exportCsv(type, btn) {
  const O = R.o;
  btn.classList.add('busy');
  try {
    const tag = `${O.date_from}_${O.date_to}${O.team ? '_' + slug(O.team) : ''}`;
    if (type === 'findings') {
      const rows = (await api('exportData', { ...O, type: 'findings' })).rows;
      downloadCsv(`Danh_sach_phat_hien_${tag}.csv`, [
        ['finding_id', 'Mã phát hiện'], ['shift_date', 'Ngày'], [(r) => shiftShort(r.shift_code), 'Ca'], ['team', 'Đội'], ['zone_code', 'Zone'], ['aircraft', 'Tàu bay/Shop'],
        [(r) => (r.part === 'SAG' ? 'SAG' : 'AVSLĐ'), 'Loại HIRA'], ['item_id', 'Mã mục'], ['item_content', 'Hạng mục'], ['title', 'Tiêu đề lỗi'], ['description', 'Mô tả'],
        ['location', 'Vị trí/thiết bị'], ['risk_level', 'Mức rủi ro'], [(r) => FIX[r.fix_status] || r.fix_status, 'Trạng thái'], ['corrective_action', 'Biện pháp khắc phục'],
        ['fix_owner', 'Đơn vị/người xử lý'], [(r) => (truthy(r.stop_work) ? 'Có' : ''), 'Ngừng việc'], ['form2101_ref', 'Form 2101'], ['reported_by', 'VAECO ID báo cáo'],
        ['reported_name', 'Người báo cáo'], ['reported_at', 'Thời gian báo cáo'], ['closed_at', 'Thời gian đóng'], ['photo1_url', 'Ảnh 1 (Drive)'], ['photo2_url', 'Ảnh 2 (Drive)'],
      ], rows);
    } else if (type === 'hoso') {
      const [hs, fs] = await Promise.all([api('exportData', { ...O, type: 'hoso' }), api('exportData', { ...O, type: 'findings' })]);
      const fo = {}, fc = {};
      fs.rows.forEach((f) => { if (f.fix_status === 'CLOSED') fc[f.hoso_id] = (fc[f.hoso_id] || 0) + 1; else fo[f.hoso_id] = (fo[f.hoso_id] || 0) + 1; });
      downloadCsv(`Tong_hop_ca_${tag}.csv`, [
        ['hoso_id', 'Mã hồ sơ'], ['shift_date', 'Ngày'], [(r) => shiftShort(r.shift_code), 'Ca'], ['team', 'Đội'], ['sub_group', 'Tổ'], ['zone_code', 'Zone'], ['aircraft', 'Tàu bay/Shop'],
        ['atvsl_vaeco_id', 'VAECO ID ATVSLĐ'], [(r) => userName(r.atvsl_vaeco_id), 'Họ tên ATVSLĐ'], ['sag_vaeco_id', 'VAECO ID SAG'], [(r) => userName(r.sag_vaeco_id), 'Họ tên SAG'],
        [(r) => (r.atvsl_status === 'submitted' ? 'Đã nộp' : 'Chưa nộp'), 'ATVSLĐ'], [(r) => (r.sag_status === 'submitted' ? 'Đã nộp' : 'Chưa nộp'), 'SAG'],
        [(r) => (r.status === 'submitted' ? 'Đã nộp' : 'Chưa nộp đủ'), 'Trạng thái ca'], [(r) => (Number(r.atvsl_done) || 0) + (Number(r.sag_done) || 0), 'Mục đã chấm'],
        [(r) => (Number(r.atvsl_total) || 0) + (Number(r.sag_total) || 0), 'Tổng mục'], ['pass', 'Pass'], ['fail', 'Fail'], ['nil', 'NIL'],
        [(r) => fo[r.hoso_id] || 0, 'Phát hiện mở'], [(r) => fc[r.hoso_id] || 0, 'Phát hiện đã đóng'],
      ], hs.rows);
    } else {
      const [hs, lg] = await Promise.all([api('exportData', { ...O, type: 'hoso' }), api('exportData', { ...O, type: 'detail' })]);
      const byH = {};
      lg.rows.forEach((r) => { (byH[r.hoso_id] = byH[r.hoso_id] || new Map()).set(String(r.item_id), r); });
      const out = [];
      hs.rows.forEach((h) => {
        const m = byH[h.hoso_id] || new Map();
        ['ATVSLD', 'SAG'].forEach((p) => {
          const its = itemsFor(h, p);
          const seen = new Set();
          its.forEach((i) => { const r = m.get(String(i.item_id)); seen.add(String(i.item_id)); out.push({ h, p, i, r }); });
          [...m.values()].filter((r) => r.part === p && !seen.has(String(r.item_id))).forEach((r) => out.push({ h, p, i: findItem(r.item_id) || { item_id: r.item_id, group: r.item_group, phase: r.phase, content: '' }, r }));
        });
      });
      downloadCsv(`Chi_tiet_checklist_${tag}.csv`, [
        [(x) => x.h.hoso_id, 'Mã hồ sơ'], [(x) => x.h.shift_date, 'Ngày'], [(x) => shiftShort(x.h.shift_code), 'Ca'], [(x) => x.h.team, 'Đội'], [(x) => x.h.zone_code, 'Zone'],
        [(x) => x.h.aircraft, 'Tàu bay/Shop'], [(x) => PARTS[x.p], 'Checklist'], [(x) => x.i.phase || (x.r && x.r.phase), 'Giai đoạn'], [(x) => x.i.item_id, 'Mã mục'],
        [(x) => x.i.group, 'Nhóm hạng mục'], [(x) => x.i.content, 'Nội dung'], [(x) => (x.r && x.r.status) || 'Chưa chấm', 'Kết quả'],
        [(x) => (x.r && truthy(x.r.no_plan) ? 'Có' : ''), 'Không có KH công việc'], [(x) => (x.r ? x.r.inspector_vaeco_id : (x.p === 'SAG' ? x.h.sag_vaeco_id : x.h.atvsl_vaeco_id)), 'VAECO ID phụ trách'],
        [(x) => (x.r ? x.r.inspector_name : ''), 'Người chấm'], [(x) => (x.r ? x.r.finding_id : ''), 'Mã phát hiện'], [(x) => (x.r ? x.r.updated_at : ''), 'Cập nhật lúc'],
      ], out);
    }
    toast('Đã tạo file CSV', 'ok');
  } catch (e) { toast(e.message, 'err'); }
  btn.classList.remove('busy');
}
