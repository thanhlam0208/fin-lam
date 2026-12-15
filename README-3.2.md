# Fin Lâm 3.2 — Safe & Smart

Bản nâng cấp trên 3.1, không thay đổi khóa `finlam-v1`, schema 3, AES-GCM/PBKDF2 hoặc dữ liệu nghiệp vụ cũ. HTML/CSS/JS thuần, không CDN, không API trả phí. Dữ liệu được mã hóa tại thiết bị, không đồng bộ ngân hàng trực tiếp.

## Cập nhật iPhone (không xóa app)

1. Bản 3.1: Cài đặt → Xuất bản sao mã hóa; lưu vào Tệp/iCloud Drive. Giữ mật khẩu dùng lúc xuất.
2. Giải nén ZIP, vào repo `https://github.com/thanhlam0208/fin-lam/upload/main` và ghi đè **7 tệp ứng dụng**: `index.html`, `app.js`, `style.css`, `sw.js`, `version.json`, `manifest.json`, `icon.png`. `README.md`, `README-3.2.md`, `test-3.2.cjs`, script Windows chỉ là tài liệu/công cụ; không cần upload. Giữ nguyên các `logo-*.png` đã có trên repo; nếu chưa có, dùng `Tai-logo.cmd` trên Windows như 3.1. Không upload tệp dữ liệu JSON sao lưu của bạn (chỉ `manifest.json` và `version.json` là file mã nguồn).
3. Commit và kiểm tra Actions triển khai thành công. Trong app cũ Cài đặt → Kiểm tra cập nhật; nếu chưa thấy, đóng toàn bộ app và mở lại khi có mạng. Không xóa dữ liệu Safari/website/PWA.
4. Kiểm tra phiên bản 3.2, mở bằng mật khẩu cũ. Lần đầu kho cũ chưa có mốc thời gian lưu 3.2; sau khi lưu thành công sẽ có mốc.
5. Kiểm tra số dư, giao dịch, sổ tiết kiệm trước khi tiếp tục dùng. URL không đổi: https://thanhlam0208.github.io/fin-lam/.

## Tính năng mới

- Thanh trạng thái: Online/Offline theo `navigator.onLine` (không bảo đảm kết nối Internet thật); trạng thái lưu cập nhật sau khi mã hóa và ghi LocalStorage thành công. Mốc lưu nằm trong dữ liệu mã hóa. Nếu lỗi ghi, dữ liệu nghiệp vụ trong bộ nhớ được hoàn tác và thông báo lỗi hiển thị; không coi thao tác thất bại là đã lưu.
- Bản dự phòng: giữ tối đa 3 bản ciphertext cũ trong `finlam-v1-backups32` trước các thay đổi nghiệp vụ (thêm/sửa/xóa giao dịch, tài khoản, tất toán, khoản vay, reset...) hoặc thay kho/đổi mật khẩu. Thay giao diện, ẩn số dư, thời gian khóa không tiêu tốn bản dự phòng. Nếu không thể tạo bản dự phòng (ví dụ hết quota), ghi nghiệp vụ bị từ chối để giữ kho hiện tại; xuất bản sao và dọn dự phòng trong Cài đặt. Dự phòng dùng chung bộ nhớ website, có thể mất khi iOS xóa dữ liệu. Không thay thế xuất bản sao ra Tệp. Đổi mật khẩu không đổi mật khẩu của các bản sao cũ; dọn sau khi xác nhận sao lưu mới. Reset dữ liệu không tự xóa bản dự phòng. Có thể khôi phục bản dự phòng bằng mật khẩu tương ứng kể cả từ màn hình khóa.
- Hoàn tác: giữ một giao dịch thông thường vừa xóa trong kho mã hóa, dùng nút Hoàn tác ở thanh trạng thái hoặc Cài đặt. Không áp dụng cho giao dịch liên kết hoặc nhiều lần xóa liên tiếp. Nếu tài khoản đã bị xóa, kiểm tra tính hợp lệ ngăn khôi phục giao dịch thiếu tài khoản. Hoàn tác ghi một bản lưu mới, không ghi đè cả kho.
- Kiểm tra toàn vẹn: xác thực AES-GCM của kho đang lưu, kiểm tra cấu trúc, ID trùng, ngày, ví, giá trị số nguyên an toàn ở số dư và liên kết tiền gửi/khoản vay/hóa đơn. Không phải đối soát với ngân hàng và không bảo đảm phát hiện mọi sai lệch nghiệp vụ.
- Quyền riêng tư: mắt cạnh tổng tài sản ròng và số dư khả dụng, áp dụng chế độ ẩn số dư toàn giao diện chính. Không phải khóa bảo mật; biểu mẫu nhập/sửa và ghi chú vẫn có thể lộ số tiền. Màn che khi `visibilitychange`, `pagehide`, `blur`; thời gian khóa không thao tác 30 giây đến 15 phút, rời app ngay hoặc 15/30/60/120 giây. iOS có thể chụp ảnh đa nhiệm trước khi web nhận sự kiện; không cam kết che mọi ảnh chụp màn hình.
- Hiệu ứng: tab, nút, hộp thoại, thẻ, toast, biểu đồ; hỗ trợ Reduce Motion.
- Cập nhật PWA: cache `finlam-shell-v3.2.0`, đợi gói offline cài thành công mới kích hoạt từ Cài đặt. Cần một lần tải thành công online trước khi dùng offline. Không đóng app khi đang báo Đang lưu…; iOS có thể dừng JavaScript trước khi mã hóa xong.

