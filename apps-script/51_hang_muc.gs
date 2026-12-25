/* 51_hang_muc.gs – Hạng mục checklist: sửa hạng mục, danh sách hạng mục mẫu. */

/* ============================ HẠNG MỤC CHECKLIST ============================ */

function saveItem_(b, me) {
  const x = b.item || {};
  const t = cfg_('HANG_MUC');
  let r = x.item_id ? t.rows.find((i) => i.item_id === x.item_id) : null;
  const team = me.role === 'P1' ? (x.team || (r && r.team) || '*') : me.team;
  if (r && me.role !== 'P1' && r.team !== me.team) throw new Error('FORBIDDEN: Hạng mục dùng chung chỉ P1 sửa được; P2 thêm hạng mục riêng cho đội mình');
  const branch = x.branch === 'ATVSLD' ? 'ATVSLD' : 'SAG';
  if (!String(x.group || '').trim() || !String(x.content || '').trim()) throw new Error('Nhập nhóm hạng mục và nội dung kiểm tra');
  if (!r) { r = { item_id: (branch === 'SAG' ? 'SAG' : 'AT') + Utilities.getUuid().replace(/-/g, '').slice(0, 6).toUpperCase() }; t.rows.push(r); }
  Object.assign(r, { branch: branch, team: team, stt: Number(x.stt) || 0, group: String(x.group).trim(), content: String(x.content).trim(),
    method: String(x.method || '').trim(), duration: String(x.duration || '').trim(), section: (PHASE_LABEL[x.sessions] ? x.sessions === 'P' : x.section === 'extra') ? 'extra' : 'daily',
    // app ≥ 4.9 gửi phần của ca; app cũ không gửi → giữ nguyên phần đang có
    sessions: PHASE_LABEL[x.sessions] ? x.sessions : (r.sessions || ''), photo_required: truthy_(x.photo_required), sort: Number(x.sort) || Number(x.stt) || 0,
    active: x.active === undefined ? true : truthy_(x.active), updated_by: me.vaeco_id, updated_at: now_(), _dirty: true });
  save_(t);
  audit_(me, 'saveItem', r.item_id, { branch: branch, team: team, active: r.active });
  return { ok: true, item: pub_(r), items: itemsFor_(me) };
}

/** v4.7: mỗi dòng nội dung là một việc, mã "<nhóm>_<n>" (SAG02_1) → mã nhóm (SAG02) để thống kê theo nhóm. */
function groupId_(id) { return String(id || '').replace(/_\d+$/, ''); }

/* ============================ HẠNG MỤC MẪU ============================ */
/* v4.7 – checklist theo ca: [mã, nhánh, phần D/G/K/P, tên nhóm, phương pháp, thời lượng, [các việc]].
 * Phải khớp CHECKLIST trong js/core/hang_muc.js (tests/checklist_theo_ca.test.js so hai bên). */
const SEED_ITEMS = [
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
/** Dòng HANG_MUC của một hạng mục mẫu (không gồm người sửa, giờ sửa) */
function seedRow_(x) {
  const stt = Number(x[0].slice(-2));
  return { item_id: x[0], branch: x[1], team: '*', stt: stt, group: x[3], content: x[6].join('\n'), method: x[4], duration: x[5],
    section: x[2] === 'P' ? 'extra' : 'daily', sessions: x[2], sort: stt, active: true };
}
/** Chạy tay một lần khi lên v4.7: ghi checklist theo ca vào 18 dòng dùng chung của HANG_MUC. Giữ nguyên hạng mục riêng của đội và ô "bắt buộc ảnh". */
function apDungChecklistMoi() {
  const t = cfg_('HANG_MUC');
  let doi = 0, them = 0;
  SEED_ITEMS.forEach((x) => {
    let r = t.rows.find((i) => i.item_id === x[0]);
    if (!r) { r = { photo_required: false }; t.rows.push(r); them++; } else doi++;
    Object.assign(r, seedRow_(x), { updated_by: SYS.vaeco_id, updated_at: now_(), _dirty: true });
  });
  save_(t);
  const kq = { doi: doi, them: them };
  audit_(SYS, 'apDungChecklistMoi', '', kq);
  Logger.log(JSON.stringify(kq));
  return kq;
}

/** Phiên bản của file này – lệnh ping liệt kê để biết đã dán đủ, đúng file chưa. Sửa file thì tăng số này. */
function ver_51_hang_muc_() { return '4.7.0'; }
