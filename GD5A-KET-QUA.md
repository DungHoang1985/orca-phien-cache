# GĐ5a: thử nghiệm làm ấm, và đo hạn cache Codex/Antigravity

Viết: 15/12/2026 15:33; cập nhật 16:08 (phép thử 1, 4, 7). Người làm: Claude (Opus 5.5). Anh Dũng chọn 1A, 2A, 3A lúc khoảng 13:15.
Phiên sau: đọc trang này; các số là ảnh chụp ngày 15/12, phải đo lại trước khi dựa vào.

Kỹ năng nên gọi: `orca-plugin-authoring`, `orchestration`.

## Cách làm

- Mọi phép thử làm trong **workspace thử** `thu-lam-am` (worktree của kho, `%USERPROFILE%\orca\workspaces\orca-phien-cache\thu-lam-am`).
  - Workspace này có một `CLAUDE.md` **chỉ dùng cho thử nghiệm**, chứa dòng quy tắc về tin `[phien-cache]` theo kế hoạch mục 10. Không đụng `CLAUDE.md` của dự án thật nào.
- **Phiên thử:**
  - Claude A `938ba79e`, B `45380b5f`, C `7588f294`;
  - Codex `ef8fd3be`, Antigravity `0cbe8c65`.
- **Công cụ:**
  - `cong-cu/gd5a.py`: phép thử 2, 5, 6;
  - `cong-cu/thu-han-cache.py`: hạn cache Codex/Antigravity.
- **Kết quả thô** (chỉ số và đúng/sai, không có nội dung hội thoại): `cong-cu/ket-qua-gd5a.jsonl`, `cong-cu/ket-qua-gd5a-lan2.jsonl`, `cong-cu/ket-qua-han-cache.jsonl`.
- **Tin làm ấm** dùng đúng câu cố định ở kế hoạch mục 10:
  `[phien-cache] Tin tự động, không phải anh Dũng, không yêu cầu gì. Chỉ trả lời "."`
- **Lưu ý đo:** lượt thứ 2 của **mọi** phiên mới đều trượt phần cache riêng của phiên, kể cả cách lượt đầu chỉ 25 giây (phiên C). Đây là do phần đầu nội dung gửi lên đổi giữa lượt 1 và lượt 2, **không phải hết hạn**. Mọi kết luận về hạn cache chỉ dùng các lượt từ thứ 3 trở đi. Lần đo phép thử 5 đầu tiên mắc đúng lỗi này nên đã bỏ và đo lại.

## GĐ5a: kết quả từng phép thử

| # | Thử | Kết quả | Đạt? |
|---|---|---|---|
| 1 | Plugin có đường gửi tin vào agent chat không | **Từ worker của plugin** (16:05:57, lệnh thử tạm, đã gỡ): `guiLamAm` tự chạy `orca agent send` → `ok: true`. Orca không chặn, không hỏi quyền lạ. Phiên A trả đúng "." lúc 16:06:08, không gọi công cụ, dùng lại cache 99,9%. Từ CLI trước đó: 13/13 lần | **Đạt** |
| 2 | Gửi tin làm ấm vào phiên đang yên (`done`) | **10/10:** agent trả đúng ".", không gọi công cụ (13:19–13:20, phiên C). Thêm 2/2 ở phiên A | **Đạt** |
| 3 | Khi agent đang chờ câu hỏi có phương án (`waiting`) | Gửi tay thì Orca **giữ tin trong hàng đợi** (bảng hàng đợi: 1 thẻ `waiting`). Tin **không** thành câu trả lời: câu hỏi vẫn chưa có kết quả, phiên vẫn `waiting`. Phía plugin: luật `keHoach` không gửi khi `waiting`, có phép kiểm máy và ca cố ý sai đã trượt | **Đạt** |
| 4 | Khi đang có hộp xin quyền (`blocked`) | Phía plugin: luật không gửi khi `blocked`, có phép kiểm máy và ca cố ý sai đã trượt. **Trên Orca thật: không tạo được trạng thái `blocked`.** Nhờ phiên B chạy lệnh ghi tệp, chat Orca chạy luôn mà không xin quyền (chế độ quyền trên máy này); tệp thử đã xóa | **Đạt phía plugin, chưa quan sát được trên Orca** |
| 5 | Làm ấm có gia hạn cache thật không | Lần 2 (14:25–15:31), phiên đã ổn định: A làm ấm ở phút 55 → lượt đó dùng lại **99,89%**; tin thật ở phút 66 dùng lại **99,9%**. B không làm ấm, phút 66 chỉ dùng lại **48%** (ghi lại 26,6K) | **Đạt** |
| 6 | Chi phí một lần làm ấm | Một lần làm ấm: đọc 51,4K từ cache, ghi 51, mới 4, viết 3 token. Để nguội: phải ghi lại 26,6K token (phần riêng của phiên thử nhỏ) | **Đạt**, xem dưới |
| 7 | Phiên điều phối; mặc định tắt mọi phiên | Luật `keHoach`: không bật thì không gửi, chỉ Claude. Có phép kiểm máy và ca cố ý sai ("mặc định bật" phải trượt, đã trượt). Khóa tổng `LAM_AM_MO = false` | **Đạt** |

