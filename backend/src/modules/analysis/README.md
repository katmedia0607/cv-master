# Kiểm tra ATS, so khớp JD và lịch sử

| API dưới `/api/v1` | Kết quả |
| --- | --- |
| `POST /audits/preview`, `POST /jd-matches/preview` | Tính điểm và bằng chứng cho văn bản hoặc CV nháp, không ghi lịch sử. |
| `POST /audits`, `POST /jd-matches` | Dùng session và CSRF. Ghi nguồn đầu vào, JD, phiên bản bộ quy tắc và kết quả vào lịch sử tài khoản. |
| `GET /analysis-runs` | Tối đa 30 lần phân tích gần nhất của tài khoản. |
| `GET /analysis-runs/:id` | Đầu vào và kết quả tại thời điểm phân tích. |

Body gồm `source` và, khi so khớp, `jd`. Nguồn `{type:"text",text}` là văn bản dán. Nguồn `import` nhận thêm tên tệp. Nguồn `draft` chứa `cvData`. Với CV đã lưu, nguồn `saved` mang `base: {id,version}` để backend đọc đúng phiên bản của chủ sở hữu. Nháp sửa từ CV đã lưu cũng có thể mang `base`. Mỗi lượt chạy có mã băm SHA-256 của nội dung và JD.

Bộ quy tắc `cv-master-1` lấy trung bình bốn điểm ATS: cấu trúc và liên hệ, số liệu trong kinh nghiệm, động từ hành động và trình bày. Kết quả kèm số đếm và trích đoạn. Đề xuất tự áp dụng chỉ chỉnh cách viết và giữ nguyên dữ kiện. Mỗi đề xuất trỏ tới trường cụ thể hoặc vị trí ký tự trong đầu vào. Giao diện đối chiếu đầu vào và phiên bản CV trước khi áp dụng.

Điểm JD bằng số kỹ năng khớp chia cho số kỹ năng trong JD mà từ điển nhận diện được. Kết quả kèm trích đoạn trong JD và CV. Nếu từ điển không nhận diện được kỹ năng nào, `score` là `null`. Điểm phục vụ đối chiếu nội dung theo quy tắc của đồ án.
