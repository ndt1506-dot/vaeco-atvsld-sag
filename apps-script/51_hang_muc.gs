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
    // app 4.9 – 4.17 gửi phần của ca; các bản khác: SAG chấm sáng và chiều, ATVSLĐ một lần trong ngày
    sessions: PHASE_LABEL[x.sessions] ? x.sessions : branch === 'SAG' ? 'S,C' : '', photo_required: truthy_(x.photo_required), sort: Number(x.sort) || Number(x.stt) || 0,
    active: x.active === undefined ? true : truthy_(x.active), updated_by: me.vaeco_id, updated_at: now_(), _dirty: true });
  save_(t);
  audit_(me, 'saveItem', r.item_id, { branch: branch, team: team, active: r.active });
  return { ok: true, item: pub_(r), items: itemsFor_(me) };
}

/** Phiếu 4.9 – 4.17 chấm từng việc nhỏ, mã "<mục>_<n>" (SAG02_1) → mã mục (SAG02) để thống kê chung với phiếu chấm cả mục. */
function groupId_(id) { return String(id || '').replace(/_\d+$/, ''); }

/* ============================ HẠNG MỤC MẪU ============================ */
/* Chỉ dùng khi tạo sổ mới (setupV3 thêm mục còn thiếu); sổ đang chạy sửa ở màn Quản trị → Hạng mục.
 * [mã, nhánh, daily hằng ngày / extra phát sinh, tên mục, nội dung kiểm tra, phương pháp, thời lượng]; [[...]] = chữ nhấn, hiện màu đỏ. */
