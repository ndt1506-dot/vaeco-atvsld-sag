/* core/hang_muc.js – Mục của checklist SAG / ATVSLĐ, giờ ca và khung giờ điền phiếu.
 * Một mục = 1 dòng HANG_MUC (SAG01…AT09); tên, nội dung, phương pháp luôn lấy nguyên từ HANG_MUC (Quản trị sửa được).
 * Từ 4.18 (như trước 4.9): mỗi mục là một thẻ. SAG chấm buổi sáng S và buổi chiều C, ATVSLĐ chấm một lần trong ngày X, mã kết quả "<phiếu>_SAG04_S".
 *   Mục phát sinh / định kỳ (section 'extra') chỉ chấm khi có.
 * Bản 4.9 – 4.17 chia theo đầu ca D / giữa ca G / cuối ca K / phát sinh P và tách mỗi mục thành các việc nhỏ, mã "<phiếu>_SAG04_2_G":
 *   CHECKLIST giữ nguyên các việc đó để xem và làm nốt phiếu đã chấm theo kiểu ấy.
 * KHÔNG sửa chữ, không thêm bớt, không đổi thứ tự trong CHECKLIST (thứ tự dòng là khóa của kết quả đã lưu). */
'use strict';

const PHASES = { D: 'Đầu ca', G: 'Giữa ca', K: 'Cuối ca', P: 'Phát sinh' };
const PHASE_KEYS = ['D', 'G', 'K'];
const PHASE_AFTER = { D: 0, G: 60, K: 300 }; // mở sau giờ vào ca bao nhiêu phút (đầu ca: từ đầu ngày). Mốc K cũng là lúc bắt đầu lượt buổi chiều của SAG (nhắc ca, chọn sẵn buổi khi báo nhanh)
const NIGHT_GRACE = 60;                      // ca kết thúc từ nửa đêm trở đi: điền được đến 60 phút sau giờ hết ca

