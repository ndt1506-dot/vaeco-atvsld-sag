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
    <div class="mx-legend">
      <span>${stIcon('st-good')}Xong</span><span>${stIcon('st-doing', { pct: 40 })}Đang làm</span><span>${stIcon('st-todo')}Chưa làm</span><span>${stIcon('st-finding', { open: 2 })}Số finding đang mở</span>
      <span><i class="lg-sw un"></i>Chưa phân</span><span><i class="lg-sw na"></i>Không áp dụng</span></div>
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
  INFO.tiles = {};
  const today = ymd();
  const yday = addDays(today, -1);
  const last = j.days.length ? j.days[j.days.length - 1].date : addDays(j.monday, 6);
  const rng = $('#mxRange');
  if (rng) rng.textContent = j.days.length > 7 ? `Tháng ${j.monday.slice(5, 7)}/${j.monday.slice(0, 4)}` : `${fmtDate(j.monday)} – ${fmtDate(last)}`;
  const cls = (d) => `${d.date === today ? 'today' : ''} ${d.date === yday ? 'yday' : ''} ${d.dow >= 6 ? 'wkend' : ''}`;
  const head = j.days.map((d) => `<th class="${cls(d)}" data-d="${d.date}"><b>${DOW_S[d.dow]}</b><span>${fmtDate(d.date)}</span>${d.date === today ? '<i class="mx-today">Hôm nay</i>' : ''}</th>`).join('');
  const rows = j.teams.map((t) => `<tr><th class="mx-team-h" scope="row">${esc(t.name)}</th>${teamDays(j, t, cls)}</tr>`).join('');
  box.innerHTML = `<div class="mx-wrap"><table class="mx ${j.days.length > 7 ? 'mx-month' : ''}" style="--mx-days:${j.days.length}"><thead><tr><th class="mx-corner">Đội</th>${head}</tr></thead><tbody>${rows}</tbody></table></div>`;
  // cuộn ngang: hôm qua là cột ngày đầu tiên (ngay cạnh cột Đội) → hôm nay là cột thứ 2. Tháng khác: tới ngày đã chọn.
  const w = $('.mx-wrap', box);
  const target = $(`.mx th[data-d="${yday}"]`, box) || $('.mx th.today', box) || $(`.mx th[data-d="${INFO.date}"]`, box);
  const corner = $('.mx-corner', box);
  if (w && target) w.scrollLeft = Math.max(0, target.offsetLeft - (corner ? corner.offsetWidth : 0));
  bindBoardCards(box, Object.values(j.cells).flat().filter((c) => c.quick));
  $$('[data-pd]', box).forEach((b) => b.addEventListener('click', () => { if (!dragPan.moved) openPersonDay(INFO.tiles[b.dataset.pd]); }));
  $$('[data-na]', box).forEach((b) => b.addEventListener('click', () => { if (!dragPan.moved) openNA(b.dataset.na); }));
  dragPan(w);
}

