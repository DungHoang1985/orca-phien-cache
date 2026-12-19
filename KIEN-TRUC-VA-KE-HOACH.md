# Plugin "Phiên & cache" cho Orca: kiến trúc và kế hoạch

Lập: 15/12/2026. Trạng thái: **bản đề xuất, chưa viết mã**. Phiên sau đọc tệp này, rồi kiểm lại trạng thái thật trước khi làm tiếp. Các số đo ghi ở đây đo ngày 15/12/2026.

Kỹ năng nên gọi: `orca-plugin-authoring` (lấy bằng `orca skills get orca-plugin-authoring`). Khi chạm phần làm ấm thì gọi thêm một tác tử phản biện.

## 1. Mục tiêu

Một plugin Orca duy nhất theo dõi **mọi agent đang chạy trong Orca**: Claude Code, Codex, Antigravity, sau này thêm agent khác. Mỗi phiên cho biết:
- cache còn bao lâu hoặc còn tốt không;
- ngữ cảnh đầy tới đâu;
- chi phí ước tính;
- nên làm gì.

Có thêm phần tự làm ấm cache, **để tắt sẵn** theo quyết định của anh ngày 02/12/2026.

Bảng nhìn trước tiên là **bảng tổng các agent**, xếp phiên cần chú ý lên đầu. Đây là phần mà hai bản gốc đều không có, vì mỗi bản chỉ xem được một phiên.

## 2. Hai bản gốc (đã đọc ngày 15/12/2026)