/* [mã, nhánh, phần, tên mục, phương pháp, thời lượng, [các việc nhỏ của bản 4.9 – 4.17]] – chữ trước dấu ":" là nhãn, hiện đậm ở dòng riêng */
const CHECKLIST = [
  ['SAG01', 'SAG', 'D', 'Dụng cụ cá nhân (Tool Control)', 'Xem ảnh đối chiếu trên nhóm Viber, nhắc người chưa chụp', '', [
    'Hòm dụng cụ cá nhân đúng, đủ trước khi lên tàu',
    'Đã chụp ảnh hòm dụng cụ, gửi nhóm Viber']],
  ['SAG02', 'SAG', 'D', 'Hiện trạng & An toàn khu vực tàu', 'Quan sát thực tế trước khi thi công', '', [
    'Hiện trạng: đã đi một vòng quanh tàu (Walk-around) và khu vực Zone phụ trách, không có gì bất thường',
    'An toàn: tàu đã nối đất',
    'An toàn: cửa mở không có thang (nếu có) đã có rào chắn hoặc dây an toàn',
    'An toàn: vị trí kích tàu (nếu có) đã có rào chắn hoặc dây an toàn']],
  ['SAG03', 'SAG', 'G', 'Quản lý Hóa chất & Vật tư', 'Giám sát tại vị trí làm việc', '', [
    'Hóa chất: loại đang dùng đều có nhãn nhận diện',
    'Hóa chất: đặt trên khay chống tràn',
    'Vật tư: giẻ lau thấm dầu hoặc thấm hóa chất đã bỏ vào thùng chuyên dụng có nắp đậy']],
  ['SAG04', 'SAG', 'G', 'Kiểm soát FOD trên & quanh tàu', 'Kiểm tra ngay khi xong từng task/hạng mục', '', [
    'Trên tàu: đã nhặt hết phoi kim loại, dây hãm (lockwire), ốc vít thừa',
    'Trên tàu: không bỏ sót giẻ lau',
    'Trên tàu: không để quên vật dụng cá nhân',
    'Quanh tàu: không có rác, phoi kim loại, vật lạ']],
  ['SAG05', 'SAG', 'K', 'Thẻ cảnh báo & Khóa an toàn (Tag-out)', 'Rà soát buồng lái và khu vực thi công', '', [
    'Thẻ cảnh báo: đủ thẻ "DO NOT OPERATE"',
    'Khóa an toàn: đủ CB collar/tag ở bảng cầu chì',
    'Khóa an toàn: đủ lưới bảo vệ cửa tàu',
    'Khóa an toàn: đủ dây chắn an toàn']],
  ['SAG06', 'SAG', 'K', 'Cấu hình & An toàn tàu bay cuối ca', 'Kiểm tra vòng quanh và trên tàu. Đếm đủ dụng cụ (nhóm 7) rồi mới đóng nắp khoang', '', [
    'Cấu hình: các cửa, nắp khoang đã đóng theo cấu hình bàn giao',
    'An toàn: đã tắt nguồn điện tàu (Power down), hoặc đã bàn giao cho ca sau làm tiếp',
    'An toàn: đã ngắt kết nối ắc quy (nếu có yêu cầu)',
    'An toàn: tàu vẫn được nối đất']],
  ['SAG07', 'SAG', 'K', 'Kiểm soát Dụng cụ cuối ca', 'Xem ảnh đối chiếu trên nhóm Viber, nhắc người chưa chụp', '', [
    'Hòm dụng cụ cá nhân đúng, đủ',
    'Dụng cụ mượn kho (Tool Crib, nếu có) đúng, đủ',
    'Đã chụp ảnh dụng cụ, gửi nhóm Viber']],
  ['SAG08', 'SAG', 'K', 'Cách ly năng lượng & Hóa chất thừa', 'Kiểm tra khu vực quanh tàu, dock', '', [
    'Cách ly năng lượng: thiết bị hỗ trợ đã xả hết áp suất khí nén, thủy lực',
    'Cách ly năng lượng: đã ngắt nguồn khí, nguồn điện thi công',
    'Hóa chất thừa: đã thu hồi hết hóa chất, vật tư thừa quanh tàu, trả đúng vị trí']],
  ['SAG09', 'SAG', 'K', '5S & Cố định thiết bị hỗ trợ', 'Kiểm tra lần cuối trước khi rời vị trí', '', [
    '5S Sàng lọc: đã đưa hết rác, đồ không dùng ra khỏi tàu',
    '5S Sắp xếp: panel, vật tư tháo ra để đúng giá, giá có thẻ đúng tàu',
    '5S Sạch sẽ: khu vực làm việc trên tàu đã dọn sạch',
    '5S Săn sóc: xem lại lần cuối, ba điểm trên vẫn đạt',
    '5S Sẵn sàng: mọi người tự dọn chỗ mình làm, không phải nhắc',
    'Cố định thiết bị hỗ trợ: bàn, giá, thang dock quanh tàu đã cài chốt']],
  ['AT01', 'ATVSLD', 'D', 'Con người & PTBVCN (Sức khỏe & Trang phục)', 'Quan sát khi họp giao ban đầu ca, NLĐ tự báo cáo', '3 phút', [
    'Con người: sức khỏe, tinh thần NLĐ ổn định (ai không ổn phải tự báo)',
    'Trang phục: mặc đúng đồng phục',
    'Trang phục: đeo thẻ KSAN',
    'PTBVCN: đi giày bảo hộ']],
  ['AT02', 'ATVSLD', 'D', 'Việc nguy hiểm & Chứng chỉ an toàn', 'Đối chiếu bảng phân công đầu ca, người được giao có trách nhiệm báo cáo', '4 phút', [
    'Việc nguy hiểm: đã rà các việc đặc thù trong ca (trên cao, không gian hạn chế, vận hành thiết bị...)',
    'Việc nguy hiểm: người được giao có đủ PPE chuyên dụng',
    'Chứng chỉ an toàn: người được giao có thẻ an toàn']],
  ['AT03', 'ATVSLD', 'G', 'Hành vi & Thao tác an toàn', 'Đi lướt khu vực Tổ (Walk-through), thấy sai thì nhắc ngay tại chỗ', '8 phút', [
    'Hành vi: người làm trên cao (nếu có) đều đeo dây an toàn',
    'Hành vi: khu vực nguy hiểm (nếu có) đã được rào chắn',
    'Thao tác: NLĐ làm đúng tư thế']],
  ['AT04', 'ATVSLD', 'G', 'Môi trường 5S, Điện & PCCC tại Tổ', 'Đi cùng một vòng với nhóm 3', '7 phút', [
    '5S Sàng lọc: lối đi thông thoáng, không có đồ thừa',
    '5S Sắp xếp: vật tư, dụng cụ, thang để ngăn nắp, đúng chỗ',
    '5S Sạch sẽ: sàn không dầu mỡ, không trơn trượt',
    '5S Săn sóc: vạch kẻ lối đi còn rõ, chỗ làm việc đủ ánh sáng',
    '5S Sẵn sàng: mọi người tự giữ gọn chỗ mình làm, không phải nhắc',
    'Điện: dây điện, ống khí không vắt ngang lối đi ẩm ướt',
    'PCCC: bình chữa cháy không bị che khuất']],
  ['AT05', 'ATVSLD', 'K', '5S & Thu gom rác thải, tài liệu', 'Kiểm tra nhanh bàn giá của Tổ trước khi bàn giao ca', '5 phút', [
    '5S Sàng lọc: đã bỏ đồ hỏng, đồ không dùng khỏi bàn giá của Tổ',
    '5S Sắp xếp: hóa chất, vật tư thừa của Tổ đã cất gọn, đúng nơi quy định',
    '5S Sạch sẽ: bàn giá của Tổ đã lau sạch',
    '5S Săn sóc: xem lại trước khi bàn giao, ba điểm trên vẫn đạt',
    '5S Sẵn sàng: mọi người tự dọn chỗ mình làm, không phải nhắc',
    'Rác thải: đã thu gom hết rác, giẻ lau',
    'Tài liệu: đã thu gọn form, mẫu biểu']],
  ['AT06', 'ATVSLD', 'K', 'Ngắt nguồn năng lượng & Chốt thiết bị', 'Kiểm tra nhanh trước khi ra về', '3 phút', [
    'Ngắt nguồn: đã tắt máy tính, quạt, điều hòa, trừ khi ca sau đang dùng',
    'Ngắt nguồn: đã tắt các thiết bị không sử dụng',
    'Chốt thiết bị: bàn giá, thang của Tổ đã cài chốt hãm bánh xe']],
  ['AT07', 'ATVSLD', 'P', 'Hướng dẫn an toàn đầu vào', 'Hướng dẫn trực tiếp tại hiện trường cho NLĐ mới, thực tập sinh (Điểm c, Khoản 4, Điều 74)', 'Khi có người mới', [
    'Đã hướng dẫn biện pháp làm việc an toàn',
    'Đã chỉ các khu vực nguy hiểm',
    'Đã hướng dẫn cách dùng PPE']],
  ['AT08', 'ATVSLD', 'P', 'Bảo vệ hiện trường & Điều tra', 'Xử lý, phối hợp tại hiện trường (Điểm c, Khoản 5, Điều 74)', 'Khi có sự cố, tai nạn', [
    'Bảo vệ hiện trường: đã yêu cầu NLĐ ngừng việc nếu có nguy cơ trực tiếp',
    'Bảo vệ hiện trường: đã có mặt tại hiện trường',
    'Điều tra: đã tham gia tìm nguyên nhân sự cố, TNLĐ tại Tổ']],
  ['AT09', 'ATVSLD', 'P', 'Đóng góp Kế hoạch & Kiến nghị ATVSLĐ', 'Tổng hợp ý kiến gửi Đội/Trung tâm (Điểm c, d, đ, Khoản 4, Điều 74)', 'Hằng tháng, quý', [
    'Đóng góp kế hoạch: đã góp ý kế hoạch ATVSLĐ của Đội/Trung tâm',
    'Kiến nghị: đã gửi kiến nghị khắc phục các điểm mất an toàn chưa xử lý triệt để']],
];
const CHECKLIST_BY_ID = {};
CHECKLIST.forEach((x) => { CHECKLIST_BY_ID[x[0]] = x; });

