# VAECO HAN – Checklist SAG & ATVSLĐ hằng ngày (PWA) · v2.0

Ứng dụng web cài được như app (PWA): phân công và triển khai checklist **SAG** và **ATVSLĐ** hằng ngày theo đội, chạy được khi mất mạng, đồng bộ về Google Sheets / Google Drive qua Google Apps Script. Bản v2 xây trên dữ liệu **Đội 5** (lịch làm việc tháng 12/2026); các đội khác để trống, thêm sau.

## Chức năng

| Mục | Nội dung |
|---|---|
| Thông tin chung | Lọc theo ngày, đội; 4 cột (−3, −2, −1 ngày, hôm nay). Mỗi thẻ là 1 người được phân công: xanh *All good*, đỏ *Finding* (kèm giờ phát hiện), vàng *Đang làm*, xám *Chưa làm*. Bấm thẻ xem chi tiết phiếu, ảnh finding, đóng finding, mở lại phiếu. |
| Phân công (P1/P2) | Chọn ngày → cả tuần Thứ 2 → Chủ nhật. Mỗi ngày 2 khối SAG / ATVSLĐ, nút **+** chỉ hiện người đi làm hôm đó (đọc trực tiếp bảng chấm công), ưu tiên tổ trực zone (Z128 T2+CN, Z34 T3+T4, Z567 T5+T6, AVI T7). **Lưu** theo từng ngày; người được giao nhận thông báo đẩy. |
| Triển khai | Người được phân công mở thẳng checklist hôm nay. SAG tick NIL/FINDING 2 buổi sáng – chiều; ATVSLĐ 1 lần, có phần *Nhiệm vụ phát sinh / định kỳ*. Mỗi mục có thể ghi nhiều FINDING, mỗi finding một ô riêng (bắt buộc mô tả, nút “📷 + Ảnh” thêm từng ảnh, tối đa 10 ảnh, nén ≤ 60 KB); nút “＋ Thêm finding” thêm ô mới. Nộp phiếu, Copy báo cáo Zalo, In / PDF A4 ngang. Chạy offline. P1/P2 có thêm mục theo dõi triển khai. |
| Tra cứu | Theo khoảng ngày, đội, tổ/zone, nhánh, trạng thái, người kiểm tra; xuất CSV. |
| Thống kê | Phiếu, tỉ lệ nộp, tỉ lệ NIL FINDING, finding mở/đã khắc phục; theo ngày, tổ, hạng mục, người; xuất CSV phiếu / finding / kết quả từng mục. |
| Quản trị (P1/P2) | **Người dùng** (P1 đổi P2/P3 thành P2 hoặc P1, không tự đổi mình; P2 nâng P3 lên P2 trong đội; cập nhật người dùng từ lịch làm việc), **Hạng mục** checklist, **Lịch làm việc** (link bảng chấm công từng tháng), **Nhật ký** (P1). |
| Tài khoản | Thông tin, thông báo đẩy, đồng bộ, cài app; đổi mật khẩu nằm sau nút **Đổi mật khẩu**. |

Quyền: **P1** Ban giám đốc / quản lý trung tâm – mọi đội. **P2** đội trưởng, đội phó, đầu mối – đội mình. **P3** thành viên – điền checklist khi được phân công, xem thông tin đội mình.

## Cấu trúc

```
index.html, styles.css, manifest.webmanifest, sw.js, icons/
js/config.js   API_URL của Apps Script
js/db.js       IndexedDB (phiếu, kết quả, ảnh chờ gửi)
js/core.js     API, đăng nhập, điều hướng P1/P2/P3, đồng bộ, tài khoản
js/photo.js    nén ảnh, trình xem ảnh
js/push.js     thông báo đẩy
js/info.js     Thông tin chung + chi tiết phiếu
js/deploy.js   Triển khai (checklist)
js/assign.js   Phân công theo tuần
js/reports.js  Tra cứu, Thống kê, CSV
js/admin.js    Quản trị
apps-script/   Code.gs + appsscript.json (máy chủ)
```

Repo này **không chứa danh sách nhân sự, ID Google Sheet hay mật khẩu**: `Code.gs` để trống ID (`__CONFIG_SPREADSHEET_ID__`, `__ROSTER_D5_ID__`), ID thật chỉ điền trên máy chủ Apps Script.

## Triển khai

Xem [TRIEN_KHAI.md](TRIEN_KHAI.md). Nâng cấp từ v1: dán Code.gs mới, chạy hàm `nangCapV2` (giữ bảng người dùng cũ ở tab `USERS_CU_v1`), triển khai phiên bản mới giữ nguyên URL.