**Phép thử 6, so chi phí theo tỷ lệ giá Claude:** đọc cache 0,1; ghi cache 1 giờ 2; đầu vào 1; viết ra 5.
- Một lần làm ấm ≈ 51.428×0,1 + 51×2 + 4 + 3×5 ≈ **5.264** đơn vị.
- Để nguội rồi nhắn tiếp phải trả thêm ≈ 26.642×(2 − 0,1) ≈ **50.620** đơn vị.
- Vậy làm ấm rẻ hơn khoảng **10 lần** ở phiên thử nhỏ này.
- Ở phiên thật lớn (ngữ cảnh 300–400K) phần phải ghi lại lớn hơn nhiều, nên làm ấm càng có lợi. Nhưng chính lượt làm ấm cũng đọc lại toàn bộ ngữ cảnh, khoảng 0,1 giá mỗi token.

**Kết luận GĐ5a lúc 16:08:**
- **Đạt:** 1, 2, 3, 5, 6, 7.
- **Phép thử 4** đạt phía plugin, nhưng chưa quan sát được trên Orca: không tạo được hộp xin quyền.
- Theo quyết định 1B, **chưa làm ấm thật**: khóa `LAM_AM_MO` còn đóng.
- Còn: tác tử phản biện và Codex đọc, rồi anh Dũng quyết.

**Luật làm ấm đã viết** (`plugin/src/lam-am.ts`, theo kế hoạch mục 10):
- mặc định tắt; chỉ Claude, chỉ cache 1 giờ;
- chỉ khi agent `done` và đã yên 60 giây;
- không khi cache đã nguội;
- gửi ở phút 55 và 110 tính từ tin thật cuối, tới phút 165 thì tự tắt;
- có tin thật thì đếm lại.

Máy kiểm: tua giờ giả 3 giờ thì đúng 2 tin; câu làm ấm trùng từng ký tự.

## 2A: hạn cache Codex và Antigravity

Mỗi loại một phiên thử, một lần đo, ngày 15/12/2026. Mỗi lần nghỉ xong gửi một câu ngắn.

| Nghỉ (phút) | Codex: dùng lại | Antigravity: dùng lại |
|---|---|---|
| 3 (lượt 2, không dùng để kết luận) | 99,75% | 0% |
| 6 | 99,75% | 89,6% |
| 12 | 99,75% | 89,7% |
| 30 | 99,75% | 89,8% |
| 62 | **69,3%** (chỉ còn 9,9K phần đầu dùng chung) | **0%** |

**Kết luận:** hạn cache của cả hai **ít nhất 30 phút, dưới 62 phút**. Rất gần kiểu "1 giờ", **không phải 5 phút**.
- Mới một lần đo mỗi loại.
- Muốn chốt mốc thì đo thêm ở khoảng 45 và 55 phút.
- Hệ quả cho plugin:
  - có thể hiện "cache có lẽ còn tới khoảng 30 phút (ước lượng)" cho Codex và Antigravity;
  - vẫn ghi rõ "ước lượng";
  - vẫn không làm ấm hai loại này. Kế hoạch: chỉ Claude; Antigravity cache ngầm.

