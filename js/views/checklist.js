/* views/checklist.js – Màn chấm checklist theo ca (v4.9): thẻ từng việc theo Đầu ca / Giữa ca / Cuối ca.
 * Chạm thẻ = đạt (nền xanh) · vuốt thẻ sang phải = không đạt → bảng chụp ảnh + mô tả finding · đủ hết thì hiện bảng ký tên và nộp.
 * Danh mục và giờ mở từng phần: core/hang_muc.js. Phiếu cũ (chấm theo buổi S/C/X) vẫn mở, xem và làm tiếp được trên cùng giao diện. */
'use strict';

const CK_IC = {
  check: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
  flag: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 21V4M6 5h11l-2.2 4L17 13H6"/></svg>',
  lock: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>',
  cam: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 8.5A2.5 2.5 0 0 1 5.5 6h1.6l1.4-2h7l1.4 2h1.6A2.5 2.5 0 0 1 21 8.5v9a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 17.5z"/><circle cx="12" cy="13" r="3.8"/></svg>',
};

/* Checklist mẫu (cuối file) dùng chung màn này: ph.mau = true, kết quả chỉ ở trong TPL */
const TPL = { on: false, n: 0, branch: 'SAG', team: '', phs: [], recs: {}, fix: {} };
const ckDep = () => (TPL.on ? TPL : S.dep);
/** Ghi phiếu / kết quả xuống máy; bản mẫu thì không ghi */
const ckPut = (store, o) => (/^MAU_/.test(o.phieu_id) ? Promise.resolve() : DB.put(store, o));

/* ---------- mô hình phiếu: phần → nhóm → việc ---------- */
/** { legacy, win, phases: [{ key, name, extra, open, groups: [{ it, lines: [{ id, b, it, text, key }] }] }] } */
function buildModel(ph, items, R) {
  const a = ph.asg;
  const recs = Object.values(R).filter((r) => r.status);
  const legacy = recs.some((r) => /^[SCX]$/.test(r.buoi)) && !recs.some((r) => PHASES[r.buoi]);
  const win = phaseWindow(a, ph.started_at);
  const mk = (it, id, b, text) => ({ id, b, it, text: plain(text), key: `${id}|${b}` });
  let phases;
  if (legacy) {
    const ses = a.branch === 'SAG' ? ['S', 'C'] : ['X'];
    const grp = (list, b) => list.map((it) => ({ it, lines: [mk(it, it.item_id, b, (R[it.item_id + '_' + b] || {}).item_content || it.old_content || it.group)] }));
    phases = ses.map((b) => ({ key: b, name: BUOI[b] || 'Trong ngày', open: win.open.D, groups: grp(items.filter((i) => i.phase !== 'P'), b) }));
    const ex = items.filter((i) => i.phase === 'P');
    if (ex.length) phases.push({ key: 'P', name: PHASES.P, extra: true, open: win.open.D, groups: grp(ex, ses[0]) });
  } else {
    phases = PHASE_KEYS.concat('P').map((k) => ({ key: k, name: PHASES[k], extra: k === 'P', open: win.open[k],
      groups: items.filter((i) => i.phase === k).map((it) => ({ it, lines: it.lines.map((l) => mk(it, l.id, k, l.text)) })) })).filter((p) => p.groups.length);
  }
  return { legacy, win, phases };
}
const linesOf = (p) => p.groups.flatMap((g) => g.lines);
const mainPhases = (m) => m.phases.filter((p) => !p.extra);
const recOf = (l, R = DP.recs) => R[l.id + '_' + l.b] || {};
const lineByKey = (key) => DP.model.phases.flatMap(linesOf).find((l) => l.key === key);
const phaseOf = (l) => DP.model.phases.find((p) => linesOf(p).some((x) => x.key === l.key));
function countOf(lines, R = DP.recs) {
  const st = lines.map((l) => recOf(l, R).status || '');
  const nil = st.filter((x) => x === 'NIL').length, fin = st.filter((x) => x === 'FINDING').length;
  return { nil, fin, done: nil + fin, total: lines.length };
}
const progress = (m = DP.model, R = DP.recs) => countOf(mainPhases(m).flatMap(linesOf), R);
/** 'open' đang mở · 'lock' chưa đến giờ · 'wait' chưa biết giờ (mã không có giờ ca, chưa chấm việc nào) */
const phaseState = (p) => (p.open === null ? 'wait' : Date.now() < p.open ? 'lock' : 'open');
/** "12:30", hoặc "01:00 (26/12)" khi sang ngày hôm sau */
function openAt(ms) { const iso = new Date(ms).toISOString(), d = ymd(new Date(ms)); return fmtHM(iso) + (d !== DP.ph.asg.shift_date ? ` (${fmtDM(d)})` : ''); }
const lockText = (p) => (phaseState(p) === 'wait' ? `Mở sau ${PHASE_AFTER[p.key]} phút` : `Mở lúc ${openAt(p.open)}`);

/** Chỗ chưa xong: việc bắt buộc chưa chấm, finding thiếu mô tả / thiếu ảnh bắt buộc */
function missingList() {
  const out = [];
  mainPhases(DP.model).forEach((p) => linesOf(p).forEach((l) => { if (!recOf(l).status) out.push({ l, p, why: 'chưa chấm' }); }));
  DP.model.phases.forEach((p) => linesOf(p).forEach((l) => {
    const r = recOf(l);
    if (r.status !== 'FINDING') return;
    const list = recFindings(r);
    if (list.some((x) => String(x.note || '').trim().length < 5)) out.push({ l, p, why: 'finding chưa có mô tả' });
    else if (l.it.photo_required && list.some((x) => !x.photos.length)) out.push({ l, p, why: 'finding thiếu ảnh' });
  }));
  return out;
}

/* ---------- vẽ màn ---------- */
async function loadPhieu(ph) {
  let R, seq;
  do { // có việc vừa chấm trong lúc đang đọc thì đọc lại, để không đè kết quả mới
    seq = DP.seq; await DP.saving; R = {};
    if (ph.mau) { TPL.recs[ph.phieu_id] = R = TPL.recs[ph.phieu_id] || {}; continue; }
    (await DB.byIndex('records', 'phieu', ph.phieu_id)).forEach((r) => { R[r.item_id + '_' + r.buoi] = r; });
  } while (seq !== DP.seq);
  const items = itemsOf(ph.asg.branch, ph.asg.team);
  if (!DP.ph || DP.ph.phieu_id !== ph.phieu_id) DP.exOpen = new Set();
  Object.assign(DP, { ph, recs: R, items, model: buildModel(ph, items, R) });
}
const DAY_LOCK = () => dayState(DP.ph.asg);
const isRo = () => DP.ph.status === 'submitted' || !!DAY_LOCK();

