/* PHÂN CÔNG (P1/P2): chọn ngày → tuần T2–CN; mỗi ngày 2 khối SAG / ATVSLĐ; "+" chỉ hiện người đi làm hôm đó; Lưu theo ngày */
'use strict';

const AS = { date: null, team: null, week: null, edit: {}, names: {} };

function defaultAssignTeam() {
  if (!isP1()) return S.user.team;
  const ts = (S.master.teams || []).filter((t) => t.sag || t.atvsld);
  const own = ts.find((t) => t.code === S.user.team);
  return (own || ts.find((t) => t.code === 'Đội 5') || ts[0] || {}).code || S.user.team;
}

RENDER.assign = async function () {
  AS.date = AS.date || ymd();
  AS.team = AS.team || defaultAssignTeam();
  const v = $('#view-assign');
  const teamPick = isP1()
    ? `<select class="input" id="asTeam">${(S.master.teams || []).filter((t) => t.sag || t.atvsld).map((t) => `<option value="${esc(t.code)}" ${t.code === AS.team ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}</select>`
    : `<div class="input ro-input">${esc(teamName(S.user.team))}</div>`;
  v.innerHTML = `
    <div class="page-head"><div><h1>Phân công</h1><p class="muted small">Chọn ngày để xem cả tuần (Thứ 2 → Chủ nhật). Bấm <b>+</b> để thêm người đi làm hôm đó, rồi <b>Lưu</b> từng ngày.</p></div></div>
    <div class="card filters">
      <label class="field"><span>Ngày</span><input class="input" type="date" id="asDate" value="${AS.date}"></label>
      <label class="field"><span>Đội</span>${teamPick}</label>
      <div class="row-btns">
        <button class="btn ghost small" id="asPrev" type="button" aria-label="Tuần trước">‹ Tuần trước</button>
        <button class="btn ghost small" id="asToday" type="button">Tuần này</button>
        <button class="btn ghost small" id="asNext" type="button" aria-label="Tuần sau">Tuần sau ›</button>
        <button class="btn outline small" id="asRefresh" type="button">Đọc lại lịch làm việc</button>
      </div>
    </div>
    <div id="asInfo"></div>
    <div id="asWeek" class="week"><p class="muted">Đang tải…</p></div>`;
  $('#asDate').addEventListener('change', (e) => { if (!leaveOk()) { e.target.value = AS.date; return; } AS.date = e.target.value || ymd(); loadWeek(); });
  if (isP1()) $('#asTeam').addEventListener('change', (e) => { if (!leaveOk()) { e.target.value = AS.team; return; } AS.team = e.target.value; loadWeek(); });
  const shift = (n) => { if (!leaveOk()) return; AS.date = addDays(AS.date, n); $('#asDate').value = AS.date; loadWeek(); };
  $('#asPrev').addEventListener('click', () => shift(-7));
  $('#asNext').addEventListener('click', () => shift(7));
  $('#asToday').addEventListener('click', () => { if (!leaveOk()) return; AS.date = ymd(); $('#asDate').value = AS.date; loadWeek(); });
  $('#asRefresh').addEventListener('click', () => loadWeek(true));
  loadWeek();
};

const dirtyDays = () => Object.keys(AS.edit).filter((d) => isDirty(d));
function leaveOk() {
  const n = dirtyDays().length;
  if (!n) return true;
  return window.confirm(`Còn ${n} ngày chưa lưu phân công. Bỏ thay đổi?`);
}
function isDirty(d) {
  const day = (AS.week && AS.week.days || []).find((x) => x.date === d);
  const e = AS.edit[d];
  if (!day || !e) return false;
  return ['SAG', 'ATVSLD'].some((br) => {
    const cur = (day[br] || []).map((a) => a.vaeco_id).sort().join(',');
    return cur !== (e[br] || []).slice().sort().join(',');
  });
}

async function loadWeek(refresh) {
  const box = $('#asWeek');
  if (!box) return;
  box.innerHTML = '<p class="muted">Đang tải…</p>';
  try {
    AS.week = await api('week', { team: AS.team, date: AS.date, refresh: !!refresh });
  } catch (e) {
    box.innerHTML = `<div class="empty"><b>${e.kind === 'OFFLINE' ? 'Cần có mạng để phân công' : 'Không tải được'}</b><p class="muted small">${esc(e.message)}</p></div>`;
    return;
  }
  AS.edit = {};
  AS.names = {};
  AS.week.days.forEach((d) => {
    AS.edit[d.date] = { SAG: (d.SAG || []).map((a) => a.vaeco_id), ATVSLD: (d.ATVSLD || []).map((a) => a.vaeco_id) };
    (d.working || []).forEach((p) => { AS.names[p.id] = p; });
    ['SAG', 'ATVSLD'].forEach((br) => (d[br] || []).forEach((a) => { AS.names[a.vaeco_id] = AS.names[a.vaeco_id] || { id: a.vaeco_id, name: a.full_name, to: a.to }; }));
  });
  if (refresh) toast('Đã đọc lại lịch làm việc', 'ok');
  renderWeekInfo();
  renderWeek();
}

function renderWeekInfo() {
  const w = AS.week;
  const t = w.team_info || {};
  const rs = Object.entries(w.rosters || {});
  const bad = rs.filter(([, r]) => !r.ok);
  $('#asInfo').innerHTML = `<div class="info-strip small">
    <span><b>${esc(t.name || w.team)}</b> · Tuần ${fmtDM(w.monday)} – ${fmtDM(addDays(w.monday, 6))}</span>
    ${t.sag ? `<span>Lịch trực SAG: ${(S.master.zones || []).map((z) => `${esc(zoneLabel(z.to))} (${z.days.map((d) => DOW_S[d]).join(', ')})`).join(' · ')}</span>` : ''}
    ${rs.filter(([, r]) => r.ok).map(([m, r]) => `<span class="ok-text">✓ Lịch làm việc ${m.slice(5)}/${m.slice(0, 4)}: ${r.people} người</span>`).join('')}
    ${bad.map(([m, r]) => `<span class="warn-text">⚠ Chưa có lịch làm việc ${m.slice(5)}/${m.slice(0, 4)} – chọn từ toàn bộ nhân sự của đội. ${esc(r.error || '')}</span>`).join('')}
  </div>`;
}

function renderWeek() {
  const w = AS.week;
  const today = ymd();
  const minDate = addDays(today, -31);
  $('#asWeek').innerHTML = w.days.map((d) => {
    const e = AS.edit[d.date];
    const dirty = isDirty(d.date);
    const locked = d.date < minDate;
    const nWork = d.working ? d.working.length : null;
    const block = (br) => {
      if (d[br] === null) return '';
      const st = {};
      (d[br] || []).forEach((a) => { st[a.vaeco_id] = a; });
      const ids = e[br] || [];
      return `<div class="as-block ${br === 'SAG' ? 'sag' : 'atv'}">
        <div class="asb-h"><span class="tag ${br === 'SAG' ? 'sag' : 'atv'}">${BR[br]}</span>
          ${br === 'SAG' && d.zone ? `<span class="small">Trực <b>${esc(zoneLabel(d.zone))}</b></span>` : ''}
          <span class="small muted">${ids.length} người</span></div>
        <div class="asb-list">${ids.map((id) => {
          const a = st[id];
          const p = AS.names[id] || { name: userName(id), to: '' };
          const started = a && a.state !== 'todo';
          const isNew = !a;
          return `<span class="as-chip ${a ? (STATE[a.state] || {}).cls || '' : 'new'}" title="${esc(a ? stateText(a) : 'Chưa lưu')}">
            <span><b>${esc(p.name || id)}</b><small>${esc(id)}${p.to ? ' · Tổ ' + esc(p.to) : ''}${a ? ' · ' + esc(stateText(a)) : ' · chưa lưu'}</small></span>
            ${!locked && !started ? `<button class="chip-x" data-rm="${d.date}|${br}|${id}" type="button" aria-label="Bỏ ${esc(p.name || id)}">✕</button>` : ''}
            ${isNew ? '' : ''}</span>`;
        }).join('')}
        ${locked ? '' : `<button class="as-add" data-add="${d.date}|${br}" type="button" aria-label="Thêm người kiểm tra ${BR[br]} ${fmtDate(d.date)}">+</button>`}</div>
      </div>`;
    };
    return `<section class="as-day ${d.date === today ? 'today' : ''} ${dirty ? 'dirty' : ''}" id="asd-${d.date}">
      <header><div><b>${DOW[d.dow]}</b> <span>${fmtDate(d.date)}</span></div>
        <span class="small muted">${nWork === null ? 'Chưa có lịch' : `${nWork} người đi làm`}</span></header>
      ${block('SAG')}${block('ATVSLD')}
      ${locked ? '<p class="small muted">Quá 31 ngày – chỉ xem.</p>' : `<div class="as-foot">${dirty ? '<span class="small warn-text">Chưa lưu</span>' : ''}
        <button class="btn ${dirty ? 'primary' : 'ghost'} small" data-save="${d.date}" type="button" ${dirty ? '' : 'disabled'}>Lưu ${fmtDM(d.date)}</button></div>`}
    </section>`;
  }).join('');
  $$('#asWeek [data-rm]').forEach((b) => b.addEventListener('click', () => {
    const [d, br, id] = b.dataset.rm.split('|');
    AS.edit[d][br] = AS.edit[d][br].filter((x) => x !== id);
    renderWeek();
  }));
  $$('#asWeek [data-add]').forEach((b) => b.addEventListener('click', () => { const [d, br] = b.dataset.add.split('|'); openPicker(d, br); }));
  $$('#asWeek [data-save]').forEach((b) => b.addEventListener('click', () => saveDay(b.dataset.save, b)));
}

/** Danh sách chọn: người đi làm ngày đó (theo lịch); chưa có lịch → toàn bộ nhân sự của đội */
function openPicker(date, br) {
  const d = AS.week.days.find((x) => x.date === date);
  const chosen = new Set(AS.edit[date][br]);
  const other = br === 'SAG' ? 'ATVSLD' : 'SAG';
  const otherSet = new Set(AS.edit[date][other] || []);
  let pool;
  if (d.working) pool = d.working.map((p) => ({ id: p.id, name: p.name, to: p.to, code: p.code, user: p.user }));
  else pool = (S.master.users || []).filter((u) => u.team === AS.team).map((u) => ({ id: u.vaeco_id, name: u.full_name, to: u.to, code: '', user: true }));
  pool = pool.filter((p) => !chosen.has(p.id));
  const tos = uniq(pool.map((p) => p.to || '—')).sort((a, b) => (a === d.zone ? -1 : b === d.zone ? 1 : a.localeCompare(b, 'vi', { numeric: true })));
  let to = br === 'SAG' && d.zone && tos.includes(d.zone) ? d.zone : 'ALL';
  let q = '';
  const sel = new Set();
  const draw = () => {
    const list = pool.filter((p) => (to === 'ALL' || (p.to || '—') === to) && (!q || fold(p.name + ' ' + p.id).includes(fold(q))));
    $('#pkList').innerHTML = list.length ? list.map((p) => `<label class="pk-row ${p.user ? '' : 'dis'}">
      <input type="checkbox" value="${esc(p.id)}" ${sel.has(p.id) ? 'checked' : ''} ${p.user ? '' : 'disabled'}>
      <span><b>${esc(p.name)}</b><small>${esc(p.id)}${p.to ? ' · Tổ ' + esc(p.to) : ''}${p.code ? ' · Ca ' + esc(p.code) : ''}${otherSet.has(p.id) ? ` · đã có ${BR[other]}` : ''}${p.user ? '' : ' · chưa có tài khoản'}</small></span></label>`).join('')
      : '<p class="muted">Không còn ai phù hợp.</p>';
    $$('#pkList input').forEach((c) => c.addEventListener('change', () => { if (c.checked) sel.add(c.value); else sel.delete(c.value); $('#pkOk').textContent = `Thêm ${sel.size} người`; }));
    $$('#pkTos [data-to]').forEach((b) => b.classList.toggle('on', b.dataset.to === to));
  };
  openSheet({
    title: `Thêm người kiểm tra ${BR[br]}`,
    meta: `${DOW[d.dow]} ${fmtDate(date)}${br === 'SAG' && d.zone ? ' · trực ' + zoneLabel(d.zone) : ''} · ${d.working ? 'người đi làm theo lịch' : 'chưa có lịch – toàn bộ nhân sự đội'}`,
    body: `<input class="input" id="pkQ" type="search" placeholder="Tìm tên hoặc mã VAE…" autocomplete="off">
      <div class="seg" id="pkTos"><button data-to="ALL" type="button">Tất cả</button>${tos.map((t) => `<button data-to="${esc(t)}" type="button">${t === '—' ? 'Khác' : 'Tổ ' + esc(t)}${br === 'SAG' && t === d.zone ? ' ★' : ''}</button>`).join('')}</div>
      <div id="pkList" class="pk-list"></div>`,
    foot: '<button class="btn ghost" data-pk="0" type="button">Hủy</button><button class="btn primary" id="pkOk" type="button">Thêm 0 người</button>',
  });
  $('#pkQ').addEventListener('input', (e) => { q = e.target.value; draw(); });
  $$('#pkTos [data-to]').forEach((b) => b.addEventListener('click', () => { to = b.dataset.to; draw(); }));
  $('#sheetFoot [data-pk]').addEventListener('click', closeSheet);
  $('#pkOk').addEventListener('click', () => {
    if (!sel.size) { toast('Chọn ít nhất 1 người', 'warn'); return; }
    sel.forEach((id) => {
      AS.edit[date][br].push(id);
      const p = pool.find((x) => x.id === id);
      if (p) AS.names[id] = AS.names[id] || p;
    });
    closeSheet();
    renderWeek();
  });
  draw();
}

async function saveDay(date, btn) {
  btn.disabled = true; btn.textContent = 'Đang lưu…';
  try {
    const e = AS.edit[date];
    const j = await api('saveDay', { team: AS.team, date, SAG: e.SAG, ATVSLD: e.ATVSLD });
    const i = AS.week.days.findIndex((x) => x.date === date);
    const nd = j.day;
    if (!nd.working && AS.week.days[i].working) nd.working = AS.week.days[i].working;
    AS.week.days[i] = nd;
    AS.edit[date] = { SAG: (nd.SAG || []).map((a) => a.vaeco_id), ATVSLD: (nd.ATVSLD || []).map((a) => a.vaeco_id) };
    toast(j.changed ? `Đã lưu ${fmtDate(date)}${j.push && j.push.sent ? ` · đã gửi ${j.push.sent} thông báo` : ''}` : 'Không có thay đổi', 'ok');
    renderWeek();
    if (j.changed) pullMaster(false);
  } catch (err) {
    toast(err.message, 'err');
    btn.disabled = false; btn.textContent = 'Lưu ' + fmtDM(date);
  }
}
