/* CHỤP NHANH FINDING: nút camera nổi → chụp ảnh → chọn loại finding (bắt buộc) → ghi FINDING vào phiếu hôm nay */
'use strict';

const QC = { photo: null, busy: false, eligible: 0, sub: 0 };

/** Phiếu của tôi hôm nay còn điền được (chưa nộp, đúng ngày) */
async function quickPhieus() {
  const t = ymd();
  return (await myPhieus()).filter((p) => p.asg.shift_date === t && p.status !== 'submitted');
}

/** Cập nhật nút camera + trạng thái (để lúc bấm mở camera ngay, không chờ đọc bộ nhớ – iPhone yêu cầu vậy) */
async function renderCamFab() {
  const b = $('#camFab');
  if (!b) return;
  b.classList.toggle('hidden', !S.user || !S.token);
  if (!S.user) return;
  try {
    const t = ymd();
    const today = (await myPhieus()).filter((p) => p.asg.shift_date === t);
    QC.eligible = today.filter((p) => p.status !== 'submitted').length;
    QC.sub = today.length - QC.eligible;
  } catch (e) { /* bỏ qua */ }
  b.classList.toggle('dim', !QC.eligible);
}

function onCamFab() {
  if (QC.busy) return;
  if (!QC.eligible) {
    toast(QC.sub ? 'Phiếu hôm nay của bạn đã nộp – nhờ P1/P2 mở lại nếu cần thêm finding'
      : 'Hôm nay bạn không được phân công kiểm tra SAG / ATVSLĐ – báo finding cho người được phân công hoặc P2 của đội', 'warn');
    renderCamFab();
    return;
  }
  const inp = $('#camInput');
  inp.value = '';
  inp.click(); // mở camera ngay trong thao tác bấm
}

async function onCamPicked(e) {
  const f = e.target.files && e.target.files[0];
  if (!f) return;
  QC.busy = true;
  toast('Đang nén ảnh…');
  try { QC.photo = await compressPhoto(f); } catch (err) { QC.busy = false; toast('Không xử lý được ảnh: ' + err.message, 'err'); return; }
  QC.busy = false;
  $('#toast').classList.remove('show');
  const ps = await quickPhieus();
  if (!ps.length) { QC.photo = null; toast('Không còn phiếu hôm nay để ghi finding', 'warn'); return; }
  openQuickSheet(ps);
}