async function renderChecklist(ps) {
  const brs = ps.map((p) => p.asg.branch);
  const dep = ckDep();
  if (!brs.includes(dep.branch)) dep.branch = brs[0];
  const ph = ps.find((p) => p.asg.branch === dep.branch);
  await loadPhieu(ph);
  if (!!ph.mau !== TPL.on) return; // đã vào / thoát bản mẫu trong lúc đang đọc
  DP.phieus = ps;
  DP.look = [ph.status, ph.error || '', ph.status === 'submitted' && ph.sync].join();
  const a = ph.asg, date = a.shift_date, lock = DAY_LOCK(), m = DP.model;
  if (dep.focus) { // mở đúng phần có việc vừa ghi finding
    const l = m.phases.flatMap(linesOf).find((x) => x.id === dep.focus);
    if (l) DP.tab = { pid: ph.phieu_id, key: phaseOf(l).key };
  }
  if (!DP.tab || DP.tab.pid !== ph.phieu_id || !m.phases.some((p) => p.key === DP.tab.key && !p.extra)) DP.tab = { pid: ph.phieu_id, key: defaultPhase(lock) };
  const people = [{ vaeco_id: a.vaeco_id, full_name: a.full_name, me: true }, ...(a.co || [])];
  $('#view-deploy').innerHTML = `
    <div class="ck" id="ckPrint">
      <button class="link back no-print" id="ckBack" type="button">‹ ${ph.mau ? 'Thoát bản mẫu' : 'Việc của tôi'}</button>
      ${ph.mau ? tplBarHtml() : ''}
      <div class="card ck-head">
        <div class="ckh-main">
          <div class="ckh-kicker">CÔNG TY KỸ THUẬT MÁY BAY (VAECO) • ${esc(teamName(a.team).toUpperCase())}</div>
          <h1>CHECKLIST ${esc(BR[a.branch])} HẰNG NGÀY – ${esc(teamName(a.team).toUpperCase())}${ph.mau ? ' <span class="tpl-tag">BẢN MẪU</span>' : ''}</h1>
        </div>
        <div class="ckh-date"><div><span>Ngày kiểm tra</span><b>${fmtDate(date)}</b></div><div><span>Thứ trong tuần</span><b>${DOW[isoDow(date)]}</b></div></div>
      </div>
      <div class="card ck-info">
        ${a.branch === 'SAG' ? `<div class="cki-zone"><span class="cki-ic" aria-hidden="true">🛡</span><div>
          <div class="cki-l">Vị trí kiểm tra SAG</div>
          <div><span class="zone-badge">${esc(viTriLabel(a) || 'Cả đội')}</span></div>
        </div></div>` : `<div class="cki-zone"><span class="cki-ic" aria-hidden="true">🦺</span><div><div class="cki-l">Khu vực</div><b>${esc(teamName(a.team))}${viTriLabel(a) ? ' · ' + esc(viTriLabel(a)) : ''}</b></div></div>`}
        <div class="cki-people"><div class="cki-l">Người kiểm tra ${esc(BR[a.branch])} được phân công <span class="pill info">${people.length} nhân sự</span></div>
          <div class="chips">${people.map((x) => `<span class="pchip ${x.me ? 'me' : ''}">👤 ${esc(x.full_name)} – ${esc(x.vaeco_id)}</span>`).join('')}</div></div>
      </div>
      <div class="big-tabs no-print" role="tablist" aria-label="Loại checklist">${['SAG', 'ATVSLD'].filter((b) => brs.includes(b)).map((b) => `<button class="bt ${b === a.branch ? 'on' : ''}" data-br="${b}" role="tab" aria-selected="${b === a.branch}" type="button"><span aria-hidden="true">${b === 'SAG' ? '✈️' : '🛡️'}</span>${BR[b]}</button>`).join('')}</div>
      <div class="ckx-top no-print" id="ckxTop"></div>
      ${bannersHtml(ph, lock)}
      <div class="ckx-list no-print" id="ckxList"></div>
      <div class="ck-print" id="ckxPrint"></div>
      <div class="ck-foot">
        ${signHtml(ph)}
        <div class="small muted right">Biểu mẫu điện tử SAG & ATVSLĐ – ${esc(teamName(a.team))} (VAECO)<br>${esc(BR[a.branch])} | ${fmtDate(date)} (${DOW[isoDow(date)]})${viTriLabel(a) ? ' | ' + esc(viTriLabel(a)) : ''} | ${esc(a.full_name)} – ${esc(a.vaeco_id)}</div>
      </div>
      <div class="action-bar no-print" id="ckxBar"></div>
    </div>`;
  const v = $('#view-deploy');
  $('#ckBack').addEventListener('click', () => {
    if (ph.mau) { if (history.state && history.state.mau) history.back(); else go(defaultView()); return; }
    S.dep.date = null; RENDER.deploy();
  });
  if (ph.mau) bindTplBar();
  $$('.big-tabs [data-br]', v).forEach((b) => b.addEventListener('click', () => { dep.branch = b.dataset.br; RENDER.deploy(); }));
  $('#ckxTop').addEventListener('click', (e) => { const b = e.target.closest('[data-ph]'); if (b) showPhase(b.dataset.ph); });
  $('#ckxBar').addEventListener('click', onBar);
  bindList($('#ckxList'));
  drawTop(); drawList(); drawBar(); drawPrint();
  DP.sig = lockSig();
  if (dep.focus) { const id = dep.focus; dep.focus = null; flashLine(id); }
  if (!ph.mau && navigator.onLine && !DP.loaded[ph.phieu_id]) { DP.loaded[ph.phieu_id] = 1; refreshFromServer(ph); }
}
Object.assign(DP, { exOpen: new Set(), loaded: {}, seq: 0, saving: null, drag: false });

/** Vừa đồng bộ xong: nạp lại dữ liệu trên máy, chỉ vẽ lại khi có thứ nhìn thấy được thay đổi (không cắt ngang người đang chấm) */
async function checklistSynced() {
  const cur = await DB.get('phieus', DP.ph.phieu_id);
  if (!cur || DP.drag) return;
  const look = (p) => [p.status, p.error || '', p.status === 'submitted' && p.sync].join();
  if (look(cur) !== DP.look) { RENDER.deploy(); return; }
  await loadPhieu(cur);
}

