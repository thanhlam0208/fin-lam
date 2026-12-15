# FinLâm v1 – PWA tài chính cá nhân

## Chạy thử trên Windows
Giải nén ZIP. Mở Terminal tại thư mục chứa index.html, chạy `python -m http.server 8000` (cần Python 3). Mở http://localhost:8000 trên trình duyệt. Tạo mật khẩu dài, nhập số dư ban đầu bằng nút Sửa tại từng ví. Không dùng dữ liệu thật trước khi kiểm thử.

## Cài trên iPhone
Đưa các file trong thư mục lên một hosting tĩnh HTTPS (ví dụ GitHub Pages với repository công khai miễn phí; chỉ đưa mã nguồn, không đưa dữ liệu tài chính hoặc bản sao lưu). Mở địa chỉ HTTPS bằng Safari, chọn Chia sẻ > Thêm vào màn hình chính. Mở biểu tượng và tạo kho dữ liệu. Không cần tài khoản Apple Developer. Hosting miễn phí phụ thuộc chính sách nhà cung cấp. Không chạy bằng địa chỉ HTTP mạng LAN vì Web Crypto cần secure context.

## Bảo mật và giới hạn
AES-256-GCM, IV ngẫu nhiên mỗi lần lưu, PBKDF2 SHA-256 600.000 vòng và salt ngẫu nhiên. Khóa không lưu lâu dài. Tự khóa sau 2 phút không thao tác hoặc khi trở lại sau hơn 30 giây ở nền. Không có backend, analytics, thư viện ngoài hay kết nối ngân hàng. Không có Face ID. Dùng mật khẩu mạnh, không quên mật khẩu. Mã hóa không bảo vệ được khi app đang mở khóa hoặc nếu mã nguồn/hosting bị sửa độc hại. Chưa kiểm toán bảo mật độc lập. Dữ liệu localStorage có thể bị xóa, cần xuất bản sao mã hóa thường xuyên. CSV không mã hóa. Không đồng bộ giữa thiết bị. Không mở nhiều tab cùng lúc vì có thể ghi đè dữ liệu.

## Sử dụng
- Sửa số dư ban đầu cho VCB, MB, TPBank, ZaloPay, MoMo và tiền mặt.
- Ghi thu/chi hoặc chuyển nội bộ. Chuyển giữa ví không tính vào thu chi. Đối soát ghi điều chỉnh riêng.
- Thống kê tháng, tìm giao dịch, ngân sách danh mục, mục tiêu tiết kiệm, công nợ, giao dịch định kỳ xác nhận thủ công.
- Nhập nhanh: dán văn bản thông báo (hoặc dùng Live Text trên iPhone rồi dán). Chỉ nhận diện sơ bộ mẫu +/- số tiền VND; luôn xác nhận ví, ngày và loại giao dịch. Không tự đọc thông báo, SMS, số dư ngân hàng hay OCR trong app.
- CSV nhập theo đúng mẫu xuất của app, tên ví phải tồn tại. Bản sao JSON mã hóa khôi phục toàn bộ dữ liệu, bao gồm mật khẩu của bản sao. Mục tiêu/công nợ là sổ theo dõi riêng, không tự cộng trừ số dư.

## Kiểm thử
Đã kiểm tra cú pháp JavaScript; chưa chạy thử trên Safari/iPhone thực tế. Đây là bản MVP, không phải phần mềm tài chính đã kiểm toán. Kiểm thử với số dư giả, chuyển nội bộ, sao lưu/khôi phục, khóa và mở khóa trước khi sử dụng thật.