const SEED_ITEMS = [
  ['SAG01', 'SAG', 'daily', 'Dụng cụ cá nhân (Tool Control)', '[[Kiểm tra việc chụp ảnh]] đảm bảo tính đúng, đủ của hòm dụng cụ cá nhân trước khi lên tàu; chụp ảnh gửi báo cáo lên nhóm Viber theo quy định.', 'Nhóm viber Chụp ảnh đối chiếu đầu ca, [[nhắc nhở nếu chưa chụp]]', ''],
  ['SAG02', 'SAG', 'daily', 'Hiện trạng & An toàn khu vực tàu', 'Kiểm tra nhanh quanh tàu (Walk-around) & khu vực Zone phụ trách: nối đất tàu bay, rào chắn/dây an toàn tại cửa mở không thang hoặc vị trí kích tàu.', 'Quan sát thực tế trước khi thi công, [[Report khi có finding]]', ''],
  ['SAG03', 'SAG', 'daily', 'Quản lý Hóa chất & Vật tư', 'Hóa chất sử dụng có nhãn nhận diện, đặt trên khay chống tràn; giẻ lau thấm dầu/hóa chất bỏ vào thùng chuyên dụng có nắp đậy.', 'Giám sát tại vị trí làm việc', ''],
  ['SAG04', 'SAG', 'daily', 'Kiểm soát FOD trên & quanh tàu', '[[Đảm bảo]] Thu gom sạch phoi kim loại, dây hãm (lockwire), giẻ lau, ốc vít thừa và vật dụng cá nhân ngay sau khi hoàn thành từng hạng mục trên tàu.', 'Kiểm tra sau mỗi task/hạng mục, [[Report khi có finding]]', ''],
  ['SAG05', 'SAG', 'daily', 'Thẻ cảnh báo & Khóa an toàn (Tag-out)', 'Kiểm tra đầy đủ thẻ cảnh báo "DO NOT OPERATE", băng cầu chì (CB collar/tag), lưới bảo vệ cửa tàu bay và dây chắn an toàn.', 'Rà soát buồng lái & khu vực thi công, [[Report khi có finding]]', ''],
  ['SAG06', 'SAG', 'daily', 'Cấu hình & An toàn tàu bay cuối ca', 'Đảm bảo tàu bay đã tắt nguồn điện (Power down), ngắt kết nối ắc quy (nếu yêu cầu), đóng các cửa/nắp khoang theo cấu hình bàn giao và duy trì nối đất an toàn.', 'Kiểm tra vòng quanh & trên tàu', ''],
  ['SAG07', 'SAG', 'daily', 'Kiểm soát Dụng cụ cuối ca', '[[Kiểm tra việc chụp ảnh]] đảm bảo tính đúng đủ của hòm dụng cụ cá nhân & dụng cụ mượn kho (Tool Crib) cuối ca; chụp ảnh gửi báo cáo lên nhóm Viber.', 'Nhóm viber Chụp ảnh đối chiếu cuối ca, [[nhắc nhở nếu chưa chụp]]', ''],
  ['SAG08', 'SAG', 'daily', 'Cách ly năng lượng & Hóa chất thừa', 'Kiểm tra việc xả hết áp suất khí nén/thủy lực thiết bị hỗ trợ, ngắt nguồn khí/điện thi công; thu hồi toàn bộ hóa chất, vật tư thừa về đúng vị trí.', 'Kiểm tra khu vực quanh tàu/dock', ''],
  ['SAG09', 'SAG', 'daily', '5S & Cố định thiết bị hỗ trợ', 'Kiểm tra công việc thu dọn sạch rác, [[khu vực tàu làm việc trên tàu bay.]]', 'Kiểm tra lần cuối trước khi rời vị trí, [[nhắc nhở nếu chưa chụp]]', ''],
  ['AT01', 'ATVSLD', 'daily', 'Con người & PTBVCN (Sức khỏe & Trang phục)', 'Quan sát thể trạng, tinh thần NLĐ (NLĐ không ổn tự báo cáo); kiểm tra mặc đúng đồng phục, đeo thẻ KSAN, giày bảo hộ cơ bản.', 'Kết hợp họp giao ban đầu ca & nhân viên tự báo cáo', '3 phút'],
  ['AT02', 'ATVSLD', 'daily', 'Việc nguy hiểm & Chứng chỉ an toàn', 'Rà soát việc phân công công việc đặc thù trong ngày (làm trên cao, không gian hạn chế, vận hành thiết bị...): đúng người có thẻ an toàn, sử dụng đủ PPE chuyên dụng (nhân viên được phân công có trách nhiệm báo cáo).', 'Đối chiếu bảng phân công công việc đầu ca [[→ nhân viên được phân công có trách nhiệm báo cáo. → report FINDING khi có sai lệch]]', '4 phút'],
  ['AT03', 'ATVSLD', 'daily', 'Hành vi & Thao tác an toàn', 'Quan sát thao tác làm việc tại khu vực Tổ: nhắc nhở ngay tại chỗ nếu sai tư thế, không đeo dây an toàn trên cao, chưa rào chắn khu vực nguy hiểm.', 'Đi lướt (Walk-through) khu vực Tổ phụ trách', '8 phút'],
  ['AT04', 'ATVSLD', 'daily', 'Môi trường 5S, Điện & PCCC tại Tổ', 'Kiểm tra lối đi thông thoáng, sàn không dầu mỡ trơn trượt; dây điện/ống khí không vắt ngang lối đi ẩm ướt; bình chữa cháy không bị che khuất.', 'Đi lướt (Walk-through) khu vực Tổ phụ trách', '7 phút'],
  ['AT05', 'ATVSLD', 'daily', '5S & Thu gom rác thải, tài liệu', '[[Kiểm tra việc]] thu dọn sạch rác thải, giẻ lau, form mẫu biểu tại bàn giá của Tổ; cất gọn hóa chất/vật tư thừa đúng nơi quy định.', 'Kiểm tra nhanh trước khi bàn giao ca, [[report nếu có FINDING]]', '5 phút'],
  ['AT06', 'ATVSLD', 'daily', 'Ngắt nguồn năng lượng & Chốt thiết bị', '[[Kiểm tra việc]] Tắt điện máy tính, quạt, điều hòa, thiết bị không sử dụng; kiểm tra cài chốt hãm bánh xe bàn giá, thang thuộc phạm vi Tổ quản lý.', 'Kiểm tra nhanh trước khi ra về, [[report nếu có FINDING]]', '3 phút'],
  ['AT07', 'ATVSLD', 'extra', 'Hướng dẫn an toàn đầu vào', 'Hướng dẫn trực tiếp biện pháp làm việc an toàn, chỉ dẫn khu vực nguy hiểm và cách dùng PPE cho NLĐ mới/thực tập sinh đến Tổ (Điểm c, Khoản 4, Điều 74).', 'Hướng dẫn trực tiếp tại hiện trường', 'Theo thực tế'],
  ['AT08', 'ATVSLD', 'extra', 'Bảo vệ hiện trường & Điều tra', 'Yêu cầu NLĐ ngừng việc nếu có nguy cơ trực tiếp; có mặt bảo vệ hiện trường và tham gia điều tra nguyên nhân sự cố/TNLĐ tại Tổ (Điểm c, Khoản 4 & Điểm c, Khoản 5, Điều 74).', 'Xử lý & phối hợp tại hiện trường', 'Theo thực tế'],
  ['AT09', 'ATVSLD', 'extra', 'Đóng góp Kế hoạch & Kiến nghị ATVSLĐ', 'Đóng góp ý kiến vào kế hoạch ATVSLĐ của Đội/Trung tâm; kiến nghị khắc phục các điểm mất an toàn chưa được giải quyết triệt để (Điểm c, d, đ, Khoản 4, Điều 74).', 'Tổng hợp ý kiến gửi Đội/Trung tâm', 'Theo định kỳ'],
];
/** Dòng HANG_MUC của một hạng mục mẫu (không gồm người sửa, giờ sửa) */
function seedRow_(x) {
  const stt = Number(x[0].slice(-2));
  return { item_id: x[0], branch: x[1], team: '*', stt: stt, group: x[3], content: x[4], method: x[5], duration: x[6],
    section: x[2], sessions: x[1] === 'SAG' ? 'S,C' : '', sort: stt, active: true };
}

/** Phiên bản của file này – lệnh ping liệt kê để biết đã dán đủ, đúng file chưa. Sửa file thì tăng số này. */
function ver_51_hang_muc_() { return '4.16.0'; }