/** Phần mở sẵn: phần đang mở đầu tiên còn việc; xong hết phần đang mở thì phần đang mở cuối cùng */
function defaultPhase(lock) {
  const ps = mainPhases(DP.model);
  if (DP.ph.status === 'submitted' || lock) return ps[0].key;
  const open = ps.filter((p) => phaseState(p) === 'open');
  const todo = open.find((p) => { const c = countOf(linesOf(p)); return c.done < c.total; });
  return (todo || open[open.length - 1] || ps[0]).key;
}
function bannersHtml(ph, lock) {
  const date = ph.asg.shift_date;
  let h = '';
  if (ph.mau) return ph.status === 'submitted' ? `<div class="sub-banner ok"><b>Đã nộp thử lúc ${fmtTime(ph.submitted_at)}</b><span>Phiếu thật nộp xong cũng khóa như thế này. Phiếu mẫu không được gửi đi; bấm “Làm lại” để thử lại từ đầu.</span></div>` : '';
  if (ph.status === 'submitted') {
    h += `<div class="sub-banner ok"><b>Đã nộp${ph.submitted_at ? ' lúc ' + fmtTime(ph.submitted_at) : ''}</b><span>${ph.sync === 'synced' ? 'Đã gửi lên hệ thống.' : 'Chờ gửi khi có mạng.'}${lock ? '' : ' Cần sửa: nhờ P1/P2 mở lại phiếu.'} Phần khắc phục của từng finding vẫn cập nhật được sau khi nộp.</span></div>`;
  } else if (lock) {
    h += `<div class="sub-banner ${lock === 'future' ? 'info' : 'bad'}"><b>${lock === 'future' ? `Chưa đến ngày ${fmtDate(date)}` : `Đã hết giờ điền phiếu ngày ${fmtDate(date)} – phiếu chưa nộp`}</b><span>${lock === 'future' ? 'Đây là bản xem trước, đến ngày mới chấm được.' : 'Phiếu chỉ điền được trong ngày được phân công (ca đêm: đến 1 giờ sau khi hết ca).'}</span></div>`;
  } else if (moTamPhieu(date) && Date.now() >= phaseWindow(ph.asg).close) {
    h += `<div class="sub-banner info"><b>Mở tạm để nộp phiếu cũ đến ${fmtHM(new Date(MO_TAM_PHIEU.dong).toISOString())} hôm nay</b><span>Chấm xong và nộp trước giờ này, sau đó phiếu tự khóa lại.</span></div>`;
  }
  if (ph.sync === 'error') h += `<div class="sub-banner bad"><b>Máy chủ từ chối</b><span>${esc(ph.error || '')}</span></div>`;
  return h;
}
/** Tab Đầu ca / Giữa ca / Cuối ca + thanh tiến độ cả phiếu (dính trên đầu khi cuộn) */
function drawTop() {
  const box = $('#ckxTop'); if (!box) return;
  const c = progress(), w = (n) => `width:${c.total ? (n / c.total) * 100 : 0}%`;
  box.innerHTML = `<div class="ckx-phs" role="tablist" aria-label="Phần của ca">${mainPhases(DP.model).map((p) => {
    const n = countOf(linesOf(p)), st = phaseState(p), on = p.key === DP.tab.key, full = n.done === n.total;
    const sub = isRo() || st === 'open' ? (full ? `<i class="ic">${CK_IC.check}</i>Xong` : `${n.done}/${n.total}`) : `<i class="ic">${CK_IC.lock}</i>${st === 'wait' ? 'Chưa mở' : openAt(p.open)}`;
    return `<button class="ckx-ph ${on ? 'on' : ''} ${full ? 'full' : ''} ${st !== 'open' && !isRo() ? 'locked' : ''}" data-ph="${p.key}" role="tab" aria-selected="${on}" type="button"><b>${esc(p.name)}</b><span>${sub}</span></button>`;
  }).join('')}</div>
  <div class="ckx-prog"><div class="ckx-bar" role="progressbar" aria-valuemin="0" aria-valuemax="${c.total}" aria-valuenow="${c.done}" aria-label="Tiến độ cả phiếu"><i class="g" style="${w(c.nil)}"></i><i class="f" style="${w(c.fin)}"></i></div>
    ${DP.ph.mau ? '<span class="tpl-tag">BẢN MẪU</span>' : ''}<span><b>${c.done}/${c.total}</b> việc${c.fin ? ` · <b class="bad">${c.fin} không đạt</b>` : ''}</span></div>`;
}
function showPhase(key) {
  DP.tab = { pid: DP.ph.phieu_id, key };
  drawTop(); drawList();
  const top = $('#ckxTop'), y = top.getBoundingClientRect().top;
  if (y < 0 || top.classList.contains('stuck') || y < 70) window.scrollBy({ top: $('#ckxList').getBoundingClientRect().top - top.offsetHeight - 66 });
}
function drawList() {
  const box = $('#ckxList'); if (!box) return;
  const m = DP.model, p = m.phases.find((x) => x.key === DP.tab.key), st = phaseState(p), ro = isRo();
  const canDo = !ro && st === 'open';
  const ex = m.phases.find((x) => x.extra);
  box.innerHTML = `
    ${!ro && st !== 'open' ? `<div class="ckx-lock"><i class="ic">${CK_IC.lock}</i><div><b>${esc(p.name)}: ${lockText(p).toLowerCase()}</b><span>${st === 'wait' ? 'Mã ca này không có giờ cố định nên tính từ lúc bạn chấm việc đầu tiên.' : `Tính từ giờ vào ca (${esc(DP.ph.asg.work_code)}). Bạn xem trước được nội dung bên dưới.`}</span></div></div>` : ''}
    ${canDo && !countOf(linesOf(p)).done ? '<p class="ckx-hint">Chạm vào thẻ nếu <b class="ok-text">đạt</b>, vuốt sang phải nếu <b class="bad">không đạt</b>.</p>' : ''}
    <div class="ckx-groups ${canDo ? '' : 'is-off'}">${p.groups.map((g) => groupHtml(g, canDo)).join('')}</div>
    <div id="ckxNext"></div>
    ${ex ? extraHtml(ex, !ro) : ''}`;
  $$('#ckxExtra, #ckxExtra details').forEach((d) => d.addEventListener('toggle', () => { DP.exOpen[d.open ? 'add' : 'delete'](d.dataset.x); }));
  drawNext();
  bindFixUI(box);
  hydrateThumbs(box);
}
/** Phát sinh / định kỳ: bình thường không phải chấm nên thu gọn hai cấp (cả khối → từng mục 7, 8, 9); có sự kiện thì mở mục đó ra chấm.
 *  Không tính vào tiến độ, không chặn ký nộp. Đang mở mục nào nhớ ở DP.exOpen (theo từng phiếu). */