/** 1 dòng HANG_MUC → mục của app: section 'daily' (bắt buộc) hoặc 'extra' (phát sinh / định kỳ).
 *  phase, lines, method49: cách chia của bản 4.9 – 4.17, chỉ dùng để xem / làm nốt phiếu đã chấm theo kiểu đó. */
function normItem(i) {
  const b = !i.team || i.team === '*' ? CHECKLIST_BY_ID[i.item_id] : null;
  const phase = /^[DGKP]$/.test(String(i.sessions || '')) ? i.sessions : b ? b[2] : i.section === 'extra' ? 'P' : 'G';
  const texts = b ? b[6] : [String(i.content || '').trim()];
  return Object.assign({}, i, { section: i.section === 'extra' ? 'extra' : 'daily', phase, method49: b ? b[4] : i.method,
    lines: texts.map((t, k) => ({ id: `${i.item_id}_${k + 1}`, text: t })) });
}
/** "Hiện trạng: đã đi một vòng…" → { label: 'Hiện trạng', text: 'đã đi một vòng…' } */
function splitLabel(t) {
  const m = String(t || '').match(/^([^:\n]{2,40}):\s+([\s\S]+)$/);
  return m ? { label: m[1].trim(), text: m[2].trim() } : { label: '', text: String(t || '').trim() };
}
/** mã việc "SAG02_1" → mã nhóm "SAG02" (mã nhóm giữ nguyên) */
const groupIdOf = (id) => String(id || '').replace(/_\d+$/, '');
/** nhãn cột buoi: buổi (S/C) hoặc phần của ca (D/G/K/P, bản 4.9 – 4.17) */
const buoiLabel = (b) => PHASES[b] || BUOI[b] || '';
const BUOI_COT = { S: 'Sáng', C: 'Chiều' }; // tên cột trong bảng

