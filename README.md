# VAECO HAN – Kiểm tra ATVSLĐ & SAG (PWA) · v1.3

Ứng dụng web cài được như app (PWA) để chấm checklist ATVSLĐ và SAG trong ca bảo dưỡng, chạy được khi mất mạng, đồng bộ về Google Sheets / Google Drive qua Google Apps Script.

## Tính năng

| Nhóm | Nội dung |
|---|---|
| Đăng nhập | VAECO ID + mật khẩu. Mật khẩu mặc định `123456` (hằng `DEFAULT_PASSWORD` trong Code.gs), không bắt buộc đổi. Tự đổi mật khẩu trong **Tài khoản**. Sai 5 lần khóa 15 phút. Phiên đăng nhập dùng offline tối đa 30 ngày. |
| Phân quyền | **U1** quản trị: thêm người dùng, cấp lại mật khẩu U2/U3, mở khóa, sửa dữ liệu, xem nhật ký. **U2** quản lý dữ liệu: phân công ca, sửa checklist/zone/ca/thiết bị, xử lý mọi phát hiện, mở lại ca đã nộp. **U3** chỉ chấm checklist được phân công và báo cáo phát hiện. Máy chủ kiểm tra quyền ở mọi lệnh. |
| Phân công | Đội, Zone/Tổ, ngày, ca, tàu bay/shop; có ATVSV (một người kiêm nhiệm) / hai người riêng / khuyết ATVSV (PVBD phụ trách ATVSLĐ, KTV phụ trách SAG); cấp dự phòng; sao chép từ ngày trước. |
| Kiểm tra | Hồ sơ ca gồm 2 checklist **SAG** và **ATVSLĐ**, 4 giai đoạn (Đầu ca, Trong ca, Cuối ca, Phát sinh). Pass/NIL lưu ngay; Fail mở form phát hiện. Nút "Không có kế hoạch công việc trong ngày". Nộp kết quả khi chấm đủ. Chạy offline. |
| Phát hiện | Tiêu đề, mô tả, vị trí, mức rủi ro, tối đa 2 ảnh, Form 2101, NLĐ liên quan, yêu cầu ngừng việc, biện pháp khắc phục, người xử lý, trạng thái Đang mở / Đang xử lý / Đã đóng. |
| Ảnh | Nén tại máy về **≤ 60 KB** (cạnh dài ≤ 1024 px; WebP trên Android, JPEG trên iPhone). Lưu Google Drive, Sheet chỉ lưu link. Ghi lại kích thước gốc; trình xem toàn màn hình, chụm 2 ngón để phóng to, nút **Kích thước gốc**. |
| Tra cứu | Theo ngày, đội, Zone, ca, tàu bay, VAECO ID; xem chi tiết từng mục; mở lại checklist của ca. |
| Tổng quan (U1/U2) | Số ca, ca đã nộp, Fail, phát hiện mở/đóng, tỷ lệ tuân thủ, tỷ lệ đóng lỗi, ngừng việc, tiến độ theo Zone, phân bố theo rủi ro và HIRA. Xuất 3 file CSV: Tổng hợp ca, Chi tiết checklist, Danh sách phát hiện. |
| Tự động | Email cảnh báo thiết bị YCNN sắp hết hạn kiểm định (7:00 hằng ngày). Báo cáo tháng (dữ liệu Form 2100) ngày 1 hằng tháng. Mỗi năm một file dữ liệu riêng; ngày 15/01 tự đóng gói năm cũ vào Drive `Luu_tru/Nam_<năm>` (file dữ liệu chỉ đọc kèm phân công, nhật ký, báo cáo tháng, tổng kết năm và thư mục ảnh của năm). |

## Cấu trúc

```
index.html, styles.css, manifest.webmanifest, sw.js, icons/
js/config.js     ← API_URL của Apps Script
js/db.js         IndexedDB (dữ liệu trên máy)
js/core.js       API, đăng nhập, điều hướng theo vai trò, đồng bộ, tài khoản
js/photo.js      nén ảnh, trình xem ảnh
js/check.js      danh sách ca, hồ sơ ca, form phát hiện
js/manage.js     phân công, quản trị người dùng/dữ liệu/nhật ký
js/reports.js    phát hiện, tra cứu, tổng quan, CSV
apps-script/     Code.gs + appsscript.json (máy chủ)
```

Repo này **không chứa danh sách nhân sự hay mật khẩu**. Dữ liệu nằm trong Google Sheet riêng của chủ sở hữu.

## Triển khai

Xem [TRIEN_KHAI.md](TRIEN_KHAI.md).