## Nhập nhanh tiếng Việt

Trang Tổng quan → Ghi chi tiêu bằng câu nói (nhập chữ), hoặc Nhập nhanh. Gõ và kiểm tra thẻ xem trước, bấm Ghi giao dịch để ghi đúng loại, ví, số tiền, danh mục, ghi chú, ngày giờ hiện tại. Không ghi chỉ vì đang gõ. Nếu thiếu thông tin, nhiều số tiền, ngày khác hiện tại hoặc thông báo ngân hàng, mở biểu mẫu kiểm tra. Có nút Chỉnh sửa chi tiết. Các giao dịch có ghi chú giống nhau trong ngày cần xác nhận lại. Không cần Internet, không gửi nội dung ra ngoài. Đây là thuật toán từ khóa, không phải AI tạo sinh; không hiểu mọi câu, không tự phát sinh nhiều giao dịch từ một câu.

Ví dụ:

- `trả 35k cho bữa sáng bằng tiền mặt` → chi 35.000, Ăn uống, Tiền mặt.
- `nhận lương 12,5tr vào VCB` → thu 12.500.000, Lương, Vietcombank.
- `chuyển 500k từ VCB sang MB` → chuyển nội bộ, không tính thu chi.
- `đổ xăng 70.000đ bằng TPBank` → chi 70.000, Di chuyển.
- `mua cà phê 1tr2 bằng MoMo` → chi 1.200.000, Ăn uống.

## Face ID / WebAuthn

Safari 18 hỗ trợ PRF (https://webkit.org/blog/15865/webkit-features-in-safari-18-0/). Về kiến trúc, có thể dùng PRF + HKDF tạo khóa bọc khóa giải mã, lưu ciphertext bọc khóa, yêu cầu user verification khi mở, giữ mật khẩu dự phòng, kiểm tra PRF trên thiết bị thật; cần xử lý passkey đồng bộ, PIN fallback, mất passkey, đổi mật khẩu, thu hồi và vòng đời khóa. Bản 3.2 chỉ kiểm tra hỗ trợ WebAuthn/PRF; không có mở khóa Face ID thực tế, không lưu khóa giải mã dưới dạng plaintext. Mật khẩu vẫn bắt buộc. WebAuthn có thể dùng mã khóa máy thay Face ID tùy nền tảng.

## Kiểm thử

Trên máy có Node.js 22+: `node test-3.2.cjs`. Kiểm thử logic bằng Web Crypto và giả lập LocalStorage: parser, phân loại, tài sản ròng, AES-GCM, mật khẩu sai, ciphertext bị sửa, backup, undo, chống ghi đè kho đã thay đổi, render template. Kiểm tra cú pháp `node --check app.js` và `node --check sw.js`. Môi trường thử nghiệm trình duyệt chặn điều hướng localhost, nên chưa kiểm thử UI thực tế, Service Worker offline, Face ID hoặc iPhone. Không kiểm toán bảo mật độc lập. Nên thử với dữ liệu mẫu riêng trước khi dùng tiền thật. Không reset kho thật để thử dữ liệu mẫu.

## Kiểm tra nhanh trên iPhone

- Ghi thử một khoản nhỏ, đợi “Đã lưu an toàn”, khóa/mở lại, kiểm tra giao dịch rồi xóa hoặc hoàn tác.
- Chạm mắt; mở tab khác để kiểm tra số tiền chính đã ẩn.
- Bật chế độ máy bay, mở lại app (đã cache), ghi thử giao dịch và kiểm tra trạng thái Offline.
- Cài đặt → Kiểm tra toàn vẹn và xem các bản dự phòng; xuất một bản mã hóa ra Tệp.
- Đặt thời gian khóa, chuyển app rồi quay lại để xác nhận hành vi trên máy của bạn.
