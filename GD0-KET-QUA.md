# GĐ0: kết quả thử nghiệm các điểm chưa chắc

Viết: 15/12/2026, khoảng 10:45. Cập nhật sau khi nạp thật: 15/12/2026 10:54. Giờ ghi trong trang lấy theo đồng hồ máy; các mốc trước 10:49 là ước lượng. Người làm: Claude (Opus 5.5) trong Orca 1.4.310.
Phiên sau: đọc trang này, rồi **đo lại trạng thái thật** trước khi làm tiếp (số liệu dưới đây là ảnh chụp lúc đo).

Kỹ năng nên gọi: `orca-plugin-authoring` (`orca skills get orca-plugin-authoring`), `orca-cli`.

## Tóm tắt

Anh Dũng đã duyệt quyền (1A) lúc 10:49 ngày 15/12/2026. Ba điểm (a), (b), (c) đã đo trên **bản nạp thật**.

| Điểm | Trên bản nạp thật (15/12/2026 10:49–10:51) | Kết luận |
|---|---|---|
| (a) Worker đọc tệp ngoài thư mục plugin | Worker Orca (Node 24.23.0) liệt kê được 8/8 nơi, đọc được nội dung tệp Claude (đuôi `.jsonl`); `node:sqlite` có sẵn | **Đạt.** Không cần phương án B. Trong worker mới đọc nội dung tệp Claude; tệp Codex và Antigravity mới liệt kê thư mục, vì không có phiên nào ghép được để đọc |
| (b) Bộ ghép phiên Orca → tệp nhật ký | Với Claude, `agents.list` trong worker trả **thẳng id gốc**. 3/3 agent Claude có `sessionId` đều có tệp đúng tên; 1/3 xác minh độc lập là tệp đang ghi. 3/6 agent (đều `done`) không có `sessionId`. Theo loại, phiên **đang chạy**: Claude 2/2, Codex và Antigravity **0 mẫu** | **Đạt một phần, chỉ cho Claude.** Phiên không có id thì hiện "chưa nhận ra". Codex và Antigravity phải đo trước khi viết bộ đọc của hai loại này |
| (c) Bảng components vẽ hình | Ảnh thật: PNG hiện đúng; cột chồng bằng `Box` đúng tỷ lệ. SVG bị từ chối (đo bằng `plugin check`) | **Đạt**, vẽ bằng `Box`, không cần bảng `.html`. Lưu ý: màu tông nhạt, khó đọc trên nền tối |
| (d) Mã phien-cache dùng lại | Lõi tính toán dùng lại được phần lớn. Phần vẽ SVG và phần gắn vào app phải viết lại | Ước lượng do đọc mã |

Các mục bên dưới giữ nguyên số đo ngoài Orca lúc đầu (10:41–10:47) để đối chiếu. Mục "Bản nạp thật" ở cuối trang là số đo chính.

## Cách đo

- Plugin thăm dò: thư mục `gd0-tham-do/` (mã `local.phien-cache-gd0`), nhánh `gd0-tham-do`.
  - Lõi thăm dò thuần Node: `src/tham-do.ts`.
  - Worker: `src/worker.ts`, hai lệnh `gd0.a` và `gd0.b`, gọi bằng `orca plugin dev request`.
