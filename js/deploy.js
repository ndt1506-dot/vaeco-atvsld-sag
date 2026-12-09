/* TRIỂN KHAI: việc của tôi + checklist SAG / ATVSLĐ (chạy offline) + theo dõi triển khai (P1/P2) */
'use strict';

const DP = { phieus: [], recs: {}, mon: { date: null, team: null } };
const rid = (pid, item, b) => `${pid}_${item}_${b}`;
const sessionsOf = (it) => (it.branch === 'SAG' ? ['S', 'C'] : ['X']);

async function myPhieus() {
  const all = (await DB.all('phieus')).filter((p) => p.asg && S.user && p.asg.vaeco_id === S.user.vaeco_id);
  return all.sort((a, b) => (a.asg.shift_date < b.asg.shift_date ? -1 : a.asg.shift_date > b.asg.shift_date ? 1 : a.asg.branch < b.asg.branch ? 1 : -1));
}
function openDeployDate(date, branch) {
  S.dep.date = date; if (branch) S.dep.branch = branch;
  if (S.view !== 'deploy') go('deploy'); else RENDER.deploy();
}

RENDER.deploy = async function () {
  const list = await myPhieus();
  if (S.dep.auto) {
    // Mở thẳng checklist hôm nay (chờ tải phân công lần đầu trong phiên nếu máy chưa có)
    const today = ymd();
    if (list.some((p) => p.asg.shift_date === today)) { S.dep.date = today; S.dep.auto = false; }
    else if (S.pulledOnce || !navigator.onLine) S.dep.auto = false;
  }
  if (S.dep.date && list.some((p) => p.asg.shift_date === S.dep.date)) return renderChecklist(list.filter((p) => p.asg.shift_date === S.dep.date));
  S.dep.date = null;
  renderMyWork(list);
};

/* ---------- Việc của tôi ---------- */
function renderMyWork(list) {
  const today = ymd();
  const byDate = {};
  list.forEach((p) => { (byDate[p.asg.shift_date] = byDate[p.asg.shift_date] || []).push(p); });
  const dates = Object.keys(byDate);
  const up = dates.filter((d) => d >= today).sort();
  const past = dates.filter((d) => d < today).sort().reverse().slice(0, 10);
  const card = (d) => {
    const ps = byDate[d];
    return `<button class="work-card ${d === today ? 'today' : ''}" data-open="${d}" type="button">
      <div class="wc-date"><b>${d === today ? 'Hôm nay' : DOW[isoDow(d)]}</b><span>${fmtDate(d)}</span></div>
      <div class="wc-body">${ps.map((p) => `<div class="wc-line"><span class="tag ${p.asg.branch === 'SAG' ? 'sag' : 'atv'}">${BR[p.asg.branch]}</span>
        ${p.asg.zone ? `<b>${esc(zoneLabel(p.asg.zone))}</b>` : `<b>${esc(teamName(p.asg.team))}</b>`}
        ${phieuPill(p)}</div>`).join('')}</div>
      <span class="wc-go" aria-hidden="true">›</span></button>`;
  };
  $('#view-deploy').innerHTML = `
    <div class="hero-band">
      <div><div class="hb-kicker">Triển khai</div><h1>Việc của tôi</h1>
        <p class="hb-sub">${esc(S.user.full_name)} · ${esc(teamName(S.user.team))}${S.user.to ? ' · Tổ ' + esc(S.user.to) : ''}</p></div>
      <button class="btn gold" id="dpReload" type="button">Tải lại phân công</button>
    </div>
    <div id="pushBanner"></div>
    ${up.length ? `<h2 class="sec-title">Hôm nay & sắp tới</h2><div class="work-list">${up.map(card).join('')}</div>`
    : `<div class="empty"><b>Chưa có lịch kiểm tra sắp tới</b><p class="muted small">Khi P1/P2 phân công bạn kiểm tra SAG hoặc ATVSLĐ, lịch hiện ở đây và app gửi thông báo cho bạn.</p></div>`}
    ${past.length ? `<h2 class="sec-title">Đã qua</h2><div class="work-list">${past.map(card).join('')}</div>` : ''}
    <div id="dpQuick"></div>
    ${isMgr() ? '<div id="dpMon"></div>' : ''}`;
  $$('#view-deploy [data-open]').forEach((b) => b.addEventListener('click', () => openDeployDate(b.dataset.open)));
  $('#dpReload').addEventListener('click', () => pullMaster(true));
  renderPushBanner();
  myQuickFindings().then((l) => { const el = $('#dpQuick'); if (el) { el.innerHTML = quickListHtml(l); hydrateThumbs(el); } }).catch(() => {});
  if (isMgr()) renderMonitor();
}
function phieuPill(p) {
  const t = ymd();
  if (p.status !== 'submitted' && p.asg.shift_date > t) return '<span class="pill gray">Chưa đến ngày</span>';
  if (p.status !== 'submitted' && p.asg.shift_date < t) return `<span class="pill bad">Quá ngày${Number(p.done) ? ` · ${p.done}/${p.total}` : ''} – không nộp</span>`;
  if (p.status === 'submitted') return `<span class="pill ${p.asg.finding || p.finding ? 'bad' : 'ok'}">Đã nộp${p.submitted_at ? ' ' + fmtHM(p.submitted_at) : ''}</span>`;
  if (Number(p.done) > 0) return `<span class="pill warn">Đang làm ${p.done}/${p.total}</span>`;
  return '<span class="pill gray">Chưa làm</span>';
}

