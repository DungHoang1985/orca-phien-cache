# GĐ1: kết quả

Viết: 15/12/2026, khoảng 11:30; sửa sau phản biện và Codex review lúc khoảng 11:38. Người làm: Claude (Opus 5.5) trong Orca 1.4.310. Nhánh `gd1-bo-doc`, nối tiếp nhánh `gd0-tham-do`.
Phiên sau: đọc trang này và `GD1-DO-TRUOC.md`, chạy lại phép kiểm trước khi làm tiếp.

Kỹ năng nên gọi: `orca-plugin-authoring`, `orchestration` (khi gọi Codex review).

## Tóm tắt

**Đạt tiêu chí "Xong khi" của GĐ1** (kế hoạch mục 7), với giới hạn nói rõ dưới đây. Mẫu là nhật ký thật đã làm sạch, **mỗi loại agent chỉ một phiên**.
- **Số token, tỷ lệ cache, ngữ cảnh:** bộ đọc TypeScript cho cùng số với đáp án Python.
  - Đáp án Python **độc lập về cách cài, không độc lập về quy tắc**: cùng người viết, cùng các giả định đã đo.
  - Nên nó bắt được lỗi cài đặt, không bắt được giả định sai.
  - Các giả định chưa kiểm được ghi ở mục "Giới hạn".
- **Ca cố ý sai:** 22/22 làm phép kiểm trượt (lúc đầu 8 ca; thêm 14 ca sau review). Mỗi ca chạy trên bản sao tạm.
- **Phép kiểm:** 25/25 đạt.

| Việc | Ở đâu |
|---|---|
| Plugin thật | `plugin/` (mã `phien-cache`, tên "Phiên & cache"). Chưa có bảng, chưa xin quyền nào; worker để trống, làm ở GĐ2 |
| Mô hình chung `Buoc`, `Phien`, `HanCache` | `plugin/src/model.ts` |
| Ba bộ đọc | `plugin/src/adapters/{claude,codex,antigravity}.ts` |
| Đọc tăng dần: nhớ vị trí, bỏ dòng ghi dở, đọc lại khi tệp bị cắt | `plugin/src/doc-tang.ts` |
| Lõi tính toán chép từ phien-cache 0.6.0 | `plugin/src/core/logic.ts`, `insights.ts`, `view.ts`: chép nguyên, chỉ đổi đường import. `dinh-dang.ts`: các hàm định dạng tách từ `charts.ts`. `tu-phien.ts`: dựng `View` từ `Phien` |
| Máy kiểm riêng tư | `plugin/src/kiem-rieng-tu.ts`: cấm các trường `content`, `thinking`, `text`, `title`…; chuỗi chỉ được nằm ở các trường kỹ thuật |
| Mẫu đã làm sạch | `plugin/mau/*.jsonl`, làm bằng `cong-cu/lam-sach-mau.py`: chỉ giữ các trường trong danh sách cho phép |
| Đáp án độc lập | `plugin/mau/dap-an.json`, tính bằng `cong-cu/dap-an.py` |
| Ca cố ý sai | `cong-cu/thu-ca-sai.sh`: mỗi ca chạy trên bản sao tạm |
| Kiểm kiểu | `cong-cu/kiem-kieu/` (TypeScript 5.9 strict), để ngoài plugin cho khỏi vượt giới hạn 2.000 tệp |

## Số đo trên mẫu (15/12/2026 khoảng 11:25)

Đáp án Python và bộ đọc TypeScript cho cùng số:

| Mẫu (nguồn thật) | Số bước | Mới | Đọc cache | Ghi cache | Viết ra | Ngữ cảnh cuối | Trúng cache |
|---|---|---|---|---|---|---|---|
| `claude.jsonl` (600 dòng cuối của một phiên Claude trong Orca) | 42 | 92 | 10.278.553 | 72.424 | 44.976 | 283.205 | 99,3% |
| `claude-agent-con.jsonl` (agent con, `isSidechain`) | 0 | | | | | | |
| `codex.jsonl` (phiên Codex dài nhất trên máy) | 35 | 102.855 | 2.298.368 | 0 | 21.396 | 106.388 | 95,7% |
| `antigravity.jsonl` | 49 | 252.369 | 4.964.989 | 0 | 62.168 | 212.890 | 95,2% |
| `antigravity-khong-so.jsonl` (có bước, không có số) | không có dữ liệu | | | | | | |

Chỗ dễ đếm sai, đã có phép kiểm chặn:
- **Claude:** mẫu có 108 dòng có `usage` nhưng chỉ 42 lượt gọi thật. Không khử trùng thì đếm gấp 2,6 lần.
- **Codex:** `input_tokens` đã gồm phần đọc cache, nên đầu vào mới = `input − cached`. Chỉ dùng `last_token_usage`, không dùng số cộng dồn.
- **Antigravity:** `input_tokens` KHÔNG gồm phần đọc cache (đo trên 1.088 tệp, xem `plugin/src/adapters/antigravity.ts`). Tệp không có số thì báo "không có dữ liệu", không ghi 0.

## Phép kiểm

- `orca plugin test plugin`: **25/25 đạt** (15/12/2026 khoảng 11:37), gồm `bo-doc.test.ts` (mẫu thật) và `bien.test.ts` (ca biên tự dựng).
- `orca plugin validate plugin` và `orca plugin check plugin`: hợp lệ.
- Kiểm kiểu (`tsc` strict): đạt. Ca cố ý sai (gán chuỗi cho số) trượt.
- `bash cong-cu/thu-ca-sai.sh plugin`: **22/22 ca cố ý sai trượt đúng**. 8 ca đầu:

| # | Ca cố ý sai |
|---|---|
| 1 | Claude không khử trùng `requestId` |
| 2 | Claude tính cả agent con |
| 3 | Nhận dòng ghi dở |
| 4 | Antigravity không có số mà coi là 0 |
| 5 | Codex dùng số cộng dồn |
| 6 | Codex không trừ phần đọc cache |
| 7 | Mẫu còn sót nội dung hội thoại |
| 8 | Không phát hiện tệp bị cắt ngắn |

## Điều kiện từ GĐ0 (GD0-KET-QUA.md, mục "Điều kiện bắt buộc khi vào GĐ1")

| # | Điều kiện | Tình trạng |
|---|---|---|
| 1 | Đo Codex và Antigravity đang chạy | **Đạt**: id thẳng = id gốc, đúng tệp đang ghi (`GD1-DO-TRUOC.md`) |
| 2 | Claude sau `/clear` | **Chưa đo được**: `/clear` gửi bằng `orca agent send` chỉ là tin thường. Muốn thử phải bấm trên giao diện |
| 3 | Kiểm riêng tư các trường nội dung; phép kiểm không đụng CSDL thật | **Đạt**: plugin thật không dùng CSDL nội bộ |
| 4 | Khử trùng `requestId` thật, bỏ `isSidechain`, đếm Antigravity theo dạng dòng thật | **Đạt** |
| 5 | Phiên `done` không có `sessionId` hiện "chưa nhận ra" | Việc của worker, GĐ2 |
| 6 | Màu cột `Box` | GĐ3 |
| 7 | Không xin `history:read` | **Đạt**: plugin hiện không xin quyền nào |
| 8 | Kiểm cấu trúc CSDL nội bộ | Không áp dụng: không dùng CSDL |
| 9 | Đếm Codex theo dạng đã xác minh, bỏ `token_count` lặp | **Có phép kiểm trên dữ liệu tự dựng.** Trên 90 sự kiện thật **chưa gặp bản lặp nào**, nên chưa quan sát được trên dữ liệu thật |

## Giới hạn, việc để GĐ2

