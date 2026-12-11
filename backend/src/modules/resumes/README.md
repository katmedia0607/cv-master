# Quản lý CV theo tài khoản

API dưới `/api/v1/resumes` dùng phiên đăng nhập hiện tại để xác định chủ sở hữu. Các yêu cầu ghi cần gửi `X-CSRF-Token` lấy từ `GET /api/v1/auth/csrf` sau khi đăng nhập. Trình chỉnh sửa gửi thêm `X-Workspace-Account` để kiểm tra phiên vẫn thuộc tài khoản đang mở CV.

| Yêu cầu | Dữ liệu gửi | Phản hồi |
| --- | --- | --- |
| `GET /` | | `200 { resumes }` với `id`, `label`, `version`, `createdAt`, `updatedAt` của mỗi CV |
| `POST /` | `{ label, document }` | `201 { resume }` |
| `GET /:id` | | `200 { resume }` |
| `PUT /:id` | `{ label, document, version }` | `200 { resume }` |
| `DELETE /:id` | `{ version }` | `204` |

`resume` chứa các trường trong danh sách và `document`. `label` là tên lưu trong danh sách, tối đa 100 ký tự. Vị trí ứng tuyển nằm ở `document.cvData.title`. `document.version` đánh dấu định dạng dữ liệu trình chỉnh sửa. `resume.version` tăng sau mỗi lần cập nhật để tránh ghi đè khi chỉnh CV trong nhiều tab.

`resume-validation.js` kiểm tra dữ liệu CV theo cấu trúc trong trình chỉnh sửa. Phần nội dung tối đa 200 KiB. Ảnh tối đa 512 KiB dữ liệu đã giải mã và hỗ trợ PNG, JPEG, WebP, GIF, AVIF.

`resume-routes.js` xử lý yêu cầu HTTP. `resume-repository.js` truy vấn PostgreSQL theo chủ sở hữu với tham số SQL và kiểm tra phiên bản ngay trong thao tác ghi. CV của tài khoản khác và mã CV không tồn tại trả `404`. Phiên bản cũ trả `409 RESUME_VERSION_CONFLICT`. Khi phiên chuyển tài khoản trong tab khác, yêu cầu cũ trả `409 ACCOUNT_CHANGED`.
