# Cách dùng tab Key API

Viết 18/12/2026 cho bản PR #7; cập nhật 20/12/2026 theo bố cục 4 thẻ (PR #16): **Key**, **Miễn phí**, **OpenCode**, **Nâng cao**. Tab Key API giữ key của các nhà cung cấp AI (OpenRouter, Google, Groq…) và mở một
cổng trên máy (`127.0.0.1`) để OpenCode hay script dùng các key đó, kiểu OpenAI.

Key chỉ nằm trong kho bí mật của Orca (được kho khóa của hệ điều hành bảo vệ); token nội bộ của cổng nằm trong Windows Credential Manager. Bảng chỉ hiện 4 ký tự cuối. Plugin không ghi key vào tệp hay vào nhật ký.

## Bước 1–3: Thêm key (trình hướng dẫn ở thẻ Key)

Cập nhật 20/12/2026 theo trình hướng dẫn 3 bước (bước 3 của DE-XUAT.md §6).

1. Mở Orca, bấm tab **Key API**. Bảng mở sẵn ở thẻ **Key**, khung «Thêm key — bước 1/3: chọn nơi lấy key».
2. **Chọn nơi lấy key.** Mỗi nhà có một câu lợi ích và huy hiệu thẻ ngân hàng. Ba nhà «Nên chọn» (miễn phí lâu dài, không cần thẻ) đứng đầu; nhà khác nằm trong «Các nhà khác». Bấm **Chọn …**.
3. **Lấy key trên trang của họ.** Khung bước 2 ghi 3–4 việc cần làm trên trang của nhà đó. Bấm **Mở trang lấy key**, đăng nhập, tạo key, bấm nút chép key. Xong thì bấm **Đã chép key, sang bước dán**.
4. **Dán key, bấm «Kiểm và lưu».** Dán thừa khoảng trắng hay xuống dòng ở hai đầu cũng không sao: plugin tự cắt. Plugin lưu key rồi kiểm ngay với nhà cung cấp. Ngay dưới nút hiện một câu:
   - **«Dùng được. Đã lưu vào kho bí mật mã hóa của Orca…»**: xong. Đầu thẻ Key có thêm khung key mới, key hiện dạng `…abcd`.
   - **«Đã lưu. Nhà này không cho thử key trước…»**: nhà không có cách kiểm key mà không tốn lượt; chỉ biết key tốt hay không ở lần dùng đầu tiên. Khung key hiện **Chưa kiểm** (chưa tính vào số key dùng được) cho tới khi nhà xác thực key.
   - **«Đã lưu, nhưng … từ chối key này. Key bị từ chối. Nếu là key Google vừa tạo, đợi 1–2 phút rồi bấm «Thử key»; nếu vẫn bị từ chối thì key sai hoặc đã bị thu hồi: bấm «Xóa key» rồi thêm key mới.»»** (nhà trả 401, hay 400/403 mà nhà nói rõ key sai, ví dụ «API key not valid»): plugin GIỮ key, không tự xóa, không tự tắt. Trong lúc cổng cho key nghỉ (lần đầu 5 phút), khung key hiện nhãn đỏ **Bị từ chối** kèm nút **Xóa key**; hết giờ nghỉ thì khung đổi thành **Chờ thử lại** (vàng) và nút **Xóa key** nằm trong «Xem chi tiết». Chỉ khi anh bấm (rồi bấm **Xác nhận xóa**) key mới bị xóa. Key sai thì xóa rồi tạo key mới trên trang của nhà (nhiều trang chỉ hiện key một lần).
   - **«Đã lưu, nhưng … chặn yêu cầu kiểm key. Nhà cung cấp chặn yêu cầu (mã 403 hoặc 400) nhưng không nói key sai…»** (ví dụ tài khoản bị giới hạn theo vùng, key thiếu quyền): plugin GIỮ key và vẫn bật, KHÔNG bảo xóa. Mở trang của nhà cung cấp, kiểm quyền của key và vùng của tài khoản; xong thì bấm **Thử key**. Chỉ xóa key khi nhà nói rõ key sai.
   - Sau một lần bị từ chối, bấm **Thử key** mà ĐẠT thì câu dưới nút «Kiểm và lưu» đổi theo (không còn bảo xóa key vừa đạt).
   - **«Đã lưu, nhưng chưa kiểm được: …»**: lỗi mạng hay nhà đang bận. Bấm **Thử key** ở khung key sau ít phút.
   - **«Chưa lưu: …»** (lỗi khác): đọc lý do rồi làm theo. Mã lỗi để báo khi nhờ hỗ trợ nằm trong «Xem chi tiết».
5. Key không có phần đầu quen của nhà đã chọn (hay nhà không có dạng key riêng, kể cả nhà tự nhập): bảng hỏi **«Gửi key tới <tên máy>?»** và nút «Kiểm và lưu» chỉ bật sau khi anh đánh dấu **Tôi chắc: gửi key tới <tên máy>**. Chưa xác nhận thì key không được gửi đi đâu (worker cũng từ chối).
   - Mỗi key chỉ được gửi tới đúng địa chỉ (tên máy) bảng hiện lúc anh dán key. Nếu địa chỉ của nhà đổi trong lúc đó (ví dụ anh xóa rồi thêm lại «Nhà khác» với tên miền khác), bảng xóa key nháp và báo; dán lại key sau khi xem địa chỉ mới.
   - Key lưu từ bản cũ chưa có xác nhận nơi nhận: đầu thẻ **Key** có khung vàng «… key lưu từ bản cũ chưa xác nhận nơi nhận», mỗi nhà một nút **Xác nhận: gửi … key <Nhà> tới <tên máy>**. Chưa bấm thì các key đó không được gửi đi (OpenCode nhận lỗi «chưa xác nhận nơi nhận»). Ngoại lệ: key mà plugin không còn đủ dữ liệu để biết nơi nhận (nhà tự nhập đã bị xóa khỏi «Nhà khác», hay key Cloudflare thiếu Account ID) không có nút xác nhận; khung key hiện nhãn đỏ **Cần bạn xử lý** kèm lý do: xóa key rồi lưu lại.
   - Key Google vừa tạo có thể cần 1–2 phút để kích hoạt nên 401 lúc đầu: câu báo như mọi 401 ở trên. Đợi 1–2 phút rồi bấm **Thử key** ở khung key; vẫn bị từ chối thì key sai hoặc đã bị thu hồi: bấm **Xóa key**. Plugin không tự kiểm lại, không tự xóa.
6. Key trông như của nhà khác (ví dụ chọn Groq mà dán key bắt đầu `sk-or-`): bảng hỏi **«Key này của OpenRouter. Lưu vào OpenRouter?»** và chưa gửi key đi đâu. Bấm **Lưu vào OpenRouter**, hoặc **Xóa ô key** để dán key khác.
7. Tên gợi nhớ (để trống thì plugin tự đặt, ví dụ `openrouter 1`) và «Dự án chung hạn mức» nằm trong «Tùy chọn thêm». Cloudflare có thêm ô Account ID (32 ký tự); nút «Kiểm và lưu» chỉ bật khi ô này đủ.
8. Thêm key nhà khác: bấm **Thêm key khác**.

## Dùng với OpenCode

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