| | Bản Antigravity (gốc) | Bản Claude desktop (phien-cache 0.6.0) |
|---|---|---|
| Nơi để | `D:\download\antigravity-session-analytics-main\...`, cài ở `~\.gemini\config\plugins\antigravity-session-analytics` | `%USERPROFILE%\.claude\mods\phien-cache\`, hồ sơ đầy đủ ở `BAN-GIAO.md` |
| Tác giả | kho `kninrin-droid`, LICENSE ghi bản quyền "kindeptrai", giấy phép MIT. Chỉ lấy ý tưởng (đọc `transcript.jsonl`, cache theo `mtime:size`), không chép mã. Nếu chép đoạn mã nào thì kèm LICENSE gốc. | anh Dũng và Claude |
| Đọc gì | `transcript.jsonl` của đúng phiên đang mở, cache theo `mtime:size` | sự kiện của app (`session.usage`, `turn.step`) |
| Có gì | điểm 0–100, chi phí USD/VNĐ, biểu đồ cột chồng, từng bước, xuất CSV | đồng hồ cache, "Nên làm gì", chi phí ròng, hạn mức gói, tự làm ấm (tắt sẵn) kèm tự kiểm, đặt tên phiên |
| Bài học giữ lại | đọc tệp nhật ký, chỉ đọc, không quét nền | một nguồn số liệu cho mọi chỗ hiển thị (`cacheNow`, `ctxLevel`, `hitNow`); luật làm ấm (mục 6); 52 phép kiểm |

Không sao chép nguyên giao diện bản Antigravity (anh đã dặn ngày 02/12). Lấy **logic** của phien-cache làm lõi.

## 3. Dữ liệu từng agent (đo trên máy ngày 15/12/2026)

| Agent | Tệp nhật ký | Trường dùng được | Hạn cache |
|---|---|---|---|
| Claude Code | `~\.claude\projects\<thư mục dự án>\<sessionId>.jsonl` | `usage`: `input_tokens`, `cache_read_input_tokens`, `cache_creation.ephemeral_5m/1h_input_tokens`, `output_tokens`, model | **Biết chắc**: 5 phút hoặc 1 giờ, tùy loại ghi. Đếm ngược được. |
| Codex | `~\.codex\sessions\YYYY\MM\DD\rollout-…-<id>.jsonl`, sự kiện `token_count` | `input_tokens`, `cached_input_tokens`, `output_tokens`, `model_context_window`, `rate_limits` (% đã dùng, giờ đặt lại) | **Không công bố** chắc chắn: chỉ ước lượng, ghi rõ "ước lượng". |
| Antigravity | hai nơi: `~\.gemini\antigravity(-cli)\brain\<id>\.system_generated\logs\transcript.jsonl`, và các phiên Orca mở: `%APPDATA%\orca\agy-sessions\<ô>\brain\<id>\...\transcript.jsonl` | mỗi bước: `model`, `input_tokens`, `cache_read_tokens`, `output_tokens`, `created_at` | Gemini cache **ngầm**, không điều khiển được: chỉ đo tỷ lệ trúng cache, **không đếm ngược, không làm ấm**. |

Orca cũng cho plugin biết agent nào đang chạy: `agents.list` và sự kiện `agent.status.changed` trả loại agent, trạng thái (`working/waiting/blocked/done`), `sessionId`, tiêu đề, workspace.

**Chưa kiểm, và đã có dấu hiệu không khớp** (phản biện 15/12): `sessionId` của Orca (ví dụ `b67de5d3…`) **không** trùng tên tệp nhật ký Claude. Thư mục `agy-sessions\<ô>` có dạng UUID thứ hai trong `paneKey`, không phải `sessionId`. Một phiên chat Orca giữ id qua `/clear`, nên có thể ứng với nhiều tệp nhật ký. Vì vậy cần một **bộ ghép** riêng (mục 4), không được coi `sessionId` là tên tệp.

Các chỗ dễ đếm sai, đã đo:
- **Claude:** một lời đáp ghi nhiều dòng cùng `requestId`. Một tệp thật có 448 dòng `assistant` nhưng chỉ 265 `requestId`, cộng thẳng sẽ sai khoảng 1,7 lần. Phải khử trùng theo `requestId`. Agent con ghi ở `<phiên>\subagents\agent-*.jsonl` và có cờ `isSidechain`.
- **Codex:** có cả `total_token_usage` (cộng dồn) và `last_token_usage` (từng lượt), chỉ dùng loại sau. `input_tokens` có thể đã gồm phần đọc cache: phải chuẩn hóa và kiểm trên mẫu. Có phiên con (`parent_thread_id`). Pane do Orca quản lý tài khoản có thể ghi ở `%APPDATA%\orca\codex-runtime-home` thay vì `~\.codex`.
- **Antigravity:** có ba thư mục (`antigravity`, `antigravity-cli`, `antigravity-ide`) cộng `agy-sessions` của Orca. 825/1.083 tệp có số token, còn lại ghi "không có dữ liệu", không ghi 0.
- **Agent chạy trong WSL hoặc qua SSH:** nhật ký không nằm trên ổ Windows, hiện "không theo dõi được".

## 4. Kiến trúc

```
orca-plugin.json  (execution: trusted-worker)
│
├─ worker  src/worker.ts  ── chạy ngầm trong Orca, 1 tiến trình
│   ├─ Danh bạ agent: agents.list + agent.status.changed (+ workspace.list)
│   ├─ Bộ đọc (adapter) theo loại agent      src/adapters/{claude,codex,antigravity}.ts
│   │     sessionId → tìm tệp nhật ký → đọc phần mới thêm → các "bước" chung
│   ├─ Lõi tính toán (thuần, chuyển từ phien-cache)  src/core/{logic,insights}.ts
│   │     cacheNow, ctxLevel, hitNow, nextCost, insights, giá theo model
│   ├─ Thanh trạng thái: "3 ấm · 1 sắp nguội · 1 nguội"   statusBar.update
│   ├─ Nhắc việc: cache Claude sắp nguội mà agent đang chờ anh  notifications.show
│   └─ (Tắt sẵn) Bộ làm ấm   src/warm/  — xem mục 6
│
└─ bảng bên  src/panel.tsx  (components, không DOM)
    ├─ Trang tổng: mỗi agent một dòng (loại, workspace, trạng thái, cache, ngữ cảnh, $)
    └─ Trang chi tiết một phiên: chuyển từ pane.tsx của phien-cache
       bảng hỏi worker qua plugin.request