/* ---------- giờ mở từng phần ---------- */
/** Giờ ca tính bằng phút từ 0:00 ngày làm: [vào ca, hết ca] (qua nửa đêm thì > 1440), null nếu mã không có giờ.
 *  Ca nối liền nhau (HC + ca 2) tính là một; cách nhau trên 60 phút (HC + ca 3) thì lấy ca đầu. */
function shiftSpan(code) {
  const i = shiftInfo(code);
  let rr = i && i[1].length ? i[1] : [];
  if (!rr.length) String(code || '').toUpperCase().split('+').forEach((t) => { const j = shiftInfo(t); if (j) rr = rr.concat(j[1]); });
  if (!rr.length) return null;
  const st = Number(rr[0][0]);
  let en = Number(rr[0][1]);
  if (en <= st) en += 1440;
  for (const r of rr.slice(1)) {
    let a = Number(r[0]), z = Number(r[1]);
    if (a < st) { a += 1440; z += 1440; }
    if (z <= a) z += 1440;
    if (a > en + 60) break;
    en = Math.max(en, z);
  }
  return [st, en];
}
const verGte = (v, w) => { const a = String(v || '0').split('.').map(Number), b = w.split('.').map(Number); for (let k = 0; k < 3; k++) if ((a[k] || 0) !== (b[k] || 0)) return (a[k] || 0) > (b[k] || 0); return true; };
/** Khung giờ điền phiếu: { open: {D,G,K,P} mốc ms (null = chưa biết), close, span }. startedAt: dùng cho mã không có giờ ca. */
function phaseWindow(asg, startedAt) {
  const day0 = new Date(asg.shift_date + 'T00:00:00').getTime();
  const at = (m) => day0 + m * 60000;
  if (asg.mau) return { open: { D: day0, G: day0, K: day0, P: day0 }, close: Infinity, span: null }; // bản mẫu: mở hết để thử
  const span = shiftSpan(asg.work_code);
  const w = { open: { D: day0, P: day0, G: null, K: null }, close: at(1440), span };
  if (span) {
    const night = span[1] >= 1440;
    const ok = verGte(S.master.version, '4.7.0'); // máy chủ cũ chỉ nhận đến 24:00
    PHASE_KEYS.slice(1).forEach((k) => { w.open[k] = at(night && !ok ? Math.min(span[0] + PHASE_AFTER[k], 1380) : span[0] + PHASE_AFTER[k]); });
    if (night && ok) w.close = at(Math.max(1440, span[1] + NIGHT_GRACE));
  } else if (startedAt) {
    const t = new Date(startedAt).getTime();
    if (!isNaN(t)) PHASE_KEYS.slice(1).forEach((k) => { w.open[k] = Math.min(t + PHASE_AFTER[k] * 60000, at(1380)); });
  }
  return w;
}
/** Lượt SAG đang diễn ra: S trong 5 giờ đầu ca, sau đó là C. Không gắn phân công nào, hoặc mã ca không có giờ: trước 12h là S */
function buoiNow(asg, now = Date.now()) {
  const c = asg && phaseWindow(asg).open.K;
  return (c ? now < c : new Date(now).getHours() < 12) ? 'S' : 'C';
}
/** Mở tạm phiếu cũ (giữ cùng giá trị với moTamPhieu_ ở máy chủ, 02_tien_ich.gs): 26/12/2026 9:30–17:30 giờ VN, phiếu tháng 12. */
const MO_TAM_PHIEU = { tu: '2026-12-01', den: '2026-12-31', mo: Date.parse('2026-12-26T09:30:00+07:00'), dong: Date.parse('2026-12-26T17:30:00+07:00') };
const moTamPhieu = (date, now = Date.now()) => date >= MO_TAM_PHIEU.tu && date <= MO_TAM_PHIEU.den && now >= MO_TAM_PHIEU.mo && now < MO_TAM_PHIEU.dong;
/** Phiếu được P1/P2/P3 mở lại và còn hạn điền lại (khớp dangMoLai_ ở máy chủ) */
const dangMoLai = (asg, now = Date.now()) => !!asg.reopen_until && now < Date.parse(asg.reopen_until);
/** Phiếu quên nộp, được mở sau ngày được giao để làm bù (máy chủ 4.22). Dấu này ở lại mãi, kể cả khi đã nộp. */
const lamBuText = (asg) => (asg.lam_bu_at ? `Làm bù – ${userName(asg.lam_bu_by)} mở lúc ${fmtTime(asg.lam_bu_at)}` : '');
/** Phiếu của ngày đã qua, chỉ điền được vì đang được mở lại: không tự nhận ảnh chụp nhanh, không tự mở thay phiếu hôm nay */
const moLaiQuaNgay = (asg, now = Date.now()) => dangMoLai(asg, now) && now >= phaseWindow(asg).close;
/** '' = đang trong khung điền · 'future' = chưa đến ngày · 'past' = đã khóa */
function dayState(asg, now = Date.now()) {
  const w = phaseWindow(asg);
  return now < w.open.D ? 'future' : now >= w.close && !moTamPhieu(asg.shift_date, now) && !dangMoLai(asg, now) ? 'past' : '';
}
