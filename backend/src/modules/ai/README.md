# CV Master · AI viết lại phần giới thiệu

## Chạy trên máy

1. Cấu hình PostgreSQL và phiên đăng nhập như trong [README dự án](../../../../README.md).
2. Thêm `GEMINI_API_KEY` vào `backend/.env` rồi chạy `npm run db:migrate` và `npm run dev` từ thư mục dự án. Khởi động lại Node nếu thay đổi biến môi trường. Giữ khóa ở backend và ngoài Git.
3. Đăng nhập, mở **Trình tạo CV → Giới thiệu bản thân** và chọn **Gợi ý viết lại**. Cửa sổ so sánh giữ nguyên bản gốc. **Viết lại** yêu cầu một kết quả mới. **Áp dụng** cập nhật form, bản xem trước và bản nháp. Tính năng tự động lưu vào tài khoản chỉ chạy nếu người dùng đã bật cho CV đó.

| Biến tùy chọn | Mặc định | Tác dụng |
| --- | --- | --- |
| `GEMINI_MODEL` | `gemini-3.5-flash-lite` | Model hỗ trợ [đầu ra JSON có cấu trúc của Gemini](https://ai.google.dev/gemini-api/docs/generate-content/structured-output) |
| `AI_DAILY_LIMIT` | 10 | Số kết quả thành công mỗi tài khoản, tính theo ngày bắt đầu yêu cầu ở Việt Nam |
| `AI_MINUTE_LIMIT` | 3 | Số yêu cầu được nhận xử lý trong 60 giây gần nhất của mỗi tài khoản, gồm cả lần gặp lỗi hoặc bị hủy |

## API và luồng dữ liệu

- `GET /api/v1/ai/usage` cần phiên đăng nhập. Trả về `enabled`, `limit`, `used`, `remaining` và `resetAt`. Mốc đặt lại là 0 giờ ở Việt Nam, hiển thị trong JSON dưới dạng thời gian UTC.
- `POST /api/v1/ai/rewrite` cần phiên đăng nhập và mã CSRF từ `GET /api/v1/auth/csrf`. Giao diện gửi `X-CSRF-Token` và `X-Workspace-Account`. Server xác định người dùng theo phiên và đối chiếu tài khoản của tab.
- Đầu vào gồm `target` bằng `summary`, `content` từ 20 đến 2.000 ký tự sau khi bỏ khoảng trắng ở hai đầu, `jobTitle` tối đa 256 ký tự và `baseRevision` là số nguyên không âm. Lưu CV vẫn dùng giới hạn riêng của trình soạn thảo.
- Đầu ra gồm `target`, `baseRevision`, `suggestion`, `remainingUsage`, `limit` và `resetAt`. Trình duyệt kiểm tra tài khoản, tài liệu, nội dung gốc và phiên bản lưu trước khi áp dụng. Việc đổi CV hoặc tài khoản sẽ hủy đề xuất cũ.

Chỉ nội dung giới thiệu và vị trí ứng tuyển được gửi cho Gemini cùng hướng dẫn biên tập. Nội dung hai trường này có thể chứa thông tin cá nhân. Dùng dữ liệu giả lập khi demo. Backend kiểm tra định dạng và đối chiếu các số viết bằng chữ số, gồm cả tỷ lệ phần trăm. Người dùng vẫn cần kiểm tra tên, kỹ năng, thành tích, số viết bằng chữ và ý nghĩa của các số.

## Hạn mức và xử lý lỗi

[Migration 006](../../../migrations/006_ai_usage.sql) lưu mã người dùng, tác vụ, nhà cung cấp, model, trạng thái, số token nếu có, thời điểm và thời lượng. Bảng này không chứa khóa, văn bản CV hay kết quả AI.

PostgreSQL khóa theo tài khoản trong lúc kiểm tra và giữ chỗ. Sau đó backend nhả kết nối trước khi gọi Gemini. Tối đa một yêu cầu đang xử lý mỗi tài khoản. Thời gian chờ Gemini là 20 giây. Yêu cầu tiếp theo có thể thu hồi chỗ bị kẹt sau 60 giây nếu tiến trình cũ đã dừng.

- Lỗi đầu vào, lỗi dịch vụ, số liệu thay đổi hoặc yêu cầu hủy trước khi có kết quả hợp lệ không trừ hạn mức ngày. Một đề xuất tạo thành công vẫn tính một lượt khi người dùng chọn **Bỏ qua**. Nhà cung cấp có thể tính phí độc lập theo mức sử dụng.
- Các mã lỗi gồm 400 cho dữ liệu, 401 cho phiên, 403 cho CSRF, 409 cho đổi tài khoản hoặc trùng yêu cầu, 429 cho hạn mức, 502 cho phản hồi không đạt, 503 cho thiếu cấu hình hoặc sự cố nhà cung cấp, 504 cho quá thời gian chờ.

## Kiểm thử

Đặt `TEST_DATABASE_URL` trỏ đến PostgreSQL thử nghiệm rồi chạy `npm test` và `npm run test:e2e`. Có thể dùng `PLAYWRIGHT_CHANNEL=chrome npm run test:e2e` với Chrome đã cài. Các kiểm thử tự động thay kết nối Gemini bằng phản hồi mô phỏng, không cần khóa thật.

Để demo bằng Gemini thật, nhập đoạn ví dụ “Em là sinh viên năm cuối ngành công nghệ thông tin. Em có 2 dự án môn học sử dụng JavaScript và muốn tìm cơ hội thực tập để phát triển kỹ năng lập trình web.” Kiểm tra số dự án, thông tin gốc và bản xem trước trước khi lưu. Mỗi lần tạo kết quả thật có thể phát sinh chi phí.