/* ---------- Theo dõi triển khai (P1/P2) ---------- */
async function renderMonitor() {
  const box = $('#dpMon');
  if (!box) return;
  DP.mon.date = DP.mon.date || ymd();
  DP.mon.team = DP.mon.team || (isP1() ? 'ALL' : S.user.team);
  box.innerHTML = `<h2 class="sec-title">Theo dõi triển khai</h2>
    <div class="card"><div class="filters">
      <label class="field"><span>Ngày</span><input class="input" type="date" id="monDate" value="${DP.mon.date}"></label>
      <label class="field"><span>Đội</span>${teamSelect('monTeam', DP.mon.team)}</label>
    </div><div id="monList"><p class="muted">Đang tải…</p></div></div>`;
  $('#monDate').addEventListener('change', (e) => { DP.mon.date = e.target.value || ymd(); renderMonitor(); });
  if (isP1()) $('#monTeam').addEventListener('change', (e) => { DP.mon.team = e.target.value; renderMonitor(); });
  try {
    const j = await api('board', { date: DP.mon.date, team: DP.mon.team });
    const cards = Object.keys(j.cells).filter((k) => k.endsWith('|' + DP.mon.date)).flatMap((k) => j.cells[k]).filter((c) => !c.quick);
    $('#monList').innerHTML = cards.length ? `<div class="mon-grid">${cards.map((c) => boardCard(c, 'full')).join('')}</div>`
      : `<p class="muted">Chưa có phân công ngày ${fmtDate(DP.mon.date)}.${S.user.role !== 'P3' ? ' Vào mục Phân công để giao việc.' : ''}</p>`;
    bindBoardCards($('#monList'));
  } catch (e) { $('#monList').innerHTML = `<p class="muted">${e.kind === 'OFFLINE' ? 'Cần có mạng để xem tiến độ.' : esc(e.message)}</p>`; }
}