- `isPaused` (vừa nén hội thoại hay đổi model) chưa suy từ nhật ký: đang để false.
- Chưa có bảng giá theo model, nên chưa có số $.
- Codex: chưa rõ `cache_write_input_tokens` có nằm trong `input_tokens` không. Mọi mẫu đều bằng 0; đang cộng riêng.
- Codex đọc từ đuôi tệp thì chưa biết model cho tới `turn_context` kế tiếp.
- Lõi `logic.ts` còn nguyên phần luật làm ấm; chỉ dùng ở GĐ5.
- Ba tab thử trong workspace `gd1-bo-doc` vẫn mở.

## Phản biện (Sonnet, chỉ đọc) và Codex review PR #2, khoảng 11:30–11:33

Cả hai đều kết luận: trang lúc đầu nói quá tay, và có lỗi biên chưa phủ. Đã xử lý như sau.

**Lỗi thật, đã sửa, có phép kiểm và ca cố ý sai:**

| Lỗi | Ai bắt |
|---|---|
| Đọc tăng dần cắt giữa ký tự UTF-8 nhiều byte thì lệch vị trí. Nay mọi phép tính vị trí làm trên byte | Codex, mức nặng |
| Tệp bị ghi lại cùng cỡ hoặc lớn hơn không nhận ra. Nay so thêm 32 byte ngay trước vị trí đã nhớ | Codex |
| Codex bỏ nhầm bước cùng tổng cộng dồn mà số từng lượt khác. Nay so cả hai | Codex |
| Codex và Antigravity không có khóa, nên đọc lại rồi gộp sẽ nhân đôi bước. Nay có khóa | Phản biện |
| Đáp án Python gộp nhầm các dòng Claude thiếu `requestId` | Codex |
| Máy kiểm riêng tư bỏ sót chuỗi ở gốc, và cho qua chữ tự do trong các trường kỹ thuật. Nay chuỗi ở trường kỹ thuật không được có khoảng trắng và dài tối đa 80 ký tự | Codex |

**Ca cố ý sai bổ sung**, theo danh sách phản biện nêu:
- Codex: bỏ bản lặp; chặn phần đọc cache không vượt đầu vào; cửa sổ ngữ cảnh;
- Claude: bỏ dòng `<synthetic>`; nhãn cache 1h/5m; sắp xếp theo giờ;
- Antigravity: `input` không gồm phần đọc cache;
- gộp bước: thay bản cùng khóa; giới hạn 200 bước;
- đọc tăng dần: UTF-8; ghi lại;
- máy kiểm riêng tư: hai ca.

**Đã đo, giả định đúng** (phản biện đo trên 150 phiên Claude, 1.088 tệp Antigravity, 20 tệp Codex):
- 0/21.703 `requestId` có số khác nhau giữa các dòng;
- mọi dòng Claude đều có giờ;
- Codex: `cached ≤ input` ở mọi dòng;
- 28 dòng lỗi API của Claude đều mang model `<synthetic>`, nên đã bị bỏ. Tôi đo lại, không phải lỗi.

**Giả định CHƯA kiểm, ghi rõ trong mã:**
- Codex: `cache_write_input_tokens` có nằm trong `input_tokens` không (mọi sự kiện thật bằng 0);
- Antigravity: `CHECKPOINT` (201 so với 47.880 bước) có phải một lần gọi model thật không;
- Claude: tổng chưa đối chiếu với số của Anthropic (`/cost`).

**Quyết định thiết kế**, theo phản biện mục 5: khử trùng Claude **theo từng phiên**.
- Có 31 `requestId` xuất hiện ở nhiều tệp, do phiên resume hoặc fork chép lại lịch sử.
- Plugin hiện số từng phiên, nên không đếm đôi.
- Nếu sau này cộng nhiều phiên, phải khử chéo tệp.

**Việc của GĐ2** (worker):
- khi `docLai` thì đặt lại `NhoCodex` và thay toàn bộ bước;
- `/clear` thật vẫn chưa đo được.
