# Fin Lâm 3.2

**Đọc README-3.2.md trước khi cập nhật.** Tài liệu bên dưới là ghi chú lịch sử các bản cũ; nếu khác nhau, dùng hướng dẫn 3.2.

# Fin Lâm 3.0 — Tài chính của Lâm

PWA tiếng Việt, không backend, không thư viện/CDN bên ngoài. HTML + CSS + JavaScript thuần để triển khai trực tiếp, không cần npm, build hoặc Mac. Phiên bản 3 kế thừa kho mã hóa của bản 1/2.

## Cập nhật trên iPhone đang sử dụng bản 2.0

1. Mở FinLâm hiện tại → Cài đặt → Xuất bản sao mã hóa. Lưu JSON vào Tệp trên iPhone; nhớ mật khẩu bản sao. **Không tải JSON này lên GitHub.**
2. Giải nén FinLam-v3.zip; chỉ tải các tệp mã nguồn ở thư mục gốc lên repository `fin-lam` hiện tại (ghi đè tệp trùng tên, thêm `style.css`). Không xóa repository hoặc tạo địa chỉ mới.
3. Commit changes; đợi GitHub Pages triển khai xong. Mở lại PWA ở https://thanhlam0208.github.io/fin-lam/. Nếu vẫn hiện 2.0, vào Cài đặt → Kiểm tra cập nhật → xác nhận; đóng/mở tất cả cửa sổ ứng dụng nếu cần.
4. Mở khóa bằng mật khẩu cũ; kiểm tra 3.0, số dư, giao dịch, sổ tiết kiệm và dư nợ. Bản 3 đọc định dạng mã hóa v1 và bổ sung trường khi mở. Kho chỉ được ghi lại khi thay đổi dữ liệu. Nếu dữ liệu trống bất ngờ, kiểm tra đúng app/địa chỉ; khôi phục bản sao trước khi nhập số thật. Không xóa dữ liệu Safari hoặc gỡ biểu tượng trước khi kiểm tra bản sao.
5. **Không hạ cấp về bản 2 sau khi ghi dữ liệu bằng 3**: bản cũ không hiểu các giao dịch trả nợ/lãi định kỳ mới.

Cài mới: mở địa chỉ HTTPS bằng Safari → Chia sẻ → Thêm vào màn hình chính → mở như ứng dụng web. Chọn mật khẩu dài (ít nhất 10 ký tự). Tích “Bắt đầu bằng dữ liệu mẫu” nếu muốn thử; mặc định kho mới trống. Mẫu là giả lập, không phải số dư thật. Xóa mẫu bằng nút trên trang chủ hoặc Cài đặt → Reset toàn bộ (nhập XOA); không trộn mẫu với dữ liệu thật. Reset xóa mọi dữ liệu, không xóa mật khẩu.

## Chạy thử Windows

Trong thư mục có `index.html`, chạy `python -m http.server 8000` (Python 3), mở http://localhost:8000. Hoặc dùng GitHub Pages HTTPS. Không dùng HTTP địa chỉ LAN trên iPhone, vì Web Crypto/service worker cần secure context. Mở file trực tiếp có thể phụ thuộc trình duyệt và không hỗ trợ PWA/offline đầy đủ. Không cần dịch vụ trả phí.

## Phân hệ