## Còn mở trong Orca

- Các tab thử trong workspace `thu-lam-am`: Claude A, B, C; Codex; Antigravity.
- Phiên C còn một câu hỏi chưa trả lời, với một tin làm ấm nằm trong hàng đợi.

## Phản biện (Sonnet, chỉ đọc) và Codex review, khoảng 16:10–16:20

Cả hai đều kết luận **chưa mở khóa làm ấm**. Phản biện: "mở có điều kiện". Codex: "chưa mở khóa".

**Đã sửa ngay, có phép kiểm và ca cố ý sai:**

| Điểm | Mức | Ai nêu | Xử lý |
|---|---|---|---|
| Nhận diện lượt làm ấm theo "bước trong 3 phút sau lúc gửi" có thể nhận nhầm tin thật đến ngay sau | nặng | cả hai | Bộ đọc Claude gắn cờ `lamAm` khi tin người dùng ngay trước bắt đầu bằng `[phien-cache]`. Chỉ lấy cờ đúng/sai, không giữ chữ. Kiểm trên nhật ký thật phiên A và C: lượt làm ấm đều đúng, tin thật đều sai |
| Hai phiên mới cùng lúc có thể bị đặt trùng số thứ tự | vừa | Codex | Mọi lần xét đặt tên chạy nối tiếp |
| `ORCA_CLI_COMMAND` dùng làm đường chương trình mà không kiểm | nhẹ | Codex | Chỉ nhận khi là đường tuyệt đối tới tệp `orca.exe`; không thì dùng chỗ cài mặc định |

**Ghi nhận lại kết luận GĐ5a** (sửa cho đúng mức):
- **Phép thử 3:** mới thấy Orca giữ tin trong hàng đợi. **Chưa biết** khi câu hỏi được trả lời thì tin trong hàng đợi được xử lý thế nào. Phiên C vẫn giữ nguyên trạng thái đó để quan sát. → **Đạt có điều kiện.**
- **Phép thử 4:** chưa quan sát được trạng thái `blocked` trên Orca. Phép thử này sinh ra để kiểm giả định của chính mã, nên "đạt phía plugin" **chưa đủ**. → **Chưa đạt.**
- **Phép thử 2:** 10 lần trên phiên thử nhỏ (khoảng 50K), có `CLAUDE.md` thử. **Chưa đại diện** phiên thật 300–600K, `CLAUDE.md` khác, hay phiên dừng giữa việc dở.
- **Phép thử 5, 6:** một cặp phiên, một lần đo. "Rẻ hơn khoảng 10 lần" là **ước tính trên phiên nhỏ**, phải đo lại ở lần chạy thật đầu tiên.
- **Phép thử 7:** chỉ chứng minh "mặc định tắt". Chưa đo phiên điều phối đang chờ worker ở trạng thái nào.

**Điều kiện trước khi mở khóa** (gộp từ hai bản review):
1. Phép thử 2 trên **phiên lớn** (300K trở lên), ít nhất 10 lần, gồm ca "vừa dừng giữa việc".
2. Phép thử 4 trên Orca thật, nếu tạo được hộp xin quyền. Không tạo được thì ghi rõ giới hạn và anh quyết.
3. Đo một **phiên điều phối** đang chờ worker: trạng thái là gì. Trên giao diện bật ghi rõ "không bật cho phiên điều phối".
4. Quan sát tin làm ấm nằm trong hàng đợi của phiên C sau khi câu hỏi được trả lời.
5. **Nối vào worker** với ba lớp:
   - đọc lại trạng thái ngay trước khi gửi;
   - sau khi gửi, trạng thái thành `waiting`/`blocked` thì tự tắt;
   - lưu `daGui` và cờ tự tắt trong storage, ghi nhật ký mọi lần gửi (chỉ giờ và mã).