function openQuickSheet(ps) {
  const c = QC.photo;
  const hour = new Date().getHours();
  let buoi = hour < 12 ? 'S' : 'C';
  const groups = ps.map((ph) => {
    const items = itemsOf(ph.asg.branch, ph.asg.team);
    const opt = (it) => `<option value="${esc(ph.phieu_id)}|${esc(it.item_id)}">${it.stt ? it.stt + '. ' : ''}${esc(it.group)}${it.section === 'extra' ? ' (phát sinh)' : ''}</option>`;
    return `<optgroup label="${esc(BR[ph.asg.branch])}${ph.asg.zone ? ' · ' + esc(zoneLabel(ph.asg.zone)) : ''}">${items.map(opt).join('')}</optgroup>`;
  }).join('');
  const hasSag = ps.some((p) => p.asg.branch === 'SAG');
  openSheet({
    title: 'Báo finding', meta: `${DOW[isoDow(ymd())]} ${fmtDate(ymd())} · ảnh ${c.info.kb} KB`, wide: true,
    body: `<div class="qc-photo"><img src="${c.data}" alt="Ảnh finding vừa chụp"></div>
      <label class="field"><span>Loại finding <b class="req">*</b></span>
        <select class="input" id="qcType"><option value="">— Chọn loại finding —</option>${groups}</select></label>
      <div class="field ${hasSag ? '' : 'hidden'}" id="qcBuoiF"><span>Buổi (SAG)</span>
        <div class="seg" id="qcBuoi"><button type="button" data-b="S" class="${buoi === 'S' ? 'on' : ''}">Sáng</button><button type="button" data-b="C" class="${buoi === 'C' ? 'on' : ''}">Chiều</button></div></div>
      <label class="field"><span>Mô tả finding</span>
        <textarea class="input" id="qcNote" rows="3" maxlength="2000" placeholder="Mô tả cụ thể: vị trí, hiện trạng… (bắt buộc trước khi nộp phiếu)"></textarea></label>
      <p class="small muted" id="qcHint">Ảnh được gắn vào mục đã chọn trong check list hôm nay, đánh dấu FINDING.</p>`,
    foot: '<button class="btn ghost" data-qc="0" type="button">Hủy</button><button class="btn danger-solid" id="qcSave" type="button">Lưu finding</button>',
    onClose: () => { QC.photo = null; },
  });
  const typeSel = $('#qcType');
  const syncBuoi = () => {
    const [pid] = typeSel.value.split('|');
    const ph = ps.find((p) => p.phieu_id === pid);
    $('#qcBuoiF').classList.toggle('hidden', !!ph && ph.asg.branch !== 'SAG');
  };
  typeSel.addEventListener('change', () => { typeSel.classList.remove('err'); syncBuoi(); });
  $$('#qcBuoi [data-b]').forEach((b) => b.addEventListener('click', () => { buoi = b.dataset.b; $$('#qcBuoi [data-b]').forEach((x) => x.classList.toggle('on', x === b)); }));
  $('#sheetFoot [data-qc]').addEventListener('click', closeSheet);
  $('#qcSave').addEventListener('click', async () => {
    if (!typeSel.value) { typeSel.classList.add('err'); typeSel.focus(); toast('Chọn loại finding', 'warn'); return; }
    const [pid, itemId] = typeSel.value.split('|');
    const ph = ps.find((p) => p.phieu_id === pid);
    try {
      const it = await quickSave(ph, itemId, ph.asg.branch === 'SAG' ? buoi : 'X', QC.photo, $('#qcNote').value.trim());
      QC.photo = null;
      sheetOnClose = null; closeSheet();
      toast(`Đã lưu finding: ${it.group}`, 'ok');
      S.dep.date = ph.asg.shift_date; S.dep.branch = ph.asg.branch; S.dep.auto = false; S.dep.focus = itemId;
      if (S.view === 'deploy') RENDER.deploy(); else go('deploy');
    } catch (err) { toast(err.message, 'err'); }
  });
}

/** Ghi FINDING + ảnh vào mục đã chọn (dùng chung saveRec của check list) */
async function quickSave(ph, itemId, b, photo, note) {
  if (ph.asg.shift_date !== ymd()) throw new Error(`Check list chỉ điền được trong ngày ${fmtDate(ph.asg.shift_date)}`);
  const cur = await DB.get('phieus', ph.phieu_id);
  if (!cur || cur.status === 'submitted') throw new Error('Phiếu đã nộp – nhờ P1/P2 mở lại');
  const items = itemsOf(cur.asg.branch, cur.asg.team);
  const it = items.find((i) => i.item_id === itemId);
  if (!it) throw new Error('Không tìm thấy hạng mục');
  const R = {};
  (await DB.byIndex('records', 'phieu', cur.phieu_id)).forEach((r) => { R[r.item_id + '_' + r.buoi] = r; });
  Object.assign(DP, { ph: cur, items, recs: R });
  const old = R[itemId + '_' + b] || {};
  const photos = (old.photos || []).slice();
  if (photos.length >= 2) throw new Error(`${it.group}${b !== 'X' ? ' (' + BUOI[b].toLowerCase() + ')' : ''} đã đủ 2 ảnh – chọn loại khác hoặc xóa bớt ảnh trong check list`);
  photos.push({ slot: photos.some((p) => p.slot === 1) ? 2 : 1, data: photo.data, mime: photo.mime, info: photo.info });
  const patch = { status: 'FINDING', photos };
  if (!old.found_at || old.status !== 'FINDING') patch.found_at = nowIso();
  if (note) patch.note = old.note && old.status === 'FINDING' && old.note !== note ? old.note + '\n' + note : note;
  await saveRec(it, b, patch);
  return it;
}

(function bindCam() {
  const fab = $('#camFab'), inp = $('#camInput');
  if (!fab || !inp) return;
  fab.addEventListener('click', onCamFab);
  inp.addEventListener('change', onCamPicked);
})();