- Tổng quan: tài sản ròng, tổng tài sản, nợ, số dư khả dụng theo sổ, thu/chi tháng chọn, biểu đồ dòng tiền chạm để xem, phân bổ tài sản, mục tiêu, cảnh báo đến hạn/quá hạn (7 ngày), 6 ví mặc định.
- Thu chi: ghi ngày/giờ, thẻ, ghi chú, danh mục, ví; lọc tháng, loại, danh mục và ví; tìm kiếm không dấu; sửa/xóa giao dịch độc lập; chuyển nội bộ; đối soát; nhập nhanh văn bản thông báo với gợi ý danh mục theo từ khóa, cần xác nhận.
- Tài sản: tài khoản tiền mặt/ngân hàng/ví điện tử/vàng/đầu tư/tài sản khác. Vàng, đầu tư và tài sản riêng nhập giá trị VNĐ thủ công, không có giá thị trường trực tiếp. Không khai báo cùng một tài sản ở hai nơi.
- Tiền gửi: tên, ngân hàng, gốc, lãi suất năm, ngày gửi và ngày đáo hạn, số ngày kỳ hạn, lãi đơn dự kiến, đếm ngược, lãi cuối kỳ hoặc lãi định kỳ ghi nhận khi nhận thật. Gửi mới trừ ví, sổ đã có chỉ khai báo nếu không nằm trong số dư ví. Tất toán trước hạn mặc định hoàn gốc, nhập số thực nhận theo ngân hàng. Đúng hạn gợi ý tiền gốc + phần lãi còn lại. Không tự tất toán.
- Nợ: dư nợ gốc, gốc ban đầu, loại nợ, lãi suất, lịch hàng tháng/một lần, ngày kết thúc, lịch sử trả nợ. Ghi gốc và lãi/phí riêng; ngày kỳ sau chỉ chuyển khi xác nhận hoàn thành kỳ. Ngày 29–31 được giới hạn theo số ngày tháng tiếp theo. Gợi ý lãi tháng không phải lịch trả góp chuẩn của ngân hàng. Khoản công nợ đơn giản vẫn tồn tại từ bản cũ, không khai báo trùng khoản vay.
- Kế hoạch: ngân sách từng danh mục theo tháng, cảnh báo 80% và vượt mức; mục tiêu (số tiền theo dõi thủ công, không tự trừ ví), hóa đơn, lịch tài chính, giao dịch định kỳ cần xác nhận.
- Thống kê: dòng tiền theo ngày, chi tiêu theo nhóm, so sánh toàn bộ tháng trước, phân tích nhóm chi lớn nhất, dự báo đơn giản tháng hiện tại.
- Cài đặt: sáng/tối, bốn màu chủ đề, ẩn số VND trên giao diện chính, bật/tắt nhóm widget, đổi mật khẩu, kiểm tra cập nhật, sao lưu/khôi phục, mẫu và reset.

## Công thức và quy ước kế toán

- Số dư ví = số dư mở đầu + thu − chi + chuyển đến − chuyển đi + điều chỉnh tăng − điều chỉnh giảm.
- Tổng tài sản = số dư dương mọi tài khoản + gốc tiền gửi chưa tất toán + tài sản riêng + công nợ phải thu. Tổng nợ = trị tuyệt đối số dư âm + dư nợ gốc các khoản vay + công nợ phải trả. Tài sản ròng = tổng tài sản − tổng nợ. Không cộng mục tiêu hoặc lãi tương lai, không cộng trùng tiền gửi. Số dư khả dụng theo sổ = số dư dương của tiền mặt, ngân hàng và ví điện tử (không phải hạn mức hoặc số dư xác minh trực tiếp).
- Thu/chi theo tháng = tổng giao dịch in/out tương ứng. Chuyển khoản, điều chỉnh, gửi/hoàn gốc tiết kiệm, vay mới và trả gốc không tính là thu/chi. Lãi tiết kiệm thực nhận là thu; lãi/phí trả nợ là chi. Nếu tất toán nhận ít hơn gốc, khoản hụt làm giảm tài sản ròng, không được phân loại riêng thành chi phí trong bản này.
- Lãi cả kỳ dự kiến = làm tròn(gốc × lãi suất %/100 × số ngày thực tế/365). Lãi tháng tham khảo = gốc × lãi suất %/1200. Lãi đơn, không tự nhập gốc hoặc tái tục. Lãi còn nhận = max(0, lãi dự kiến − lãi định kỳ đã nhận). Tất toán ghi nhận gốc tối đa bằng gốc ban đầu, phần vượt là lãi thực nhận. Nếu lãi suất/thuế/phí ngân hàng khác, nhập giá trị thực nhận theo sao kê.
- Dư nợ gốc = dư nợ trước đó − gốc đã trả. Tiến độ = (gốc ban đầu − dư nợ)/gốc ban đầu. Vay mới cộng ví và nợ đồng thời; trả gốc giảm ví và nợ đồng thời. Không ghi trùng giao dịch vay/trả với khoản chi thủ công. Gợi ý lãi tháng = dư nợ × lãi suất %/1200; không tính dư nợ giảm dần theo từng ngày tự động.
- Dự báo số dư khả dụng cuối tháng = số dư khả dụng hiện tại + dòng tiền ròng trung bình mỗi ngày đã qua × số ngày còn lại. Chỉ là ngoại suy, không tính lịch đến hạn tương lai hay thu nhập chưa phát sinh. Cảnh báo chỉ hiện trong ứng dụng, không có push notification.