/* ---------- Checklist ---------- */
async function renderChecklist(ps) {
  const brs = ps.map((p) => p.asg.branch);
  if (!brs.includes(S.dep.branch)) S.dep.branch = brs[0];
  const ph = ps.find((p) => p.asg.branch === S.dep.branch);
  const a = ph.asg;
  const items = itemsOf(a.branch, a.team);
  const recs = await DB.byIndex('records', 'phieu', ph.phieu_id);
  const R = {};
  recs.forEach((r) => { R[r.item_id + '_' + r.buoi] = r; });
  DP.phieus = ps; DP.recs = R; DP.items = items; DP.ph = ph;
  const date = a.shift_date;
  const today = ymd();
  const dayLock = date > today ? 'future' : date < today ? 'past' : '';
  const ro = ph.status === 'submitted' || !!dayLock;
  const people = [{ vaeco_id: a.vaeco_id, full_name: a.full_name, me: true }, ...(a.co || [])];
  const daily = items.filter((i) => i.section !== 'extra');
  const cnt = counters(a.branch, daily, R);
  $('#view-deploy').innerHTML = `
    <div class="ck" id="ckPrint">
      <button class="link back no-print" id="ckBack" type="button">‹ Việc của tôi</button>
      <div class="card ck-head">
        <div class="ckh-main">
          <div class="ckh-kicker">CÔNG TY KỸ THUẬT MÁY BAY (VAECO) • ${esc(teamName(a.team).toUpperCase())}</div>
          <h1>CHECK LIST ${esc(BR[a.branch])} HẰNG NGÀY – ${esc(teamName(a.team).toUpperCase())}</h1>
        </div>
        <div class="ckh-date"><div><span>Ngày kiểm tra</span><b>${fmtDate(date)}</b></div><div><span>Thứ trong tuần</span><b>${DOW[isoDow(date)]}</b></div></div>
      </div>
      <div class="card ck-info">
        ${a.branch === 'SAG' ? `<div class="cki-zone"><span class="cki-ic" aria-hidden="true">🛡</span><div>
          <div class="cki-l">${/^Tổ/.test(a.zone || '') ? 'Tổ trực SAG hôm nay' : 'Zone trực SAG hôm nay'}</div>
          <div><span class="zone-badge">${esc(zoneLabel(a.zone) || 'Cả đội')}</span>${zoneDays(a.zone) ? ` <span class="muted small">(${esc(zoneDays(a.zone))})</span>` : ''}</div>
          ${a.to && a.zone && /^\d+$|^(128|34|567|AVI)$/i.test(a.to) && String(a.to).toUpperCase() !== zoneKey(a.zone).toUpperCase() ? `<div class="small warn-text">Bạn thuộc tổ ${esc(a.to)} – được phân công hỗ trợ ${esc(zoneLabel(a.zone))}</div>` : '<div class="small ok-text">✓ Đã khớp lịch trực SAG</div>'}
        </div></div>` : `<div class="cki-zone"><span class="cki-ic" aria-hidden="true">🦺</span><div><div class="cki-l">Khu vực</div><b>${esc(teamName(a.team))}${a.zone ? ' · ' + esc(zoneLabel(a.zone)) : a.to ? ' · Tổ ' + esc(a.to) : ''}</b></div></div>`}
        <div class="cki-people"><div class="cki-l">Người kiểm tra ${esc(BR[a.branch])} được phân công <span class="pill info">${people.length} nhân sự</span></div>
          <div class="chips">${people.map((x) => `<span class="pchip ${x.me ? 'me' : ''}">👤 ${esc(x.full_name)} – ${esc(x.vaeco_id)}</span>`).join('')}</div></div>
      </div>
      <div class="big-tabs no-print" role="tablist">${['SAG', 'ATVSLD'].filter((b) => brs.includes(b)).map((b) => `<button class="bt ${b === a.branch ? 'on' : ''}" data-br="${b}" role="tab" aria-selected="${b === a.branch}" type="button"><span aria-hidden="true">${b === 'SAG' ? '✈️' : '🛡️'}</span>${BR[b]}</button>`).join('')}</div>
      <div class="ck-cnt">${cnt.html}</div>
      ${dayLock && ph.status !== 'submitted' ? `<div class="sub-banner ${dayLock === 'future' ? 'info' : 'bad'}"><b>${dayLock === 'future' ? `Chưa đến ngày ${fmtDate(date)}` : `Đã qua ngày ${fmtDate(date)} – phiếu chưa nộp`}</b><span>Check list chỉ điền được trong đúng ngày được phân công${dayLock === 'future' ? '. Đây là bản xem trước.' : '.'}</span></div>` : ''}
      ${ph.status === 'submitted' ? `<div class="sub-banner ok"><b>Đã nộp${ph.submitted_at ? ' lúc ' + fmtTime(ph.submitted_at) : ''}</b><span>${ph.sync === 'synced' ? 'Đã gửi lên hệ thống.' : 'Chờ gửi khi có mạng.'}${date === today ? ' Cần sửa: nhờ P1/P2 mở lại phiếu (trong hôm nay).' : ''}</span></div>` : ''}
      ${ph.sync === 'error' ? `<div class="sub-banner bad"><b>Máy chủ từ chối</b><span>${esc(ph.error || '')}</span></div>` : ''}
      <div class="ck-table ${a.branch === 'SAG' ? 'is-sag' : 'is-atv'} ${ro ? 'ro' : ''}">
        <div class="ckt-head" aria-hidden="true"><div>STT</div><div>Nhóm hạng mục</div><div>Hạng mục kiểm tra chi tiết${a.branch === 'ATVSLD' ? ' (tối đa 30 phút/ngày)' : ' (dành cho NVKT / SAG PIC)'}</div>
          ${a.branch === 'ATVSLD' ? '<div>Thời lượng dự kiến</div>' : ''}<div>Phương pháp thực hiện</div>
          ${a.branch === 'SAG' ? '<div class="ckt-b am">Buổi sáng<small>NIL · FINDING</small></div><div class="ckt-b pm">Buổi chiều<small>NIL · FINDING</small></div>' : '<div class="ckt-b">Check box<small>NIL · FINDING</small></div>'}</div>
        ${items.map((it, i) => (it.section === 'extra' && (i === 0 || items[i - 1].section !== 'extra') ? '<div class="ckt-sec">Nhiệm vụ phát sinh / định kỳ (chỉ tick khi có phát sinh hoặc đến kỳ)</div>' : '') + rowHtml(it, R, ro)).join('')}
      </div>
      <div class="ck-foot">
        <div class="small"><b>Lưu ý thực hiện:</b><ul><li>Tick <b>NIL FINDING</b> khi đạt yêu cầu; tick <b>FINDING</b> khi phát hiện điểm bất thường/sai lệch.</li>
          <li>Khi tick <b>FINDING</b>, nhập mô tả cụ thể và đính kèm ảnh chụp hiện trường để xử lý và báo cáo.</li></ul></div>
        <div class="small muted right">Biểu mẫu điện tử SAG & ATVSLĐ – ${esc(teamName(a.team))} (VAECO)<br>${esc(BR[a.branch])} | ${fmtDate(date)} (${DOW[isoDow(date)]})${a.zone ? ' | ' + esc(zoneLabel(a.zone)) : ''} | ${esc(a.full_name)} – ${esc(a.vaeco_id)}</div>
      </div>
      <div class="action-bar no-print">
        <button class="btn white" id="ckZalo" type="button">Copy Zalo</button>
        <button class="btn white" id="ckPrintBtn" type="button">In / PDF</button>
        ${ro ? '' : `<button class="btn primary" id="ckSubmit" type="button">Nộp phiếu (${cnt.done}/${cnt.total})</button>`}
      </div>
    </div>`;
  bindChecklist(ro);
  hydrateThumbs($('#view-deploy'));
  if (S.dep.focus) {
    const row = document.getElementById('row-' + S.dep.focus);
    S.dep.focus = null;
    if (row) { row.scrollIntoView({ block: 'center' }); row.classList.add('flash'); setTimeout(() => row.classList.remove('flash'), 1600); const ta = row.querySelector('.fnote'); if (ta && !ta.value) setTimeout(() => ta.focus(), 400); }
  }
  if (navigator.onLine && !DP.loaded[ph.phieu_id]) { DP.loaded[ph.phieu_id] = 1; refreshFromServer(ph); }
}
DP.loaded = {};