function extraHtml(ex, canDo) {
  const op = (k) => (DP.exOpen.has(k) ? 'open' : '');
  return `<details class="ckx-extra" id="ckxExtra" data-x="*" ${op('*')}><summary><div class="ckx-gt"><h2>Phát sinh / định kỳ</h2><p>Bình thường không cần chấm. Có sự kiện thì mở mục tương ứng.</p></div><span class="ckx-xs">${exState(linesOf(ex))}</span></summary>
    <div class="ckx-groups ${canDo ? '' : 'is-off'}">${ex.groups.map((g) => `<details class="ckx-g ckx-xg" data-g="${esc(g.it.item_id)}" data-x="${esc(g.it.item_id)}" ${op(g.it.item_id)}>
      <summary><span class="ckx-no" aria-hidden="true">${esc(g.it.stt || '•')}</span><div class="ckx-gt"><h2>${esc(g.it.group)}</h2>${g.it.duration ? `<p>${esc(g.it.duration)}</p>` : ''}</div><span class="ckx-xs">${exState(g.lines)}</span></summary>
      ${g.it.method ? `<p class="ckx-xm">${esc(plain(g.it.method))}</p>` : ''}
      <div class="ckx-ls">${g.lines.map((l) => lineHtml(l, canDo)).join('')}</div></details>`).join('')}</div></details>`;
}
/** Nhãn tình trạng khi đang thu gọn; chưa chấm gì thì để trống */
function exState(lines) {
  const c = countOf(lines);
  return (c.nil ? `<b class="ok-text">${c.nil} đạt</b>` : '') + (c.fin ? `<b class="bad">${c.fin} không đạt</b>` : '');
}
function groupHtml(g, canDo) {
  const c = countOf(g.lines);
  return `<section class="ckx-g" data-g="${esc(g.it.item_id)}">
    <header class="ckx-gh"><span class="ckx-no" aria-hidden="true">${esc(g.it.stt || '•')}</span>
      <div class="ckx-gt"><h2>${esc(g.it.group)}</h2>${g.it.method ? `<p>${esc(plain(g.it.method))}${g.it.duration ? ` · ${esc(g.it.duration)}` : ''}</p>` : ''}${g.it.photo_required ? '<span class="pill warn">Bắt buộc ảnh khi không đạt</span>' : ''}</div>
      <span class="ckx-gc ${c.done === c.total ? 'full' : ''}">${c.done}/${c.total}</span></header>
    <div class="ckx-ls">${g.lines.map((l) => lineHtml(l, canDo)).join('')}</div></section>`;
}
function lineHtml(l, canDo) {
  const r = recOf(l), st = r.status || '';
  const { label, text } = splitLabel(l.text);
  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  return `<div class="ckx-it ${st === 'NIL' ? 'is-ok' : st === 'FINDING' ? 'is-bad' : ''}" data-l="${esc(l.key)}">
    <div class="ckx-row">
      <div class="ckx-under" aria-hidden="true"><i class="ic">${CK_IC.flag}</i><span>Không đạt</span></div>
      <button class="ckx-card" type="button" aria-pressed="${st === 'NIL'}" ${canDo ? '' : 'aria-disabled="true"'}>
        <span class="ckx-tx">${label ? `<b>${esc(label)}</b>` : ''}<span>${esc(cap(text))}</span></span>
        <span class="ckx-mk" aria-hidden="true"><i class="ic">${st === 'FINDING' ? CK_IC.flag : CK_IC.check}</i></span>
        <span class="sr">${st === 'NIL' ? 'Đạt' : st === 'FINDING' ? 'Không đạt' : 'Chưa chấm'}</span></button>
      ${canDo && st !== 'FINDING' ? `<button class="ckx-flag" data-act="bad" type="button" aria-label="Báo không đạt: ${esc(l.text)}" title="Không đạt"><i class="ic">${CK_IC.flag}</i></button>` : ''}
    </div>
    ${st === 'FINDING' ? findingsHtml(l, r, canDo) : ''}
  </div>`;
}
/** Dưới thẻ không đạt: từng finding (mô tả, ảnh, khắc phục) */
function findingsHtml(l, r, canDo) {
  const list = recFindings(r), many = list.length > 1;
  return `<div class="ckx-fs">${list.map((f, i) => `<div class="ckx-f">
      <div class="ckx-fh"><b>Finding${many ? ' ' + (i + 1) : ''}</b>${f.found_at ? `<span class="muted small">${fmtHM(f.found_at)}</span>` : ''}${canDo ? `<button class="link" data-act="edit" data-n="${f.n}" type="button">Sửa</button>` : ''}</div>
      <p>${String(f.note || '').trim() ? esc(f.note) : '<span class="bad">Chưa có mô tả</span>'}</p>
      ${f.photos.length ? `<div class="thumbs">${f.photos.map((p) => thumbHtml(p, 'Ảnh finding', `data-slot="${p.slot}"`)).join('')}</div>` : ''}
      ${fixHtml(l.key, f)}</div>`).join('')}
    ${canDo && list.length < MAX_FINDINGS_PER_ITEM ? '<button class="link danger" data-act="more" type="button">＋ Thêm finding khác cho việc này</button>' : ''}</div>`;
}
const thumbHtml = (p, alt, attr = '') => `<img class="thumb" ${p.data ? `src="${p.data}"` : `data-fid="${esc(p.file_id)}"`} alt="${alt}" ${attr}>`;

/** Cuối phần: xong phần này thì chỉ đường sang phần tiếp theo */
function drawNext() {
  const box = $('#ckxNext'); if (!box) return;
  const ps = mainPhases(DP.model), k = ps.findIndex((p) => p.key === DP.tab.key), p = ps[k];
  const c = countOf(linesOf(p)), nx = ps.slice(k + 1).concat(ps.slice(0, k)).find((x) => { const n = countOf(linesOf(x)); return n.done < n.total; });
  if (isRo() || c.done < c.total || !nx) { box.innerHTML = ''; return; }
  const st = phaseState(nx);
  box.innerHTML = `<div class="ckx-next"><i class="ic">${CK_IC.check}</i><div><b>Xong phần ${esc(p.name.toLowerCase())}</b><span>${st === 'open' ? `Còn phần ${esc(nx.name.toLowerCase())}.` : `${esc(nx.name)} ${lockText(nx).toLowerCase()}, app sẽ giữ kết quả đã chấm.`}</span></div>
    ${st === 'open' ? `<button class="btn ok-solid" data-act="next" data-ph="${nx.key}" type="button">Sang ${esc(nx.name.toLowerCase())}</button>` : ''}</div>`;
}
function drawBar() {
  const box = $('#ckxBar'); if (!box) return;
  const ph = DP.ph, ro = isRo();
  let main = '';
  if (!ro) {
    const miss = missingList(), now = miss.filter((x) => phaseState(x.p) === 'open');
    const lk = miss.find((x) => phaseState(x.p) !== 'open');
    main = !miss.length ? '<button class="btn ok-solid" id="ckSubmit" data-bar="submit" type="button">Ký & nộp phiếu</button>'
      : now.length ? `<button class="btn primary" id="ckSubmit" data-bar="next" type="button">Còn ${now.length} việc</button>`
        : `<button class="btn ghost" id="ckSubmit" data-bar="wait" type="button">${esc(lk.p.name)}: ${lockText(lk.p).toLowerCase()}</button>`;
  }
  box.classList.toggle('n3', ro);
  box.innerHTML = `<button class="btn white" data-bar="zalo" type="button"><span class="wide-only">Copy</span>Zalo</button>
    <button class="btn white" data-bar="print" type="button">In<span class="wide-only">/ PDF</span></button>
    ${ph.status === 'submitted' ? `<button class="btn white" data-bar="sign" type="button">${ph.sign ? 'Ký lại' : 'Ký tên'}</button>` : ''}${main}`;
}
function onBar(e) {
  const b = e.target.closest('[data-bar]'); if (!b) return;
  const act = b.dataset.bar;
  if (act === 'zalo') copyZalo();
  else if (act === 'print') { drawPrint(); hydrateThumbs($('#ckxPrint')).then(() => window.print()); }
  else if (act === 'sign') openSignSheet(false);
  else if (act === 'submit') openSignSheet(true);
  else if (act === 'wait') toast(b.textContent.trim(), 'warn');
  else { const x = missingList().find((y) => phaseState(y.p) === 'open'); if (x) gotoLine(x.l, x.why); }
}
function gotoLine(l, why) {
  const p = phaseOf(l);
  if (!p.extra && p.key !== DP.tab.key) showPhase(p.key);
  if (why && why !== 'chưa chấm') toast(`Mục ${l.it.stt} ${l.it.group}: ${why}`, 'warn');
  flashLine(l.id);
}
function flashLine(id) {
  const el = $$('#ckxList .ckx-it').find((x) => x.dataset.l.split('|')[0] === id);
  if (!el) return;
  for (let d = el.closest('details'); d; d = d.parentElement.closest('details')) d.open = true;
  el.scrollIntoView({ behavior: 'smooth', block: 'center' });
  el.classList.add('flash'); setTimeout(() => el.classList.remove('flash'), 1500);
}
/** Bảng in A4: đủ cả ba phần, không phụ thuộc tab đang mở */
function drawPrint() {
  const box = $('#ckxPrint'); if (!box) return;
  box.innerHTML = `<table><thead><tr><th>STT</th><th>Nhóm hạng mục</th><th>Việc kiểm tra</th><th>Đạt</th><th>Không đạt</th><th>Finding – Khắc phục</th></tr></thead>${DP.model.phases.map((p) => `<tbody><tr class="pp"><td colspan="6">${esc(p.name)}${p.extra ? ' / định kỳ (chỉ chấm khi có)' : ''}</td></tr></tbody>${p.groups.map((g) => `<tbody>${g.lines.map((l, i) => {
    const r = recOf(l);
    return `<tr>${i ? '' : `<td rowspan="${g.lines.length}">${esc(g.it.stt || '')}</td><td rowspan="${g.lines.length}"><b>${esc(g.it.group)}</b></td>`}
      <td>${esc(l.text)}</td><td class="c ok">${r.status === 'NIL' ? '✓' : ''}</td><td class="c no">${r.status === 'FINDING' ? '✕' : ''}</td>
      <td>${r.status === 'FINDING' ? recFindings(r).map((f) => `<div>${esc(f.note)}${f.fix_status === 'CLOSED' ? `<br><i>Đã khắc phục${f.fix_note ? ': ' + esc(f.fix_note) : ''}</i>` : ''}${f.photos.length ? `<div class="thumbs">${f.photos.map((q) => thumbHtml(q, 'Ảnh finding')).join('')}</div>` : ''}</div>`).join('') : ''}</td></tr>`;
  }).join('')}</tbody>`).join('')}`).join('')}</table>`;
}
window.addEventListener('beforeprint', () => { if (DP.model && $('#ckxPrint')) { drawPrint(); hydrateThumbs($('#ckxPrint')); } });