## Bảo mật, sao lưu và Shortcuts

Dữ liệu JSON được mã hóa AES-256-GCM bằng Web Crypto trước khi lưu LocalStorage, IV 12 byte ngẫu nhiên mỗi lần, salt 16 byte, PBKDF2-SHA256 600.000 vòng, khóa không lưu lâu dài. Giữ khóa `finlam-v1`, envelope v1 để đọc bản sao cũ. Tự khóa sau 2 phút không thao tác hoặc quay lại sau hơn 30 giây chạy nền. CSP hạn chế tài nguyên ngoài. Không kết nối ngân hàng, không gửi dữ liệu tài chính ra máy chủ, không yêu cầu OTP hoặc mật khẩu ngân hàng. Chưa kiểm toán bảo mật. Hosting/mã nguồn bị sửa độc hại hoặc thiết bị đã bị xâm nhập có thể làm lộ dữ liệu khi mở khóa. Tránh mở nhiều tab; bản 3 khóa khi phát hiện thay đổi kho từ tab khác, nhưng không bảo đảm đồng bộ giao dịch đồng thời tuyệt đối.

JSON mã hóa là bản sao đầy đủ, gồm lịch sử và liên kết tài sản. CSV không mã hóa, chỉ dành cho giao dịch (bản 3 có giờ/thẻ, nhận cả định dạng CSV cũ; tên ví phải tồn tại; không khôi phục liên kết sổ và khoản vay). Không dùng CSV như bản sao đầy đủ. LocalStorage có thể bị xóa hoặc hết dung lượng. Sao lưu JSON mã hóa thường xuyên; không quên mật khẩu. Ẩn số dư chỉ che số tiền định dạng trên giao diện, không bảo vệ ghi chú, biểu mẫu, ảnh màn hình hay file CSV.

Apple Shortcuts: nhận văn bản thông báo → URL Encode → Text `https://thanhlam0208.github.io/fin-lam/#import=[văn bản đã URL Encode]` → Open URLs. Fragment không được gửi trong HTTP request, nhưng vẫn có thể xuất hiện trong lịch sử hoặc log cục bộ; URL Encode không phải mã hóa bảo mật. Không đưa OTP hoặc mật khẩu vào phím tắt. App cần mở khóa và kiểm tra nội dung trước khi ghi. Safari có thể mở kho khác với PWA; nếu vậy dùng sao chép văn bản và Nhập nhanh trong PWA. Không tự đọc thông báo ứng dụng ngân hàng. Face ID/WebAuthn chỉ kiểm tra khả năng hỗ trợ, chưa mở khóa kho AES.

## Cấu trúc mã nguồn

