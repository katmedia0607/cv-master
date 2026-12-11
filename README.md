# CV Master

CV Master là ứng dụng tạo, lưu và xuất CV. Bạn có thể chọn mẫu trên trang chủ, chỉnh nội dung với bản xem trước trực tiếp, lưu nhiều CV trong tài khoản và xuất PDF.

- Chọn mẫu, chỉnh nội dung, ảnh đại diện và kiểu trình bày, rồi chọn **Xuất PDF**. Trong hộp thoại in của trình duyệt, chọn **Lưu dưới dạng PDF**.
- Chế độ khách và từng tài khoản có bản nháp riêng trong trình duyệt. Bạn có thể chọn **Dùng bản nháp khách** trong menu tài khoản để sao chép sang tài khoản đang dùng.
- Đăng nhập rồi mở **Trình tạo CV → CV đã lưu** để tạo, mở, cập nhật hoặc xóa một CV trong PostgreSQL. Tùy chọn **Tự động lưu CV này vào tài khoản** áp dụng cho hồ sơ đang mở trong tab đó.
- Khi mất mạng, bạn có thể tiếp tục sửa CV trong tab đang mở. Khi hai tab cùng sửa một phiên bản, chọn **Lưu bản mới** để giữ phần vừa chỉnh hoặc **Mở bản mới nhất** để dùng nội dung trên máy chủ.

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
