# Nhập CV

`POST /api/v1/imports?name=cv.docx` nhận nội dung tệp trong body với `Content-Type: application/octet-stream` và trả `{ "text": "..." }`. Trình duyệt gửi phần mở rộng để chọn bộ đọc. Tên gốc chỉ xuất hiện trong lịch sử nếu người dùng đăng nhập và phân tích tài liệu.

TXT, MD và JSON dùng UTF-8. DOC dùng bộ đọc Word nhị phân. DOCX đọc văn bản trong phần thân và bảng của Word. PDF đọc lớp văn bản theo thứ tự trang. PDF chỉ có ảnh trả `PDF_NEEDS_OCR`, PDF có mật khẩu trả `LOCKED_PDF`.

Giới hạn mỗi tệp là 5 MiB, 100.000 ký tự văn bản và tối đa 60 trang PDF. Parser chạy trong worker riêng, có giới hạn thời gian và bộ nhớ. Tệp gốc chỉ nằm trong bộ nhớ trong lúc xử lý. Trả 415 cho định dạng chưa hỗ trợ, 413 cho tệp quá dung lượng và 422 cho tệp không đọc được.
