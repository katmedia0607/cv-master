# CV Master · AI viết giới thiệu, chuẩn hóa STAR, gợi ý kỹ năng và dịch CV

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

Với phần giới thiệu, Gemini nhận nội dung giới thiệu và vị trí ứng tuyển cùng hướng dẫn biên tập. Bất kỳ trường văn bản nào gửi đi cũng có thể chứa thông tin cá nhân. Dùng dữ liệu giả lập khi demo.

## Chuẩn hóa một kinh nghiệm theo STAR

Trong **Trình tạo CV → Kinh nghiệm làm việc → Chuẩn hóa STAR**, chọn các dòng muốn gửi. Cùng API `POST /api/v1/ai/rewrite` nhận `target` bằng `experience`, mã tạm `targetId`, `baseRevision`, chức danh `role` và mảng `bullets` gồm các cặp `id`, `text`. Giới hạn 1–5 dòng, mỗi dòng tối đa 2.000 ký tự và tổng tối đa 4.000. Gemini chỉ nhận chức danh và các dòng được chọn cùng mã dòng. Ứng dụng không gửi riêng trường công ty, thời gian, ảnh hoặc liên hệ.

Server trả về `targetId` và danh sách `suggestions` theo thứ tự đầu vào. Mỗi mục có mã dòng và câu đề xuất kèm căn cứ trích từ bản gốc, thành phần STAR còn thiếu và câu hỏi, hoặc có lý do bị khóa. Thiếu, trùng hoặc lạ mã dòng khiến cả phản hồi bị loại. Backend đối chiếu các chữ số, thứ tự, một số đơn vị, từ chỉ tăng giảm và vai trò. Người dùng vẫn cần xác minh ý nghĩa, tên, số viết bằng chữ và các nhận định của mô hình.

Người dùng chọn các dòng muốn áp dụng. Nếu cần thêm dữ kiện, nút **Đóng và bổ sung vào dòng gốc** đưa con trỏ về đúng vị trí mà không sửa CV. Cửa sổ dùng chung kiểm tra tài khoản, tài liệu và phiên bản trước khi cập nhật. Hoàn tác một lần chỉ còn hiệu lực khi nội dung chưa đổi trong cùng phiên và cùng CV. Nếu đang tự lưu, hoàn tác sẽ được đồng bộ như một lần chỉnh sửa.

## Gợi ý kỹ năng

`POST /api/v1/ai/skills` nhận `target` bằng `skills`, `baseRevision`, vị trí `jobTitle` tối đa 256 ký tự, nội dung `experience` tối đa 4.000 ký tự và mảng `skills` hiện có. Phải có vị trí hoặc kinh nghiệm. Khi đã có 100 kỹ năng, ứng dụng chặn yêu cầu thêm. Phản hồi chứa tối đa 6 gợi ý, mỗi gợi ý có `skill` và `reason`. Máy chủ loại tên trùng sau khi chuẩn hóa hoa thường, khoảng trắng và một số dấu phân cách. Người dùng tự xác nhận kỹ năng và có thể hoàn tác.

## Dịch CV Việt – Anh

`POST /api/v1/ai/translate` nhận `target` bằng `translation`, `baseRevision`, `sourceLang`, `targetLang` và mảng `fields` gồm các cặp `id` và `text`. Mỗi đợt tối đa 80 mục và 10.000 ký tự sau bước thay các cụm cần giữ bằng mã tạm. Trường thông tin cá nhân, ảnh, tên công ty, trường học, thời gian, GPA, chứng chỉ và thiết kế nằm ngoài yêu cầu AI. Nội dung tự nhập có thể chứa tên riêng chưa nhận diện được. Người dùng nên khai báo những cụm này trước khi gửi.

Trình duyệt tách từng dòng có nội dung thành một mục. Máy chủ đối chiếu từng `id`, kiểm tra giá trị và số lần xuất hiện của từng mã bảo vệ và số liệu trong dòng. Có thể đổi vị trí các cụm trong cùng dòng. Kết quả theo thứ tự yêu cầu, mỗi mục gồm `{ id, text }` nếu hợp lệ hoặc `{ id, warning }` nếu sai, thiếu hoặc trùng. Máy chủ bỏ qua mã lạ. Nếu không đọc được phản hồi hoặc không có mã nào khớp, API trả lỗi `502 AI_INVALID_OUTPUT`.