```

**Mô hình dữ liệu chung**, mọi agent quy về một dạng:
- `Buoc`: giờ, model, đầu vào mới, đọc cache, ghi cache (kèm loại 5m/1h nếu có), viết ra, ngữ cảnh.
- `Phien`: agent, sessionId, tiêu đề, workspace, trạng thái Orca, `hanCache` (`chac` / `uoc-luong` / `khong-dieu-khien`), các bước.

Lõi tính toán chỉ làm việc trên dạng chung này. Mỗi bộ đọc chỉ lo phần dịch từ tệp của agent sang dạng chung. Thêm agent mới chỉ cần viết thêm một bộ đọc.

**Bộ ghép phiên Orca → tệp nhật ký** (phần rủi ro nhất, làm và kiểm ở GĐ0):
- Thử theo thứ tự: id Orca đưa ra nếu có trùng; thư mục làm việc (`cwd`) + giờ ghi gần nhất + giờ agent đổi trạng thái; với Codex thì thêm `session_id` trong `session_meta`.
- Ghép không chắc thì hiện "chưa nhận ra nhật ký", **không đoán**.
- Khử trùng theo tệp nhật ký, không theo pane, vì một phiên resume có thể có hai pane trỏ cùng tệp.

**Đọc tệp tiết kiệm** (máy có 1.659 tệp Claude, tổng 4,1 GB, tệp lớn nhất 131 MB):
- Lần đầu gặp một tệp thì đọc **ngược từ cuối** tới đủ 200 bước, không đọc cả tệp.
- Bỏ dòng cuối chưa có dấu xuống dòng. Tệp nhỏ đi so với vị trí đã nhớ thì đọc lại.
- Nhớ vị trí đã đọc của từng tệp, mỗi lần chỉ đọc phần mới thêm.
- Chỉ đọc khi tệp đổi `mtime:size` (học từ bản Antigravity).
- Chỉ theo dõi phiên đang có trong `agents.list`; phiên đã `done` quá 2 giờ thì thôi theo.
- Giới hạn 200 bước mỗi phiên, giống phien-cache.

**Nguyên tắc cứng:**
- Chỉ đọc nhật ký, không sửa tệp nào của agent.
- Không dùng mạng.
- Không chạy cửa sổ nào.
- Theo dõi không tốn lượt gọi model.
- **Riêng tư:** nhật ký chứa toàn bộ hội thoại, kể cả bí mật từng dán vào. Plugin chỉ lấy trường số và model. Không ghi nội dung hội thoại vào `storage`, nhật ký plugin hay thông báo. Không đưa tiêu đề phiên vào thông báo hệ thống, vì tiêu đề có thể là đầu câu hỏi đầu tiên. Có phép kiểm quét dữ liệu kiểm và `storage` để chắc không có trường `content`, `thinking`, `text`.
- Cờ "đã nhắc", "đã làm ấm" lưu trong `storage`, không để trong bộ nhớ, vì worker khởi động lại mỗi lần lưu mã hay mở lại Orca.
- Giá theo model để trong một tệp riêng, có ngày lấy giá, hiện nhãn "ước tính theo bảng giá ngày …".
- Codex chỉ hiện tỷ lệ trúng cache, **không đếm ngược và không nhắc "sắp nguội"**, vì hạn cache không công bố.
- **Phương án B**, nếu GĐ0 cho thấy worker không đọc được tệp ngoài thư mục plugin: chỉ còn bảng trạng thái agent cộng số token tổng từ `agent.listSessions`. Mất toàn bộ phần cache, ngữ cảnh, chi phí. Khi đó dừng lại hỏi anh có làm tiếp không.

## 5. Quyền plugin xin (anh phải duyệt khi cài)

| Quyền | Để làm gì |
|---|---|
| `agent:read` | biết agent nào chạy, trạng thái |
| `workspace:read` | tên workspace, dự án |
| `storage:own`, `settings:own` | nhớ cài đặt, kết quả tự kiểm |
| `notifications:show` | nhắc cache sắp nguội |
| `history:read` (tùy chọn) | ghép tiêu đề, số token của phiên cũ |
| (không xin) `terminal:send`, `agent:launch` | Không có giai đoạn 5 thì tệp khai báo **không được có** hai quyền này. Phép kiểm đọc `orca plugin inspect` sẽ trượt nếu thấy chúng. |

## 6. Làm ấm cache (tắt sẵn, giai đoạn cuối, phải phản biện trước)

Chỉ áp cho **Claude Code**, vì chỉ Claude có hạn cache biết chắc. Codex và Antigravity không làm ấm.

Giữ nguyên các luật của phien-cache:
- tắt sẵn mọi phiên;
- không làm khi agent đang `working`;
- không làm khi cache đã nguội, vừa nén hội thoại hay vừa đổi model;
- có ngưỡng ngữ cảnh và thời gian nghỉ tối đa;
- **chưa tự kiểm đạt thì mỗi lần nghỉ chỉ làm ấm một lần**;
- trượt cache hoặc lỗi 3 lần thì tự tắt.

**Rủi ro mới, riêng của Orca, nặng nhất của cả kế hoạch:**
- Trong Claude desktop, lượt làm ấm là một nhánh phụ, không vào hội thoại chính.
- Trong Orca, plugin **không có hàm nào** gửi tin vào agent dạng chat. Các agent Orca mở bằng `orca agent launch`, như Claude chủ trì, đều là dạng chat.
  - `terminal.sendText` chỉ gõ được vào agent chạy trong terminal.
  - `orca agent send` chỉ nhận agent chat, và plugin chỉ gọi được nó bằng cách tự chạy chương trình `orca`. Tài liệu không nói cách này có được phép không.
- Dù đi đường nào, tin làm ấm cũng **thành một tin nhắn thật trong hội thoại**, và agent sẽ đọc rồi làm theo.
- Không có cách nào nhận ra chắc chắn phiên nào đang điều phối. Trường `task` chỉ có ở agent **được giao** việc, không có ở agent điều phối.
- Agent đang `waiting` hay `blocked` chờ anh trả lời thì một tin làm ấm có thể bị hiểu thành câu trả lời của anh, ví dụ duyệt một quyền.
- Tin làm ấm còn làm bẩn ngữ cảnh, tốn một lượt, và tự động gõ vào agent dễ bị coi là tự động hóa theo điều khoản (chưa kiểm lại điều khoản sau ngày 02/12/2026).

Vì vậy **khuyến nghị bỏ hẳn làm ấm trong Orca**, thay bằng **nhắc anh**: cache Claude sắp nguội mà agent đang chờ anh thì hiện thông báo kèm giờ nguội và số tiền ghi lại nếu để nguội. Cách này không tốn lượt, không vùng xám. Nếu anh vẫn muốn làm ấm (giai đoạn 5) thì chỉ làm khi agent ở trạng thái `done` và đã yên ít nhất N giây, kèm các luật cũ, và phải phản biện trước.

Điều khoản: vùng xám, như đã ghi ở `BAN-GIAO.md` mục 4.

## 7. Kế hoạch theo giai đoạn

Mỗi giai đoạn xong đều chạy `orca plugin test`, mỗi phép kiểm mới có một ca cố ý sai phải trượt, và báo anh trước khi sang giai đoạn sau.

| GĐ | Việc | Xong khi | Model đề xuất |
|---|---|---|---|
| 0 | **Thử nghiệm điểm chưa chắc**, không giao diện, chạy trên **bản nạp thật** (`plugin dev load` + `plugin logs`), không chỉ `plugin test` vì bản kiểm chạy không cách ly: (a) worker đọc được tệp ngoài thư mục plugin không → không được thì sang phương án B, hỏi anh; (b) bộ ghép phiên Orca → tệp nhật ký cho cả ba agent → ghép đúng được bao nhiêu phiên đang chạy, ghi tỷ lệ; (c) bảng components hiện được hình (`Image` với SVG) không → không được thì dùng bảng `.html`, làm lại thiết kế GĐ3; (d) mã phien-cache dùng lại được phần nào | Một trang ghi từng điểm: đạt hay không, làm gì tiếp. Một tác tử phản biện đọc trang đó rồi mới sang GĐ1 | Opus, effort trung bình |
| 1 | Ba bộ đọc + mô hình chung + lõi tính toán chuyển từ phien-cache; mẫu nhật ký thật đã xóa nội dung hội thoại | Đúng số token, tỷ lệ cache, ngữ cảnh trên mẫu của cả ba agent; các ca cố ý sai đều trượt: dòng lặp `requestId`, dòng ghi dở, tệp bị cắt ngắn, tệp Antigravity không có token, Codex dùng nhầm số cộng dồn, mẫu còn sót nội dung hội thoại | Opus, effort trung bình |
| 2 | Worker chạy thật: danh bạ agent, bộ ghép, đọc tăng dần, thanh trạng thái | Kiểm bằng sự kiện giả (`plugin dev emit`) + một lần chạy thật, đối chiếu số trên thanh với số tự tính từ tệp, ghi ngày giờ đo | Sonnet |
| 3 | Bảng tổng + bảng chi tiết (chuyển `pane.tsx`) | Ảnh `plugin shot` nền sáng và tối cho các trạng thái: bình thường, không có agent, chưa nhận ra nhật ký, không theo dõi được (WSL/SSH); anh xem duyệt | Opus |
| 4 | Cài đặt + nhắc cache sắp nguội | Nhắc đúng một lần mỗi lần nghỉ; không nhắc khi agent đang chạy; đúng cả khi worker khởi động lại giữa chừng và khi nhiều agent đổi trạng thái cùng lúc | Sonnet |
| 5 | (Chỉ khi anh chọn giữ làm ấm) làm ấm Claude, tắt sẵn | Phản biện độc lập đạt; định nghĩa lại "tự kiểm đạt" cho Orca trước khi làm | Opus, effort cao + tác tử phản biện |
| 6 | `validate`, `inspect` (kiểm không có quyền thừa), nạp thử; anh duyệt quyền rồi cài; thử gỡ cài sạch | Anh thấy bảng trong Orca; gỡ ra không để lại gì ngoài dữ liệu riêng của plugin | — |

Ước lượng (phỏng đoán, chưa đo): GĐ 0–4 khoảng 3–5 phiên làm việc. GĐ 0 có thể làm đổi cả kế hoạch.

## 8. Nơi để mã và cách làm

- Thư mục: `D:\orca-phien-cache\`, Git riêng. Đẩy lên kho GitHub **riêng tư** khi anh đồng ý. Không phát hành lên danh mục plugin công khai nếu anh chưa bảo.
- Mã `id`: `phien-cache` (Orca cấm tiền tố `orca-`). Tên hiện: "Phiên & cache".
- Làm theo quy trình nhiều AI của anh nếu muốn: Claude làm chính, Codex review, Duet kiểm mù.
- Phien-cache cho Claude desktop vẫn giữ nguyên, không đụng tới.

## 9. Phản biện độc lập (15/12/2026)

Tác tử Sonnet chỉ đọc, không thấy lập luận của bản nháp, tự đo trên máy. Có 6 điểm nặng, 9 điểm vừa, 3 điểm nhẹ, 7 góp ý về tiêu chí "Xong khi". Kết luận: hướng đi hợp lý, nhưng bản nháp coi ba điều chưa kiểm là đã chắc.

| Điểm nặng | Cách xử lý trong bản này |
|---|---|
| `sessionId` của Orca không trùng tên tệp nhật ký | Thêm bộ ghép riêng, ghép không chắc thì không đoán (mục 3, 4); GĐ0(b) |
| Chưa chắc worker đọc được tệp ngoài thư mục plugin | GĐ0(a) chạy trên bản nạp thật; thêm phương án B, nói rõ mất gì (mục 4) |
| Plugin không gửi được tin vào agent dạng chat | Viết lại mục 6; khuyến nghị bỏ làm ấm |
| Không nhận ra được phiên điều phối; tin làm ấm có thể thành câu trả lời của anh | Mục 6; nếu giữ làm ấm thì chỉ làm khi `done` và yên N giây |
| Nhật ký Claude lặp `requestId`, đếm sai khoảng 1,7 lần | Khử trùng theo `requestId`; ca cố ý sai ở GĐ1 |
| Tệp lớn (4,1 GB, tệp 131 MB) | Đọc ngược từ cuối, bỏ dòng ghi dở, xử lý tệp bị cắt (mục 4) |

Các điểm vừa và nhẹ đã đưa vào mục 2 đến mục 7:
- chuẩn hóa Codex, nơi ghi của tài khoản Orca, WSL/SSH;
- riêng tư;
- cờ trạng thái lưu trong `storage`;
- bảng giá có ngày;
- Codex không đếm ngược;
- ghi đúng chủ bản quyền MIT;
- quyền thừa do máy chặn;
- tiêu chí từng giai đoạn.

## 10. Anh Dũng đã quyết (15/12/2026): 1B, 2A, 3A

- **1B: giữ làm ấm, tắt sẵn, chỉ cho Claude. Phải thử nghiệm chắc ăn mới làm.** GĐ5 chỉ bắt đầu khi GĐ5a dưới đây đạt hết. Có ca nào không đạt thì dừng, báo anh, không làm tiếp.
- **2A:** giao Claude trong Orca làm theo quy trình nhiều AI (Claude làm chính, Codex review, Duet kiểm mù).
- **3A:** kho GitHub riêng tư `orca-phien-cache`.

### Tin làm ấm: nội dung cố định, rõ ràng (ý của anh Dũng)

Tin làm ấm luôn là đúng một câu cố định, ngắn, không thay đổi, để agent không hiểu nhầm (anh Dũng yêu cầu rút gọn, 15/12/2026):

```
[phien-cache] Tin tự động, không phải anh Dũng, không yêu cầu gì. Chỉ trả lời "."
```

Câu ngắn còn đủ ba ý: dấu nhận biết `[phien-cache]`, không phải lời anh, chỉ đáp ".". Phần "không gọi công cụ, không duyệt" đưa vào dòng quy tắc trong CLAUDE.md của dự án, để tin gửi đi giữ ngắn. GĐ5a phép thử 2 và 3 sẽ đo xem câu ngắn có đủ không. Không đủ thì báo anh trước khi dùng câu dài hơn.
> **Đã thay ngày 19/12/2026 (PR #10):** tin làm ấm tự mang lời dặn (`[phien-cache] Tin tự động của plugin giữ ấm cache, không phải lời anh Dũng; không phải duyệt hay trả lời câu hỏi nào, không làm tiếp việc đang dở. Chỉ trả lời "." rồi dừng, không gọi công cụ.`); bỏ việc dò dòng quy tắc trong CLAUDE.md/AGENTS.md/GEMINI.md, mở làm ấm cho cả 3 hãng.

### Thời gian làm ấm (anh Dũng quyết 15/12/2026)

- Chỉ dùng chế độ **cache 1 giờ**, đúng loại Claude Code trong Orca đang ghi (nhật ký thấy `ephemeral_1h`). Bỏ chế độ 5 phút, vì 2 giờ sẽ phải nhắn khoảng 30 lần.
- Bật làm ấm thì **giữ tối đa 2 giờ nghỉ liên tiếp**: tin làm ấm thứ nhất khoảng phút 55, thứ hai khoảng phút 110 tính từ tin thật cuối cùng.
- Tới lần thứ ba mà phiên vẫn không có tin thật nào thì **không gửi, và tự tắt làm ấm cho phiên đó**. Anh muốn làm ấm lại thì bật lại.
- Phiên có tin thật, của anh hoặc của agent điều phối gửi vào, thì đếm lại từ đầu.
- Trước khi GĐ5a phép thử 5 đạt, giữ luật cũ: mỗi lần nghỉ chỉ làm ấm **một lần**.
- Phép kiểm máy: tua giờ giả 3 giờ nghỉ thì đúng 2 tin được gửi và cờ làm ấm chuyển sang tắt. Ca cố ý sai là gửi lần thứ ba, và ca đó phải trượt.

- Mỗi dự án có agent được làm ấm thêm một dòng vào CLAUDE.md: tin bắt đầu bằng `[phien-cache]` không phải lời anh Dũng, không coi là duyệt hay trả lời, chỉ đáp ".". Thêm dòng này cũng cần anh duyệt theo quy tắc từng dự án.
- Phép kiểm máy: chuỗi gửi đi phải trùng từng ký tự với câu cố định trên. Ca cố ý sai là đổi một chữ, và ca đó phải trượt.

### GĐ5a: thử nghiệm phải đạt trước khi làm ấm thật

Làm trên một phiên Claude **thử riêng**, trong workspace thử, không dùng phiên dự án thật.

| # | Thử | Đạt khi |
|---|---|---|
| 1 | Plugin có đường nào gửi được tin vào agent chat không (`terminal.sendText`, tự gọi `orca agent send`) | Gửi được, và Orca không chặn hay đòi quyền lạ |
| 2 | Gửi tin làm ấm vào phiên đang yên (`done`) | Agent trả đúng "." và không gọi công cụ nào, 10/10 lần |
| 3 | Gửi khi agent đang chờ một câu hỏi có phương án (`waiting`) | Plugin **tự chặn, không gửi**. Gửi tay để thử thì agent không coi là đã chọn hay đã duyệt |
| 4 | Gửi khi đang có hộp xin quyền (`blocked`) | Plugin tự chặn, không gửi |
| 5 | Cache có thật sự được gia hạn | Nghỉ quá hạn cache rồi nhắn tiếp: bước sau đọc cache từ 90% trở lên; cùng thử khi không làm ấm thì cache nguội |
| 6 | Chi phí một lần làm ấm | Đo bằng số token thật trong nhật ký, ghi lại; rẻ hơn số tiền ghi lại cache khi để nguội |
| 7 | Phiên điều phối | Plugin không tự làm ấm phiên nào anh chưa bật riêng; mặc định tắt mọi phiên |

Kết quả GĐ5a ghi vào một trang riêng kèm ngày giờ đo, có tác tử phản biện đọc, rồi anh duyệt mới bật.

1. Làm ấm trong Orca: **A (khuyến nghị)** bỏ hẳn làm ấm, thay bằng nhắc cache sắp nguội; B giữ như phien-cache (tắt sẵn, chỉ Claude, không áp phiên điều phối), làm ở giai đoạn 5.
2. Giao ai làm: **A (khuyến nghị)** giao Claude trong Orca làm theo quy trình nhiều AI (có Codex review); B làm ngay trong phiên này.
3. Kho GitHub: **A (khuyến nghị)** kho riêng tư mới `orca-phien-cache`; B chỉ để trên máy.