/* ---------- thao tác trên thẻ: chạm = đạt, vuốt phải = không đạt ---------- */
function bindList(root) {
  let d = null, lastDrag = 0;
  root.addEventListener('click', (e) => {
    const act = e.target.closest('[data-act]'), row = e.target.closest('.ckx-it');
    if (act && act.dataset.act === 'next') { showPhase(act.dataset.ph); return; }
    if (!row || e.target.closest('.ffix')) return;
    const l = lineByKey(row.dataset.l);
    if (!l) return;
    const img = e.target.closest('img[data-slot]');
    if (img) { const p = (recOf(l).photos || []).find((x) => String(x.slot) === img.dataset.slot); if (p) openViewer(p); return; }
    if (act) {
      if (!canEdit(l)) return;
      openFindingSheet(l, act.dataset.act === 'edit' ? Number(act.dataset.n) : 0);
      return;
    }
    if (!e.target.closest('.ckx-card') || Date.now() - lastDrag < 350) return;
    tapLine(l, row);
  });
  root.addEventListener('pointerdown', (e) => {
    const card = e.target.closest('.ckx-card');
    if (!card || e.button || d) return;
    const row = card.closest('.ckx-it');
    const l = lineByKey(row.dataset.l);
    if (!l || isRo() || phaseState(phaseOf(l)) !== 'open' || recOf(l).status === 'FINDING') return;
    DP.drag = true; // đang chạm: hoãn vẽ lại màn để không mất thao tác
    card.setPointerCapture(e.pointerId);
    d = { id: e.pointerId, card, row, l, x: e.clientX, y: e.clientY, t: Date.now(), on: false, w: card.offsetWidth };
  });
  root.addEventListener('pointermove', (e) => {
    if (!d || e.pointerId !== d.id) return;
    const dx = e.clientX - d.x, dy = e.clientY - d.y;
    if (!d.on) {
      if (Math.abs(dy) > 10 && Math.abs(dy) >= Math.abs(dx)) { d = null; release(); return; } // đang cuộn trang
      if (dx < 8 || dx < Math.abs(dy)) return;
      d.on = true;
      d.row.classList.add('is-drag');
    }
    d.dx = Math.max(0, dx);
    const p = Math.min(1, d.dx / swipeNeed(d.w));
    d.row.style.setProperty('--dx', d.dx + 'px');
    d.row.style.setProperty('--p', p.toFixed(3));
    d.row.classList.toggle('is-armed', p >= 1);
  });
  const release = () => {
    DP.drag = false;
    if (DP.redraw) { DP.redraw = false; setTimeout(() => { if (!DP.drag && S.view === 'deploy') RENDER.deploy(); }, 400); }
  };
  const end = (e) => {
    if (!d || e.pointerId !== d.id) return;
    const g = d; d = null;
    release();
    if (!g.on) return;
    lastDrag = Date.now();
    const fast = g.dx > 40 && g.dx / Math.max(1, Date.now() - g.t) > 0.7;
    g.row.classList.remove('is-drag', 'is-armed');
    if (e.type === 'pointerup' && (g.dx >= swipeNeed(g.w) || fast)) flingOut(g.row, g.l);
    else swipeBack(g.row);
  };
  root.addEventListener('pointerup', end);
  root.addEventListener('pointercancel', end);
}
const swipeNeed = (w) => Math.min(130, w * 0.36); // vuốt quá mức này là không đạt
function swipeBack(row) { row.style.removeProperty('--dx'); row.style.removeProperty('--p'); row.classList.remove('is-out'); }
/** Thẻ bay hẳn sang phải, lộ nền đỏ, rồi bảng finding trượt lên; hủy thì thẻ quay về chỗ cũ */
function flingOut(row, l) {
  if (!canEdit(l)) { swipeBack(row); return; }
  row.classList.add('is-out');
  row.style.setProperty('--p', 1);
  setTimeout(() => openFindingSheet(l, 0), 220);
}
/** Được chấm việc này lúc này không (đúng ngày, phần đã mở, phiếu chưa nộp) */
function canEdit(l) {
  if (DP.ph.status === 'submitted') { toast(DP.ph.mau ? 'Phiếu mẫu đã nộp thử – bấm “Làm lại” để chấm lại' : 'Phiếu đã nộp – cần sửa thì nhờ P1/P2 mở lại', 'warn'); return false; }
  const lock = DAY_LOCK();
  if (lock) { toast(lock === 'future' ? `Chưa đến ngày ${fmtDate(DP.ph.asg.shift_date)}` : 'Đã hết giờ điền phiếu này', 'warn'); return false; }
  const p = phaseOf(l);
  if (phaseState(p) !== 'open') { toast(`${p.name}: ${lockText(p).toLowerCase()}`, 'warn'); return false; }
  return true;
}
async function tapLine(l, row) {
  if (!canEdit(l)) return;
  const st = recOf(l).status || '';
  if (st === 'FINDING') { openFindingSheet(l, recFindings(recOf(l))[0].n); return; }
  const next = st === 'NIL' ? '' : 'NIL';
  row.classList.toggle('is-ok', next === 'NIL');
  row.querySelector('.ckx-card').setAttribute('aria-pressed', next === 'NIL');
  row.querySelector('.sr').textContent = next === 'NIL' ? 'Đạt' : 'Chưa chấm';
  row.classList.remove('ckx-pop');
  if (next === 'NIL') { void row.offsetWidth; row.classList.add('ckx-pop'); setTimeout(() => row.classList.remove('ckx-pop'), 650); }
  await saveRec(l, { status: next });
  if (next) maybeFinish();
}
/** Vừa xong việc cuối cùng của cả phiếu → tự hiện bảng ký xác nhận */
function maybeFinish() {
  if (isRo() || missingList().length) return;
  const pid = DP.ph.phieu_id;
  setTimeout(() => { if (S.view === 'deploy' && DP.ph.phieu_id === pid && !isRo() && !missingList().length && !$('#sheet').classList.contains('open')) openSignSheet(true); }, 750);
}

