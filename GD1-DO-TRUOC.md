# GĐ1: đo trước khi viết bộ đọc (điều kiện 1 và 2 của GD0-KET-QUA.md)

Đo: 15/12/2026, 11:19–11:24. Anh Dũng chọn A lúc khoảng 11:18.
Phiên sau: đo lại trước khi dựa vào các số này.

## Cách làm

- Mở 3 phiên thử riêng, chat, trong workspace `gd1-bo-doc` (thư mục `D:\orca-phien-cache`): Codex, Antigravity, Claude.
  - Mỗi phiên chỉ được dặn trả lời "ok", không gọi công cụ.
- Nạp lại plugin thăm dò `gd0-tham-do`. Orca vẫn nhớ lần anh duyệt (cùng quyền, cùng mã duyệt), không hỏi lại.
- Chạy `gd0.b`, rồi gỡ plugin lúc 11:24.
- Đối chiếu độc lập: CSDL Orca ở chế độ chỉ đọc (chỉ lấy cột id), và giờ ghi tệp.

## Kết quả

| Agent | `sessionId` plugin thấy | Id gốc trong CSDL Orca | Tệp nhật ký | Kết luận |
|---|---|---|---|---|
| Codex (thử) | `01a277ed` | `01a277ed` | `~\.codex\sessions\…-01a277ed….jsonl`, ghi cách lúc đo 25 giây; có 1 sự kiện `token_count` | **Đạt**: id thẳng = id gốc, đúng tệp đang ghi |
| Antigravity (thử) | `59f24d5a` | `59f24d5a` | `agy-sessions\…\brain\59f24d5a…\transcript.jsonl`, ghi cách lúc đo 16 giây; 1 bước có token | **Đạt**, như trên |
| Claude (thử), sau `/clear` | `e6df780c` | `e6df780c`, chuỗi id dài 1 | một tệp duy nhất, có 3 lượt | **Chưa đo được** `/clear` thật (xem dưới) |

## `/clear` trong chat Orca

- Gửi `/clear` bằng `orca agent send` thì Claude nhận như **tin nhắn thường**:
  - lượt đó viết ra 408 token;
  - lượt sau đọc cache 50.617 token, nên ngữ cảnh không bị xóa;
  - không có tệp nhật ký mới, id không đổi.
- Muốn thử `/clear` thật phải bấm trên giao diện chat. Theo quy tắc không chiếm màn hình, tôi chưa làm.
- Hệ quả cho thiết kế:
  - bộ đọc phải chịu được việc một tệp chứa nhiều đoạn hội thoại;
  - id gốc có thể đổi giữa chừng;
  - plugin phải đọc lại `sessionId` ở mỗi sự kiện `agent.status.changed`, không nhớ cố định.

## Số liệu có ích cho lõi tính toán

Claude chat trong Orca ghi cache loại **1 giờ**: cả 3 lượt đều có `ephemeral_1h_input_tokens` lớn hơn 0 và `ephemeral_5m` bằng 0. Đồng hồ cache của Claude trong Orca vì vậy tính theo hạn 1 giờ, lấy từ chính nhật ký, không giả định.

## Còn lại

- Ba tab thử (Codex, Antigravity, Claude) vẫn mở trong workspace `gd1-bo-doc`. CLI không có lệnh đóng tab chat; anh có thể đóng tay.
