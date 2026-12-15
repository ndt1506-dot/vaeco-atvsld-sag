/* TRIỂN KHAI: việc của tôi + checklist SAG / ATVSLĐ (chạy offline) + theo dõi triển khai (P1/P2)
 * (từ v2.0.5) bảng theo mẫu CHECKLIST (cột NIL/FINDING tách riêng + cột Finding – Note), ký tên xác nhận (chữ ký tay), báo cáo Zalo theo mẫu mới */
'use strict';

const DP = { phieus: [], recs: {}, mon: { date: null, team: null } };
const rid = (pid, item, b) => `${pid}_${item}_${b}`;
const sessionsOf = (it) => (it.branch === 'SAG' ? ['S', 'C'] : ['X']);
const MAX_FINDINGS_PER_ITEM = 10;

/* Một mục (một buổi) có thể có nhiều FINDING, mỗi finding một ô riêng: mô tả + ảnh.
 * r.findings = [{ n, note, found_at }], ảnh vẫn nằm chung trong r.photos (slot không trùng trong cả mục), p.fn = số finding.
 * Dữ liệu cũ (chưa có r.findings) được coi là 1 finding: r.note + r.photos. */
function recFindings(r) {
  if (!r) return [];
  const list = Array.isArray(r.findings) && r.findings.length ? r.findings : [{ n: 1, note: r.note || '', found_at: r.found_at || '' }];
  return list.map((x) => ({ n: Number(x.n) || 1, note: x.note || '', found_at: x.found_at || '', fix_status: x.fix_status || '', fix_note: x.fix_note || '', closed_at: x.closed_at || '', fix_photos: x.fix_photos || [],
    photos: (r.photos || []).filter((p) => (Number(p.fn) || 1) === (Number(x.n) || 1)) }));
}
/** Ghi chú gộp của cả mục (cột Ghi chú của KET_QUA, báo cáo cũ) */
function joinFindingNotes(list) {
  if (list.length <= 1) return list.length ? list[0].note || '' : '';
  return list.map((x, i) => `${i + 1}) ${String(x.note || '').trim()}`).join('\n');
}
function findingsPatch(list) {
  const findings = list.map((x) => ({ n: x.n, note: x.note || '', found_at: x.found_at || '', fix_status: x.fix_status || '', fix_note: x.fix_note || '', closed_at: x.closed_at || '', fix_photos: x.fix_photos || [] }));
  return { findings, note: joinFindingNotes(findings), found_at: (findings[0] || {}).found_at || '' };
}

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
async function renderMonitor(fresh) {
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
    await cached('board', { date: DP.mon.date, team: DP.mon.team }, (j) => {
    if (!$('#monList')) return;
    const cards = Object.keys(j.cells).filter((k) => k.endsWith('|' + DP.mon.date)).flatMap((k) => j.cells[k]).filter((c) => !c.quick);
    $('#monList').innerHTML = cards.length ? `<div class="mon-grid">${cards.map((c) => boardCard(c, 'full')).join('')}</div>`
      : `<p class="muted">Chưa có phân công ngày ${fmtDate(DP.mon.date)}.${isMgr() ? ' Vào mục Phân công để giao việc.' : ''}</p>`;
    bindBoardCards($('#monList'));
    }, { slot: 'monList', box: '#monList', fresh: fresh === true });
  } catch (e) { if ($('#monList')) $('#monList').innerHTML = `<p class="muted">${e.kind === 'OFFLINE' ? 'Cần có mạng để xem tiến độ.' : esc(e.message)}</p>`; }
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
          <h1>CHECKLIST ${esc(BR[a.branch])} HẰNG NGÀY – ${esc(teamName(a.team).toUpperCase())}</h1>
        </div>
        <div class="ckh-date"><div><span>Ngày kiểm tra</span><b>${fmtDate(date)}</b></div><div><span>Thứ trong tuần</span><b>${DOW[isoDow(date)]}</b></div></div>
      </div>
      <div class="card ck-info">
        ${a.branch === 'SAG' ? `<div class="cki-zone"><span class="cki-ic" aria-hidden="true">🛡</span><div>
          <div class="cki-l">${/^Tổ/.test(a.zone || '') ? 'Tổ trực SAG hôm nay' : 'Zone trực SAG hôm nay'}</div>
          <div><span class="zone-badge">${esc(zoneLabel(a.zone) || 'Cả đội')}</span>${zoneDays(a.zone) ? ` <span class="muted small">(${esc(zoneDays(a.zone))})</span>` : ''}</div>
          ${a.to && a.zone && toKeyOf(teamInfo(a.team).to_rule, a.to) && toKeyOf(teamInfo(a.team).to_rule, a.to) !== zoneKey(a.zone).toUpperCase() ? `<div class="small warn-text">Bạn thuộc tổ ${esc(toLabel(teamInfo(a.team).to_rule, a.to))} – được phân công hỗ trợ ${esc(zoneLabel(a.zone))}</div>` : '<div class="small ok-text">✓ Đã khớp lịch trực SAG</div>'}
        </div></div>` : `<div class="cki-zone"><span class="cki-ic" aria-hidden="true">🦺</span><div><div class="cki-l">Khu vực</div><b>${esc(teamName(a.team))}${a.zone ? ' · ' + esc(zoneLabel(a.zone)) : a.to ? ' · ' + esc(toLabel(teamInfo(a.team).to_rule, a.to)) : ''}</b></div></div>`}
        <div class="cki-people"><div class="cki-l">Người kiểm tra ${esc(BR[a.branch])} được phân công <span class="pill info">${people.length} nhân sự</span></div>
          <div class="chips">${people.map((x) => `<span class="pchip ${x.me ? 'me' : ''}">👤 ${esc(x.full_name)} – ${esc(x.vaeco_id)}</span>`).join('')}</div></div>
      </div>
      <div class="big-tabs no-print" role="tablist">${['SAG', 'ATVSLD'].filter((b) => brs.includes(b)).map((b) => `<button class="bt ${b === a.branch ? 'on' : ''}" data-br="${b}" role="tab" aria-selected="${b === a.branch}" type="button"><span aria-hidden="true">${b === 'SAG' ? '✈️' : '🛡️'}</span>${BR[b]}</button>`).join('')}</div>
      <div class="ck-cnt">${cnt.html}</div>
      ${dayLock && ph.status !== 'submitted' ? `<div class="sub-banner ${dayLock === 'future' ? 'info' : 'bad'}"><b>${dayLock === 'future' ? `Chưa đến ngày ${fmtDate(date)}` : `Đã qua ngày ${fmtDate(date)} – phiếu chưa nộp`}</b><span>Checklist chỉ điền được trong đúng ngày được phân công${dayLock === 'future' ? '. Đây là bản xem trước.' : '.'}</span></div>` : ''}
      ${ph.status === 'submitted' ? `<div class="sub-banner ok"><b>Đã nộp${ph.submitted_at ? ' lúc ' + fmtTime(ph.submitted_at) : ''}</b><span>${ph.sync === 'synced' ? 'Đã gửi lên hệ thống.' : 'Chờ gửi khi có mạng.'}${date === today ? ' Cần sửa: nhờ P1/P2 mở lại phiếu (trong hôm nay).' : ''} Phần khắc phục của từng finding vẫn cập nhật được sau khi nộp.</span></div>` : ''}
      ${ph.sync === 'error' ? `<div class="sub-banner bad"><b>Máy chủ từ chối</b><span>${esc(ph.error || '')}</span></div>` : ''}
      <div class="ck-table ${a.branch === 'SAG' ? 'is-sag' : 'is-atv'} ${ro ? 'ro' : ''}">
        <div class="ckt-head" aria-hidden="true">
          <div class="h2r">STT</div><div class="h2r">Nhóm hạng mục</div><div class="h2r">Hạng mục kiểm tra chi tiết${a.branch === 'ATVSLD' ? ' (tối đa 30 phút/ngày)' : ' (dành cho NVKT / SAG PIC)'}</div>
          ${a.branch === 'ATVSLD' ? '<div class="h2r">Thời lượng dự kiến</div>' : ''}<div class="h2r">Phương pháp thực hiện</div>
          ${a.branch === 'SAG' ? '<div class="hgrp am">Buổi sáng</div><div class="hgrp pm">Buổi chiều</div>' : '<div class="hgrp">Check box</div>'}
          <div class="h2r">Finding – Note</div>
          ${(a.branch === 'SAG' ? ['am', 'am', 'pm', 'pm'] : ['', '']).map((c, k) => `<div class="hsub ${c} ${k % 2 ? 'f' : 'n'}">${k % 2 ? 'FINDING' : 'NIL FINDING'}</div>`).join('')}
        </div>
        ${items.map((it, i) => (it.section === 'extra' && (i === 0 || items[i - 1].section !== 'extra') ? '<div class="ckt-sec">Nhiệm vụ phát sinh / định kỳ (chỉ tick khi có phát sinh hoặc đến kỳ)</div>' : '') + rowHtml(it, R, ro)).join('')}
      </div>
      <div class="ck-foot">
        <div class="small"><b>Lưu ý thực hiện:</b><ul><li>Tick <b>NIL FINDING</b> khi đạt yêu cầu; tick <b>FINDING</b> khi phát hiện điểm bất thường/sai lệch.</li>
          <li>Khi tick <b>FINDING</b>, nhập mô tả cụ thể và đính kèm ảnh chụp hiện trường để xử lý và báo cáo.</li>
          <li>Phần <b>Khắc phục</b> không bắt buộc khi nộp phiếu; có thể quay lại điền nội dung, thêm ảnh và bấm <b>Đã khắc phục</b> sau.</li></ul></div>
        ${signHtml(ph)}
        <div class="small muted right">Biểu mẫu điện tử SAG & ATVSLĐ – ${esc(teamName(a.team))} (VAECO)<br>${esc(BR[a.branch])} | ${fmtDate(date)} (${DOW[isoDow(date)]})${a.zone ? ' | ' + esc(zoneLabel(a.zone)) : ''} | ${esc(a.full_name)} – ${esc(a.vaeco_id)}</div>
      </div>
      <div class="action-bar no-print ${ro ? 'n3' : ''}">
        <button class="btn white" id="ckZalo" type="button"><span class="wide-only">Copy</span>Zalo</button>
        <button class="btn white" id="ckPrintBtn" type="button">In<span class="wide-only">/ PDF</span></button>
        ${dayLock === 'future' ? '' : `<button class="btn white" id="ckSign" type="button">✍️ ${ph.sign ? 'Ký lại' : 'Ký<span class="wide-only">tên</span>'}</button>`}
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
      <button class="tb nil ${r.status === 'NIL' ? 'on' : ''}" data-it="${esc(it.item_id)}" data-b="${b}" data-st="NIL" type="button" ${ro ? 'disabled' : ''} aria-pressed="${r.status === 'NIL'}" aria-label="${esc(it.group)} ${b !== 'X' ? BUOI[b] : ''}: NIL FINDING"><span class="lbl">NIL</span><span class="ico">✓</span></button>
      <button class="tb fin ${r.status === 'FINDING' ? 'on' : ''}" data-it="${esc(it.item_id)}" data-b="${b}" data-st="FINDING" type="button" ${ro ? 'disabled' : ''} aria-pressed="${r.status === 'FINDING'}" aria-label="${esc(it.group)} ${b !== 'X' ? BUOI[b] : ''}: FINDING"><span class="lbl">FINDING</span><span class="ico">!</span></button></div>`;
  };
  return `<div class="ckt-row ${anyF ? 'has-f' : ''}" id="row-${esc(it.item_id)}">
    <div class="c-stt">${it.stt || ''}</div>
    <div class="c-grp">${it.stt ? it.stt + '. ' : ''}${esc(it.group)}${it.photo_required ? ' <span class="pill warn">Bắt buộc ảnh</span>' : ''}</div>
    <div class="c-cnt">${rich(it.content)}</div>
    ${it.branch === 'ATVSLD' ? `<div class="c-dur">${esc(it.duration || '')}</div>` : ''}
    <div class="c-mth">${rich(it.method)}</div>
    ${ses.map(btns).join('')}
    <div class="c-fn">${ses.filter((b) => (R[it.item_id + '_' + b] || {}).status === 'FINDING').map((b) => findingBox(it, b, R[it.item_id + '_' + b], ro)).join('')}</div>
  </div>`;
}
function findingBox(it, b, r, ro) {
  const key = `${esc(it.item_id)}|${b}`;
  const list = recFindings(r);
  const many = list.length > 1;
  return `<div class="fbox" data-fb="${b}">
    <div class="fb-h"><b>FINDING${b !== 'X' ? ' · ' + BUOI[b] : ''}${many ? ` (${list.length})` : ''}</b></div>
    ${list.map((f, i) => `<div class="fentry" data-fn="${f.n}">
      <div class="fe-h"><b>Finding ${i + 1}</b>${f.found_at ? `<span class="muted small">${fmtTime(f.found_at)}</span>` : ''}
        ${!ro && many ? `<button class="link danger small fe-del" data-delf="${key}|${f.n}" type="button">Xóa finding</button>` : ''}</div>
      <textarea class="input fnote" data-it="${esc(it.item_id)}" data-b="${b}" data-n="${f.n}" rows="2" maxlength="2000" placeholder="Bắt buộc mô tả chi tiết FINDING…" ${ro ? 'disabled' : ''}>${esc(f.note)}</textarea>
      <div class="thumbs">${f.photos.map((p) => `<span class="th-wrap"><img class="thumb" ${p.data ? `src="${p.data}"` : `data-fid="${esc(p.file_id)}"`} alt="Ảnh finding ${i + 1}" data-view="${key}|${p.slot}">
        ${ro ? '' : `<button class="th-x" data-delph="${key}|${p.slot}" type="button" aria-label="Xóa ảnh">✕</button>`}</span>`).join('')}
        ${!ro && f.photos.length < maxFindingPhotos() ? `<label class="btn danger-solid small addph" title="Chụp thêm 1 ảnh cho finding ${i + 1}">📷 + Ảnh<input type="file" accept="image/*" capture="environment" data-addph="${key}|${f.n}" hidden></label>
        <label class="btn danger-outline small addph" title="Chọn ảnh có sẵn trong điện thoại">🖼 Thư viện<input type="file" accept="image/*" multiple data-addph="${key}|${f.n}" hidden></label>` : ''}</div>
      ${fixHtml(key, f)}
    </div>`).join('')}
    ${!ro && list.length < MAX_FINDINGS_PER_ITEM ? `<button class="btn danger-outline small addf" data-addf="${key}" type="button">＋ Thêm finding</button>` : ''}
  </div>`;
}

/** Phần khắc phục của 1 finding: hiện sau khi finding đã có mô tả (đã báo cáo). Nội dung khắc phục không bắt buộc. */
const FIXPEND = {};   // ảnh khắc phục đã chọn, chưa gửi: fixKey → [{ data, mime, info }]
const FIX_PHOTO_MAX = 10;
function fixHtml(key, f) {
  if (!String(f.note || '').trim()) return '';
  const closed = f.fix_status === 'CLOSED';
  const fk = `${key}|${f.n}`;
  const saved = f.fix_photos || [];
  const pend = FIXPEND[fk] || [];
  const thumbs = saved.map((p) => `<span class="th-wrap"><img class="thumb" ${p.data ? `src="${p.data}"` : `data-fid="${esc(p.file_id)}"`} alt="Ảnh khắc phục" data-fxview="${esc(p.file_id)}">
      ${closed ? '' : `<button class="th-x no-print" data-fxdel="${esc(p.file_id)}" type="button" aria-label="Xóa ảnh">✕</button>`}</span>`).join('')
    + pend.map((p, i) => `<span class="th-wrap pend"><img class="thumb" src="${p.data}" alt="Ảnh khắc phục chờ gửi" data-fxpv="${i}">
      <button class="th-x no-print" data-fxpdel="${i}" type="button" aria-label="Bỏ ảnh">✕</button></span>`).join('');
  const room = !closed && saved.length + pend.length < FIX_PHOTO_MAX;
  return `<div class="ffix ${closed ? 'closed' : ''}" data-fix="${fk}">
    <div class="ff-h"><b>Khắc phục</b><span class="pill ${closed ? 'ok' : 'bad'}">${closed ? '✓ Đã khắc phục' : 'Chưa khắc phục'}</span>${closed && f.closed_at ? `<span class="muted small">${fmtTime(f.closed_at)}</span>` : ''}</div>
    ${closed ? (f.fix_note ? `<p class="ff-note">${esc(f.fix_note)}</p>` : '')
      : `<textarea class="input fx-note" rows="2" maxlength="1000" placeholder="Nội dung khắc phục (không bắt buộc)">${esc(f.fix_note || '')}</textarea>`}
    ${thumbs || room ? `<div class="thumbs">${thumbs}
      ${room ? `<label class="btn ok-outline small addph no-print">📷 Chụp ảnh<input type="file" accept="image/*" capture="environment" data-fxadd hidden></label>
      <label class="btn ok-outline small addph no-print">🖼 Thư viện<input type="file" accept="image/*" multiple data-fxadd hidden></label>` : ''}</div>` : ''}
    ${pend.length ? `<p class="small muted no-print">${pend.length} ảnh sẽ được gửi khi bấm “Đã khắc phục”.</p>` : ''}
    ${closed ? '<button class="link small no-print" data-fx="OPEN" type="button">Mở lại finding</button>'
      : '<button class="btn ok-solid small no-print" data-fx="CLOSED" type="button">✓ Đã khắc phục</button>'}
  </div>`;
}
/** Vẽ lại khung khắc phục của 1 finding (giữ nội dung đang gõ) */
function redrawFix(fk) {
  const [itemId, b, n] = fk.split('|');
  const box = document.querySelector(`.ffix[data-fix="${CSS.escape(fk)}"]`);
  const r = DP.recs[itemId + '_' + b];
  const f = r && recFindings(r).find((x) => x.n === Number(n));
  if (!box || !f) return;
  const ni = box.querySelector('.fx-note');
  if (ni && f.fix_status !== 'CLOSED') f.fix_note = ni.value;
  const host = box.parentElement;
  box.outerHTML = fixHtml(itemId + '|' + b, f);
  const nb = host.querySelector(`.ffix[data-fix="${CSS.escape(fk)}"]`);
  if (nb) { bindFixUI(nb); hydrateThumbs(nb); }
}
function bindFixUI(root) {
  const boxes = root.matches && root.matches('.ffix') ? [root] : $$('.ffix', root);
  boxes.forEach((box) => {
    const fk = box.dataset.fix;
    $$('[data-fx]', box).forEach((b) => b.addEventListener('click', () => {
      const ni = box.querySelector('.fx-note');
      setFix(fk, b.dataset.fx, ni ? ni.value.trim() : undefined, b);
    }));
    $$('input[data-fxadd]', box).forEach((inp) => inp.addEventListener('change', async () => {
      const files = [...(inp.files || [])];
      inp.value = '';
      if (!files.length) return;
      const lbl = inp.closest('.addph');
      if (lbl) { lbl.classList.add('busy'); lbl.firstChild.textContent = 'Đang nén…'; }
      const [itemId, b, n] = fk.split('|');
      const f = recFindings(DP.recs[itemId + '_' + b]).find((x) => x.n === Number(n)) || {};
      const list = FIXPEND[fk] = FIXPEND[fk] || [];
      let skipped = 0;
      for (const file of files) {
        if ((f.fix_photos || []).length + list.length >= FIX_PHOTO_MAX) { skipped++; continue; }
        try { const c = await compressPhoto(file); list.push({ data: c.data, mime: c.mime, info: c.info }); } catch (e) { toast('Không xử lý được ảnh: ' + e.message, 'err'); }
      }
      if (skipped) toast(`Tối đa ${FIX_PHOTO_MAX} ảnh khắc phục – bỏ qua ${skipped} ảnh`, 'warn');
      redrawFix(fk);
    }));
    $$('[data-fxpdel]', box).forEach((b) => b.addEventListener('click', () => { (FIXPEND[fk] || []).splice(Number(b.dataset.fxpdel), 1); redrawFix(fk); }));
    $$('[data-fxpv]', box).forEach((img) => img.addEventListener('click', () => { const p = (FIXPEND[fk] || [])[Number(img.dataset.fxpv)]; if (p) openViewer(p); }));
    $$('[data-fxview]', box).forEach((img) => img.addEventListener('click', () => openViewer({ file_id: img.dataset.fxview })));
    $$('[data-fxdel]', box).forEach((b) => b.addEventListener('click', async () => {
      if (!(await confirmBox('Xóa ảnh khắc phục này?', 'Xóa ảnh', true))) return;
      const ni = box.querySelector('.fx-note');
      setFix(fk, 'OPEN', ni ? ni.value.trim() : undefined, b, [b.dataset.fxdel]);
    }));
  });
}
const parseFixPhotos = (v) => { if (Array.isArray(v)) return v; try { const a = JSON.parse(v || '[]'); return Array.isArray(a) ? a.map((p) => ({ slot: p.slot, file_id: p.file_id, info: parseInfo(p.info) })) : []; } catch (e) { return []; } };
/** Cập nhật khắc phục lên máy chủ (cần mạng; finding phải đã được gửi). Không đổi trạng thái đồng bộ của phiếu nên làm được cả khi phiếu đã nộp. */
async function setFix(fixKey, status, note, btn, removeIds) {
  const [itemId, b, n] = fixKey.split('|');
  const key = itemId + '_' + b;
  let r = DP.recs[key];
  if (!r) return;
  if (!navigator.onLine) { toast('Cần có mạng để cập nhật khắc phục', 'warn'); return; }
  if (btn) { btn.disabled = true; btn.classList.add('busy'); }
  const pend = status === 'CLOSED' ? (FIXPEND[fixKey] || []).slice() : [];
  try {
    if (r.sync !== 'synced') { await syncNow(false); r = (await DB.get('records', r.record_id)) || r; }
    const fid = 'FD_' + r.record_id + (Number(n) === 1 ? '' : '_' + n);
    const payload = { finding_id: fid, fix_status: status };
    if (note !== undefined) payload.fix_note = note;
    if (pend.length) payload.fix_photos = pend.map((p) => ({ data: p.data.slice(p.data.indexOf(',') + 1), mime: p.mime, info: p.info }));
    if (removeIds && removeIds.length) payload.fix_photo_remove = removeIds;
    const j = await api('updateFinding', payload);
    const sf = j.finding || {};
    if (pend.length) FIXPEND[fixKey] = (FIXPEND[fixKey] || []).filter((p) => !pend.includes(p));
    const fixPhotos = parseFixPhotos(sf.fix_photos_json);
    // giữ ảnh vừa gửi trong bộ nhớ đệm để xem ngay không cần tải lại
    for (const p of fixPhotos) { const lp = pend.find((x) => JSON.stringify(x.info) === JSON.stringify(p.info)); if (lp) await DB.put('cache', { key: p.file_id, data: lp.data, info: lp.info, t: Date.now() }); }
    const cur = (await DB.get('records', r.record_id)) || r;
    const list = recFindings(cur);
    const f = list.find((x) => x.n === Number(n));
    if (f) Object.assign(f, { fix_status: sf.fix_status || status, fix_note: sf.fix_note !== undefined ? sf.fix_note : note || '', closed_at: sf.closed_at || '', fix_photos: fixPhotos });
    cur.findings = findingsPatch(list).findings;
    await DB.put('records', cur); // giữ nguyên sync / updated_at: khắc phục đã nằm trên máy chủ
    DP.recs[key] = cur;
    redrawFix(fixKey);
    toast(removeIds ? 'Đã xóa ảnh khắc phục' : status === 'CLOSED' ? 'Đã ghi nhận khắc phục' : 'Đã mở lại finding', 'ok');
  } catch (e) {
    toast(/Không tìm thấy finding/.test(e.message) ? 'Finding chưa được gửi lên hệ thống – chờ đồng bộ xong rồi thử lại' : netMsg(e), 'err');
    if (btn) { btn.disabled = false; btn.classList.remove('busy'); }
  }
}

/** Gắn sự kiện cho phần FINDING (dùng chung cho cả bảng và khi vẽ lại 1 dòng) */
function bindFindingUI(root) {
  $$('.fnote', root).forEach((ta) => {
    let t;
    ta.addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => saveNote(ta.dataset.it, ta.dataset.b, ta.dataset.n, ta.value), 400); });
    ta.addEventListener('blur', () => { clearTimeout(t); saveNote(ta.dataset.it, ta.dataset.b, ta.dataset.n, ta.value); });
  });
  $$('input[data-addph]', root).forEach((inp) => inp.addEventListener('change', () => addPhoto(inp)));
  $$('[data-delph]', root).forEach((b) => b.addEventListener('click', () => delPhoto(b.dataset.delph)));
  $$('[data-addf]', root).forEach((b) => b.addEventListener('click', () => addFinding(b.dataset.addf)));
  $$('[data-delf]', root).forEach((b) => b.addEventListener('click', () => delFinding(b.dataset.delf)));
}

function bindChecklist(ro) {
  const v = $('#view-deploy');
  $('#ckBack').addEventListener('click', () => { S.dep.date = null; RENDER.deploy(); });
  $$('.big-tabs [data-br]', v).forEach((b) => b.addEventListener('click', () => { S.dep.branch = b.dataset.br; RENDER.deploy(); }));
  $('#ckZalo').addEventListener('click', copyZalo);
  $('#ckPrintBtn').addEventListener('click', () => window.print());
  const sb = $('#ckSign'); if (sb) sb.addEventListener('click', openSignSheet);
  $$('img[data-view]', v).forEach((img) => img.addEventListener('click', () => {
    const [it, b, slot] = img.dataset.view.split('|');
    const r = DP.recs[it + '_' + b];
    const p = r && (r.photos || []).find((x) => String(x.slot) === slot);
    if (p) openViewer(p);
  }));
  bindFixUI(v); // khắc phục: làm được cả khi phiếu đã nộp
  if (ro) return;
  $$('.tb[data-st]', v).forEach((btn) => btn.addEventListener('click', () => setTick(btn.dataset.it, btn.dataset.b, btn.dataset.st)));
  bindFindingUI(v);
  $('#ckSubmit').addEventListener('click', submitPhieu);
}

function dayOk() {
  if (DP.ph && DP.ph.asg.shift_date === ymd()) return true;
  toast(`Checklist chỉ điền được trong ngày ${fmtDate(DP.ph.asg.shift_date)}`, 'warn');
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
  bindFindingUI(row);
  bindFixUI(row);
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
  const old = DP.recs[itemId + '_' + b] || {};
  if (next === 'FINDING' && !old.found_at) patch.found_at = nowIso();
  if (next === 'FINDING' && !(Array.isArray(old.findings) && old.findings.length)) Object.assign(patch, findingsPatch([{ n: 1, note: old.note || '', found_at: old.found_at || patch.found_at }]));
  await saveRec(it, b, patch);
  const row = rerenderRow(itemId);
  if (next === 'FINDING' && row) { const ta = row.querySelector(`.fnote[data-b="${b}"]`); if (ta) ta.focus(); }
}
async function saveNote(itemId, b, n, text) {
  const r = DP.recs[itemId + '_' + b];
  if (!r) return;
  const list = recFindings(r);
  const f = list.find((x) => x.n === Number(n));
  if (!f || f.note === text) return;
  f.note = text;
  await saveRec(itemById(itemId), b, findingsPatch(list));
}
async function addFinding(key) {
  if (!dayOk()) return;
  const [itemId, b] = key.split('|');
  const r = DP.recs[itemId + '_' + b];
  if (!r) return;
  const list = recFindings(r);
  if (list.length >= MAX_FINDINGS_PER_ITEM) { toast(`Tối đa ${MAX_FINDINGS_PER_ITEM} finding cho 1 mục`, 'warn'); return; }
  const n = list.reduce((m, x) => Math.max(m, x.n), 0) + 1;
  list.push({ n, note: '', found_at: nowIso() });
  await saveRec(itemById(itemId), b, findingsPatch(list));
  const row = rerenderRow(itemId);
  const ta = row && row.querySelector(`.fnote[data-b="${b}"][data-n="${n}"]`);
  if (ta) { ta.scrollIntoView({ behavior: 'smooth', block: 'center' }); ta.focus(); }
}
async function delFinding(key) {
  if (!dayOk()) return;
  const [itemId, b, n] = key.split('|');
  const r = DP.recs[itemId + '_' + b];
  if (!r) return;
  const list = recFindings(r);
  if (list.length <= 1) return;
  if (!(await confirmBox('Xóa finding này cùng các ảnh của nó?', 'Xóa finding', true))) return;
  const keep = list.filter((x) => x.n !== Number(n));
  await saveRec(itemById(itemId), b, Object.assign(findingsPatch(keep), { photos: (r.photos || []).filter((p) => (Number(p.fn) || 1) !== Number(n)) }));
  rerenderRow(itemId);
}
async function addPhoto(inp) {
  if (!dayOk()) return;
  const [itemId, b, n] = inp.dataset.addph.split('|');
  const fn = Number(n) || 1;
  const files = [...(inp.files || [])];
  inp.value = '';
  if (!files.length) return;
  const lbl = inp.closest('.addph');
  if (lbl) { lbl.classList.add('busy'); lbl.firstChild.textContent = 'Đang nén…'; }
  let added = 0, skipped = 0;
  for (const file of files) {
    try {
      const r = DP.recs[itemId + '_' + b];
      const photos = (r.photos || []).slice();
      if (photos.filter((p) => (Number(p.fn) || 1) === fn).length >= maxFindingPhotos()) { skipped++; continue; }
      const c = await compressPhoto(file);
      // replace: ghi đè tệp trùng tên trên Drive (của ảnh đã xóa trước đó cùng số thứ tự)
      photos.push({ slot: nextPhotoSlot(photos), fn, data: c.data, mime: c.mime, info: c.info, replace: true });
      await saveRec(itemById(itemId), b, { photos });
      added++;
      if (files.length === 1) toast(`Đã nén ảnh ${c.info.orig_w}×${c.info.orig_h} (${c.info.orig_kb} KB) → ${c.info.kb} KB`, 'ok');
    } catch (e) { toast('Không xử lý được ảnh: ' + e.message, 'err'); }
  }
  if (files.length > 1 && added) toast(`Đã thêm ${added} ảnh`, 'ok');
  if (skipped) toast(`Tối đa ${maxFindingPhotos()} ảnh cho 1 finding – bỏ qua ${skipped} ảnh`, 'warn');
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
    const list = recFindings(r);
    const k = list.findIndex((x) => String(x.note || '').trim().length < 5);
    const kp = it.photo_required ? list.findIndex((x) => !x.photos.length) : -1;
    const lbl = (i) => (list.length > 1 ? ` (finding ${i + 1})` : '');
    if (k >= 0) missing.push({ it, b: r.buoi, why: 'chưa mô tả FINDING' + lbl(k) });
    else if (kp >= 0) missing.push({ it, b: r.buoi, why: 'thiếu ảnh' + lbl(kp) });
  });
  if (missing.length) {
    const m = missing[0];
    toast(`Còn ${missing.length} chỗ chưa xong – mục ${m.it.stt} ${m.it.group}${m.b !== 'X' ? ' (' + BUOI[m.b].toLowerCase() + ')' : ''}: ${m.why}`, 'warn');
    const el = document.getElementById('row-' + m.it.item_id);
    if (el) { el.scrollIntoView({ behavior: 'smooth', block: 'center' }); el.classList.add('flash'); setTimeout(() => el.classList.remove('flash'), 1600); }
    return;
  }
  const fins = Object.values(DP.recs).filter((r) => r.status === 'FINDING').reduce((n, r) => n + recFindings(r).length, 0);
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
    (j.findings || []).forEach((f) => { (fins[f.record_id] = fins[f.record_id] || []).push(f); });
    for (const s of j.records || []) {
      const key = s.item_id + '_' + (s.buoi || 'X');
      const loc = DP.recs[key];
      if (loc && loc.sync !== 'synced') continue;
      if (loc && String(loc.updated_at || '') >= String(s.updated_at || '') && loc.status === s.status) continue;
      // mỗi dòng PHAT_HIEN là 1 finding: FD_<record_id> (finding 1), FD_<record_id>_2, _3…
      const base = 'FD_' + s.record_id;
      const rows = (fins[s.record_id] || []).map((f) => ({ f, n: f.finding_id === base ? 1 : Number((String(f.finding_id).match(/_(\d+)$/) || [])[1]) || 1 }))
        .sort((x, y) => x.n - y.n);
      const photos = [];
      rows.forEach(({ f, n }) => finPhotos(f).forEach((p) => {
        const slot = photos.some((q) => q.slot === p.slot) ? nextPhotoSlot(photos) : p.slot;
        photos.push(Object.assign({}, p, { slot, fn: n }));
      }));
      const fp = rows.length ? findingsPatch(rows.map(({ f, n }) => ({ n, note: f.note || '', found_at: f.reported_at || '', fix_status: f.fix_status || '', fix_note: f.fix_note || '', closed_at: f.closed_at || '', fix_photos: parseFixPhotos(f.fix_photos_json) })))
        : { findings: [], note: s.note || '', found_at: '' };
      const r = Object.assign(loc || {}, { record_id: s.record_id, phieu_id: s.phieu_id, item_id: s.item_id, item_group: s.item_group, buoi: s.buoi || 'X', status: s.status,
        note: fp.note || s.note || '', findings: fp.findings, photos, found_at: fp.found_at, created_at: s.created_at, updated_at: s.updated_at, sync: 'synced', local_by: S.user.vaeco_id });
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
  const people = [{ vaeco_id: a.vaeco_id, full_name: a.full_name }, ...(a.co || [])];
  const signer = ph.sign && ph.sign.name ? ph.sign.name : `${a.full_name} (${a.vaeco_id})`;
  const SEP = '--------------------------------';
  const L = [
    `📋 BÁO CÁO CHECKLIST ${BR[a.branch]} HẰNG NGÀY – ${teamName(a.team).toUpperCase()}`,
    `📅 Ngày: ${fmtDate(a.shift_date)} (${DOW[isoDow(a.shift_date)]})`,
    a.branch === 'SAG' ? `🛡️ Trực SAG: ${zoneLabel(a.zone) || 'Cả đội'}` : `🦺 Khu vực: ${teamName(a.team)}${a.to ? ' · ' + toLabel(teamInfo(a.team).to_rule, a.to) : ''}`,
    `👷 Nhân sự phân công: ${people.map((x) => `${x.full_name} (${x.vaeco_id})`).join(', ')}`,
    `✍️ Người kiểm tra: ${signer}`,
    SEP,
  ];
  const cnt = (b) => {
    const st = daily.map((it) => (R[it.item_id + '_' + b] || {}).status || '');
    return `${st.filter((x) => x === 'NIL').length}/${daily.length} NIL FINDING | ${st.filter((x) => x === 'FINDING').length} FINDING`;
  };
  if (a.branch === 'SAG') { L.push(`☀️ Buổi sáng: ${cnt('S')}`); L.push(`🌙 Buổi chiều: ${cnt('C')}`); }
  else L.push(`✅ ${cnt('X')}`);
  L.push(SEP);
  const fs = DP.items.flatMap((it) => sessionsOf(it).map((b) => ({ it, b, r: R[it.item_id + '_' + b] }))).filter((x) => x.r && x.r.status === 'FINDING');
  if (fs.length) {
    L.push(`⚠️ CHI TIẾT FINDING (${fs.reduce((n, x) => n + recFindings(x.r).length, 0)}):`);
    fs.forEach((x) => {
      const head = `- Mục ${x.it.stt}${x.b !== 'X' ? ' (' + (x.b === 'S' ? 'Sáng' : 'Chiều') + ')' : ''} – ${x.it.group}`;
      const list = recFindings(x.r);
      const line = (f) => `${String(f.note || '').trim() || '(chưa mô tả)'}${f.photos.length ? ` [Có ${f.photos.length} ảnh]` : ''}`;
      if (list.length <= 1) L.push(`${head}: ${line(list[0] || { note: '', photos: [] })}`);
      else { L.push(`${head}: ${list.length} finding`); list.forEach((f, i) => L.push(`   ${i + 1}) ${line(f)}`)); }
    });
  } else L.push('✅ KẾT QUẢ: NIL FINDING (không có FINDING).');
  L.push(ph.status === 'submitted' ? `📨 Đã nộp lúc ${fmtTime(ph.submitted_at)}` : '📝 Phiếu chưa nộp');
  return L.join('\n');
}

/* ---------- Ký tên xác nhận (chữ ký tay, lưu trên máy, hiện khi in / PDF) ---------- */
function signHtml(ph) {
  const sg = ph.sign;
  return `<div class="ck-sign">
    <div class="cks-l">Người kiểm tra xác nhận</div>
    ${sg && sg.img ? `<img class="cks-img" src="${sg.img}" alt="Chữ ký">` : `<div class="cks-blank">${sg ? '' : 'Chưa ký'}</div>`}
    <div class="cks-name">${sg ? esc(sg.name) : '&nbsp;'}</div>
    ${sg ? `<div class="cks-time">Ký lúc ${fmtTime(sg.at)}</div>` : ''}
  </div>`;
}

function openSignSheet() {
  const ph = DP.ph, a = ph.asg;
  const cur = ph.sign || {};
  openSheet({
    title: 'Ký tên xác nhận', meta: `${BR[a.branch]} · ${fmtDate(a.shift_date)}`,
    body: `<label class="field"><span>Họ tên & mã nhân viên VAECO</span>
        <input class="input" id="sgName" value="${esc(cur.name || `${S.user.full_name} - ${S.user.vaeco_id}`)}" autocomplete="off"></label>
      <div class="field"><span class="sg-row">Chữ ký tay (ngón tay hoặc chuột) <button class="link danger" id="sgClear" type="button">Xóa nét vẽ</button></span>
        <div class="sg-pad"><canvas id="sgCanvas"></canvas><div class="sg-hint" id="sgHint">Ký vào đây</div></div>
        <small class="muted">Chữ ký áp dụng cho cả phiếu ${esc(BR[a.branch])} này và hiện ở chân phiếu khi In / PDF. Chữ ký lưu trên máy này.</small></div>
      ${ph.sign ? '<button class="link danger" id="sgRemove" type="button">Gỡ chữ ký đã lưu</button>' : ''}`,
    foot: '<button class="btn ghost" data-close type="button">Hủy</button><button class="btn primary" id="sgSave" type="button">Áp dụng chữ ký</button>',
  });
  $$('#sheetFoot [data-close]').forEach((b) => b.addEventListener('click', closeSheet, { once: true }));
  const cv = $('#sgCanvas');
  const ctx = cv.getContext('2d');
  let drawn = false, drawing = false, last = null;
  const fit = () => {
    const r = cv.getBoundingClientRect();
    if (!r.width) return;
    const dpr = window.devicePixelRatio || 1;
    cv.width = Math.round(r.width * dpr); cv.height = Math.round(r.height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.lineWidth = 2.4; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = '#0B3D52';
    drawn = false; $('#sgHint').classList.remove('hidden');
  };
  setTimeout(fit, 280); // chờ khung trượt lên xong mới đo kích thước
  const pos = (e) => { const r = cv.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  cv.addEventListener('pointerdown', (e) => { drawing = true; last = pos(e); cv.setPointerCapture(e.pointerId); if (!drawn) { drawn = true; $('#sgHint').classList.add('hidden'); } ctx.beginPath(); ctx.arc(last.x, last.y, 1.1, 0, Math.PI * 2); ctx.fillStyle = '#0B3D52'; ctx.fill(); });
  cv.addEventListener('pointermove', (e) => {
    if (!drawing) return;
    const p = pos(e);
    ctx.beginPath(); ctx.moveTo(last.x, last.y);
    ctx.quadraticCurveTo(last.x, last.y, (last.x + p.x) / 2, (last.y + p.y) / 2); ctx.lineTo(p.x, p.y); ctx.stroke();
    last = p;
  });
  const stop = () => { drawing = false; };
  cv.addEventListener('pointerup', stop); cv.addEventListener('pointercancel', stop);
  $('#sgClear').addEventListener('click', () => { ctx.clearRect(0, 0, cv.width, cv.height); drawn = false; $('#sgHint').classList.remove('hidden'); });
  const rm = $('#sgRemove');
  if (rm) rm.addEventListener('click', async () => { delete ph.sign; await DB.put('phieus', ph); closeSheet(); toast('Đã gỡ chữ ký', 'ok'); RENDER.deploy(); });
  $('#sgSave').addEventListener('click', async () => {
    const name = $('#sgName').value.trim();
    if (!name && !drawn) { toast('Nhập họ tên/mã NV hoặc ký tay', 'warn'); return; }
    ph.sign = { name, img: drawn ? trimSignature(cv) : (cur.img && name === cur.name ? cur.img : ''), at: nowIso(), by: S.user.vaeco_id };
    await DB.put('phieus', ph);
    closeSheet();
    toast(`Đã áp dụng chữ ký cho phiếu ${BR[ph.asg.branch]}`, 'ok');
    RENDER.deploy();
  });
}
/** Cắt khoảng trắng quanh chữ ký cho gọn ảnh */
function trimSignature(cv) {
  const ctx = cv.getContext('2d');
  const { width: w, height: h } = cv;
  const d = ctx.getImageData(0, 0, w, h).data;
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y += 2) for (let x = 0; x < w; x += 2) if (d[(y * w + x) * 4 + 3] > 20) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (x1 < 0) return cv.toDataURL('image/png');
  const m = 8; x0 = Math.max(0, x0 - m); y0 = Math.max(0, y0 - m); x1 = Math.min(w, x1 + m); y1 = Math.min(h, y1 + m);
  const o = document.createElement('canvas');
  o.width = x1 - x0; o.height = y1 - y0;
  o.getContext('2d').drawImage(cv, x0, y0, o.width, o.height, 0, 0, o.width, o.height);
  return o.toDataURL('image/png');
}
async function copyZalo() {
  const t = zaloText();
  try { await navigator.clipboard.writeText(t); toast('Đã copy báo cáo – dán vào nhóm Zalo', 'ok'); } catch (e) {
    openSheet({ title: 'Báo cáo Zalo', body: `<textarea class="input" rows="12" id="zaloTa">${esc(t)}</textarea><p class="small muted">Chọn toàn bộ rồi copy.</p>` });
    $('#zaloTa').select();
  }
}