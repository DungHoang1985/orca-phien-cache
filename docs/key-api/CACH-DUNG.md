# Cách dùng tab Key API

Viết 18/12/2026 cho bản PR #7. Tab Key API giữ key của các nhà cung cấp AI (OpenRouter, Google, Groq…) và mở một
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

1. Mở thẻ **Cổng**:
   - Dòng **Cổng** phải ghi «đang nghe 127.0.0.1:<số cổng>» (mặc định 3101; đổi trong Cài đặt của plugin, mục «congKeyApi»).
   - Dòng **Token nội bộ** phải ghi «có». Nếu chưa có, bấm **Đổi token**.
2. Trong OpenCode hay script, đặt:
   - địa chỉ (base URL): `http://127.0.0.1:<số cổng>/v1` (số cổng ở thẻ **Cổng**);
   - khóa (API key): token nội bộ. Script Python đọc token bằng `cong-cu/key-api/goi_cong.py`, không cần chép tay. Cổng khác 3101 thì thêm `--cong <số cổng>` ngay sau tên script, ví dụ `python goi_cong.py --cong 4567 opencode -- opencode` (Bước 3 trên bảng đã ghi sẵn đúng số).
3. Chọn model theo một trong hai cách:
   - `chuoi:mac-dinh`: tự xoay các model đã xếp trong thẻ **Chuỗi**;
   - `nhà/model`, ví dụ `openrouter/nvidia/nemotron-3-ultra-550b-a55b:free`.

## Khi có lỗi

- Mọi lỗi hiện bằng câu tiếng Việt ngay chỗ anh vừa bấm.
- Nhật ký plugin ghi tên lệnh và mã kết quả (không bao giờ ghi key). Xem bằng `orca plugin logs local.phien-cache`, ví dụ `[key] key.them ok`.