function counters(branch, daily, R) {
  const c = (b) => {
    const st = daily.map((it) => (R[it.item_id + '_' + b] || {}).status || '');
    return { nil: st.filter((x) => x === 'NIL').length, fin: st.filter((x) => x === 'FINDING').length, n: daily.length };
  };
  if (branch === 'SAG') {
    const s = c('S'), ch = c('C');
    return { done: s.nil + s.fin + ch.nil + ch.fin, total: daily.length * 2,
      html: `<span class="cnt am">Sáng NIL: <b>${s.nil}/${s.n}</b> | FINDING: <b class="f">${s.fin}</b></span><span class="cnt pm">Chiều NIL: <b>${ch.nil}/${ch.n}</b> | FINDING: <b class="f">${ch.fin}</b></span>` };
  }
  const x = c('X');
  return { done: x.nil + x.fin, total: daily.length, html: `<span class="cnt am">NIL FINDING: <b>${x.nil}/${x.n}</b></span><span class="cnt bad">FINDING: <b class="f">${x.fin}</b></span>` };
}

function rowHtml(it, R, ro) {
  const ses = sessionsOf(it);
  const anyF = ses.some((b) => (R[it.item_id + '_' + b] || {}).status === 'FINDING');
  const btns = (b) => {
    const r = R[it.item_id + '_' + b] || {};
    return `<div class="tick ${b === 'S' ? 'am' : b === 'C' ? 'pm' : ''}" data-tick="${b}">
      ${b !== 'X' ? `<span class="tick-l">${b === 'S' ? 'Sáng' : 'Chiều'}</span>` : ''}
      <button class="tb nil ${r.status === 'NIL' ? 'on' : ''}" data-it="${esc(it.item_id)}" data-b="${b}" data-st="NIL" type="button" ${ro ? 'disabled' : ''} aria-pressed="${r.status === 'NIL'}" aria-label="${esc(it.group)} ${b !== 'X' ? BUOI[b] : ''}: NIL FINDING">NIL</button>
      <button class="tb fin ${r.status === 'FINDING' ? 'on' : ''}" data-it="${esc(it.item_id)}" data-b="${b}" data-st="FINDING" type="button" ${ro ? 'disabled' : ''} aria-pressed="${r.status === 'FINDING'}" aria-label="${esc(it.group)} ${b !== 'X' ? BUOI[b] : ''}: FINDING">${r.status === 'FINDING' ? '!' : 'FINDING'}</button></div>`;
  };
  return `<div class="ckt-row ${anyF ? 'has-f' : ''}" id="row-${esc(it.item_id)}">
    <div class="c-stt">${it.stt || ''}</div>
    <div class="c-grp">${it.stt ? it.stt + '. ' : ''}${esc(it.group)}${it.photo_required ? ' <span class="pill warn">Bắt buộc ảnh</span>' : ''}</div>
    <div class="c-cnt">${rich(it.content)}</div>
    ${it.branch === 'ATVSLD' ? `<div class="c-dur">${esc(it.duration || '')}</div>` : ''}
    <div class="c-mth">${rich(it.method)}</div>
    ${ses.map(btns).join('')}
    ${ses.filter((b) => (R[it.item_id + '_' + b] || {}).status === 'FINDING').map((b) => findingBox(it, b, R[it.item_id + '_' + b], ro)).join('')}
  </div>`;
}
function findingBox(it, b, r, ro) {
  const photos = r.photos || [];
  return `<div class="fbox" data-fb="${b}">
    <div class="fb-h"><b>FINDING${b !== 'X' ? ' · ' + BUOI[b] : ''}</b>${r.found_at ? `<span class="muted small">${fmtTime(r.found_at)}</span>` : ''}</div>
    <textarea class="input fnote" data-it="${esc(it.item_id)}" data-b="${b}" rows="2" maxlength="2000" placeholder="Bắt buộc mô tả chi tiết FINDING…" ${ro ? 'disabled' : ''}>${esc(r.note || '')}</textarea>
    <div class="thumbs">${photos.map((p) => `<span class="th-wrap"><img class="thumb" ${p.data ? `src="${p.data}"` : `data-fid="${esc(p.file_id)}"`} alt="Ảnh finding ${p.slot}" data-view="${esc(it.item_id)}|${b}|${p.slot}">
      ${ro ? '' : `<button class="th-x" data-delph="${esc(it.item_id)}|${b}|${p.slot}" type="button" aria-label="Xóa ảnh ${p.slot}">✕</button>`}</span>`).join('')}
      ${!ro && photos.length < 2 ? `<label class="btn danger-solid small addph">📷 + Ảnh<input type="file" accept="image/*" capture="environment" data-addph="${esc(it.item_id)}|${b}" hidden></label>` : ''}</div>
  </div>`;
}

