# Ảnh thật bước 1 tab Key API

Ảnh chụp bằng `orca plugin shot plugin --panel key-api --scenario <cảnh> --width <rộng>`, dữ liệu giả lấy từ `plugin/src/key-api/panel.check.ts` (không có key thật, không có cửa sổ hay hội thoại của anh Dũng).

| Tệp | Cảnh | Rộng |
| --- | --- | --- |
| `key-360.png`, `key-720.png` | `key` (một key dùng được, ba key đỏ) | 360, 720 px |
| `key-xanh-360.png`, `key-xanh-720.png` | `key-xanh` (mọi key dùng được) | 360, 720 px |
| `key-rong-360.png`, `key-rong-720.png` | `key-rong` (chưa có key) | 360, 720 px |
| `key-loi-kho-360.png`, `key-loi-kho-720.png` | `key-loi-kho` (kho key bị khóa) | 360, 720 px |

Key nằm trong kho bí mật của Orca; chỉ token nội bộ của cổng nằm trong Windows Credential Manager.

**Trạng thái (19/12/2026):** ảnh chụp ở commit `19d7a4b`, CHƯA phản ánh chữ mới của các commit sau (huy hiệu «Chờ thử lại», dòng «Hôm nay đã dùng N lượt.» ở key xanh, câu tổng nhắc thiếu token, link dạng chữ cho nhà tự nhập). Cần chụp lại cả 8 ảnh khi anh Dũng thu nhỏ Orca, xem từng ảnh trước khi commit.
