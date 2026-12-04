# Hướng dẫn triển khai (khoảng 10 phút, làm trên máy tính)

## 1. Máy chủ Google Apps Script

1. Mở Google Sheet **VAECO_HAN_ATVSLD_SAG_CSDL** (cơ sở dữ liệu, đã có 398 người dùng, 66 mục checklist, 39 Zone, 4 ca).
2. Menu **Tiện ích mở rộng → Apps Script**.
3. Xóa đoạn mã mặc định, dán toàn bộ nội dung file `Code.gs` (bản đã điền sẵn ID của Sheet). Bấm **Lưu** (biểu tượng đĩa).
4. Bấm biểu tượng ⚙ **Cài đặt dự án** → tick **Hiển thị tệp kê khai "appsscript.json"**. Mở `appsscript.json`, dán nội dung file `apps-script/appsscript.json`, Lưu. (Bước này đặt múi giờ Việt Nam.)
5. Ở thanh trên, chọn hàm **setup** → bấm **Chạy**.
   - Google hỏi quyền: **Xem xét quyền** → chọn tài khoản → **Nâng cao** → **Đi tới … (không an toàn)** → **Cho phép**. (Cảnh báo này xuất hiện với mọi script tự viết chưa qua Google xét duyệt.)
   - Chờ khoảng 1 phút. Nhật ký thực thi báo "Đã cấp mật khẩu tạm cho 398 tài khoản".
6. **Triển khai → Tùy chọn triển khai mới** → ⚙ chọn **Ứng dụng web**:
   - Thực thi dưới dạng: **Tôi**
   - Người có quyền truy cập: **Bất kỳ ai**
   - Bấm **Triển khai**, sao chép **URL ứng dụng web** (kết thúc bằng `/exec`).

`setup()` tự tạo: thư mục ảnh `VAECO_ATVSLD_SAG_Drive`, file dữ liệu năm `VAECO_ATVSLD_SAG_DATA_<năm>`, sổ hồ sơ 5 năm `VAECO_ATVSLD_SAG_HOSO_5NAM`, các trigger tự động. Chạy lại `setup()` an toàn (không xóa dữ liệu).

**Khi sửa Code.gs sau này:** Triển khai → Quản lý các lần triển khai → ✏ → Phiên bản: **Phiên bản mới** → Triển khai (giữ nguyên URL).

## 2. Web PWA trên GitHub Pages

1. Sửa `js/config.js`: `API_URL: 'https://script.google.com/macros/s/…/exec'` (URL ở bước 1.6). Nếu để trống, lần đăng nhập đầu tiên app sẽ hỏi URL.
2. Đưa toàn bộ thư mục lên repo GitHub (public).
3. Repo → **Settings → Pages** → Source: **Deploy from a branch** → Branch **main** / **(root)** → Save.
4. Sau 1–2 phút, web chạy tại `https://<tài-khoản>.github.io/<tên-repo>/`.

Cài như app: iPhone/iPad (Safari) **Chia sẻ → Thêm vào MH chính**; Android (Chrome) **⋮ → Cài đặt ứng dụng**.

## 3. Cấp mật khẩu lần đầu

- Mật khẩu tạm của mọi người nằm ở cột `temp_password`, tab **USERS** của Sheet (chỉ chủ sở hữu Sheet xem được). Giao mật khẩu tạm cho 4 tài khoản **U1** trước.
- U1 đăng nhập → **Quản trị → Người dùng → Xuất DS mật khẩu tạm (CSV)** để giao cho U2/U3 theo đơn vị (lọc theo đơn vị trước khi xuất).
- Mỗi người phải đổi mật khẩu ở lần đăng nhập đầu; khi đó mật khẩu tạm bị xóa khỏi Sheet.
- Quên mật khẩu: U1 vào Quản trị → Người dùng → chọn người → **Cấp lại mật khẩu**. U1 quên mật khẩu: chủ sở hữu Sheet mở Apps Script, sửa ID trong hàm `adminResetPassword`, bấm Chạy, xem mật khẩu tạm trong nhật ký.

## 4. Quy trình dùng hằng ngày

1. **U2 (ca trưởng/tổ trưởng)** → Phân công → chọn Đội, Zone, ca, tàu, người phụ trách ATVSLĐ và SAG (hoặc "Sao chép từ ngày trước").
2. **Người được phân công** → Kiểm tra → chọn ca của mình → chấm Pass / Fail / NIL theo 4 giai đoạn. Fail → ghi phát hiện, chụp ảnh. Mất mạng vẫn chấm bình thường.
3. Chấm đủ → **Nộp kết quả ca**. Dữ liệu tự gửi khi có mạng (nút đồng bộ trên thanh trên hiện số mục chờ).
4. Sau khi khắc phục: **Phát hiện** → mở phát hiện → nhập biện pháp → **Đã đóng**.
5. **U1/U2** → Tổng quan để theo dõi và xuất CSV; Tra cứu để xem lại ca cũ.

## 5. Lưu ý vận hành

- Giữ Sheet cơ sở dữ liệu ở chế độ **riêng tư** (không chia sẻ link). App truy cập dữ liệu qua Apps Script bằng tài khoản chủ sở hữu.
- Link ảnh trong Sheet mở được với người có quyền xem thư mục `VAECO_ATVSLD_SAG_Drive`. Trong app, mọi người dùng đã đăng nhập đều xem được ảnh.
- Email cảnh báo thiết bị: điền `owner_email` cho từng thiết bị, hoặc thêm thuộc tính dự án `ALERT_EMAIL` (Apps Script → Cài đặt dự án → Thuộc tính tập lệnh).
- Mục checklist đã dùng: nên tạo mục mới (mã mới) và ngưng mục cũ thay vì sửa nội dung, để lịch sử rõ ràng.
- Phiên bản mới của web: tăng `VERSION` trong `sw.js` để máy người dùng tải bản mới.