function bindChecklist(ro) {
  const v = $('#view-deploy');
  $('#ckBack').addEventListener('click', () => { S.dep.date = null; RENDER.deploy(); });
  $$('.big-tabs [data-br]', v).forEach((b) => b.addEventListener('click', () => { S.dep.branch = b.dataset.br; RENDER.deploy(); }));
  $('#ckZalo').addEventListener('click', copyZalo);
  $('#ckPrintBtn').addEventListener('click', () => window.print());
  $$('img[data-view]', v).forEach((img) => img.addEventListener('click', () => {
    const [it, b, slot] = img.dataset.view.split('|');
    const r = DP.recs[it + '_' + b];
    const p = r && (r.photos || []).find((x) => String(x.slot) === slot);
    if (p) openViewer(p);
  }));
  if (ro) return;
  $$('.tb[data-st]', v).forEach((btn) => btn.addEventListener('click', () => setTick(btn.dataset.it, btn.dataset.b, btn.dataset.st)));
  $$('.fnote', v).forEach((ta) => {
    let t;
    ta.addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => saveNote(ta.dataset.it, ta.dataset.b, ta.value), 400); });
    ta.addEventListener('blur', () => { clearTimeout(t); saveNote(ta.dataset.it, ta.dataset.b, ta.value); });
  });
  $$('input[data-addph]', v).forEach((inp) => inp.addEventListener('change', () => addPhoto(inp)));
  $$('[data-delph]', v).forEach((b) => b.addEventListener('click', () => delPhoto(b.dataset.delph)));
  $('#ckSubmit').addEventListener('click', submitPhieu);
}

