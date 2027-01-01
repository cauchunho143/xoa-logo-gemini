# Xóa logo Gemini - Flow & Gemini

Tự xóa logo ngôi sao Gemini và nhãn "AI" ở góc dưới phải của ảnh, trên https://flow.google.com và https://gemini.google.com:

- **Tải xuống**: ảnh lưu về máy không còn logo, kể cả ảnh trong file ZIP.
- **Tải lên**: chọn file, kéo thả hoặc dán ảnh có logo thì logo được xóa trước rồi mới tải lên.

Ảnh tải xuống từ Flow và Gemini được lưu thành **JPG** (chất lượng 95%), kể cả ảnh PNG, WebP trong file ZIP. Tên file giữ nguyên, chỉ đổi đuôi thành `.jpg`. Vùng trong suốt thành nền trắng. Ảnh vốn đã là JPG và không có logo thì không bị nén lại. Muốn giữ định dạng gốc, bấm biểu tượng extension và bỏ chọn **Lưu ảnh tải xuống thành JPG**.

## Cài đặt

1. [Tải file ZIP](https://github.com/cauchunho143/xoa-logo-gemini/archive/refs/heads/main.zip) và giải nén vào một chỗ cố định, đừng xóa hay di chuyển sau khi cài.
2. Mở `chrome://extensions` và bật **Chế độ dành cho nhà phát triển**.
3. Bấm **Tải tiện ích đã giải nén** và chọn thư mục có chứa file `manifest.json`.
4. Tải lại (F5) các tab Flow và Gemini đang mở.

Bấm biểu tượng extension để bật hoặc tắt riêng từng phần: xóa khi tải xuống, xóa trước khi tải lên, lưu thành JPG.

## Cập nhật

Khi có bản mới, extension hiện thông báo và biểu tượng có chữ **MỚI** (tự kiểm tra mỗi 6 giờ và mỗi khi mở trình duyệt). Cũng có thể bấm biểu tượng rồi bấm **Kiểm tra bản mới**.

1. Bấm vào thông báo, hoặc bấm biểu tượng rồi bấm nút cập nhật màu xanh. File ZIP bản mới tự tải về.
2. Giải nén, chép tất cả file đè lên thư mục đã cài extension.
3. Bấm **Đã chép xong, tải lại extension**, rồi F5 các tab Flow và Gemini.

## Cách hoạt động

Logo ngôi sao và nhãn "AI" đều là lớp mờ đè lên ảnh. Extension tìm vị trí và cỡ logo, đo độ đậm rồi tính ngược phép trộn màu để trả lại màu gốc, sau đó dọn vệt mờ còn sót ở viền. Mọi thứ chạy bằng CPU ngay trên máy, không gửi ảnh đi đâu.

## Giới hạn

- Chỉ xóa logo nhìn thấy được, không xóa SynthID (dấu ẩn của Google).
- Chỉ xử lý ảnh PNG, JPG và WebP; không xử lý video, HEIC, GIF. Kéo thả cả thư mục thì ảnh trong đó không được xử lý.
- Ảnh đã xóa logo được lưu lại nên thông tin kèm trong file (EXIF...) không còn.
- Đây là công cụ cá nhân, không phải sản phẩm của Google. Khi đăng ảnh AI, hãy khai báo nội dung AI theo quy định của nơi đăng.
- Nếu đã cài **Flow - Tải ảnh đúng tên gốc** từ bản 1.6.0 thì không cần extension này: phần xóa logo đã có sẵn ở đó.

## Phát hành bản mới (dành cho chủ kho)

Sửa code, tăng `version` trong `manifest.json`, rồi đưa tất cả file đã sửa lên nhánh `main` trong cùng một commit.