Trình duyệt khôi phục dữ kiện và kiểm tra lại sau mỗi lần sửa. Dòng có cảnh báo dùng nội dung gốc và bị bỏ chọn đến khi sửa hợp lệ. Khi dựng bản sao A4, trình duyệt ghép các dòng đã chọn, giữ dòng trống và phần bỏ qua, rồi kiểm tra tổng độ dài từng mục. Người dùng cần kiểm tra ý nghĩa của câu, đặc biệt là mối quan hệ giữa tên, ngày tháng và số liệu.

Chỉ khi xác nhận **Lưu bản sao**, trình duyệt mới gửi toàn bộ tài liệu tới `POST /api/v1/resumes` qua phiên đăng nhập. Gửi lại cùng `X-Resume-Copy-Id` sau khi mất kết nối chỉ trả về bản đã tạo khi tài khoản và nội dung khớp. Bản gốc và chế độ tự lưu của nó không đổi.

Mỗi đợt có ít nhất một dòng được máy chủ chấp nhận tính một lượt theo ngày. Nếu toàn bộ các dòng đều có cảnh báo, API vẫn trả kết quả để sửa thủ công và ghi trạng thái `failed`. Lần gọi đó chỉ tính vào giới hạn theo phút. Nếu đợt sau gặp lỗi kết nối, chọn **Thử lại** để tiếp tục từ đợt lỗi hoặc **Xem phần đã dịch** để dùng các đợt trước. Thay đổi lựa chọn sẽ tạo kế hoạch dịch mới. Tất cả các yêu cầu AI đều kiểm tra phiên, tài khoản của tab và mã CSRF khi ghi.

## Hạn mức và xử lý lỗi

[Migration 006](../../../migrations/006_ai_usage.sql) lưu mã người dùng, tác vụ, nhà cung cấp, model, trạng thái, số token nếu có, thời điểm và thời lượng. Bảng này không chứa khóa, văn bản CV hay kết quả AI.

PostgreSQL khóa theo tài khoản trong lúc kiểm tra và giữ chỗ. Sau đó backend nhả kết nối trước khi gọi Gemini. Tối đa một yêu cầu đang xử lý mỗi tài khoản. Thời gian chờ Gemini là 20 giây. Yêu cầu tiếp theo có thể thu hồi chỗ bị kẹt sau 60 giây nếu tiến trình cũ đã dừng.

- `rewrite_summary`, `rewrite_experience`, `suggest_skills` và `translate_cv` dùng chung hạn mức. Một yêu cầu thành công tính một lượt, kể cả khi chọn **Bỏ qua**. Lỗi máy chủ, toàn bộ đề xuất bị chặn hoặc hủy trước khi có kết quả hợp lệ không trừ lượt ngày. Việc xem, chọn, áp dụng và hoàn tác không gọi Gemini. Nhà cung cấp có thể tính phí độc lập theo mức sử dụng.
- Các mã lỗi gồm 400 cho dữ liệu, 401 cho phiên, 403 cho CSRF, 409 cho đổi tài khoản hoặc trùng yêu cầu, 429 cho hạn mức, 502 cho phản hồi không đạt, 503 cho thiếu cấu hình hoặc sự cố nhà cung cấp, 504 cho quá thời gian chờ.

## Kiểm thử

Đặt `TEST_DATABASE_URL` trỏ đến PostgreSQL thử nghiệm rồi chạy `npm test` và `npm run test:e2e`. Có thể dùng `PLAYWRIGHT_CHANNEL=chrome npm run test:e2e` với Chrome đã cài. Các kiểm thử tự động thay kết nối Gemini bằng phản hồi mô phỏng, không cần khóa thật.

Để demo bằng Gemini thật, nhập đoạn ví dụ “Em là sinh viên năm cuối ngành công nghệ thông tin. Em có 2 dự án môn học sử dụng JavaScript và muốn tìm cơ hội thực tập để phát triển kỹ năng lập trình web.” Kiểm tra số dự án, thông tin gốc và bản xem trước trước khi lưu. Mỗi lần tạo kết quả thật có thể phát sinh chi phí.