function dayOk() {
  if (DP.ph && DP.ph.asg.shift_date === ymd()) return true;
  toast(`Check list chỉ điền được trong ngày ${fmtDate(DP.ph.asg.shift_date)}`, 'warn');
  RENDER.deploy();
  return false;
}
async function saveRec(it, b, patch) {
  const ph = DP.ph;
  const key = it.item_id + '_' + b;
  const now = nowIso();
  const r = DP.recs[key] || { record_id: rid(ph.phieu_id, it.item_id, b), phieu_id: ph.phieu_id, item_id: it.item_id, item_group: it.group,
    item_content: plain(it.content), buoi: b, status: '', note: '', photos: [], created_at: now, local_by: S.user.vaeco_id };
  Object.assign(r, patch, { updated_at: now, sync: 'pending', error: '' });
  DP.recs[key] = r;
  await DB.put('records', r);
  await touchPhieu();
  return r;
}
async function touchPhieu() {
  const ph = DP.ph;
  const daily = DP.items.filter((i) => i.section !== 'extra');
  const c = counters(ph.asg.branch, daily, DP.recs);
  ph.done = c.done; ph.total = c.total;
  if (!ph.started_at) ph.started_at = nowIso();
  ph.updated_at = nowIso(); ph.sync = 'pending'; ph.local_by = S.user.vaeco_id;
  await DB.put('phieus', ph);
  const cnt = $('.ck-cnt'); if (cnt) cnt.innerHTML = c.html;
  const sb = $('#ckSubmit'); if (sb) sb.textContent = `Nộp phiếu (${c.done}/${c.total})`;
  refreshCounts();
  scheduleSync();
}
function itemById(id) { return DP.items.find((i) => i.item_id === id); }
function rerenderRow(itemId) {
  const it = itemById(itemId);
  const el = document.getElementById('row-' + itemId);
  if (!it || !el) return RENDER.deploy();
  el.outerHTML = rowHtml(it, DP.recs, false);
  const row = document.getElementById('row-' + itemId);
  $$('.tb[data-st]', row).forEach((btn) => btn.addEventListener('click', () => setTick(btn.dataset.it, btn.dataset.b, btn.dataset.st)));
  $$('.fnote', row).forEach((ta) => {
    let t;
    ta.addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => saveNote(ta.dataset.it, ta.dataset.b, ta.value), 400); });
    ta.addEventListener('blur', () => { clearTimeout(t); saveNote(ta.dataset.it, ta.dataset.b, ta.value); });
  });
  $$('input[data-addph]', row).forEach((inp) => inp.addEventListener('change', () => addPhoto(inp)));
  $$('[data-delph]', row).forEach((b) => b.addEventListener('click', () => delPhoto(b.dataset.delph)));
  $$('img[data-view]', row).forEach((img) => img.addEventListener('click', () => {
    const [i2, b2, slot] = img.dataset.view.split('|');
    const r = DP.recs[i2 + '_' + b2];
    const p = r && (r.photos || []).find((x) => String(x.slot) === slot);
    if (p) openViewer(p);
  }));
  hydrateThumbs(row);
  return row;
}
async function setTick(itemId, b, st) {
  if (!dayOk()) return;
  const it = itemById(itemId);
  const cur = (DP.recs[itemId + '_' + b] || {}).status || '';
  const next = cur === st ? '' : st;
  const patch = { status: next };
  if (next === 'FINDING' && !(DP.recs[itemId + '_' + b] || {}).found_at) patch.found_at = nowIso();
  await saveRec(it, b, patch);
  const row = rerenderRow(itemId);
  if (next === 'FINDING' && row) { const ta = row.querySelector(`.fnote[data-b="${b}"]`); if (ta) ta.focus(); }
}
async function saveNote(itemId, b, text) {
  const r = DP.recs[itemId + '_' + b];
  if (!r || (r.note || '') === text) return;
  await saveRec(itemById(itemId), b, { note: text });
}
async function addPhoto(inp) {
  if (!dayOk()) return;
  const [itemId, b] = inp.dataset.addph.split('|');
  const f = inp.files && inp.files[0];
  if (!f) return;
  const lbl = inp.closest('.addph');
  if (lbl) { lbl.classList.add('busy'); lbl.firstChild.textContent = 'Đang nén…'; }
  try {
    const c = await compressPhoto(f);
    const r = DP.recs[itemId + '_' + b];
    const photos = (r.photos || []).slice();
    const used = photos.map((p) => p.slot);
    const slot = used.includes(1) ? 2 : 1;
    photos.push({ slot, data: c.data, mime: c.mime, info: c.info });
    await saveRec(itemById(itemId), b, { photos });
    toast(`Đã nén ảnh ${c.info.orig_w}×${c.info.orig_h} (${c.info.orig_kb} KB) → ${c.info.kb} KB`, 'ok');
  } catch (e) { toast('Không xử lý được ảnh: ' + e.message, 'err'); }
  rerenderRow(itemId);
}
async function delPhoto(key) {
  const [itemId, b, slot] = key.split('|');
  const r = DP.recs[itemId + '_' + b];
  if (!r) return;
  if (!(await confirmBox('Xóa ảnh này khỏi finding?', 'Xóa ảnh', true))) return;
  await saveRec(itemById(itemId), b, { photos: (r.photos || []).filter((p) => String(p.slot) !== slot) });
  rerenderRow(itemId);
}