/* ================= v4.16.0 – LỊCH GỌN: GOM THEO NHÁNH, MỖI NGƯỜI MỘT DÒNG =================
 * Ô đội × ngày: nhóm ATVSLĐ, SAG, Báo nhanh (người báo nhanh ở nhánh mình không được phân công); mỗi người một dòng:
 * dấu trạng thái + tên. Chỉ finding đang mở mới có màu đỏ (số trong vòng đỏ). Tổ/zone, mã ca: rê chuột hoặc bấm vào tên.
 * Các ngày "Không áp dụng" liền nhau có cùng lý do gộp thành một dải, vẫn bấm được từng ngày.
 * Bấm tên → bảng chi tiết: finding, ảnh, khắc phục của người đó trong ngày. */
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
  // máy chủ đếm finding theo số mục không đạt, open_findings theo từng finding → một mục nhiều finding thì open_findings lớn hơn
  const op = a ? a.open_findings || 0 : 0;
  const fin = a ? Math.max(a.finding || 0, op) : 0, finFix = fin - op;
  const qFix = q.filter((x) => x.fix_status === 'CLOSED').length;
  const st = !a ? 'Không phân công – chỉ báo nhanh' : a.state === 'good' ? 'All good' : a.status === 'submitted' ? 'Đã nộp' : a.done > 0 ? `Đang làm ${a.done}/${a.total || '?'}` : 'Chưa làm';
  return { a, q, fin, finFix, qn: q.length, qFix, st, open: (fin - finFix) + (q.length - qFix) };
}
/** Dấu trạng thái: ✓ xong · vòng tròn đầy dần = đang làm · vòng rỗng = chưa làm · vòng đỏ có số = finding đang mở */
const stIcon = (st, o = {}) => `<i class="st-ic ${st}"${st === 'st-doing' ? ` style="--p:${o.pct || 0}%"` : ''} aria-hidden="true">${st === 'st-good' ? '✓' : st === 'st-finding' ? o.open : ''}</i>`;
const donePct = (a) => (a && a.status !== 'submitted' && a.done > 0 ? Math.min(100, Math.round((100 * a.done) / (a.total || a.done))) : 0);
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
      h += `<td class="${cls(d)}">${duty ? `<div class="mx-duty">${esc(duty)}</div>` : ''}${cards.some((c) => !c.quick) ? '' : emptyDay(j, t, d)}${dayPeople(personTiles(cards))}</td>`;
    }
    i += n;
  }
  return h;
}
function dayPeople(ps) {
  const bare = ps.map((p) => bareName(p.name));
  const line = (p, list, open, a) => {
    const pct = donePct(a);
    const st = open > 0 ? 'st-finding' : !a || a.status === 'submitted' ? 'st-good' : a.done > 0 ? 'st-doing' : 'st-todo';
    const nm = bareName(p.name);
    const say = list + ': ' + (open > 0 ? `${open} finding đang mở${pct ? ', đang làm ' + pct + '%' : ''}` : st === 'st-good' ? 'xong' : st === 'st-doing' ? `đang làm ${pct}%` : 'chưa làm');
    return `<button class="pln ${st}" data-pd="${esc(p.key)}" type="button" title="${esc([p.name, p.vt, p.code ? 'ca ' + p.code : '', say].filter(Boolean).join(' · '))}">${stIcon(st, { open, pct })}<span class="pln-n">${esc(bare.filter((x) => x === nm).length > 1 ? p.name : nm)}</span><span class="sr-only">${esc(say)}</span>${pct ? `<em aria-hidden="true">${pct}%</em>` : ''}</button>`;
  };
  const grp = (title, l) => (l.length ? `<div class="pgr"><div class="pgr-h">${title}</div>${l.join('')}</div>` : '');
  const isAsg = (p, b) => p.asg.some((a) => a.branch === b);
  const quick = ps.map((p) => ({ p, q: p.quick.filter((f) => !isAsg(p, f.branch)) })).filter((x) => x.q.length);
  return BR_ORDER.map((b) => grp(BR[b], ps.filter((p) => isAsg(p, b)).map((p) => { const x = branchSum(p, b); return line(p, BR[b], x.open, x.a); }))).join('')
    + grp('Báo nhanh', quick.map(({ p, q }) => line(p, 'Báo nhanh', q.filter((f) => f.fix_status !== 'CLOSED').length, null)));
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
      ${x.q.length ? `<h4 class="pd-sub">Báo nhanh</h4>${x.q.map((f) => finBox(f, true)).join('')}` : ''}</section>`;
  }).join('');
  openSheet({ title: p.name, meta: `${DOW[isoDow(p.date)]} ${fmtDate(p.date)} · ${teamName(p.team)} · ${p.vt}${shift}`, body, wide: true });
  const n = sheetN;
  const sb = $('#sheetBody');
  const wire = (root) => {
    hydrateThumbs(root);
    $$('img[data-ph]', root).forEach((img) => img.addEventListener('click', () => openViewer(JSON.parse(img.dataset.ph))));
  };
  wire(sb);
  $$('[data-ph-open]', sb).forEach((bt) => bt.addEventListener('click', () => openPhieuSheet(bt.dataset.phOpen)));
  $$('[data-qf]', sb).forEach((bt) => bt.addEventListener('click', () => { const f = p.quick.find((x) => x.finding_id === bt.dataset.qf); if (f) openQuickFinding(f); }));
  for (const box of $$('[data-load]', sb)) {
    try {
      const j = await api('phieuDetail', { phieu_id: box.dataset.load });
      if (sheetN !== n) return;
      const fs = j.findings || [];
      box.innerHTML = fs.length ? fs.map((f) => finBox(f, false)).join('') : '<p class="muted small">Không có finding.</p>';
      wire(box);
    } catch (e) { if (sheetN === n) box.innerHTML = `<p class="bad small">${esc(e.message)}</p>`; }
  }
}
/** Khung 1 finding (chỉ xem): hạng mục, mô tả, ảnh, khắc phục */
function finBox(f, quick) {
  const ph = finPhotos(f), fp = parseFixPhotos(f.fix_photos_json);
  const th = (list, alt) => (list.length ? `<div class="thumbs">${list.map((x) => `<img class="thumb" data-fid="${esc(x.file_id)}" data-ph='${esc(JSON.stringify(x))}' alt="${alt}">`).join('')}</div>` : '');
  return `<div class="fcard ${f.fix_status === 'CLOSED' ? 'closed' : ''}">
    <div class="fc-h"><b>${esc(f.item_group || f.item_id || '')}</b>${f.buoi && f.buoi !== 'X' ? ` <span class="pill gray">${esc(buoiLabel(f.buoi))}</span>` : ''}
      <span class="pill ${f.fix_status === 'CLOSED' ? 'ok' : 'bad'}">${f.fix_status === 'CLOSED' ? 'Đã khắc phục' : 'Đang mở'}</span><span class="muted small">${fmtTime(f.reported_at)}</span></div>
    <p>${esc(f.note || '(không mô tả)')}</p>${th(ph, 'Ảnh finding')}
    ${f.fix_note ? `<p class="small"><b>Khắc phục:</b> ${esc(f.fix_note)}${f.closed_at ? ` · ${fmtTime(f.closed_at)}` : ''}</p>` : ''}${fp.length ? `<div class="small"><b>Ảnh khắc phục:</b></div>${th(fp, 'Ảnh khắc phục')}` : ''}
    ${quick ? `<div class="row-btns"><button class="btn ghost small" data-qf="${esc(f.finding_id)}" type="button">Chi tiết / khắc phục</button></div>` : ''}</div>`;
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
  // phiếu theo ca (D/G/K/P) hoặc phiếu cũ theo buổi (S/C/X) – dùng chung mô hình với màn chấm (checklist.js)
  const model = buildModel({ asg: a, started_at: a.started_at }, items, R);
  const known = new Set(model.phases.flatMap(linesOf).map((l) => l.id + '_' + l.b));
  const gone = Object.keys(R).filter((k) => R[k].status && !known.has(k)).map((k) => R[k]); // việc đã bỏ khỏi danh mục
  const isMine = S.user.vaeco_id === a.vaeco_id;
  const canMgr = isP1() || (S.user.role === 'P2' && myTeams().includes(a.team));
  // v4.2.2: đóng / mở lại finding – P1, P2, P3 của đội (như canManageTeam_ máy chủ); mở lại phiếu vẫn chỉ P1/P2 (canMgr)
  const canFix = isP1() || ((S.user.role === 'P2' || S.user.role === 'P3') && myTeams().includes(a.team));
  const cell = (r) => { const st = r ? r.status : ''; return `<td class="${st === 'FINDING' ? 'c-f' : st === 'NIL' ? 'c-n' : 'c-e'}">${st === 'FINDING' ? 'Không đạt' : st === 'NIL' ? 'Đạt' : '–'}</td>`; };
  const finHtml = (j.findings || []).map((f) => {
    const can = canFix || f.reported_by === S.user.vaeco_id;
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
    ${finHtml ? `<h3>Finding</h3>${finHtml}` : ''}
    <h3>Kết quả từng mục</h3>
    <div class="tbl-wrap"><table class="tbl res-tbl"><thead><tr><th>Việc kiểm tra</th><th>Kết quả</th></tr></thead>
      ${model.phases.filter((p) => !p.extra || linesOf(p).some((l) => (recOf(l, R)).status)).map((p) => `<tbody><tr class="res-ph"><th>${esc(p.name)}</th><th>${countOf(linesOf(p), R).done}/${linesOf(p).length}</th></tr>
        ${p.groups.map((g) => `${model.legacy ? '' : `<tr class="res-g"><td colspan="2">${g.it.stt ? g.it.stt + '. ' : ''}${esc(g.it.group)}</td></tr>`}${g.lines.map((l) => `<tr><td>${model.legacy ? `${g.it.stt ? g.it.stt + '. ' : ''}${esc(g.it.group)}` : esc(l.text)}</td>${cell(recOf(l, R))}</tr>`).join('')}`).join('')}</tbody>`).join('')}
      ${gone.length ? `<tbody><tr class="res-ph"><th colspan="2">Mục khác</th></tr>${gone.map((r) => `<tr><td>${esc(r.item_group || r.item_id)}${buoiLabel(r.buoi) ? ' · ' + esc(buoiLabel(r.buoi)) : ''}</td>${cell(r)}</tr>`).join('')}</tbody>` : ''}</table></div>`;
  $('#sheetFoot').innerHTML = [
    isMine ? '<button class="btn primary" id="psOpen" type="button">Mở checklist</button>' : '',
    canMgr && a.status === 'submitted' && !dayState(a) ? '<button class="btn outline" id="psReopen" type="button">Mở lại phiếu cho sửa</button>' : '',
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

/* ================= v4.5.0 – Ô TRỐNG: "CHƯA PHÂN" HAY "KHÔNG ÁP DỤNG" (ý anh Sơn, 12/2026) =================
 * Ô đội × ngày không có phân công nào có 2 trường hợp:
 *  - Chưa phân: nền vàng (từ hôm nay + 2 ngày trở về trước); ngày xa hơn chỉ chữ xám.
 *  - Không áp dụng: đội xác nhận (không có tàu bay, đội nghỉ, khác + ghi chú) → dải xám ghi lý do, các ngày liền nhau cùng lý do gộp làm một (v4.16).
 * P1 đánh dấu mọi đội; P2/P3 đội mình quản lý. Máy chủ chưa có lệnh setNA (j.na không có) → chỉ hiện "Chưa phân", không cho đánh dấu. */
const NA_REASONS = ['Không có tàu bay', 'Đội nghỉ', 'Khác'];
const canNA = (team) => !!S.user && (isP1() || ((S.user.role === 'P2' || S.user.role === 'P3') && myTeams().includes(team)));
const naAttr = (j, t, date) => (j.na && canNA(t.code) ? `data-na="${esc(t.code + '|' + date)}"` : 'disabled');
/** Dải "Không áp dụng" của một hay nhiều ngày liền nhau; mỗi ngày một nút trong suốt để sửa đúng ngày đó */
function naBar(j, t, days) {
  const na = j.na[t.code + '|' + days[0].date];
  const txt = na.reason === 'Khác' && na.note ? na.note : na.reason + (na.note ? ' · ' + na.note : '');
  const tip = (d) => { const m = j.na[t.code + '|' + d.date]; const who = [m.by_name, m.at ? fmtTime(m.at) : ''].filter(Boolean).join(' · '); return `${fmtDate(d.date)} – Không áp dụng: ${txt}${who ? ' (' + who + ')' : ''}`; };
  return `<div class="na-bar"><span>${esc(txt)}</span></div>
    <div class="na-days">${days.map((d) => `<button type="button" ${naAttr(j, t, d.date)} title="${esc(tip(d))}" aria-label="${esc(tip(d))}"></button>`).join('')}</div>`;
}
function emptyDay(j, t, d) {
  const na = j.na && j.na[t.code + '|' + d.date]; // ngày "Không áp dụng" nhưng có người báo nhanh: vẫn là một ô riêng
  if (na) return `<div class="na-one">${naBar(j, t, [d])}</div>`;
  const a = naAttr(j, t, d.date);
  return `<button class="un-day ${d.date <= addDays(ymd(), 2) ? 'warn' : ''}" type="button" ${a} ${a === 'disabled' ? '' : 'title="Bấm nếu đội không áp dụng ngày này"'}>Chưa phân</button>`;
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
