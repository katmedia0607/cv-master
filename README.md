# CV Master

CV Master là ứng dụng tạo, lưu và xuất CV. Bạn có thể chọn mẫu trên trang chủ, chỉnh nội dung với bản xem trước trực tiếp, lưu nhiều CV trong tài khoản và xuất PDF.

- Chọn mẫu, chỉnh nội dung, ảnh đại diện và kiểu trình bày, rồi chọn **Xuất PDF**. Trong hộp thoại in của trình duyệt, chọn **Lưu dưới dạng PDF**.
- Chế độ khách và từng tài khoản có bản nháp riêng trong trình duyệt. Bạn có thể chọn **Dùng bản nháp khách** trong menu tài khoản để sao chép sang tài khoản đang dùng.
- Đăng nhập rồi mở **Trình tạo CV → CV đã lưu** để tạo, mở, cập nhật hoặc xóa một CV trong PostgreSQL. Tùy chọn **Tự động lưu CV này vào tài khoản** áp dụng cho hồ sơ đang mở trong tab đó.
- Khi mất mạng, bạn có thể tiếp tục sửa CV trong tab đang mở. Khi hai tab cùng sửa một phiên bản, chọn **Lưu bản mới** để giữ phần vừa chỉnh hoặc **Mở bản mới nhất** để dùng nội dung trên máy chủ.

## AI hỗ trợ viết và dịch CV

Đặt `GEMINI_API_KEY` trong `backend/.env`, chạy `npm run db:migrate` và khởi động lại Node. Đăng nhập và mở **Trình tạo CV → Giới thiệu bản thân → Gợi ý viết lại**. Bạn có thể so sánh, viết lại hoặc bỏ qua. Chỉ **Áp dụng** mới thay đổi CV. [Xem cách cấu hình, hạn mức và kiểm thử](backend/src/modules/ai/README.md).

Trong **Kinh nghiệm làm việc**, chọn **Chuẩn hóa STAR** ở công việc cần sửa. Chọn từ 1 đến 5 dòng để gửi cùng chức danh. Xem lại số liệu và căn cứ, đánh dấu những câu muốn dùng rồi chọn **Áp dụng**. Nếu thiếu dữ kiện, chọn **Đóng và bổ sung vào dòng gốc**. Bạn có thể hoàn tác lần áp dụng gần nhất trước khi chỉnh sửa tiếp, đổi CV, đăng xuất hoặc tải lại trang.

Trong **Kỹ năng chuyên môn → Gợi ý kỹ năng**, kiểm tra vị trí, các dòng kinh nghiệm và danh sách kỹ năng sẽ gửi. Sửa ngữ cảnh tại đây không làm đổi CV. Xem lý do, đánh dấu những kỹ năng bạn thực sự có và nhấn **Thêm**. Có thể hoàn tác một lần.

Chọn **Dịch CV** ở thanh trên của trình tạo. Chọn chiều Việt – Anh hoặc Anh – Việt, thêm những cụm từ cần giữ nguyên và chọn các dòng muốn dịch. Kiểm tra số lượt trước khi gửi.

Khi dịch xong, bản dịch xuất hiện ngay trong khung A4 của trình tạo CV. Chọn **Bản gốc** hoặc **Bản dịch** trên thanh xem trước để so sánh. Mỗi lần sửa, chọn hay bỏ chọn một dòng ở **Đối chiếu bản dịch**, khung A4 cập nhật ngay trên máy. Nếu số liệu hoặc cụm từ cần giữ bị thay đổi, dòng đó hiển thị cảnh báo đỏ và giữ nội dung gốc. Hãy kiểm tra ý nghĩa của từng số liệu, nhất là khi câu có nhiều con số hoặc mốc thời gian.

Chọn **Xem và lưu**, đặt tên và bấm **Lưu bản sao**. Khung xem trước tiếp tục hiển thị bản dịch sau khi lưu. Khi bạn sửa CV gốc hoặc rời trình tạo, bản xem trước trở về nội dung của trình chỉnh sửa. Mở lại bản dịch từ **CV đã lưu**. Bản dịch một phần giữ ngôn ngữ tiêu đề ban đầu.

Mỗi tài khoản dùng chung hạn mức mặc định 10 lượt thành công mỗi ngày, tối đa 3 yêu cầu mỗi phút. Với phần giới thiệu, ứng dụng gửi nội dung và vị trí ứng tuyển đến Gemini. Kiểm tra kỹ dữ kiện trước khi áp dụng. Khi chưa có khóa, bạn vẫn có thể tự sửa CV.

## Kiểm tra và so khớp CV

- Mở **Kiểm tra ATS** để phân tích CV đang soạn, dán văn bản hoặc tải tệp TXT, MD, JSON, DOC, DOCX hay PDF có lớp văn bản. Mỗi tệp tối đa 5 MiB. PDF dạng ảnh cần được nhận dạng văn bản trước khi tải lên.
- Mở **So khớp công việc**, chọn nguồn CV và dán mô tả công việc để xem các kỹ năng khớp, kỹ năng còn thiếu và trích đoạn làm căn cứ. Điểm được tính theo bộ quy tắc của CV Master.
- Khách có thể xem kết quả ngay. Người đã đăng nhập có thể mở **Lịch sử phân tích** để xem lại kết quả cùng nội dung CV và mô tả công việc tại thời điểm kiểm tra.

[Tài liệu nhập CV](backend/src/modules/documents/README.md) · [API phân tích và lịch sử](backend/src/modules/analysis/README.md)

## Chạy trên máy

Cần Node.js 24 hoặc 26 và npm. Chạy tại thư mục dự án:

```sh
npm ci
npm run dev
```

Mở [CV Master](http://127.0.0.1:5173/). Chế độ khách dùng được ngay. Trình duyệt cần kết nối mạng để tải các thư viện giao diện, biểu tượng và phông chữ.

## Bật đăng ký và đăng nhập

1. Tạo một cơ sở dữ liệu PostgreSQL riêng cho dự án. Tài khoản kết nối cần quyền tạo bảng trong cơ sở dữ liệu đó.
2. Chép `backend/.env.example` thành `backend/.env`, rồi điền `DATABASE_URL` và `SESSION_SECRET`. Tạo khóa phiên ngẫu nhiên bằng `openssl rand -hex 32`.
3. Dừng tiến trình Node nếu đang chạy, rồi áp dụng migration và chạy lại:

```sh
npm run db:migrate
npm run dev
```

Mở Home và chọn **Đăng ký** để tạo tài khoản. Sau khi đăng nhập, menu avatar hiển thị tên tài khoản và nút **Đăng xuất**.

## Kiểm thử

```sh
npm test
```

Đặt `TEST_DATABASE_URL` trỏ đến PostgreSQL dành cho kiểm thử để chạy đầy đủ các ca tài khoản và lưu CV. Mỗi bộ kiểm thử tích hợp tạo và dọn một schema riêng.

Để thử toàn bộ luồng trên trình duyệt, chạy `npx playwright install chromium` một lần rồi chạy `npm run test:e2e` với cùng `TEST_DATABASE_URL`. Nếu máy đã có Google Chrome, dùng `PLAYWRIGHT_CHANNEL=chrome npm run test:e2e`. [Tài liệu API lưu CV](backend/src/modules/resumes/README.md)

HTML, CSS và JavaScript nằm trong `frontend/`. Express, migration PostgreSQL và kiểm thử nằm trong `backend/`.
