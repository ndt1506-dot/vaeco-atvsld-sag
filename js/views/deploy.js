/* TRIỂN KHAI: việc của tôi + checklist SAG / ATVSLĐ (chạy offline) + theo dõi triển khai (P1/P2)
 * Màn chấm checklist ở views/checklist.js, mục checklist và khung giờ điền phiếu ở core/hang_muc.js */
'use strict';

const DP = { phieus: [], recs: {}, mon: { date: null, team: null } };
const rid = (pid, item, b) => `${pid}_${item}_${b}`;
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
  if (S.view !== 'deploy' || TPL.on) go('deploy'); else RENDER.deploy();
}

RENDER.deploy = async function () {
  if (DP.drag) { DP.redraw = true; return; } // đang vuốt thẻ: vẽ lại sau khi thả tay
  if (TPL.on) return renderChecklist(tplPhieus());
  const list = await myPhieus();
  if (TPL.on) return; // vừa mở checklist mẫu trong lúc đang đọc
  if (S.dep.auto) {
    // Mở thẳng checklist hôm nay (chờ tải phân công lần đầu trong phiên nếu máy chưa có)
    // (ca đêm chưa hết giờ điền thì ưu tiên phiếu hôm qua còn dở)
    const today = ymd();
    const night = list.find((p) => p.asg.shift_date === addDays(today, -1) && p.status !== 'submitted' && !dayState(p.asg) && !moLaiQuaNgay(p.asg));
    if (night) { S.dep.date = night.asg.shift_date; S.dep.auto = false; }
    else if (list.some((p) => p.asg.shift_date === today)) { S.dep.date = today; S.dep.auto = false; }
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
  const live = (d) => d >= today || byDate[d].some((p) => p.status !== 'submitted' && !dayState(p.asg)); // ca đêm hôm qua còn điền được
  const up = dates.filter(live).sort();
  const past = dates.filter((d) => !live(d)).sort().reverse().slice(0, 10);
  const card = (d) => {
    const ps = byDate[d];
    return `<button class="work-card ${d === today ? 'today' : ''}" data-open="${d}" type="button">
      <div class="wc-date"><b>${d === today ? 'Hôm nay' : DOW[isoDow(d)]}</b><span>${fmtDate(d)}</span></div>
      <div class="wc-body">${ps.map((p) => `<div class="wc-line"><span class="tag ${p.asg.branch === 'SAG' ? 'sag' : 'atv'}">${BR[p.asg.branch]}</span>
        <b>${esc(viTriLabel(p.asg) || teamName(p.asg.team))}</b>
        ${phieuPill(p)}</div>`).join('')}</div>
      <span class="wc-go" aria-hidden="true">›</span></button>`;
  };
  $('#view-deploy').innerHTML = `
    <div class="hero-band">
      <div><div class="hb-kicker">Triển khai</div><h1>Việc của tôi</h1>
        <p class="hb-sub">${esc(S.user.full_name)} · ${esc(teamName(S.user.team))}${S.user.to ? ' · ' + esc(toLabel(teamInfo(S.user.team).to_rule, S.user.to)) : ''}</p></div>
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
  const st = dayState(p.asg);
  if (p.status !== 'submitted' && st === 'future') return '<span class="pill gray">Chưa đến ngày</span>';
  if (p.status !== 'submitted' && !st && dangMoLai(p.asg)) return `<span class="pill warn">${p.asg.lam_bu_at ? 'Làm bù' : 'Mở lại'} · nộp trước ${fmtTime(p.asg.reopen_until)}</span>`;
  if (p.status !== 'submitted' && st === 'past' && p.asg.reopened_at) return `<span class="pill bad">${p.asg.lam_bu_at ? 'Hết hạn làm bù – chưa nộp' : 'Hết hạn mở lại – chưa nộp lại'}</span>`;
  if (p.status !== 'submitted' && st === 'past') return `<span class="pill bad">Quá ngày${Number(p.done) ? ` · ${p.done}/${p.total}` : ''} – không nộp</span>`;
  if (p.status === 'submitted') return `<span class="pill ${p.asg.finding || p.finding ? 'bad' : 'ok'}">Đã nộp${p.submitted_at ? ' ' + fmtHM(p.submitted_at) : ''}${p.asg.lam_bu_at ? ' · làm bù' : ''}</span>`;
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
      <label class="field"><span>Ngày</span>${dtIn('date', 'monDate', DP.mon.date)}</label>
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

/* Hết giờ điền phiếu (phiếu kiểu 4.9 – 4.17: cả lúc đến giờ mở phần tiếp theo) thì tự vẽ lại màn chấm */
const lockSig = () => dayState(DP.ph.asg) + '|' + DP.model.phases.map(phaseState).join();
setInterval(() => {
  if (S.view !== 'deploy' || TPL.on || !S.dep.date || !$('#ckxTop') || DP.sig === lockSig()) return;
  if (document.activeElement && document.activeElement.matches('.fx-note')) return; // đang gõ khắc phục
  RENDER.deploy();
}, 20000);