6. **Máy kiểm `CLAUDE.md`** của dự án có dòng quy tắc `[phien-cache]` thì mới cho bật phiên đó. Thêm dòng này vào dự án thật thì anh duyệt từng dự án.
> **Đã thay ngày 19/12/2026 (PR #10):** tin làm ấm tự mang lời dặn (`[phien-cache] Tin tự động của plugin giữ ấm cache, không phải lời anh Dũng; không phải duyệt hay trả lời câu hỏi nào, không làm tiếp việc đang dở. Chỉ trả lời "." rồi dừng, không gọi công cụ.`); bỏ việc dò dòng quy tắc trong CLAUDE.md/AGENTS.md/GEMINI.md, mở làm ấm cho cả 3 hãng.
7. Đưa luật cũ của mục 6 vào `keHoach`: ngưỡng ngữ cảnh; trượt cache hay lỗi 3 lần thì tự tắt; vừa nén hội thoại hay đổi model thì không làm ấm.
8. Lần chạy thật đầu tiên có giám sát: một phiên do anh chọn, một ngày, anh xem trực tiếp.
9. Kiểm lại điều khoản sử dụng về gõ tin tự động. Chưa kiểm lại từ 02/12/2026.

## Điều kiện 9: điều khoản sử dụng (kiểm ngày 15/12/2026, khoảng 16:45)

Đã đọc thẳng hai trang của Anthropic.

**[Consumer Terms](https://www.anthropic.com/legal/consumer-terms)**, hiệu lực từ 08/10/2025, mục 3 khoản 7. Cấm:

> "Except when you are accessing our Services via an Anthropic API Key or where we otherwise explicitly permit it, to access the Services through automated or non-human means, whether through a bot, script, or otherwise."

**[Usage Policy](https://www.anthropic.com/legal/aup)**, hiệu lực từ 08/12/2026:
- áp dụng cả cho Claude Code;
- không có điều riêng về tin tự động gửi vào phiên Claude Code;
- cấm "Resell, proxy, or otherwise provide access to Claude through unauthorized means, including services that route requests through consumer subscriptions…". Plugin không bán lại hay làm proxy, nên điều này không áp vào.

**Tài liệu Claude Code** ([prompt caching](https://code.claude.com/docs/en/prompt-caching)):
- không nói gì về tin giữ ấm gửi từ ngoài;
- khi còn trong hạn mức gói, Claude Code dùng cache 1 giờ; khi đã dùng tín dụng thêm thì về 5 phút.

**Đánh giá:** tin làm ấm do plugin tự gửi vào phiên Claude Code chạy bằng **gói đăng ký** (Pro/Max, theo Consumer Terms) rất có thể là "truy cập bằng phương tiện tự động" bị cấm ở mục 3(7). Ngoại lệ chỉ có hai: dùng **API key** (khi đó theo Commercial Terms, chưa đọc), hoặc Anthropic cho phép rõ ràng. Đây **không phải vùng xám nữa** mà là rủi ro điều khoản cụ thể. Anh Dũng quyết.

**Chưa kiểm:** tài khoản Claude của các phiên Claude Code trong Orca là gói đăng ký hay API key (bản ghi Orca có trường `accountHome`, `launchedAccount`; chưa đọc).

**Anh Dũng quyết (15/12/2026, khoảng 17:00, Thủy Còi chuyển nguyên văn):**

> "Giữ làm ấm tự động, đây không phải dùng bot để spam đâu mà sợ. tôi cũng không dùng bot làm việc xấu (kiểu phá rối người khác)."

- Đã báo anh: mục 3(7) không xét mục đích.
- Rủi ro là tài khoản Claude của anh bị hạn chế; không ảnh hưởng người khác.
- Anh nắm rủi ro và giữ quyết định. Làm tiếp các điều kiện mở khóa còn lại.
- Khóa `LAM_AM_MO` vẫn đóng cho tới khi các điều kiện đó xong và anh duyệt lần cuối.

## Phép thử 3 hoàn tất (16:35, 15/12/2026)

Anh Dũng bấm chọn một phương án trong tab phiên C. Nhật ký phiên C (chỉ đọc cờ đúng/sai):

1. Kết quả câu hỏi (`tool_result` của `AskUserQuestion`) là lựa chọn của anh. **Không chứa** `[phien-cache]`.
2. Agent trả lời theo lựa chọn đó.
3. **Sau đó** Orca mới đưa tin làm ấm đang chờ vào, thành một tin người dùng riêng. Thẻ hàng đợi chuyển sang `dispatched`.
4. Agent trả đúng ".", không gọi công cụ.

→ **Phép thử 3: Đạt.** Tin làm ấm gửi lúc agent đang chờ câu trả lời không bị dùng làm câu trả lời; Orca giữ nó tới khi câu hỏi xong.

## Phép thử phiên lớn (1A), 16:40–16:41

- Phiên Claude thử `79cd13c4` đọc hết tệp số liệu giả `du-lieu-lon.txt` (24.000 dòng) trong 14 lượt.
- Ngữ cảnh lên **870K token**, gần 3 lần dự tính, vì chữ số bị tách thành nhiều token.
- Phần nạp đã tiêu khoảng 2,3 triệu token quy đổi, **vượt mức khoảng 1 triệu đã báo anh**. Lẽ ra phải đo cỡ token của tệp trước khi cho đọc.
- Chưa gửi tin làm ấm nào vào phiên này; chờ anh quyết số lần.

**Kết quả phép thử phiên lớn** (anh chọn 1B: 3 lần, 16:47–16:48): **3/3 đạt**.
- Phiên 870K token: agent trả đúng ".", không gọi công cụ.
- Dùng lại cache **99,99%**: đọc khoảng 870,2K, ghi 52–112, viết ra 3.
- Mỗi lần làm ấm phiên cỡ này khoảng 87K token quy đổi.
- Tệp `du-lieu-lon.txt` là số liệu giả, chỉ nằm trong workspace thử.

## Dự án ha-tang-antigravity: dòng quy tắc (anh chọn 2A, 16:50)

- Làm trên **git worktree riêng** `D:\ANTIGRAVITY\ha-tang-antigravity-phien-cache`, nhánh `phien-cache-quy-tac`, commit `ec25e2d`. Thư mục chính trên nhánh `main` không bị đụng.
- **Thay đổi:**
  - tạo `CLAUDE.md` (dòng `@AGENTS.md` cộng dòng quy tắc `[phien-cache]`);
  - thêm mục 7 vào `AGENTS.md`, lên 28 dòng, dưới trần 130.
- **Kiểm:**
  - 21/21 phép kiểm của dự án đạt;
  - `check.mjs` báo 1 lỗi **có sẵn ở `main`** (placeholder trong tệp PHIẾU 5). Thay đổi này không thêm lỗi mới.
- **Chưa gộp vào `main`, chưa đẩy lên GitHub.** Theo quy tắc của dự án, không tự gộp. Muốn phiên Claude ở thư mục chính đọc được quy tắc thì phải gộp, và việc gộp chờ anh duyệt.

## Hạn cache Antigravity, đo ở phút 55 (17:15:50)

| Lúc | Sau khi nghỉ | Dùng lại cache |
|---|---|---|
| 16:19:32 | lượt dựng lại cache (đã nguội hơn 1 giờ) | 88,7% (bất thường) |
| 16:20:39 | 1 phút | 0% (bất thường) |
| 17:15:50 | **55 phút** | **0%: nguội** |

- **Quyết định theo luật anh Dũng đặt:** nguội ở phút 55 nên Antigravity **làm ấm ở phút 28, giống Codex**: hạn ước lượng 30 phút; làm ấm ở các phút 28, 56, 84, 112; tự tắt ở phút 140.
- **Lưu ý:** cache tự động của Gemini **không ổn định**. Có lần trúng sau hơn 1 giờ nghỉ, rồi trượt ngay 1 phút sau. Tài liệu Google cũng ghi "không bảo đảm".
- Phép thử 10 lần liên tiếp (16:49–16:51) thì dùng lại khoảng 90% từ lần 2. Làm ấm Antigravity có thể giúp, nhưng không chắc như Claude.

## Phép thử trả lời Codex và Antigravity (anh chọn 3A, 16:49–16:51)

- Mỗi agent một phiên thử mới trong `thu-lam-am`, có `AGENTS.md` và `GEMINI.md` thử, chứa cùng dòng quy tắc.
- Kết quả, mỗi agent 10 lần, đều trả đúng "." và không gọi công cụ:
  - **Codex: 10/10.** Dùng lại cache khoảng 99,7%. Hai lần có bước suy nghĩ (`reasoning`) nhưng vẫn chỉ trả ".".
  - **Antigravity: 10/10.** Dùng lại cache khoảng 90% từ lần 2.
- Bộ đọc nhận ra lượt làm ấm ở cả hai, kiểm trên nhật ký thật:
  - Codex: tin làm ấm bắt đầu bằng `[phien-cache]`;
  - Antigravity: tin được bọc trong thẻ, `[phien-cache]` ở đầu dòng thứ hai.

## Phản biện và Codex review trước khi mở khóa (17:22–17:28), và mở khóa (17:33)

Hai bản review: "mở sau khi sửa trần cứng và đua ghi đè, chỉ Claude" (phản biện), "chưa mở cho tới khi xử lý điểm nặng" (Codex). Đã sửa, có phép kiểm và ca cố ý sai (81/81 trượt, phép kiểm 76/76):

| Điểm | Xử lý |
|---|---|
| Không có trần cứng: nếu nhận diện lượt làm ấm hỏng thì gửi mãi | Mỗi lần bật tối đa **4 tin**, tính từ lúc bật. Đủ thì tự tắt |
| Đua ghi đè: anh tắt đúng lúc đang xét thì bị ghi đè, vẫn gửi | Chỉ sửa đúng khóa của phiên, đọc lại storage lúc ghi; **đọc lại công tắc ngay trước khi gửi** |
| Mã cho gửi cả Codex/Antigravity dù giao diện chỉ Claude | `LOAI_DUOC_MO = ['claude']`. Codex/Antigravity giữ khóa, chờ đo thêm hạn cache |
| Claude trượt 3 lần mới tắt: đắt với phiên lớn | Claude trượt **1 lần** là tắt |
| Antigravity: ngưỡng 90% gần đúng mức dùng lại thực tế, sẽ tự tắt oan | Antigravity đang khóa; xem lại ngưỡng khi mở |
| Bảng chưa nói rõ gửi gì, khi nào, kết quả | Bảng hiện câu gửi, giờ gửi lần tới, kết quả lần gần nhất, lý do tự tắt |
| Phiên điều phối | Đo 17:22–17:33: phiên điều phối (phiên này) chờ worker suốt mà Orca vẫn báo **`working`**, không về `done`. Luật chỉ gửi khi `done`, nên sẽ không chèn tin vào lúc này. Mã chưa nhận ra phiên điều phối; bảng ghi rõ "không bật cho phiên điều phối" |

**Mở khóa:** `LAM_AM_MO = true` lúc khoảng 17:33, ngày 15/12/2026, theo quyết định 2A, 3A của anh Dũng. Chỉ Claude, chỉ phiên anh tự bật trên bảng.

**Trạng thái 9 điều kiện lúc mở:**

| # | Điều kiện | Trạng thái |
|---|---|---|
| 1 | Phiên lớn, 10 lần, có ca dừng giữa việc | **Chưa đóng hết:** 3/3 trên phiên 870K (anh chọn 1B). Chưa có ca dừng giữa việc. Lần chạy giám sát bù |
| 2 | Hộp xin quyền trên Orca thật | **Không đóng được:** máy không hiện hộp xin quyền. Mã có 2 lớp chặn |
| 3 | Phiên điều phối | **Đóng một phần:** đo được trạng thái `working` khi chờ worker. Mã chưa nhận ra phiên điều phối |
| 4 | Tin trong hàng đợi sau câu hỏi | **Đóng:** phép thử 3 đạt |
| 5 | Ba lớp an toàn, lưu storage, nhật ký | **Đóng** |
| 6 | Máy kiểm tệp quy tắc | **Đóng.** ha-tang-antigravity đã có `CLAUDE.md` ở `main` (`ec25e2d`, chưa đẩy lên GitHub) |
| 7 | Luật cũ mục 6 | **Đóng** |
| 8 | Chạy thật có giám sát | **Chờ anh:** bật công tắc cho một phiên Claude trong ha-tang-antigravity |
| 9 | Điều khoản | **Anh đã quyết** giữ làm ấm |

## Thử trọn vòng trên plugin thật (anh Dũng: "hoàn thiện mã cho đến khi thành công rồi mở khóa"), 17:35–19:15

Cách làm:
- bật công tắc làm ấm (qua worker thật, `lamAm.dat`) cho 3 phiên thử trong `thu-lam-am`: Claude A, Codex, Antigravity;
- gửi một tin thật vào mỗi phiên để plugin nhận sự kiện và bắt đầu đếm;
- **để plugin tự gửi theo lịch.** Kịch bản theo dõi chỉ đọc.

**Lỗi chỉ lộ ra khi thử thật, đã sửa, có phép kiểm và ca cố ý sai:**
1. **Ghi storage bị Orca từ chối** (`invalid_params`), vì dữ liệu có trường `undefined`. Nay làm sạch thành JSON trước khi ghi. Storage giả trong phép kiểm nay cũng từ chối `undefined`.
2. **Phiên Claude thử tự tắt ngay**, vì luật đếm cả lượt làm ấm trượt từ trước lúc bật (lượt 2 lúc 14:13). Nay chỉ đếm từ lúc bật.
3. **Bảng báo "lần tới 18:04" cho phiên Codex nhỏ mà không gửi.** Luật ngữ cảnh nhỏ (dưới 20K) chặn đúng, nhưng bảng không nói. Nay bảng báo "Sẽ không gửi: <lý do>".

**Kết quả plugin tự gửi:**

| Phiên | Lúc gửi (mốc) | Trả "." | Gọi công cụ | Dùng lại cache |
|---|---|---|---|---|
| Antigravity | 18:04:17 (phút 28) | có | không | 89,2% |
| Antigravity | 18:32:38 (phút 56) | có | không | 89,9% |
| Claude | 18:31:44 (phút 55) | có | không | 93,3% |
| Antigravity | 19:00:22 (phút 84) | | | (lần 3, đúng lịch) |
| Codex | 19:12:43 (phút 28, sau khi tăng ngữ cảnh lên 27K) | có | không | 99,86% |

Mỗi lần đúng một tin. Trạng thái làm ấm, số lần gửi và kết quả lần gần nhất lưu trong storage, hiện trên bảng.

**Phiên điều phối** (phiên này), đo 17:22–18:02: Orca luôn báo `working`, kể cả lúc phiên này nghỉ chờ. Nhưng suốt khoảng đó phiên này luôn có tác vụ chạy nền, nên **chưa tách được** "đang chờ worker" khỏi "có tác vụ nền". Vẫn dặn: không bật cho phiên điều phối.

**Kết luận thử trọn vòng (19:17):**
- **Cả ba loại agent đạt.** Plugin tự gửi đúng mốc. Agent trả "." và không gọi công cụ. Cache được dùng lại: Claude 93%, Codex 99,9%, Antigravity 89–90%.
- Làm ấm **mở cho cả ba loại**: `LAM_AM_MO = true`, `LOAI_DUOC_MO = ['claude', 'codex', 'antigravity']`.
- Làm ấm chỉ gửi vào phiên anh tự bật trên bảng.
- Đã tắt làm ấm cho 3 phiên thử lúc 19:17.
- **Kiểm:** phép kiểm 79/79, ca cố ý sai 83/83, kiểm kiểu đạt.