- Chạy ngoài Orca cùng lõi đó: `cong-cu/gd0-chay-ngoai.mts`. Đầu vào là danh sách id/loại agent lấy từ `orca agent list`, đã lọc bỏ nội dung.
- **Riêng tư:**
  - mọi kết quả chỉ gồm số đếm, cờ và id rút gọn 8 ký tự;
  - không đọc tiêu đề phiên, không ghi nội dung hội thoại vào tệp nào.
  - **Sự cố riêng tư 1** (khoảng 10:35): lệnh `orca agent list` in đoạn đầu tin nhắn cuối của 6 agent ra phiên làm việc này.
    - Đoạn đó không ghi vào tệp nào của dự án.
    - Nhưng nó **có nằm trong nhật ký `.jsonl` của chính phiên Claude này**, ở `~\.claude\projects\D--orca-phien-cache\`.
    - Các lệnh sau đều lọc trường trước khi in.
  - **Sự cố riêng tư 2:** một lần chép **toàn bộ** CSDL Orca vào `%TEMP%`, gồm cả các bảng `journal_*` chứa hội thoại, để xem cấu trúc.
    - Bản chép đã xóa ngay sau đó.
    - Các lần sau đọc trực tiếp ở chế độ chỉ đọc (`mode=ro`), chỉ lấy loại agent, id gốc, chuỗi id và giờ cập nhật.
- Phép kiểm: `orca plugin test gd0-tham-do`, 7/7 đạt (15/12/2026 10:54). Ba ca cố ý sai đều trượt như mong muốn:
  - worker để lộ tiêu đề phiên → phép kiểm riêng tư trượt;
  - đếm `requestId` sai → phép kiểm đếm trượt;
  - bỏ kiểm id gốc và khớp theo hậu tố trần → phép kiểm id lạ trượt;
  - gộp nhầm các agent không có `sessionId` lẫn terminal → phép kiểm gộp trượt;
  - ghép phiên `done` theo lịch sử phiên → phép kiểm ghép sai trượt;
  - giữ dòng bị cắt khi đọc đuôi, hoặc chọn bừa một trong hai tệp Codex trùng id → phép kiểm trượt (chạy trên bản sao tạm).
- Giới hạn của phép kiểm:
  - phép kiểm worker gọi `docCsdlOrca` trên CSDL thật của máy, chỉ đọc, với id giả;
  - phép kiểm riêng tư mới kiểm tiêu đề, chưa kiểm các trường `content`, `thinking`, `text`. Việc này để GĐ1.

## (a) Worker đọc tệp ngoài thư mục plugin

- **Ngoài Orca** (Node 24.22.3, 15/12/2026 10:41), đọc được cả 8 nơi:

  | Nơi | Số mục |
  |---|---|
  | `~\.claude\projects` | 865, đọc được đuôi một tệp `.jsonl` |
  | `~\.codex\sessions` | 1 |
  | `%APPDATA%\orca\codex-runtime-home` | 3 |
  | `~\.gemini\antigravity\brain` | 803 |
  | `antigravity-cli\brain` | 284 |
  | `antigravity-ide\brain` | 3 |
  | `%APPDATA%\orca\agy-sessions` | 6 |
  | CSDL Orca `agent-session-domain.db` | (tệp, mở được) |

- **Bằng chứng gián tiếp, không phải số đo:** khi xin duyệt, Orca tự mô tả quyền `trusted-worker` là "chạy mã trong một tiến trình Node.js riêng trên máy, với quyền truy cập của tài khoản người dùng".
- **Chưa đo:** bản nạp thật, và `node:sqlite` có sẵn trong worker của Orca không.
- **Làm tiếp:** sau khi anh duyệt, chạy `orca plugin dev request gd0-tham-do gd0.a`, ghi kết quả.
  - Đạt → giữ phương án chính.
  - Không đạt → phương án B (mục 4 kế hoạch), hỏi anh.

## (b) Bộ ghép phiên Orca → tệp nhật ký

### Phát hiện (đổi thiết kế)

Orca tự giữ bảng ghép trong CSDL nội bộ:
- tệp `%APPDATA%\orca\agent-session-domain.db`, bảng `agent_session_records`;
- cột `adopted_native_id` là id gốc của agent: tên tệp nhật ký Claude, id thread Codex, id `brain` của Antigravity.

Kiểm trên chính phiên này:
- id phiên Orca `e756837f…` → id gốc `f7d35caa…`;
- đúng là tệp nhật ký đang ghi của phiên này.

Như phản biện ngày 15/12 đã đoán, id Orca **khác** tên tệp. Với CSDL thì **không phải đoán**.

### Số đo ngoài Orca (15/12/2026 10:41–10:47)

Bước 1: id gốc có tệp nhật ký không.

| Tập phiên | Claude | Antigravity | Codex |
|---|---|---|---|
| Phiên đang mở trong Orca (6) | 5/5 có tệp | 1/1 có tệp | không có phiên nào đang mở |
| Mọi bản ghi trong CSDL (22) | 8/13 có tệp | 4/6 có tệp | 3/3 có tệp |

- **Claude, 5 bản ghi không có tệp:** không có id gốc, chuỗi id rỗng, chưa có lượt nào. Hợp lý là phiên mở ra nhưng chưa nhắn.
- **Antigravity, 2 bản ghi không có tệp:** có id gốc, có thư mục `brain` và tệp `conversations\<id>.db`, nhưng không có `transcript.jsonl`; CSDL ghi chưa có lượt nào. Nguyên nhân **chưa xác minh**, có thể Antigravity ghi ở chỗ khác.

Bước 2: tệp tìm được có đúng là tệp đang ghi không. Phản biện chỉ ra bước 1 tự chứng minh: id lấy từ CSDL rồi tìm tệp đúng tên id đó. Nên đối chiếu thêm hai thứ:
- id gốc có phải id cuối của chuỗi `providerHandleChain` không, vì chuỗi dài khi `/clear` hoặc resume;
- giờ sửa tệp so với giờ cập nhật `updatedAt` của Orca.

| Loại | Id gốc = id cuối chuỗi | Giờ sửa tệp so với `updatedAt` | Kết luận |
|---|---|---|---|
| Claude (8 có tệp) | 8/8. Kể cả các chuỗi dài 2, 3, 4, vì trong mỗi chuỗi chỉ có một id | 7/8 lệch ≤ 5 giây. Phiên `b67de5d3` (đang chạy) lệch 23 phút | 7/8 **xác minh là đúng tệp**; 1 chưa giải thích được |
| Antigravity (4 có tệp) | 4/4. Một chuỗi có 2 id khác nhau, id gốc là id cuối | lệch 12 đến 33 phút (tệp cũ hơn) | **Chưa xác minh**. Có thể `updatedAt` tính cả việc khác ngoài lượt |
| Codex (3 có tệp) | Chuỗi dùng trường khác, không so được | lệch từ −70 phút đến +10 giờ | **Chưa xác minh**. Có thể phiên còn chạy tiếp ngoài Orca |

Thêm hai điểm:
- **Chỉ một phiên được đối chiếu tuyệt đối:** phiên của chính tôi, `e756837f` → `f7d35caa`, đúng tệp đang ghi.
- **Đọc được số token** từ 256 KB cuối tệp ở cả 6 phiên đang mở. Một tệp Claude có 28 dòng có `usage` nhưng chỉ 12 `requestId` khác nhau, đúng lỗi đếm lặp mà kế hoạch đã cảnh báo.
  - Mã thăm dò mới **đếm** số `requestId` khác nhau. Khử trùng thật và bỏ dòng `isSidechain` là việc của GĐ1.
  - Đếm bước Antigravity mới tìm trường `input_tokens` ở bất kỳ đâu trong dòng; chưa đối chiếu với dạng thật. Cũng để GĐ1.

### Rủi ro

- CSDL là **chỗ nội bộ, không công bố** của Orca. Orca nâng bản có thể đổi tên bảng hay cột.
- Cần ba thứ đi kèm:
  1. Đường dự phòng chính thức: `agent.listSessions` (quyền `history:read`), có `sessionId`, `workspaceId`, `running`. Ghép khi trong một workspace chỉ có đúng một phiên cùng loại đang chạy. Đường này **chưa đo**, chờ bản nạp thật.
  2. Phép kiểm "CSDL vẫn đúng dạng" chạy mỗi lần worker khởi động. Sai dạng thì hiện "chưa nhận ra", không đoán.
  3. Chỉ mở CSDL ở chế độ chỉ đọc, và không bao giờ đọc cột `record_json` hay các bảng `journal_*`, vì chúng chứa nội dung hội thoại.
- Codex: chưa có phiên nào đang chạy để đo trực tiếp. Chỉ mới kiểm trên 3 bản ghi cũ.

### Làm tiếp

Sau khi anh duyệt, chạy `gd0.b` trên bản nạp thật và ghi:
- `agents.list` trong worker có trả `sessionId` của agent dạng chat không;
- đường CSDL và đường `listSessions` có khớp nhau không;
- tỷ lệ ghép cho từng loại agent.

Nếu được, mở thêm một phiên Codex thử để đo Codex khi đang chạy.

## (c) Bảng components vẽ hình

Đo bằng `orca plugin check` (máy tự dựng bảng trên host giả của Orca), 15/12/2026 10:3x:

| Thử | Kết quả |
|---|---|
| `Image src="assets/thu.svg"` | **Bị từ chối**: "ignored invalid src", hiện ô giữ chỗ |
| `Image` với `data:image/svg+xml` | **Bị từ chối**, như trên |
| `Image src="./assets/thu.png"` | Bị từ chối, vì có `./` ở đầu |
| `Image src="assets/thu.png"` | **Được**, không cảnh báo |
| Cột chồng bằng `Box` lồng nhau, `width="70%"`, `background="success"` | **Được**, không cảnh báo |

- **Kết luận dự kiến**, chưa chắc vì `plugin check` chạy trên host giả:
  - Không dùng được SVG như bản Claude desktop (`charts.ts` sinh chuỗi SVG).
  - Hướng ưu tiên: vẽ biểu đồ bằng `Box` theo phần trăm, `Progress`, `Table`.
  - **Giữ đường lui bảng `.html`** cho tới khi thấy `Box` vẽ đúng độ rộng trên Orca thật.
  - Đánh đổi: không vẽ được đường cong mảnh (sparkline). Cột chồng, thanh đồng hồ và ô màu thì vẽ được.
- **Cập nhật 10:51:** đã có ảnh bảng thật, xem mục "Bản nạp thật" (c). Đoạn dưới đây là tình trạng lúc đầu.
- **Lúc đầu chưa có:** ảnh bảng vẽ thật trong Orca.
  - `plugin shot` bảng thật cần mở bảng ở thanh bên phải Orca của anh.
  - Chế độ `--scenario` thì cần cửa sổ Orca đang ẩn, và không vẽ ảnh.
  - Theo quy tắc không chiếm màn hình, tôi chưa làm, đang chờ anh cho phép.

## (d) Mã phien-cache dùng lại được phần nào

Chỉ đọc `C:\Users\Admin\.claude\mods\phien-cache\`, không sửa.

| Tệp | Dùng lại | Ghi chú |
|---|---|---|
| `hooks/logic.ts` (175 dòng) | **Phần lớn**, nhưng phần lớn tệp là luật làm ấm (`INTERVAL`, `plan`, `warmBlock`, `isTrusted`), chỉ cần cho GĐ5 | Hàm thuần, chỉ dựa vào kiểu `View`/`Step`. Phải ánh xạ sang dạng chung `Phien`: `cache.ttl` lấy từ `ephemeral_5m/1h`; `lastRealAt` lấy từ giờ bước cuối; `isPaused` (vừa nén hội thoại) và cửa sổ ngữ cảnh theo model phải tự suy từ nhật ký |
| `hooks/insights.ts` (267 dòng) | **Phần lớn** | `cacheNow`, `ctxLevel`, `hitNow`, `nextCost`, `insights` dùng được. `unitPrice` hiện dựa vào `usd` do app Claude desktop báo; Orca không có số này, phải thay bằng bảng giá theo model (đã có trong kế hoạch). Thông điệp phải tách theo loại agent: Codex không đếm ngược, Antigravity không làm ấm |
| `hooks/charts.ts` (317 dòng) | Chỉ các hàm định dạng `k`, `usd`, `dec`, `split`, `widths` | Các hàm vẽ (`heat`, `meter`, `segments`, `spark`, `costColumns`, `columns`) sinh SVG, mà Orca không nhận (mục c). Viết lại bằng `Box` |
| `hooks/pane.tsx` (785 dòng) | Chỉ bố cục và câu chữ | Dùng giao diện riêng của Claude desktop; viết lại bằng components của Orca |
| `hooks/register.tsx` (350 dòng) | Không | Gắn với sự kiện của app Claude desktop. Phần này trong Orca là worker + bộ đọc |
| `hooks/titles.ts`, `hooks/cuon.ts` | Không | Đặt tên phiên và giữ chỗ cuộn là việc riêng của Claude desktop |
| `tests/*.ts` (52 phép kiểm) | Chuyển phần kiểm `logic`/`insights` | Viết lại phần dựng `View` |

Đây là **ước lượng do đọc mã**, chưa thử biên dịch. `insights.ts` nhập `k`, `usd` từ `charts.ts`, nên phải tách các hàm định dạng ra một tệp riêng.

## Bản nạp thật (15/12/2026 10:49–10:51)

Nạp bằng `orca plugin dev load gd0-tham-do --approve ap1-0f8d…`, có anh Dũng duyệt. Gọi các lệnh bằng `orca plugin dev request`.

### (a)

`gd0.a` lúc 10:49:59:
- worker chạy Node v24.23.0;
- đọc được cả 8 nơi, số mục trùng với lần đo ngoài Orca;
- đọc được đuôi tệp `.jsonl`.

`gd0.b` mở được CSDL bằng `node:sqlite`. **Đạt.**

### (b)

`gd0.b`, lần chạy cuối lúc 10:50:46:
- 16 workspace, không workspace nào lỗi;
- 6 agent; lịch sử phiên có 200 bản ghi, 3 phiên đang chạy.

**Phát hiện, mới chứng minh cho Claude với 3 mẫu:** trong API của plugin, `sessionId` của `agents.list` **là id gốc** của agent, không phải id Orca như CLI `orca agent list` trả.
- Chưa có mẫu Codex hay Antigravity.
- Chưa có mẫu nào sau `/clear` hay resume, nên chưa phân biệt được "luôn là id gốc mới nhất" với "tình cờ trùng".
- "Trùng lịch sử phiên" không phải xác minh độc lập, vì lịch sử cũng do Orca cấp. Chỉ phiên của chính tôi được xác minh độc lập.
- Ví dụ phiên này: plugin thấy `f7d35caa`, đúng tên tệp nhật ký đang ghi.
- Vì vậy đường CSDL nội bộ không tìm thấy dòng nào (0 dòng): CSDL tra theo id Orca.
- Bộ ghép **không cần CSDL nội bộ** khi agent có `sessionId`.

| Agent | Trạng thái | `sessionId` | Ghép |
|---|---|---|---|
| Claude | working | có | tìm đúng tệp; trùng lịch sử phiên |
| Claude (phiên này) | working | có | tìm đúng tệp; trùng lịch sử phiên; đúng tệp đang ghi |
| Claude | done | có | tìm đúng tệp; trùng lịch sử phiên |
| Claude | done | **không** | không ghép |
| Claude | done | **không** | đường lịch sử **ghép sai** (xem dưới) |
| Antigravity | done | **không** | không ghép |

**Lỗi nặng bắt được ở bản nạp thật:**
1. **Đường dự phòng "lịch sử phiên" ghép sai.** Lịch sử phiên chỉ có một phiên Claude đang chạy trong workspace, nên đường này gán một phiên `done` khác vào chính tệp đó.
   - **Đã bỏ khỏi mã** (sau phản biện vòng 2): đường này chỉ còn là cột chẩn đoán.
   - Có phép kiểm chặn, kèm ca cố ý sai đã trượt.
2. **Lỗi gộp:** agent không có cả `sessionId` lẫn terminal bị gộp làm một, nên lúc đầu chỉ thấy 4/6 agent. Đã sửa, có phép kiểm và ca cố ý sai.

**Chưa đo:**
- Vì sao một số phiên `done` không có `sessionId`. Có thể là phiên chat đang ngủ.
- Codex và Antigravity **đang chạy**: không có phiên nào lúc đo.

Hướng cho GĐ2:
- ghép bằng `sessionId`;
- phiên không có `sessionId` thì hiện "chưa nhận ra";
- có thể thử thêm `paneKey` của sự kiện `agent.status.changed` (chứa id Orca) để tra CSDL nội bộ. Đây là đường không công bố, chỉ dùng khi đã có phép kiểm dạng CSDL.

### (c)

`orca plugin shot` bảng thật lúc 10:51, nền tối, ảnh `gd0-tham-do/.orca/shots/local.phien-cache-gd0-phien-cache-gd0.png`:
- ảnh PNG trong plugin hiện đúng;
- hai cột chồng `Box` (70/20/10 và 10/5/85) đúng tỷ lệ;
- không có lỗi.

**Đạt.** Lưu ý cho GĐ3:
- nền theo tông (`success`, `warning`, `danger`) là màu nhạt, độ tương phản thấp trên nền tối;
- cần thử viền theo tông, hoặc `Progress`, và chụp cả nền sáng. Chụp nền sáng cần cửa sổ Orca đang ẩn.

## Phản biện vòng 2 (15/12/2026 khoảng 10:52)

Tác tử Sonnet chỉ đọc, đã đọc trang, mã và ảnh chụp. Kết luận: (a) và (c) đạt có căn cứ; (b) "đạt một phần" là đúng mức. Đã xử lý:
- **Nặng:** trang nói đã bỏ đường lịch sử nhưng mã vẫn dùng → đã bỏ khỏi mã, có phép kiểm.
- **Nặng:** kết luận "id thẳng" được viết chung cho mọi agent, trong khi mới có 3 mẫu Claude → đã sửa chữ.
- **Nặng:** chưa nêu tỷ lệ theo loại agent → đã ghi vào bảng tóm tắt.
- **Vừa, nhẹ:** ghi vào điều kiện của GĐ1, ở mục dưới.

## Điều kiện bắt buộc khi vào GĐ1

1. Đo Codex và Antigravity **đang chạy**, trên một phiên thử riêng:
   - `sessionId` có phải id gốc không;
   - tệp nhật ký có đúng là tệp đang ghi không.
   Làm việc này trước khi viết bộ đọc cho hai loại agent đó.
2. Đo một phiên Claude sau `/clear` hoặc sau resume: `sessionId` có đổi theo id mới không.
3. Phép kiểm riêng tư quét thêm các trường `content`, `thinking`, `text`. Phép kiểm không được đụng CSDL thật của máy.
4. Khử trùng `requestId` thật và bỏ dòng `isSidechain`. Đếm Antigravity theo dạng dòng thật.
5. Kết quả đo ở phiên `done` không có `sessionId` hiện "chưa nhận ra".
7. Plugin thật **không xin `history:read`** nếu không thật cần, vì đường ghép theo lịch sử đã bỏ. Quyền này lại cho đọc tiêu đề phiên.
8. Nếu dùng CSDL nội bộ của Orca: kiểm bảng và cột có tồn tại không trước khi đọc; sai thì lỗi mềm, hiện "chưa nhận ra".
9. Đếm Codex chỉ theo dạng đã xác minh, và khử trùng sự kiện `token_count`.
6. Màu cột `Box`: tìm cách đậm hơn, chụp cả nền sáng (GĐ3).

## Codex review PR #1 (15/12/2026 khoảng 10:53)

Một worker Codex (model `gpt-6-luna`) review chỉ đọc qua Orca.

Kết luận của Codex: chưa duyệt được, vì phép kiểm trượt 5/6.
- **Nguyên nhân:** Codex chạy kiểm đúng lúc tôi đang tạm cài lỗi vào thư mục dùng chung để thử ca cố ý sai.
- Trên commit `d366c93` phép kiểm đạt 6/6.
- **Chặn lặp lại:** từ nay ca cố ý sai chạy trên bản sao tạm, không sửa thư mục dùng chung.

| Điểm Codex nêu | Xử lý |
|---|---|
| Codex: id trùng ở nhiều tệp thì lấy tệp đầu tiên | Đã sửa: nhiều tệp thì không đoán. Có phép kiểm, ca cố ý sai đã trượt |
| `docDuoi`: đoạn đọc không có dấu xuống dòng thì giữ lại dòng bị cắt | Đã sửa: trả rỗng. Có phép kiểm |
| Đếm Antigravity và Codex quá rộng | Đưa vào điều kiện GĐ1 (mục 4, 9) |
| Mục (c) chỗ trước nói "chưa có ảnh", chỗ sau có ảnh | Đã ghi chú thời điểm cập nhật. Ảnh nằm trong `.orca/` nên không có trong Git |
| `history:read` thừa khi đã bỏ đường lịch sử | Điều kiện GĐ1 (mục 7) |
| CSDL nội bộ phụ thuộc cấu trúc bảng | Điều kiện GĐ1 (mục 8) |

Sau khi sửa: phép kiểm 7/7 đạt.

## Việc làm tiếp

1. Plugin thăm dò đã gỡ khỏi Orca (`orca plugin dev unload`), lúc 10:54 ngày 15/12/2026.
2. Anh quyết sang GĐ1. Điều kiện bắt buộc ghi ở mục trên.

## Phản biện vòng 1 (15/12/2026 khoảng 10:47)

Tác tử Sonnet chỉ đọc, không thấy lập luận của tôi, tự đo lại trên máy (chỉ đọc). Kết luận của tác tử: trang trung thực về những gì chưa đo, nhưng **chưa đủ để báo "đạt"**. Có 4 điểm nặng, 10 vừa, 2 nhẹ.

**Điểm nặng, đã sửa trong trang:**

| Điểm | Đã xử lý thế nào |
|---|---|
| Tỷ lệ 15/15 tự chứng minh | Thêm bước 2: đối chiếu id cuối chuỗi và giờ sửa tệp. Kết quả: Claude 7/8 xác minh, Antigravity và Codex chưa |
| Bảng tóm tắt ghi "Đạt" khi chưa nạp thật | Đổi thành "Chưa kết luận" |
| Coi lời mô tả quyền của Orca là bằng chứng | Ghi là bằng chứng gián tiếp |
| Kết luận (c) quá tay | Ghi "dự kiến", giữ đường lui `.html` |
| Mục phản biện treo | Ghi kết quả vào đây |

**Lỗi mã, đã sửa và có phép kiểm, kèm ca cố ý sai đã trượt:**
- khớp tệp Codex theo hậu tố trần → nay phải đúng `-<id>.jsonl`;
- id gốc nối thẳng vào đường dẫn → nay kiểm bằng mẫu id, có `..` là từ chối;
- tệp Claude: trước lấy tệp đầu tiên tìm thấy, nay lấy tệp mới nhất;
- đuôi tệp không có dòng nguyên vẹn → báo riêng `duoiRong`;
- worker bỏ qua workspace không có terminal, nên có thể sót agent dạng chat → đã bỏ điều kiện này.

**Ghi nhận, để GĐ1 hoặc chờ bản nạp thật:**
- khử trùng `requestId` thật và bỏ dòng `isSidechain`;
- dạng thật của dòng Antigravity;
- tên loại agent ở `agent.listSessions` có khớp `agents.list` không;
- phép kiểm riêng tư quét thêm các trường `content`, `thinking`, `text`;
- phép kiểm không đụng CSDL thật;
- Codex đang chạy.

**Sự cố riêng tư:** phần "Cách đo" đã sửa lại cho đúng, ghi rõ nội dung lỡ in ra có nằm trong nhật ký của phiên này.
