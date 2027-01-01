/* 34_anh.gs – Ảnh finding trên Drive: tải lên, xem qua máy chủ. */

/* ============================ ẢNH FINDING (Drive riêng tư của chủ hệ thống) ============================ */
/*  Bảo mật: tệp ảnh KHÔNG chia sẻ link công khai. Sổ tháng chỉ lưu mã tệp + link Drive (chỉ chủ sở hữu / người được cấp quyền mở được).
    App xem ảnh qua lệnh getPhoto (phải đăng nhập, ảnh phải nằm trong thư mục hệ thống). Ảnh được nén & bỏ EXIF/GPS ngay trên máy trước khi gửi. */

function uploadPhoto_(b, me) {
  const fid = String(b.finding_id || '');
  const fd = fid.match(/^FD_PC_(\d{4})(\d{2})(\d{2})_([A-Z0-9]+)_(SAG|ATVSLD)_(VAE\d+)_[A-Za-z0-9_]+$/);
  const fq = fd ? null : fid.match(QUICK_RE);
  if (!fd && !fq) throw new Error('Mã finding không hợp lệ');
  const m = fd || [fq[0], fq[1], fq[2], fq[3], fq[4], 'Bao_nhanh', fq[5]];
  const ym = m[1] + '-' + m[2];
  if (m[6] !== normId_(me.vaeco_id)) throw new Error(fd ? 'Chỉ người được phân công mới tải ảnh cho phiếu này' : 'Chỉ người báo finding mới tải ảnh');
  if (m[1] + '-' + m[2] + '-' + m[3] > ymd_()) throw new Error('Chưa đến ngày ' + m[3] + '/' + m[2] + ' – chỉ điền checklist trong đúng ngày được phân công');
  // ca đêm ngày cuối tháng: sổ đóng lúc 0:15 nhưng phiếu còn điền đến sau giờ hết ca → vẫn nhận ảnh của hôm qua; phiếu đang được mở lại cũng vậy (v4.20)
  if (props_().getProperty(P + 'CLOSED_' + ym) && !(fd && m[1] + '-' + m[2] + '-' + m[3] === addDays_(ymd_(), -1)) && !(fd && dangMoLai_(mrows_(ym, 'PHIEU').find((x) => x.phieu_id === findingDate_(fid).pid)))) throw new Error('Sổ tháng ' + ymLabel_(ym) + ' đã đóng');
  const bytes = Utilities.base64Decode(String(b.data || ''));
  if (!bytes.length) throw new Error('Ảnh rỗng');
  if (bytes.length > PHOTO_MAX_BYTES) throw new Error('Ảnh quá lớn (' + Math.round(bytes.length / 1024) + ' KB)');
  const mime = /^image\/(jpeg|webp|png)$/.test(b.mime) ? b.mime : 'image/jpeg';
  const ext = mime.split('/')[1].replace('jpeg', 'jpg');
  const team = String(b.team || m[4]).replace(/[\\/:*?"<>|]/g, '');
  const folder = child_(child_(child_(child_(rootFolder_(), 'Anh_Finding'), ym), team), m[5]);
  const name = fid + '_' + (Number(b.slot) || 1) + '.' + ext;
  const it = folder.getFilesByName(name);
  let file = it.hasNext() ? it.next() : null;
  if (file && b.replace) { file.setTrashed(true); file = null; }
  if (!file) {
    file = folder.createFile(Utilities.newBlob(bytes, mime, name));
    file.setDescription(JSON.stringify(Object.assign({ by: me.vaeco_id, at: now_() }, b.info || {})).slice(0, 900));
  }
  return { ok: true, file_id: file.getId(), url: driveUrl_(file.getId()), kb: Math.round(bytes.length / 1024) };
}
function getPhoto_(b, me) {
  const f = DriveApp.getFileById(String(b.file_id || ''));
  let p = f.getParents(), ok = false, depth = 0;
  const root = rootFolder_().getId();
  while (p.hasNext() && depth < 8) { const fo = p.next(); if (fo.getId() === root) { ok = true; break; } p = fo.getParents(); depth++; }
  if (!ok) throw new Error('Không có quyền xem ảnh này');
  // P2/P3 chỉ xem ảnh của đội mình quản lý (tên thư mục đội nằm ngay trên thư mục nhánh)
  // v4.1.3: tính cả đội quản lý thêm (mgr_teams), không chỉ đội chính
  if (me.role !== 'P1') {
    const br = f.getParents(); const teamF = br.hasNext() ? br.next().getParents() : null;
    const tname = teamF && teamF.hasNext() ? teamF.next().getName() : '';
    const okTeams = myTeams_(me).map((t) => String(t).replace(/[\\/:*?"<>|]/g, ''));
    if (tname && okTeams.indexOf(tname) < 0) throw new Error('FORBIDDEN: Ảnh của đội khác');
  }
  const blob = f.getBlob();
  let info = {};
  try { info = JSON.parse(f.getDescription() || '{}'); } catch (e) { /* bỏ qua */ }
  return { ok: true, mime: blob.getContentType(), data: Utilities.base64Encode(blob.getBytes()), info: info, name: f.getName() };
}

/** Phiên bản của file này – lệnh ping liệt kê để biết đã dán đủ, đúng file chưa. Sửa file thì tăng số này. */
function ver_34_anh_() { return '4.20.0'; }
