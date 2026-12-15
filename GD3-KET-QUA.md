# GĐ3: kết quả

Viết: 15/12/2026 13:12. Người làm: Claude (Opus 5.5) trong Orca 1.4.310. Nhánh `gd3-bang`, nối tiếp `gd2-worker`.
Phiên sau: đọc trang này, chạy lại phép kiểm trước khi làm tiếp.

Kỹ năng nên gọi: `orca-plugin-authoring`, `orchestration` (Codex review), `orca-native-chat:orca-chat-visuals` (gửi ảnh lên chat).

## Tóm tắt

**Chưa xong: chờ anh Dũng duyệt bảng.** Tiêu chí "Xong khi" của kế hoạch mục 7:

| Tiêu chí | Tình trạng |
|---|---|
| Ảnh nền sáng và nền tối cho 4 trạng thái (bình thường, không có agent, chưa nhận ra, không theo dõi được) | **Đủ**, cộng thêm trang chi tiết. Chụp lúc 13:01, cửa sổ Orca thu nhỏ theo lựa chọn A của anh |
| Anh xem và duyệt | **Chờ anh** |

Bộ ảnh 13:01 chụp **trước** lần sửa theo review. Đã chụp lại bảng thật (nền tối) lúc 13:11 sau khi sửa. Bộ 10 ảnh dữ liệu giả thì cần chụp lại.

## Đã làm

**Bảng "Phiên & cache"** (`plugin/src/panel.tsx`), thanh bên phải Orca, biểu tượng đồng hồ đo.

- **Trang tổng**, mỗi agent một dòng:
  - nhãn trạng thái: đang chạy / chờ anh / chờ duyệt / đang nghỉ;
  - nhãn cache: ấm / sắp nguội / nguội / hạn cache không rõ;
  - "dùng lại cache N%";
  - "Cache hết hạn sau …", Orca tự đếm;
  - một câu "→ nên làm gì".
- **Khung "N phiên cần chú ý"** nêu tên phiên. Cần chú ý là: sắp nguội mà không đang chạy, hoặc đang chờ anh.
- **Thứ tự** (worker):
  1. sắp nguội mà không đang chạy;
  2. chờ anh;
  3. cache đã nguội mà không đang chạy;
  4. ngữ cảnh nặng.
- **Các tình trạng không có số đều có câu giải thích:**
  - chưa nhận ra nhật ký;
  - chưa hỗ trợ loại agent;
  - nhật ký không ghi số token;
  - không theo dõi được (máy khác/WSL). Đây là tình trạng mới: worker nay liệt kê agent của workspace SSH và thư mục `\\wsl…`, nhưng không đọc tệp.
- **Trang chi tiết** (bấm một phiên):
  - đồng hồ nguội;
  - "Nên làm gì": lấy từ lõi phien-cache, bỏ lời khuyên làm ấm;
  - bảng số: trạng thái, cache, ngữ cảnh, dùng lại cache, chi phí ("chưa tính ở bản này"), model, số bước;
  - biểu đồ 30 bước, vẽ bằng `Box` theo %: xanh đọc lại cache, vàng ghi cache, đỏ đầu vào mới, kèm ô màu chú thích.
- **Không làm:** chi phí ($), vì chưa có bảng giá theo model. Bảng ghi rõ điều này.
- **Worker:**
  - `phien.chiTiet`;
  - báo `phien.doi` cho bảng khi danh sách đổi. Bảng không tự hỏi lại theo giờ.
- **Không xin quyền mới.** Bảng chạy trong hộp cát; plugin đang chạy không cần duyệt lại.

## Ảnh

- **13:01**, dữ liệu giả, 5 trạng thái × nền tối/sáng: `plugin/.orca/shots/{binh-thuong,chi-tiet,khong-co-agent,chua-nhan-ra,khong-theo-doi-duoc}-{dark,light}.png`. Chụp bằng `bash cong-cu/chup-bang.sh`, cần cửa sổ Orca thu nhỏ.
- **12:53 và 13:11**, bảng thật nền tối: `that-tong.png` (trước khi sửa), `that-tong-2.png` (sau khi sửa).
- Thư mục `.orca/` không vào Git. Ảnh đã gửi lên chat cho anh.

## Phép kiểm

- `orca plugin test plugin`: **40/40 đạt** (13:10).
- `orca plugin check plugin`: 5 kịch bản dựng không lỗi, không cảnh báo.
- `bash cong-cu/thu-ca-sai.sh plugin`: **43/43 ca cố ý sai trượt**. Gồm 9 ca của GĐ3:
  - đếm phiên đang chạy là cần chú ý;
  - sai nhãn Codex;
  - cho mở chi tiết phiên không đọc được;
  - nút trang tổng hỏng;
  - mất câu "không theo dõi được";
  - trả lời muộn ghi đè;
  - chia phần cột vượt tổng;
  - đoạn nhỏ thành 0;
  - mất câu "nên làm gì".
- Kiểm kiểu strict đạt.
- **Lỗi gặp khi làm:**
  - Hai ca cố ý sai lúc đầu "hở" vì dữ liệu thử thiếu trường hợp. Đã thêm trường hợp.
  - Một phép kiểm treo: bộ kiểm chờ yêu cầu chậm cố ý. Đã đổi cách thử.

## Phản biện giao diện (Sonnet, chỉ đọc) và Codex review, khoảng 13:02–13:05

| Điểm | Mức | Ai nêu | Xử lý |
|---|---|---|---|
| Trả lời chi tiết về muộn của phiên cũ ghi đè phiên đang chọn | nặng | Codex | Chỉ nhận nếu vẫn đang chọn phiên đó |
| Chi phí không có, không nói rõ | nặng | phản biện | Ghi rõ "chưa tính ở bản này" ở cuối trang tổng và trong bảng số |
| "Nên làm gì" chỉ ở trang chi tiết; khung chú ý không nêu phiên | nặng | phản biện | Mỗi dòng có câu "→ …"; khung nêu tên phiên |
| "Xong lượt" cạnh "cache nguội" gây hiểu lầm | nặng | phản biện | Đổi thành "đang nghỉ"; phiên nguội mà không chạy xếp trên phiên ấm |
| Lỗi tải danh sách bị che khi đã có số cũ | vừa | Codex | Thêm khung "Số liệu có thể đã cũ" |
| Phần trăm từng đoạn làm tròn riêng, tổng lệch; đoạn nhỏ thành vạch không đọc được | vừa | cả hai | `chiaPhan`: tổng không vượt, đoạn khác 0 ít nhất 2% |
| Chú thích màu dùng Badge, dễ tưởng là nút | vừa | phản biện | Ô màu cùng kiểu với cột, kèm chữ "rẻ/đắt" và câu "phần đỏ càng dài càng tốn" |
| Thuật ngữ khó | vừa | phản biện | "không đếm ngược" → "hạn cache không rõ"; "trúng" → "dùng lại cache"; thêm đơn vị "token"; viết lại chú thích cuối |
| Chữ bị cắt | nhẹ | cả hai | Tỷ lệ thành nhãn riêng; câu WSL ngắn lại |

**Chưa làm, ghi lại:**
- Độ tương phản chữ trên nhãn đỏ ở nền tối là kiểu của Orca, plugin không chỉnh được.
- Claude không có số cửa sổ ngữ cảnh trong nhật ký, nên chưa hiện "% đầy". Cần bảng cửa sổ theo model (cùng việc với bảng giá).
- Phép kiểm riêng cho mẫu đường WSL.
