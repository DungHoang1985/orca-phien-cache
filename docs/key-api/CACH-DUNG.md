# Cách dùng tab Key API

Viết 18/12/2026 cho bản PR #7; cập nhật 20/12/2026 theo bố cục 4 thẻ (PR #16): **Key**, **Miễn phí**, **OpenCode**, **Nâng cao**. Tab Key API giữ key của các nhà cung cấp AI (OpenRouter, Google, Groq…) và mở một
cổng trên máy (`127.0.0.1`) để OpenCode hay script dùng các key đó, kiểu OpenAI.

Key chỉ nằm trong kho bí mật của Orca (được kho khóa của hệ điều hành bảo vệ); token nội bộ của cổng nằm trong Windows Credential Manager. Bảng chỉ hiện 4 ký tự cuối. Plugin không ghi key vào tệp hay vào nhật ký.

## Bước 1: Lấy key

1. Mở Orca, bấm tab **Key API**. Bảng mở sẵn ở thẻ **Key**.
2. Ở ô **Nhà cung cấp**, chọn nhà muốn dùng. Ví dụ: OpenRouter.
3. Bấm **Trang lấy key**. Trình duyệt mở trang của chính nhà đó.
4. Đăng nhập, tạo key mới rồi bấm nút chép key.

## Bước 2: Dán và lưu key

1. Quay lại tab Key API. Dán key vào ô **Key**.
   - Dán thừa khoảng trắng hay xuống dòng ở hai đầu cũng không sao: plugin tự cắt.
2. Ô **Nhãn** không bắt buộc. Để trống thì plugin tự đặt, ví dụ `openrouter 1`.
3. Bấm **Lưu key**. Ngay dưới nút sẽ hiện một trong hai câu:
   - **«Đã lưu key…»**: đầu thẻ Key có thêm khung key mới, key hiện dạng `…abcd`.
   - **«Chưa lưu: …»**: đọc lý do rồi làm theo. Hay gặp:
     - *Key không đúng định dạng*: chép lại nguyên key từ trang của nhà cung cấp.
     - *Key này trông như key của nhà khác*: chọn lại đúng nhà ở ô Nhà cung cấp.
     - *Kho bí mật… đã khóa*: kho khóa của hệ điều hành chưa sẵn sàng. Báo Thủy Còi.
4. Bấm **Thử key** ở khung key vừa lưu (đầu thẻ Key):
   - **ĐẠT: key dùng được**: xong.
   - **LỖI: …**: đọc lý do. Ví dụ *Key bị từ chối (401/403)* nghĩa là key sai hoặc đã bị thu hồi, cần tạo key mới.

## Bước 3: Dùng

1. Mở thẻ **OpenCode**, xem khung «Kiểm tra nhanh»:
   - «✓ Có N key dùng được» và «✓ Đường nội bộ cho OpenCode đang chạy» là đủ để dùng.
   - Dòng «!» nói việc cần làm (ví dụ thiếu token nội bộ: mở thẻ **Nâng cao**, mục «Đường nội bộ cho OpenCode», bấm **Đổi token**).
2. Làm một lần cho mỗi dự án: chép nội dung `opencode.json` ở Bước 1 của thẻ **OpenCode** vào thư mục dự án.
3. Mỗi lần dùng: chép lệnh ở Bước 2 của thẻ **OpenCode**, dán vào PowerShell tại thư mục dự án. Lệnh dùng `cong-cu/key-api/goi_cong.py` tự lấy token nội bộ, không cần chép tay; cổng khác 3101 (Cài đặt của plugin, `congKeyApi`) thì lệnh đã ghi sẵn `--cong <số cổng>`.
4. Chọn model theo một trong hai cách:
   - `chuoi:mac-dinh`: tự xoay các model đã xếp ở thẻ **Nâng cao**, mục «Thứ tự đổi model (chuỗi)»;
   - `nhà/model`, ví dụ `openrouter/nvidia/nemotron-3-ultra-550b-a55b:free`.

Địa chỉ cổng, token nội bộ và ngân sách lượt/ngày nằm ở thẻ **Nâng cao**, mục «Đường nội bộ cho OpenCode».

## Khi có lỗi

- Mọi lỗi hiện bằng câu tiếng Việt ngay chỗ anh vừa bấm.
- Nhật ký plugin ghi tên lệnh và mã kết quả (không bao giờ ghi key). Xem bằng `orca plugin logs local.phien-cache`, ví dụ `[key] key.them ok`.