/* ---------- ghi kết quả ---------- */
function saveRec(l, patch) { DP.seq++; const p = writeRec(l, patch); DP.saving = p.catch(() => {}); return p; }
async function writeRec(l, patch) {
  const ph = DP.ph, key = l.id + '_' + l.b, now = nowIso();
  const r = DP.recs[key] || { record_id: rid(ph.phieu_id, l.id, l.b), phieu_id: ph.phieu_id, item_id: l.id, item_group: l.it.group,
    item_content: l.text, buoi: l.b, status: '', note: '', photos: [], created_at: now, local_by: S.user.vaeco_id };
  Object.assign(r, patch, { updated_at: now, sync: 'pending', error: '' });
  DP.recs[key] = r;
  await ckPut('records', r);
  await touchPhieu();
  return r;
}
async function touchPhieu() {
  const ph = DP.ph, c = progress();
  ph.done = c.done; ph.total = c.total;
  const first = !ph.started_at;
  if (first) ph.started_at = nowIso();
  ph.updated_at = nowIso(); ph.sync = 'pending'; ph.local_by = S.user.vaeco_id;
  await ckPut('phieus', ph);
  if (first) DP.model = buildModel(ph, DP.items, DP.recs); // mã không có giờ ca: giờ mở giữa/cuối ca tính từ lúc này
  if (S.view === 'deploy' && $('#ckxTop')) {
    if (first) DP.sig = lockSig();
    drawTop(); drawBar(); drawNext();
    $$('#ckxList .ckx-g').forEach((el) => { // số đã chấm ở đầu nhóm
      const g = DP.model.phases.flatMap((p) => p.groups).find((x) => x.it.item_id === el.dataset.g), n = g && countOf(g.lines), t = el.querySelector('.ckx-gc');
      if (n && t) { t.textContent = `${n.done}/${n.total}`; t.classList.toggle('full', n.done === n.total); }
    });
    const ex = DP.model.phases.find((p) => p.extra);
    if (ex && $('#ckxExtra')) {
      $('#ckxExtra > summary .ckx-xs').innerHTML = exState(linesOf(ex));
      ex.groups.forEach((g) => { const el = $$('#ckxExtra .ckx-xg').find((x) => x.dataset.g === g.it.item_id); if (el) $('.ckx-xs', el).innerHTML = exState(g.lines); });
    }
    const hint = $('.ckx-hint'); if (hint) hint.remove();
  }
  if (ph.mau) return;
  refreshCounts();
  scheduleSync();
}
/** Vẽ lại 1 việc tại chỗ (sau khi thêm / sửa / xóa finding) */
function redrawLine(l) {
  const el = $$('#ckxList .ckx-it').find((x) => x.dataset.l === l.key);
  if (!el) return;
  el.outerHTML = lineHtml(l, true);
  const row = $$('#ckxList .ckx-it').find((x) => x.dataset.l === l.key);
  bindFixUI(row); hydrateThumbs(row);
}

/* ---------- bảng finding: chụp ảnh hiện trường + mô tả ---------- */
const FDRAFT = {}; // finding đang nhập dở mà lỡ chạm ra ngoài → mở lại vẫn còn
/** n = 0: finding mới; n > 0: sửa finding số n */
function openFindingSheet(l, n) {
  const r = recOf(l), old = r.status === 'FINDING' ? recFindings(r) : [];
  const cur = n ? old.find((x) => x.n === n) : null;
  if (!cur && old.length >= MAX_FINDINGS_PER_ITEM) { toast(`Tối đa ${MAX_FINDINGS_PER_ITEM} finding cho 1 việc`, 'warn'); return; }
  const dk = DP.ph.phieu_id + '|' + l.key;
  const st = cur ? { note: cur.note, photos: cur.photos.slice() } : FDRAFT[dk] || { note: '', photos: [] };
  let busy = false;
  const { label, text } = splitLabel(l.text);
  const back = () => { const row = $$('#ckxList .ckx-it').find((x) => x.dataset.l === l.key); if (row) swipeBack(row); };
  openSheet({
    title: cur ? 'Sửa finding' : 'Không đạt', meta: `${l.it.stt ? l.it.stt + '. ' : ''}${l.it.group}`,
    body: `<div class="fs-what"><i class="ic">${CK_IC.flag}</i><div>${label ? `<b>${esc(label)}</b>` : ''}<span>${esc(text)}</span></div></div>
      <div class="field"><span>Ảnh hiện trường${l.it.photo_required ? ' <b class="req">*</b>' : ''}</span><div id="fsPhotos"></div></div>
      <label class="field"><span>Mô tả finding <b class="req">*</b></span>
        ${micWrap(`<textarea class="input" id="fsNote" rows="4" maxlength="2000" placeholder="Vị trí, hiện trạng, đã xử lý gì…">${esc(st.note)}</textarea>`)}</label>`,
    foot: `${cur ? '<button class="btn ghost danger" id="fsDel" type="button">Xóa</button>' : ''}<button class="btn ghost" id="fsCancel" type="button">Hủy</button><button class="btn danger-solid" id="fsSave" type="button">Lưu finding</button>`,
    onClose: () => { if (!cur && (st.photos.length || $('#fsNote').value.trim())) FDRAFT[dk] = { note: $('#fsNote').value, photos: st.photos }; back(); },
  });
  const done = () => { sheetOnClose = null; closeSheet(); };
  const drawPhotos = () => {
    const box = $('#fsPhotos'); if (!box) return;
    const room = st.photos.length < maxFindingPhotos();
    box.className = 'fs-ph' + (st.photos.length ? ' has' : '');
    box.innerHTML = `${st.photos.map((p, i) => `<span class="th-wrap">${thumbHtml(p, `Ảnh ${i + 1}`, `data-i="${i}"`)}<button class="th-x" data-x="${i}" type="button" aria-label="Xóa ảnh ${i + 1}">✕</button></span>`).join('')}
      ${busy ? '<span class="fs-cam busy">Đang nén ảnh…</span>' : room ? `<label class="fs-cam"><i class="ic">${CK_IC.cam}</i><b>${st.photos.length ? 'Chụp thêm' : 'Chụp ảnh hiện trường'}</b><input type="file" accept="image/*" capture="environment" class="sr"></label>
      <label class="fs-lib">Chọn ảnh có sẵn<input type="file" accept="image/*" multiple class="sr"></label>` : ''}`;
    $$('input[type=file]', box).forEach((inp) => inp.addEventListener('change', () => add([...(inp.files || [])])));
    $$('[data-x]', box).forEach((b) => b.addEventListener('click', () => { st.photos.splice(Number(b.dataset.x), 1); drawPhotos(); }));
    $$('img[data-i]', box).forEach((img) => img.addEventListener('click', () => openViewer(st.photos[Number(img.dataset.i)])));
    hydrateThumbs(box);
  };
  const add = async (files) => {
    if (!files.length) return;
    busy = true; drawPhotos();
    let skipped = 0;
    for (const f of files) {
      if (st.photos.length >= maxFindingPhotos()) { skipped++; continue; }
      try { const c = await compressPhoto(f); st.photos.push({ data: c.data, mime: c.mime, info: c.info }); } catch (e) { toast('Không xử lý được ảnh: ' + e.message, 'err'); }
    }
    busy = false;
    if (skipped) toast(`Tối đa ${maxFindingPhotos()} ảnh cho 1 finding – bỏ qua ${skipped} ảnh`, 'warn');
    drawPhotos();
  };
  drawPhotos();
  $('#fsCancel').addEventListener('click', () => { delete FDRAFT[dk]; done(); back(); });
  $('#fsSave').addEventListener('click', async () => {
    if (NGHE.pending($('#fsNote'))) { toast('Đang đổi giọng nói thành chữ, chờ một chút', 'warn'); return; }
    const note = $('#fsNote').value.trim();
    if (busy) { toast('Đang nén ảnh, chờ một chút', 'warn'); return; }
    if (note.length < 5) { toast('Mô tả finding ít nhất 5 ký tự', 'warn'); $('#fsNote').focus(); return; }
    if (l.it.photo_required && !st.photos.length) { toast('Mục này bắt buộc có ảnh hiện trường', 'warn'); return; }
    if (!canEdit(l)) return;
    delete FDRAFT[dk];
    done();
    await putFinding(l, n, note, st.photos);
    redrawLine(l);
    toast('Đã ghi finding', 'ok');
    maybeFinish();
  });
  const del = $('#fsDel');
  if (del) del.addEventListener('click', async () => {
    done();
    if (!(await confirmBox(old.length > 1 ? 'Xóa finding này cùng các ảnh của nó?' : 'Xóa finding này? Việc này sẽ trở về chưa chấm.', 'Xóa finding', true)) || !canEdit(l)) return;
    const keep = old.filter((x) => x.n !== n);
    await saveRec(l, keep.length ? Object.assign(findingsPatch(keep), { photos: (r.photos || []).filter((p) => (Number(p.fn) || 1) !== n) })
      : { status: '', findings: [], note: '', found_at: '', photos: [] });
    redrawLine(l);
  });
}
/** Ghi finding (n = 0: thêm mới) cùng ảnh vào kết quả của việc */
async function putFinding(l, n, note, photos) {
  const r = recOf(l);
  let list = r.status === 'FINDING' ? recFindings(r) : [];
  if (!n && list.length === 1 && !String(list[0].note || '').trim() && !list[0].photos.length) list = []; // ô finding đang trống → dùng luôn
  if (!n) { n = list.reduce((m, x) => Math.max(m, x.n), 0) + 1; list.push({ n, note, found_at: nowIso() }); } else list.find((x) => x.n === n).note = note;
  const all = (r.status === 'FINDING' ? r.photos || [] : []).slice();
  const mineP = photos.filter((p) => p.slot);
  const next = all.filter((p) => (Number(p.fn) || 1) !== n).concat(mineP);
  // replace: ghi đè tệp trùng tên trên Drive (của ảnh đã xóa trước đó cùng số thứ tự)
  photos.filter((p) => !p.slot).forEach((p) => next.push({ slot: nextPhotoSlot(all.concat(next)), fn: n, data: p.data, mime: p.mime, info: p.info, replace: true }));
  await saveRec(l, Object.assign({ status: 'FINDING', photos: next }, findingsPatch(list)));
}