async function submitPhieu() {
  if (!dayOk()) return;
  const ph = DP.ph;
  const daily = DP.items.filter((i) => i.section !== 'extra');
  const missing = [];
  daily.forEach((it) => sessionsOf(it).forEach((b) => { if (!(DP.recs[it.item_id + '_' + b] || {}).status) missing.push({ it, b, why: 'chưa tick' }); }));
  Object.values(DP.recs).forEach((r) => {
    if (r.status !== 'FINDING') return;
    const it = itemById(r.item_id);
    if (!it) return;
    if (String(r.note || '').trim().length < 5) missing.push({ it, b: r.buoi, why: 'chưa mô tả FINDING' });
    else if (it.photo_required && !(r.photos || []).length) missing.push({ it, b: r.buoi, why: 'thiếu ảnh' });
  });
  if (missing.length) {
    const m = missing[0];
    toast(`Còn ${missing.length} chỗ chưa xong – mục ${m.it.stt} ${m.it.group}${m.b !== 'X' ? ' (' + BUOI[m.b].toLowerCase() + ')' : ''}: ${m.why}`, 'warn');
    const el = document.getElementById('row-' + m.it.item_id);
    if (el) { el.scrollIntoView({ behavior: 'smooth', block: 'center' }); el.classList.add('flash'); setTimeout(() => el.classList.remove('flash'), 1600); }
    return;
  }
  const fins = Object.values(DP.recs).filter((r) => r.status === 'FINDING').length;
  const ok = await confirmBox(`Nộp phiếu ${BR[ph.asg.branch]} ngày ${fmtDate(ph.asg.shift_date)}${fins ? ` với ${fins} FINDING` : ' – All good'}? Sau khi nộp không sửa được (trừ khi P1/P2 mở lại).`, 'Nộp phiếu');
  if (!ok) return;
  ph.status = 'submitted'; ph.submitted_at = nowIso(); ph.updated_at = nowIso(); ph.sync = 'pending'; ph.local_by = S.user.vaeco_id;
  await DB.put('phieus', ph);
  toast(navigator.onLine ? 'Đã nộp – đang gửi lên hệ thống' : 'Đã nộp trên máy – sẽ tự gửi khi có mạng', 'ok');
  await refreshCounts();
  syncNow(false);
  RENDER.deploy();
}