- `index.html`: vỏ PWA, cấu trúc DOM, kiểu nền bản cũ.
- `style.css`: hệ thống giao diện phiên bản 3, responsive, safe area, màu sắc, tab bar.
- `app.js`: lưu trữ/mã hóa, migration, mô hình giao dịch, thành phần giao diện, actions; phần Version 3 bổ sung nghiệp vụ trên bản 2. Hàm `financials`, `balance`, `depositCalc`, `nextDue`, `validate`, `migrate` là trọng tâm tính toán.
- `manifest.json`, `icon.png`, `sw.js`, `version.json`: cài đặt PWA, cache offline, nhận phiên bản mới.

## Kiểm thử và giới hạn

Đã kiểm tra cú pháp JavaScript bằng Node, kiểm thử mô hình với mock DOM: chuyển khoản không đổi tài sản ròng; gửi tiết kiệm không đổi tài sản ròng; lãi định kỳ không cộng hai lần; trả gốc và lãi; ngày 31 sang tháng ngắn; sinh HTML cả 6 trang; mã hóa/giải mã bằng Web Crypto; mật khẩu sai bị từ chối; dữ liệu mẫu cấu trúc v2 đọc được thành v3. Môi trường Chromium chặn cả localhost và file:// nên chưa xác nhận thao tác GUI, service worker, Safari/iPhone thực tế hoặc dữ liệu v2 thật của bạn. Không có kiểm toán bảo mật độc lập. Test dữ liệu giả và sao lưu trước khi dùng thật.

## Bản 3.1 — giao diện gọn và biểu đồ mới

- Giữ nguyên khóa LocalStorage, schema 3 và thuật toán mã hóa. Sao lưu mã hóa trước khi thay mã nguồn.
- Ví/tài khoản dùng lưới bốn cột: biểu tượng, tên, số dư, nút bút chì; không còn ép tên vào cột flex lồng nhau. Giảm khoảng trống ở thẻ và tab bar.
- Biểu đồ cột thu/chi theo nhóm 7 ngày hoặc từng ngày; chạm cột để xem tổng thu, chi, ròng. Không tính chuyển nội bộ là thu/chi. Biểu đồ được ẩn trong chế độ riêng tư. Hiệu ứng có hỗ trợ Reduce Motion.
- Logo: môi trường tạo bản này không tải được ảnh từ mạng. Để lấy biểu tượng ứng dụng chính thức của nhà phát hành trên App Store, chạy `Tai-logo.cmd` trên Windows sau khi giải nén. Script chỉ gọi Apple iTunes Lookup và máy chủ ảnh Apple, không đọc dữ liệu tài chính. Kiểm tra 5 ảnh `logo-vcb.png`, `logo-mb.png`, `logo-tpb.png`, `logo-zlp.png`, `logo-momo.png` được tạo thành công. Nếu lỗi, có thể tự lưu biểu tượng chính thức từ trang App Store dưới đúng tên file. Không có ảnh thì app dùng chữ viết tắt theo màu nhận diện; không tải logo từ bên thứ ba trong lúc sử dụng app. Các biểu tượng này là artwork của ứng dụng, không nhất thiết là logo doanh nghiệp đầy đủ.
- Nguồn App Store: https://apps.apple.com/vn/app/id561433133 ; https://apps.apple.com/vn/app/id1205807363 ; https://apps.apple.com/vn/app/id450464147 ; https://apps.apple.com/vn/app/id1112407590 ; https://apps.apple.com/vn/app/id918751511 .
- Upload 8 file ứng dụng (index.html, app.js, style.css, sw.js, version.json, manifest.json, icon.png, README.md) và 5 file PNG nếu đã tải được. Không cần upload hai script Windows.
- Sau khi GitHub Pages triển khai, vào Cài đặt → Kiểm tra cập nhật, đồng ý cập nhật, đóng mở lại. Không xóa dữ liệu Safari. Nếu phiên bản mới chưa tải được, kiểm tra GitHub Actions và thử lại khi online. Service Worker 3.1 dùng cache shell mới, không xóa dữ liệu tài chính.
- Kiểm tra cú pháp JavaScript bằng Node. Chưa xác nhận kết quả trên iPhone hoặc thực hiện kiểm toán bảo mật.