/* ---------- khắc phục finding ---------- */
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
      : micWrap(`<textarea class="input fx-note" rows="2" maxlength="1000" placeholder="Nội dung khắc phục (không bắt buộc)">${esc(f.fix_note || '')}</textarea>`)}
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
    $$('[data-fxview]', box).forEach((img) => img.addEventListener('click', () => {
      const [itemId, b, n] = fk.split('|'), f = recFindings(DP.recs[itemId + '_' + b]).find((x) => x.n === Number(n));
      openViewer((f && f.fix_photos.find((p) => p.file_id === img.dataset.fxview && p.data)) || { file_id: img.dataset.fxview });
    }));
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
  if (DP.ph.mau) { tplFix(r, fixKey, n, status, note, removeIds); return; }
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
  const ph = DP.ph, a = ph.asg, m = DP.model;
  const people = [{ vaeco_id: a.vaeco_id, full_name: a.full_name }, ...(a.co || [])];
  const signer = ph.sign && ph.sign.name ? ph.sign.name : `${a.full_name} (${a.vaeco_id})`;
  const SEP = '--------------------------------';
  const L = [
    ...(ph.mau ? ['🧪 BẢN MẪU – chấm thử, không phải báo cáo thật'] : []),
    `📋 BÁO CÁO CHECKLIST ${BR[a.branch]} HẰNG NGÀY – ${teamName(a.team).toUpperCase()}`,
    `📅 Ngày: ${fmtDate(a.shift_date)} (${DOW[isoDow(a.shift_date)]})`,
    a.branch === 'SAG' ? `🛡️ Vị trí SAG: ${viTriLabel(a) || 'Cả đội'}` : `🦺 Khu vực: ${teamName(a.team)}${viTriLabel(a) ? ' · ' + viTriLabel(a) : ''}`,
    `👷 Nhân sự phân công: ${people.map((x) => `${x.full_name} (${x.vaeco_id})`).join(', ')}`,
    `✍️ Người kiểm tra: ${signer}`,
    SEP,
  ];
  mainPhases(m).forEach((p) => { const c = countOf(linesOf(p)); L.push(`${c.done === c.total ? '✅' : '⏳'} ${p.name}: ${c.nil}/${c.total} đạt | ${c.fin} FINDING`); });
  L.push(SEP);
  const fs = m.phases.flatMap((p) => linesOf(p).map((l) => ({ p, l, r: recOf(l) }))).filter((x) => x.r.status === 'FINDING');
  if (fs.length) {
    L.push(`⚠️ CHI TIẾT FINDING (${fs.reduce((n, x) => n + recFindings(x.r).length, 0)}):`);
    fs.forEach(({ p, l, r }) => {
      const head = `- Mục ${l.it.stt} (${p.name}) – ${l.it.group}${m.legacy ? '' : ` – ${l.text}`}`;
      const list = recFindings(r);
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

/** submit = true: ký xác nhận rồi nộp luôn (tự hiện khi chấm xong cả phiếu); false: ký lại sau khi đã nộp */
function openSignSheet(submit) {
  const ph = DP.ph, a = ph.asg, cur = ph.sign || {}, c = progress();
  const fins = DP.model.phases.flatMap(linesOf).filter((l) => recOf(l).status === 'FINDING').reduce((n, l) => n + recFindings(recOf(l)).length, 0);
  openSheet({
    title: submit ? 'Ký xác nhận & nộp phiếu' : 'Ký tên xác nhận', meta: `${BR[a.branch]} · ${DOW[isoDow(a.shift_date)]} ${fmtDate(a.shift_date)}${viTriLabel(a) ? ' · ' + viTriLabel(a) : ''}`,
    body: `${submit ? `<div class="sg-sum"><div><b class="ok-text">${c.nil}</b><span>việc đạt</span></div><div><b class="${fins ? 'bad' : ''}">${fins}</b><span>finding</span></div><div><b>${c.done}/${c.total}</b><span>đã chấm</span></div></div>` : ''}
      <label class="field"><span>Người kiểm tra xác nhận</span>
        <input class="input" id="sgName" value="${esc(cur.name || `${S.user.full_name} - ${S.user.vaeco_id}`)}" autocomplete="off"></label>
      <div class="field"><span class="sg-row">Chữ ký tay <button class="link danger" id="sgClear" type="button">Xóa nét vẽ</button></span>
        <div class="sg-pad"><canvas id="sgCanvas"></canvas><div class="sg-hint" id="sgHint">Ký vào đây</div></div>
        <small class="muted">${submit ? 'Sau khi nộp không sửa được, trừ khi P1/P2 mở lại. ' : ''}${ph.mau ? 'Bản mẫu: chữ ký không được lưu.' : 'Chữ ký lưu trên máy này và hiện ở chân phiếu khi In / PDF.'}</small></div>`,
    foot: `<button class="btn ghost" id="sgCancel" type="button">${submit ? 'Để sau' : 'Hủy'}</button><button class="btn ${submit ? 'ok-solid' : 'primary'}" id="sgSave" type="button">${submit ? 'Ký & nộp phiếu' : 'Áp dụng chữ ký'}</button>`,
  });
  $('#sgCancel').addEventListener('click', closeSheet, { once: true });
  const cv = $('#sgCanvas');
  const ctx = cv.getContext('2d');
  let drawn = false, drawing = false, last = null;
  const fit = () => {
    const r = cv.getBoundingClientRect();
    if (!r.width || drawn) return;
    const dpr = window.devicePixelRatio || 1;
    cv.width = Math.round(r.width * dpr); cv.height = Math.round(r.height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.lineWidth = 2.4; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = '#0B3D52';
  };
  fit(); // khung chỉ trượt dọc nên đo được ngay; đo lại khi trượt xong nếu chưa ký
  setTimeout(fit, 280);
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
  $('#sgSave').addEventListener('click', async () => {
    const name = $('#sgName').value.trim();
    if (!name) { toast('Nhập họ tên và mã nhân viên', 'warn'); $('#sgName').focus(); return; }
    if (!drawn) { toast('Ký tay vào khung trước khi xác nhận', 'warn'); return; }
    if (submit) {
      const miss = missingList();
      if (ph.status === 'submitted' || DAY_LOCK() || miss.length) { closeSheet(); toast(miss.length ? `Còn ${miss.length} việc chưa xong` : 'Phiếu này không nộp được nữa', 'warn'); RENDER.deploy(); return; }
    }
    ph.sign = { name, img: trimSignature(cv), at: nowIso(), by: S.user.vaeco_id };
    if (submit) {
      ph.status = 'submitted'; ph.submitted_at = nowIso(); ph.updated_at = nowIso(); ph.sync = 'pending'; ph.local_by = S.user.vaeco_id;
      ph.done = c.done; ph.total = c.total;
    }
    await ckPut('phieus', ph);
    closeSheet();
    toast(ph.mau ? (submit ? 'Đã ký và nộp thử – bản mẫu không lưu, không gửi' : 'Đã áp dụng chữ ký') : !submit ? 'Đã áp dụng chữ ký' : navigator.onLine ? 'Đã ký và nộp – đang gửi lên hệ thống' : 'Đã ký và nộp trên máy – sẽ tự gửi khi có mạng', 'ok');
    if (submit && !ph.mau) { await refreshCounts(); syncNow(false); }
    RENDER.deploy();
    window.scrollTo({ top: 0 });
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

/* ================= CHECKLIST MẪU (nút "Checklist SAG & ATVSLĐ" trên thanh đầu) =================
 * v4.17.8: dùng đúng màn chấm thật (renderChecklist) với phiếu giả ph.mau = true: chạm, vuốt, finding, ảnh, khắc phục, ký, nộp đều như thật.
 * Kết quả chỉ nằm trong TPL (bộ nhớ của trang), KHÔNG ghi IndexedDB, KHÔNG gửi máy chủ; thoát ra là mất. Mọi phần mở sẵn, không khóa theo giờ ca.
 * Thêm chỗ ghi dữ liệu mới trong màn chấm thì đi qua ckPut, hoặc tự kiểm tra ph.mau. */
/** Bắt đầu bản mẫu mới (gọi từ go) */
function tplStart() {
  if (TPL.on) return;
  Object.assign(TPL, { on: true, branch: 'SAG', team: quickDefaultTeam(), fix: Object.assign({}, FIXPEND) });
  Object.keys(FIXPEND).forEach((k) => delete FIXPEND[k]); // ảnh khắc phục đang chờ của phiếu thật: cất đi, thoát ra thì trả lại
  tplReset();
}
function tplStop() {
  if (!TPL.on) return;
  tplReset();
  Object.assign(FIXPEND, TPL.fix);
  Object.assign(TPL, { on: false, phs: [], recs: {}, fix: {} });
  $('#view-deploy').innerHTML = '';
}
/** Xóa hết kết quả thử, tạo phiếu mẫu trống cho đội đang chọn */
function tplReset() {
  TPL.n++;
  TPL.recs = {};
  Object.keys(FIXPEND).forEach((k) => delete FIXPEND[k]);
  Object.keys(FDRAFT).forEach((k) => { if (k.startsWith('MAU_')) delete FDRAFT[k]; });
  const u = S.user;
  TPL.phs = ['SAG', 'ATVSLD'].filter((b) => itemsOf(b, TPL.team).some((i) => i.phase !== 'P')).map((b) => ({ phieu_id: `MAU_${b}_${TPL.n}`, mau: true, status: 'draft', sync: 'synced',
    asg: { mau: true, branch: b, team: TPL.team, to: TPL.team === u.team ? u.to : '', shift_date: ymd(), work_code: '', vaeco_id: u.vaeco_id, full_name: u.full_name } }));
}
const tplPhieus = () => TPL.phs;
/** Khung báo đang ở bản mẫu; P1 đổi được đội để xem hạng mục riêng của đội đó */
function tplBarHtml() {
  const teams = (S.master.teams || []).filter((t) => t.sag || t.atvsld);
  return `<div class="tpl-note no-print"><div class="tpl-nt"><b>Bản mẫu để thử</b><span>Thao tác như phiếu thật. Không lưu, không gửi.</span></div>
    ${isP1() ? `<select class="input tpl-team" id="tplTeam" aria-label="Đội">${teams.map((t) => `<option value="${esc(t.code)}" ${t.code === TPL.team ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}</select>` : ''}
    <button class="btn white small" id="tplAgain" type="button">Làm lại</button></div>`;
}
function bindTplBar() {
  const again = () => { tplReset(); RENDER.deploy(); window.scrollTo({ top: 0 }); };
  $('#tplAgain').addEventListener('click', again);
  const ts = $('#tplTeam');
  if (ts) ts.addEventListener('change', () => {
    const old = TPL.team;
    TPL.team = ts.value; tplReset();
    if (!TPL.phs.length) { toast('Đội này chưa có hạng mục', 'warn'); TPL.team = old; tplReset(); }
    RENDER.deploy();
  });
}
/** Khắc phục trong bản mẫu: chỉ đổi trong bộ nhớ */
function tplFix(r, fk, n, status, note, removeIds) {
  const list = recFindings(r), f = list.find((x) => x.n === Number(n));
  if (!f) return;
  const add = status === 'CLOSED' ? (FIXPEND[fk] || []).map((p) => Object.assign({ file_id: 'MAU_' + Math.random().toString(36).slice(2) }, p)) : [];
  if (add.length) delete FIXPEND[fk];
  Object.assign(f, { fix_status: status, fix_note: note !== undefined ? note : f.fix_note, closed_at: status === 'CLOSED' ? nowIso() : '',
    fix_photos: f.fix_photos.filter((p) => !(removeIds || []).includes(p.file_id)).concat(add) });
  r.findings = findingsPatch(list).findings;
  redrawFix(fk);
  toast(removeIds ? 'Đã xóa ảnh khắc phục' : status === 'CLOSED' ? 'Đã ghi nhận khắc phục (bản mẫu)' : 'Đã mở lại finding', 'ok');
}
function openChecklistTemplate() {
  if (!S.user || !S.master || TPL.on) return;
  if (!['SAG', 'ATVSLD'].some((b) => itemsOf(b, quickDefaultTeam()).some((i) => i.phase !== 'P'))) { toast('Chưa có hạng mục cho đội này', 'warn'); return; }
  go('deploy', { mau: true });
}
(function bindTpl() { const b = $('#tplBtn'); if (b) b.addEventListener('click', openChecklistTemplate); })();
