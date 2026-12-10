# CV Master

CV Master là ứng dụng tạo và xuất CV trên trình duyệt. Bản phát hành này gồm trang chủ, thư viện mẫu, trình chỉnh sửa CV, xem trước trực tiếp, xuất PDF và tài khoản email/mật khẩu.

- Chọn mẫu, chỉnh nội dung, ảnh đại diện và kiểu trình bày, rồi chọn **Xuất PDF**. Trong hộp thoại in của trình duyệt, chọn **Lưu dưới dạng PDF**.
- Chế độ khách và từng tài khoản có bản nháp riêng trong trình duyệt. Bạn có thể chọn **Dùng bản nháp khách** trong menu tài khoản để sao chép sang tài khoản đang dùng.
- PostgreSQL lưu tài khoản và phiên đăng nhập. Bản nháp CV lưu trên thiết bị và phụ thuộc vào địa chỉ web đang mở.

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

Để chạy cả nhóm kiểm thử tài khoản, đặt `TEST_DATABASE_URL` đến một cơ sở dữ liệu PostgreSQL dùng riêng cho kiểm thử. Bộ kiểm thử tạo một schema tạm để kiểm tra migration, đăng ký, đăng nhập và phiên.

HTML, CSS và JavaScript nằm trong `frontend/`. Express, migration PostgreSQL và kiểm thử nằm trong `backend/`.