/** Lấy kết quả trên máy chủ (khi mở phiếu trên máy khác / P1/P2 mở lại) */
async function refreshFromServer(ph) {
  try {
    const j = await api('phieuDetail', { phieu_id: ph.phieu_id });
    let changed = false;
    const fins = {};
    (j.findings || []).forEach((f) => { fins[f.record_id] = f; });
    for (const s of j.records || []) {
      const key = s.item_id + '_' + (s.buoi || 'X');
      const loc = DP.recs[key];
      if (loc && loc.sync !== 'synced') continue;
      if (loc && String(loc.updated_at || '') >= String(s.updated_at || '') && loc.status === s.status) continue;
      const f = fins[s.record_id];
      const photos = f ? [1, 2].filter((n) => f['photo' + n + '_id']).map((n) => ({ slot: n, file_id: f['photo' + n + '_id'], info: parseInfo(f['photo' + n + '_info']) })) : [];
      const r = Object.assign(loc || {}, { record_id: s.record_id, phieu_id: s.phieu_id, item_id: s.item_id, item_group: s.item_group, buoi: s.buoi || 'X', status: s.status,
        note: s.note || '', photos, found_at: f ? f.reported_at : '', created_at: s.created_at, updated_at: s.updated_at, sync: 'synced', local_by: S.user.vaeco_id });
      await DB.put('records', r);
      changed = true;
    }
    const p = j.phieu || {};
    const cur = await DB.get('phieus', ph.phieu_id);
    if (cur && cur.sync === 'synced') {
      const st = p.status === 'submitted' ? 'submitted' : 'draft';
      if (cur.status !== st) { cur.status = st; cur.submitted_at = p.submitted_at || ''; changed = true; }
      if (j.assignment) cur.asg = Object.assign(cur.asg || {}, j.assignment);
      await DB.put('phieus', cur);
    }
    if (changed && S.view === 'deploy' && S.dep.date) RENDER.deploy();
  } catch (e) { /* offline hoặc lỗi: dùng dữ liệu trên máy */ }
}

function zaloText() {
  const ph = DP.ph, a = ph.asg;
  const daily = DP.items.filter((i) => i.section !== 'extra');
  const R = DP.recs;
  const L = [`[CHECK LIST ${BR[a.branch]} – ${teamName(a.team).toUpperCase()}] ${DOW[isoDow(a.shift_date)]} ${fmtDate(a.shift_date)}`];
  L.push(`${a.zone ? zoneLabel(a.zone) + ' · ' : ''}Người kiểm tra: ${a.full_name} (${a.vaeco_id})`);
  const line = (b, label) => {
    const st = daily.map((it) => (R[it.item_id + '_' + b] || {}).status || '');
    return `${label}NIL ${st.filter((x) => x === 'NIL').length}/${daily.length} · FINDING ${st.filter((x) => x === 'FINDING').length}`;
  };
  if (a.branch === 'SAG') { L.push(line('S', 'Sáng: ')); L.push(line('C', 'Chiều: ')); } else L.push(line('X', ''));
  const fs = DP.items.flatMap((it) => sessionsOf(it).map((b) => ({ it, b, r: R[it.item_id + '_' + b] }))).filter((x) => x.r && x.r.status === 'FINDING');
  if (fs.length) {
    L.push('FINDING:');
    fs.forEach((x, i) => L.push(`${i + 1}. ${x.b !== 'X' ? '(' + (x.b === 'S' ? 'Sáng' : 'Chiều') + ') ' : ''}${x.it.stt}. ${x.it.group}: ${x.r.note || '(chưa mô tả)'}${(x.r.photos || []).length ? ` [${x.r.photos.length} ảnh]` : ''}`));
  } else L.push('✅ All good – không có FINDING');
  L.push(ph.status === 'submitted' ? `Đã nộp ${fmtTime(ph.submitted_at)}` : 'Chưa nộp');
  return L.join('\n');
}
async function copyZalo() {
  const t = zaloText();
  try { await navigator.clipboard.writeText(t); toast('Đã copy báo cáo – dán vào nhóm Zalo', 'ok'); } catch (e) {
    openSheet({ title: 'Báo cáo Zalo', body: `<textarea class="input" rows="12" id="zaloTa">${esc(t)}</textarea><p class="small muted">Chọn toàn bộ rồi copy.</p>` });
    $('#zaloTa').select();
  }
}
