# Tab «Key API» trong plugin Phiên & cache: thiết kế

Viết 17/12/2026 (task_156ab98f9ba0). Sửa cùng ngày theo phản biện Codex (`PHAN-BIEN-CODEX.md`, 12 điểm, 5 NẶNG), task_5a79647b7e35.
Sửa lần 2 theo xác nhận hẹp vòng 1 (task_a1bb86c3ae44), 4 điểm: NẶNG 2 (lọc cả siêu dữ liệu phản hồi thành công), NẶNG 5 (cách nhận biết khách ngắt), VỪA 6 (chỉ còn Bearer, bỏ HMAC), VỪA 9 (giữ blocklist khi bản tải lỗi).
Sửa lần 3 ngày 17/12/2026 (task_ac7bf4ef07c9) theo xác nhận hẹp vòng 2, điểm VỪA 6: xác minh đầu bên kia **trên chính kết nối gửi dữ liệu** (mục 6.2), kèm mã Đợt 1.
Sửa lần 4 ngày 17/12/2026 (task_a04125621b5e) theo Codex kiểm mù vòng 1 trên PR #6 (15 điểm): xem mục 13.
Đã có **mã Đợt 1** (`plugin/src/key-api/`, `cong-cu/key-api/goi_cong.py`), thử bằng key giả và máy chủ giả; **chưa** đo bước 0 trên Orca thật, chưa có key thật.
**Phiên sau:** kiểm lại trạng thái thật trước khi làm. FreeLLMAPI đổi mã hằng ngày; blocklist và danh mục free đổi hằng tuần; quyền plugin và host API có thể đổi theo bản Orca.
**Kỹ năng nên gọi:** `orca-cli`; `orca skills get orca-plugin-authoring` (tham chiếu `host-api`, `components`, `testing`); `agent-skills:security-and-hardening` (lưu key và cổng); `claude-api` cùng CHUNG-TT-02 (khi làm `/v1/messages`).

Nguồn đã đọc:
- Mã FreeLLMAPI commit `294c23fd0a30803e038145fe984df40e7b28365f` (16/12/2026 23:06 UTC). Bản clone ở `%TEMP%\freellmapi-src`, chỉ đọc, không chạy.
- Báo cáo `thuy-coi/nghien-cuu/api-free-xoay-key-20261217.md` và phản biện `phan-bien-api-free-20261217.md`.
- Kiểu host API trong `D:/orca-phien-cache/plugin/.orca/types` và `orca skills get orca-plugin-authoring`.

## 1. Kết luận ngắn

1. **Không cài FreeLLMAPI.** Tự làm một cổng nhỏ trong worker của plugin, chép lại khoảng 350 dòng MIT (mục 3).
2. **FreeLLMAPI KHÔNG tự cập nhật khuyến mại**, chỉ đồng bộ **danh mục model** (mục 2). Mục «Khuyến mại» phải tự làm.
3. **Lưu key** bằng `secrets` của Orca (`secrets:own`). Chỉ worker đọc; mọi lối hỏng thì khóa cả kho lẫn cổng (mục 5).
4. **Mặc định mỗi yêu cầu chỉ tới đúng một nhà cung cấp.** Chuyển sang nhà khác chỉ khi anh bật nhóm dự phòng (mục 6.3).
5. **Mọi thứ đi ra khách đều do cổng tự dựng lại:** không chuyển nguyên văn lỗi hay luồng SSE của nhà cung cấp (mục 6.4).
6. **Đợt 1 không cần chuyển đổi định dạng.** Các nhà đợt đầu đều có điểm cuối kiểu OpenAI, kể cả Gemini qua `…/v1beta/openai/`. Kiểu Anthropic để Đợt 2.
7. **Cần anh duyệt** quyền `secrets:own`. Tải tin khuyến mại là công tắc riêng, mặc định tắt (mục 8).

## 2. FreeLLMAPI có tự cập nhật khuyến mại không?

**Không. Nó chỉ đồng bộ danh mục model.**

`server/src/services/catalog-sync.ts` gọi `https://api.freellmapi.co/v1/latest` mỗi 12 giờ; tắt được bằng `CATALOG_SYNC_DISABLED=1`.
- **Tải về:** danh mục ký Ed25519 gồm model chat, embedding, giọng nói, video, máy tìm kiếm, model quyết định. Mỗi dòng có nhãn hạn mức (`quotaLabel`), thứ tự và "quirks".
- **Bản miễn phí** nhận bản chụp hằng tháng. Model mới vào bản Premium (19 đô/năm) trước, 30 ngày sau mới tới bản miễn phí (`premiumSince`).
- **Nhà cung cấp lạ** với bản cài thì bị bỏ qua (`hasProvider`, dòng 678 và 987). Muốn có nhà mới thì phải cập nhật ứng dụng (`docs/providers/llmtr.md`: "Older app versions need an update to recognize the new provider").
- **Link đăng ký** là danh sách viết cứng: `client/src/components/keys/shared.tsx`, 105 nhà, mỗi dòng `{value, label, url}`.
- **Không có** luồng nào báo ưu đãi mới, credit tặng hay nhà mới mở gói free. Chữ "promo" chỉ có trong ghi chú tài liệu.

Đối chiếu link đăng ký của FreeLLMAPI với `blocklist.yaml` của mvalentsev/awesome-free-ai-coding (17/12): **4 tên miền bị chặn**, gồm `api.airforce`, `kenari.id`, `apinex.bond`, `tokenreply.com`. FreeLLMAPI còn có bộ nối `router9` (9router, báo cáo xếp "không dùng"). Vì vậy không chép nguyên danh sách nhà cung cấp của nó.

## 3. Lấy lại phần nào (tái dùng được)

Đường dẫn tính từ `server/src/` của FreeLLMAPI. Mỗi tệp chép lại mở đầu bằng: `// Chép/chỉnh từ FreeLLMAPI (MIT, © 2026 Tashfeen Ahmed), <đường dẫn>@294c23f`. Thêm `plugin/THIRD_PARTY_NOTICES.md` có toàn văn LICENSE, đóng gói cùng plugin.

| Phần | Nguồn (tệp · dòng) | Cỡ | Cách dùng |
|---|---|---|---|
| Đọc `Retry-After` (giây hoặc ngày HTTP, trần 24 giờ) | `providers/base.ts` · `parseRetryAfterMs` 33–49 | ~20 | chép nguyên |
| Đọc thời gian chờ trong thân lỗi (`retryDelay: "17s"` của Gemini; "try again in 1m26s" của Groq) | `providers/base.ts` 51–145 (hằng số từ 53, `findStatedDelayMs` 78, `parseStatedRetryMs` 116) | ~90 | chép; chỉ lấy **số mili giây**, thân lỗi bỏ ngay |
| Gộp lời hẹn chờ khi cả chuỗi hết | `lib/retry-hint.ts` | 38 | chép nguyên. Luật: chỉ hứa `Retry-After` khi **mọi** lần đều 429 **và** đều nêu thời gian chờ; chưa gọi lần nào thì không hứa |
| Nhận diện lỗi 429, key hỏng (401/403), hết hạn mức ngày, 402 | `lib/error-classify.ts` · `isRateLimitSignal` 285, `isKeyAuthError` 402, `isDailyQuotaExhaustedError` 435, `isPaymentRequiredError` 658 | ~80 | chép chọn lọc; chạy trên thông điệp trong bộ nhớ, không lưu thông điệp |
| Bậc thời gian nghỉ theo loại lỗi | `lib/fallback-loop.ts` · `cooldownDecisionForError` 436–471; `services/ratelimit.ts` · `pacificMidnight` 53–61 | ~60 | viết lại cùng luật, bỏ nhánh Cloudflare, APINex |
| Nhận biết địa chỉ loopback | `lib/loopback.ts` · `isLoopbackAddress` | ~12 | chép nguyên |
| Mẫu che key (`gsk_`, `nvapi-`, `AIza`, `sk-`, `Bearer …`…) | `lib/log-redaction.ts` · `PATTERNS` 31–84 | ~50 | chỉ là lớp thứ hai, sau lớp so khớp chính xác key đã lưu (mục 6.4) |
| Che key trên giao diện | `lib/crypto.ts` · `maskKey` 262–266 | 5 | **không chép nguyên**: bản gốc lộ 4 ký tự đầu. Bản mới chỉ hiện `…` cùng 4 ký tự cuối; key ≤ 12 ký tự hiện `****` |
| Link lấy key của nhà chính chủ | `client/src/components/keys/shared.tsx` 92–114 | 6–8 dòng dữ liệu | Google AI Studio, Groq, Cerebras, NVIDIA, Mistral, OpenRouter |

Khoảng **350 dòng** là ước lượng. Đếm thật khi chép. Phép thử so toàn văn LICENSE trong `THIRD_PARTY_NOTICES.md` với bản ở commit `294c23f`, và kiểm mỗi tệp chép có dòng ghi công.

## 4. Bỏ phần nào, vì sao

| Bỏ | Lý do |
|---|---|
| `catalog-sync.ts`, mọi lệnh gọi `api.freellmapi.co` | Máy chủ đó thấy IP và khóa giấy phép. Spec cấm gọi máy chủ ngoài nhà cung cấp |
| `routes/update.ts`; ghi IP và User-Agent trong `app.ts` | Gọi ra ngoài; plugin không cần |
| SQLite cùng `lib/crypto.ts` (AES-256-GCM, khóa trong `.env` hoặc `.encryption-key` cạnh DB) | Điểm yếu phản biện nêu: ai đọc được thư mục là giải mã được |
| `config.ts`/`index.ts` nghe `::` hoặc `0.0.0.0` | Điểm yếu phản biện nêu. Cổng mới chỉ `listen(port, '127.0.0.1')`, không có nhánh dự phòng |
| `services/router.ts` (2.866 dòng, chấm điểm tốc độ), hedging, fusion | Quá nặng; hedging còn nhân số lần gọi |
| 105 nhà cung cấp và bộ nối riêng từng nhà | Có nhà trong blocklist; Đợt 1 chỉ cần bộ nối kiểu OpenAI |
| Nén prompt, cache phản hồi, media, tìm kiếm web, MCP, OIDC, dashboard React, Express | Ngoài phạm vi |
| `routes/anthropic.ts` (1.772 dòng) | Đợt 2 viết lại bản nhỏ |

## 5. Lưu key: giới hạn bảo vệ và cách làm (NẶNG 1)

### 5.1 Bảo vệ được gì, không được gì

- `secrets` của Orca ghi vào "encrypted secrets file" của plugin. Host trả `secrets.protection` → `{ status: 'os-keyring' | 'unavailable' }` (`orca-host/index.d.ts` dòng 98–102).
- **Chưa có bằng chứng trực tiếp** Orca dùng Electron `safeStorage` (DPAPI trên Windows). Kể cả nếu đúng, DPAPI chỉ chặn **người hay máy khác** đọc tệp. Nó **không** chặn chương trình khác chạy cùng tài khoản Windows, cũng không chặn mã của chính plugin.
- Quyền `secrets:own` cấp cho **cả plugin**: panel Phiên & cache và panel Key API đều gọi được `secrets.get`. Quy ước "chỉ worker đọc" vì thế là **luật mã, không phải hàng rào lúc chạy**. Luật này được giữ bằng phép kiểm tĩnh và soát mã.

### 5.2 Cách làm

1. **Cổng kiểm `protection`:** worker gọi `orca.host.call('secrets.protection')` và đọc trường `status`, không dùng tiện ích `SecretsApi`. Khi nào cũng khóa cả **ghi key** lẫn **khởi động cổng**, báo lý do trên bảng, không lùi về chữ trần:
   - `host.has('secrets.protection')` sai;
   - lệnh gọi ném lỗi;
   - `status !== 'os-keyring'`.
2. **Chỉ worker chạm `secrets`.** Duy nhất `key-api/kho-key.ts` được gọi `secrets.*`. Phép kiểm tĩnh duyệt **đồ thị nhập của từng `entry` panel trong manifest** (không chỉ `src/panel.tsx`). Trong đồ thị đó, không tệp nào được chứa `secrets` hay `host.call('secrets`.
3. **Lọc handler theo panel gọi.** Worker nhận `context.panel.contributionId` (`orca-worker/index.d.ts` dòng 40–42). Các lệnh `key.*`, `chuoi.*`, `cong.*`, `km.*` từ chối mọi panel khác `key-api`.
4. **Không handler nào trả key đầy đủ.**
   - `key.them` chỉ ghi.
   - `key.ds` trả bản che.
   - Phần không bí mật để trong `storage`, gồm: nhà cung cấp, nhãn, đuôi 4 ký tự, bật/tắt, trạng thái, mã lỗi gần nhất, giờ hết nghỉ.
5. **Nhãn tự nhập:** chỉ nhận `[\p{L}\p{N} _.-]{1,32}`. Từ chối nhãn có chuỗi chữ số/chữ liền nhau dài từ 16 ký tự, hoặc chứa một phần ≥ 8 ký tự của key vừa nhập (tránh dán nhầm key vào ô nhãn).
6. **Ô nhập key** là ô mật khẩu. Ô bị xóa **cả khi thêm thất bại**; thông báo lỗi chỉ là mã tự định nghĩa.

### 5.3 Phép thử (máy) và bước đo (Orca thật)

| Phép thử | Ca cố ý sai phải trượt |
|---|---|
| Host giả trả `unavailable`, ném lỗi, hoặc thiếu phương thức: `key.them` từ chối và cổng không `listen` | bỏ một trong ba nhánh kiểm |
| Panel `phien-cache` gọi `key.ds` hoặc `key.them`: bị từ chối | bỏ dòng lọc `contributionId` |
| Dò tĩnh đồ thị nhập của mọi panel trong manifest: không chạm `secrets` | thêm `host.call('secrets.get', …)` vào `key-api/panel.tsx` |
| `key.them` lỗi: ô nhập trống, thông điệp không chứa key | giữ lại giá trị ô khi lỗi |

**Đo trên Orca thật** (Đợt 1, bước 0, sau khi anh duyệt quyền):
- gọi `secrets.protection`;
- lưu, đọc lại, xóa một giá trị giả, có khởi động lại Orca ở giữa;
- tìm trong mã Orca đã cài xem backend là gì, trước khi viết chữ "DPAPI" vào bất cứ đâu.

## 6. Cổng nội bộ kiểu OpenAI

### 6.1 Chạy ở đâu, sống bao lâu

- Chạy trong worker `trusted-worker` có sẵn bằng `node:http`, `listen(cong, '127.0.0.1')`. Cổng mặc định 3101, đổi được trong cài đặt.
- Cổng bận: báo lỗi, **không tự dò cổng khác**.
- Đóng Orca hay tắt plugin: cổng tắt theo. Giới hạn này chấp nhận ở Đợt 1.
- `deactivate` phải làm đủ:
  - đóng máy chủ và mọi kết nối;
  - hủy mọi lịch hẹn;
  - hủy (`abort`) mọi lệnh gọi lên nhà cung cấp đang chạy.

### 6.2 Kiểm cửa vào (VỪA 6)

Mọi route, kể cả `/v1/models`:
1. Địa chỉ nguồn là loopback (`isLoopbackAddress`).
2. **Đúng một** header `Host`, khớp tuyệt đối `127.0.0.1:<cổng>` hoặc `localhost:<cổng>`.
3. **Đúng một** `Authorization: Bearer <token>`, so bằng `crypto.timingSafeEqual`. Host hay Authorization xuất hiện hai lần thì trả 400.
4. Có header `Origin`, kể cả `null`: 403. Cổng chỉ phục vụ CLI và script, không bật CORS, `OPTIONS` trả 403.
5. Thân yêu cầu đếm theo từng đoạn nhận được. Vượt 4 MB thì cắt kết nối, trả 413.

Ca nào bị từ chối ở đây đều không gọi nhà cung cấp.

**Mã nội bộ cho Python: chọn B**, Windows Credential Manager. Lý do (điểm 6 của Codex):
- biến môi trường người dùng truyền sang mọi tiến trình con;
- clipboard có thể lưu lịch sử.

Cách làm:
- Token 32 byte ngẫu nhiên, lưu trong `secrets` của plugin, đồng thời ghi vào Credential Manager: target `phien-cache-cong`, user `local`.
- Ghi bằng script PowerShell nhỏ trong repo, gọi `CredWriteW` qua P/Invoke. **Token đưa vào qua stdin, không qua đối số dòng lệnh.**
- Nút «Đổi token»: tạo token mới, ghi cả hai nơi; token cũ hết hiệu lực ngay.
- Nút «Thu hồi»: xóa cả hai nơi. Cổng từ chối mọi yêu cầu tới khi có token mới.
- Bỏ nút «Chép token».
- Python đọc bằng `keyring.get_password("phien-cache-cong", "local")`. Bước 0 phải đo xem backend WinVault của `keyring` có đọc đúng target này không; nếu không thì script ghi theo định dạng `keyring` cần.
- OpenCode: lệnh khởi động nhỏ đọc Credential Manager rồi đặt biến **chỉ cho tiến trình đó**.

**Một cơ chế xác thực duy nhất: Bearer trên mọi route, không có ngoại lệ** (sửa theo xác nhận hẹp VỪA 6). Bản trước có thêm bước HMAC `xac-thuc` không cần token; bước đó **bỏ hẳn**, cùng route `/v1/phien-cache/xac-thuc`. Lý do:
- HMAC chỉ chống một tiến trình **không đọc được token** mà chiếm cổng. Tiến trình chạy cùng tài khoản Windows đọc được Credential Manager, nên HMAC không chặn nó.
- Hai bước (xác thực rồi gửi) chạy trên hai kết nối khác nhau. Máy chủ có thể bị đổi giữa hai bước, nên lại phải ràng buộc xác thực với kết nối. Thêm cơ chế thì thêm chỗ hở mà không thêm bảo vệ thật.

**Cổng bị chiếm khi Orca tắt** (tiến trình khác nghe cổng 3101): xử lý **phía khách**, không thêm route nào. Sửa theo xác nhận hẹp vòng 2 (VỪA 6): cách cũ "tra tiến trình đang nghe cổng rồi mới kết nối" **bỏ**, vì Orca có thể dừng sau lúc tra và trước lúc kết nối. Cách mới xác minh **trên chính kết nối gửi dữ liệu** (`cong-cu/key-api/goi_cong.py`, `KetNoiXacMinh.connect` và `xac_minh_ket_noi`):
1. **Mở kết nối TCP trước**, chưa ghi byte nào.
2. Lấy cặp 4 thành phần của kết nối vừa mở (`getsockname`, `getpeername`). Tra bảng TCP của Windows (`GetExtendedTcpTable`, `TCP_TABLE_OWNER_PID_ALL`) tìm **đúng một** dòng `ESTABLISHED` có local `127.0.0.1:<cổng>` và remote `127.0.0.1:<cổng-khách>`. Chủ của dòng đó là tiến trình giữ đầu bên kia của **chính kết nối này**. Dòng này có ngay khi bắt tay xong, kể cả khi máy chủ chưa `accept`.
3. `OpenProcess` tới PID đó (giữ handle thì PID chưa thể bị tái dùng) rồi kiểm:
   - SID trong token của chủ kết nối phải trùng SID của khách. Không mở được tiến trình hoặc không đọc được SID thì từ chối.
   - Chấp nhận Orca đã cài tại `%LOCALAPPDATA%\Programs\orca\Orca.exe` hoặc worker tại `%APPDATA%\orca\runtime\bun-aot\<phiên bản>\orca-runtime.exe`. Phiên bản gồm ba nhóm chữ số ASCII cách nhau bằng dấu chấm, ví dụ `1.4.315`. Lấy hai thư mục gốc từ Windows cho tài khoản hiện tại bằng `SHGetFolderPathW`.
   - Với mọi đường dẫn do `QueryFullProcessImageNameW` trả về, chỉ nhận đường tuyệt đối trên ổ cố định, loại UNC và thành phần `..`. Giải liên kết bằng `realpath(strict=True)` rồi yêu cầu đường dẫn vẫn khớp đường ban đầu khi so không phân biệt hoa thường. Vì vậy cả junction chuyển thư mục phiên bản ra ngoài cũng bị từ chối.
   - Riêng worker phải có **cha trực tiếp** là Orca đã cài, cùng SID và còn chạy. Lấy PID cha từ handle của worker bằng `NtQueryInformationProcess`. Mở handle cha và kiểm tra thời điểm tạo bằng `GetProcessTimes`. Cha phải ra đời trước worker để loại trường hợp PID cha cũ đã được cấp lại.
4. **Tra lại bảng**: dòng của kết nối vẫn thuộc đúng PID đó, rồi mới đóng handle.
5. Đạt cả bốn bước mới ghi token và prompt **lên chính socket đó**. Sai bất kỳ bước nào: đóng socket, không gửi gì. `connect()` của `http.client` được ghi đè, nên mỗi kết nối mới (kể cả khi `http.client` tự mở lại) đều xác minh lại; không lưu kết quả.

Vì sao đủ: một kết nối TCP đã thiết lập không chuyển được sang tiến trình khác (trừ khi tiến trình đang giữ nó tự nhân bản handle). Nếu Orca dừng sau bước 4, kết nối đã xác minh bị đóng theo, dữ liệu không tới ai; kết nối mới tới kẻ chiếm cổng thì trượt bước 3.

**Giới hạn của phép kiểm cha.** Bản runtime 1.4.315 đo ngày 21/12 không có chữ ký Authenticode. Tài khoản hiện tại có quyền ghi vào `%APPDATA%\orca\runtime`. Nếu một tiến trình tự đặt tệp giả đúng chỗ rồi tự khởi chạy, phép kiểm cha sẽ loại nó. Phép kiểm này không chứng minh nội dung tệp là bản gốc. Nếu cùng tài khoản thay tệp trước khi Orca khởi chạy nó hoặc can thiệp được vào quan hệ cha con, kiểm tra vẫn có thể đạt. Tiến trình cùng tài khoản cũng vốn có thể đọc token trong Credential Manager. Khách không kiểm chữ ký khi kết nối.

**OpenCode** không tự xác minh được, nên không cho nó nối thẳng vào cổng. Lệnh `python goi_cong.py opencode -- <lệnh opencode>`:
- chạy một **trạm chuyển tiếp** trên `127.0.0.1:<cổng ngẫu nhiên>`, sống cùng tiến trình OpenCode (gắn Job Object `KILL_ON_JOB_CLOSE`: trạm chết thì OpenCode chết theo);
- đặt `PHIEN_CACHE_BASE_URL` và `PHIEN_CACHE_KEY` **chỉ cho tiến trình con**. `PHIEN_CACHE_KEY` là **mã phiên ngẫu nhiên**, không phải token cổng; OpenCode không bao giờ cầm token cổng;
- với mỗi yêu cầu của OpenCode, trạm kiểm Host, Origin, mã phiên, đường dẫn (chỉ `/v1/models` và `/v1/chat/completions`), rồi mở **một kết nối mới** tới cổng và xác minh như trên trước khi ghi token và prompt. Không xác minh được thì trả 502 `cong_khong_xac_minh`.
- Cấu hình OpenCode: provider kiểu OpenAI với `baseURL` `{env:PHIEN_CACHE_BASE_URL}` và `apiKey` `{env:PHIEN_CACHE_KEY}`.

**Token đọc ra sao:** `goi_cong.py` đọc Credential Manager bằng `CredReadW` (thư viện chuẩn, không cần cài `keyring`; máy này chưa cài `keyring`, đo 17/12). Blob ghi theo định dạng `keyring` WinVault (UTF-16LE, user `local`), nên `keyring.get_password("phien-cache-cong", "local")` vẫn đọc được nếu sau này cài. Kịch bản PowerShell ghi token được nhúng trong `cred.ts` và chạy bằng `-EncodedCommand` (đối số chỉ có lệnh và tên target đã kiểm mẫu), token qua stdin, cửa sổ ẩn.

**Giới hạn đã biết (Duet vòng 1, VỪA 2): plugin Orca khác nghe cổng 3101.** Bước xác minh chỉ chứng minh đầu bên kia của kết nối là `Orca.exe` đã cài, chạy cùng tài khoản. Nó **không** chứng minh đó là worker của phien-cache. Mọi plugin Orca đều chạy trong chính `Orca.exe`; nếu một plugin khác (hoặc plugin này chưa chạy mà plugin khác đã chiếm cổng 3101) nghe cổng đó thì khách vẫn đạt cả bốn bước, và plugin kia nhận token cổng cùng prompt. Phép thử «kẻ chiếm cổng nhận 0 byte» (bảng dưới) chỉ đúng với kẻ chiếm **không phải** `Orca.exe` cùng tài khoản. Không chặn bằng máy được ở khách: tiến trình `Orca.exe` không cho biết plugin nào nghe cổng. Hệ quả: cài plugin lạ vào Orca thì plugin đó đọc được prompt đi qua cổng; chỉ cài plugin mình tin. Chưa có cách chặn; muốn chặn phải thêm bước chứng minh danh tính worker (cần Orca cấp cơ chế) hoặc đổi cổng sang tiến trình riêng. Việc nợ đã nêu với Thủy Còi.

Kẽ hở còn lại phải ghi rõ: tiến trình **cùng tài khoản** vốn đọc được token trong Credential Manager, nên không cơ chế nào ở cổng chống được nó. Khi nào cần chống, phải tách cổng sang tài khoản dịch vụ riêng (ngoài Đợt 1).

| Phép thử | Ca cố ý sai phải trượt |
|---|---|
| `server.address().address === '127.0.0.1'`; nối tới IP LAN của máy bị từ chối | đổi thành `0.0.0.0` |
| Host sai + token đúng; Host đúng + token sai; token đã thu hồi; Host hoặc Authorization lặp: đều từ chối, máy chủ giả nhận 0 yêu cầu | bỏ kiểm Host |
| `Origin: null`, `Origin: http://evil.test`, `OPTIONS`: 403, phản hồi không có header CORS | bỏ kiểm Origin |
| Thân chia đoạn vượt 4 MB: 413 | chỉ đọc `Content-Length` |
| Cổng bận: báo lỗi, không nghe cổng khác | bật dò cổng |
| Đổi token: token cũ 401 | không xóa token cũ trong bộ nhớ |
| Mọi route, kể cả `GET /v1/models` và một đường dẫn lạ, khi thiếu token: 401, máy chủ giả nhận 0 | miễn token cho `/v1/models` |
| Dò tĩnh bảng route: không route nào được bỏ bước kiểm Bearer, và không còn `xac-thuc` | thêm lại route `xac-thuc` miễn token |
| Khách Python (`test_goi_cong.py`; «Orca» giả chạy bằng node.exe, kẻ chiếm cổng chạy bằng python.exe): kẻ chiếm cổng nhận **0 byte** (kẻ chiếm cổng **không phải** `Orca.exe` cùng tài khoản; plugin Orca khác nghe cổng 3101 thì không chặn được: xem «Giới hạn đã biết» ở trên). **Đổi máy chủ sau lúc tra và trước lúc kết nối trong cùng một lần gọi** (đúng tình huống Codex nêu): cách tra cũ vẫn thấy «Orca» đang nghe, nhưng máy thay thế nhận 0 token và 0 prompt. Đổi máy giữa hai lần gọi, và khi `http.client` tự mở lại kết nối: cũng 0 | bỏ bước xác minh; tra tiến trình nghe cổng trước rồi mới kết nối (cách cũ); lưu kết quả tra từ lần trước |
| Trạm OpenCode: cổng nhận token cổng, không nhận mã phiên; sai mã phiên 401 và cổng nhận 0; kẻ chiếm cổng nhận 0 (kể cả đổi máy sau lúc tra, trước lúc kết nối, và giữa hai kết nối); biến môi trường chỉ có ở tiến trình con | trạm không xác minh kết nối tới cổng; trạm nhận mọi mã phiên |

### 6.3 Ai được nhận prompt (NẶNG 4)

- **Chọn rõ đích.** Tên model phải viết `nhà/model` (`groq/llama-…`) hoặc `chuoi:<tên>`. Mặc định có một chuỗi `chuoi:mac-dinh` gồm **một nhà duy nhất** do anh chọn.
- **Model lạ** (không có trong bảng): trả 400 `model_khong_ro`, gọi nhà cung cấp 0 lần. Không có `auto`, không tự đổi model.
- **Xoay trong một nhà:** chỉ xoay giữa **các key của cùng nhà và cùng model đã chọn**.
- **Chuyển sang nhà khác** chỉ khi chuỗi đó có `nhomDuPhong` do anh bật trên bảng, kèm danh sách nhà được nhận.
  - Bảng đánh dấu nhà **trung gian**: OpenRouter chuyển prompt tiếp cho bên thứ ba.
  - Chuyển nhà thì gửi **cả lịch sử hội thoại và kết quả công cụ**; câu cảnh báo này hiện ngay cạnh công tắc.
- Bộ chặn thư mục của hàm bọc Python (Đợt 3) không bao phủ khách HTTP gọi thẳng. Vì vậy giới hạn người nhận phải nằm **ở cổng**, như trên.

| Phép thử | Ca cố ý sai phải trượt |
|---|---|
| Nhà A và B cùng tên model; dự phòng tắt; A trả 500 hoặc quá giờ: B nhận **0** yêu cầu, khách nhận lỗi | mặc định bật dự phòng |
| Model không có trong bảng: 400, mọi máy chủ giả nhận 0 | lùi về chuỗi mặc định |
| Dự phòng bật với nhóm {A, B}: C không bao giờ nhận | không lọc theo nhóm |

### 6.4 Dữ liệu trả ra và log không lộ key (NẶNG 2)

Nguyên tắc: **dữ liệu trả lại cho khách do cổng tự dựng.** Không chuyển nguyên văn thân lỗi, header hay luồng của nhà cung cấp.
- **Lỗi:** khách chỉ nhận `{"error":{"code":"<mã tự định nghĩa>","nha":"groq","thu_lai_sau":<giây|null>}}`. Thân lỗi của nhà cung cấp chỉ dùng trong bộ nhớ để phân loại và đọc số giây chờ, rồi bỏ đi.
  - Mã: `nha_429`, `nha_402`, `key_hong`, `nha_5xx`, `het_gio`, `chuyen_huong`, `khong_ro_ket_qua`, `het_ngan_sach`, `cong_ban`, `model_khong_ro`, `model_402` (402 khi gọi model, kể cả khi cặp đang nghỉ), `model_cam` (502: model bị cấm với key này), `vua_duoc` (503: key đang nghỉ nốt sau một lượt bị từ chối nhưng lượt khác vừa gọi được; tự hết, khách thử lại sau `dat_lai_luc`).
  - Mọi handler bọc `try/catch` rồi trả mã. Không bao giờ dùng `String(e)` hay `e.message`.
- **Header trả lời:** không chép header nào của nhà cung cấp. Header hạn mức chỉ đọc thành **số nguyên không âm** (`/^\d{1,12}$/`) để lưu; giá trị khác bỏ qua.
- **Phản hồi thành công, cả không stream lẫn SSE** (sửa theo xác nhận hẹp NẶNG 2): đi qua **cùng một hàm** `dungLai(obj, cheDo)`. Hàm này dựng **đối tượng mới** theo danh sách trắng, kiểm kiểu từng trường con. Trường lạ ở mọi tầng bị bỏ.

  | Trường ra | Lấy từ đâu |
  |---|---|
  | `id` | **cổng tự tạo** `pc-<16 hex ngẫu nhiên>`, mỗi lượt một id; không lấy id của nhà |
  | `object` | hằng `chat.completion` hoặc `chat.completion.chunk` |
  | `created` | đồng hồ của cổng (giây) |
  | `model` | **chuỗi `nhà/model` khách đã yêu cầu**, không lấy `model` nhà trả về |
  | `choices[]` | tối đa 8 phần tử. `index` là số nguyên 0–7; `finish_reason` thuộc `stop`, `length`, `tool_calls`, `content_filter` hoặc `null`, khác thì thành `null` |
  | `message` / `delta` | chỉ `role` (`assistant`), `content` (chuỗi hoặc `null`), `tool_calls[]` |
  | `tool_calls[]` | `index` (số nguyên), `type` (`function`), `function.name` (`^[A-Za-z0-9_.-]{1,64}$`), `function.arguments` (chuỗi). Trường `id` nhận khi khớp `^[A-Za-z0-9_-]{1,64}$`, vì khách cần id này để gửi lại kết quả công cụ; sai mẫu thì cổng tạo id thay và giữ bảng ánh xạ trong lượt đó |
  | `usage` | chỉ `prompt_tokens`, `completion_tokens`, `total_tokens`, mỗi trường là số nguyên 0–10⁹. Mọi trường con khác (`*_details`, trường lạ lồng trong) bị bỏ |

  - Sai kiểu ở trường bắt buộc thì cả phản hồi thành lỗi tự dựng `nha_tra_sai_dinh_dang`.
  - **Header trả cho khách** do cổng đặt, và chỉ gồm:
    - `Content-Type`;
    - `Cache-Control: no-store`;
    - `X-Content-Type-Options: nosniff`;
    - `x-phien-cache-nha` (tên nhà, từ bảng của cổng).

    Không có header nào lấy từ nhà cung cấp, kể cả `x-request-id`.
- **SSE:** không chuyển byte nguyên văn. Cổng ghép đệm theo ranh giới sự kiện (`\n\n`), vì một sự kiện có thể chia nhiều đoạn, rồi phân tích từng `data:`:
  - JSON hợp lệ: đưa qua `dungLai(…, 'chunk')` rồi gửi.
  - `[DONE]`: gửi.
  - Sự kiện có `error`, không phân tích được, hay vượt 1 MB: thay bằng một sự kiện lỗi tự dựng có mã, rồi đóng luồng.
  - Dòng `event:`, `id:`, `retry:` và chú thích `:` của nhà cung cấp: bỏ.
- **Đổi ở lần 5 (17/12/2026, `NGUYEN-NHAN-GOC.md`):** storage và bảng không còn lớp lọc ở điểm ra; bất biến giữ ở cửa vào dưới một khóa ghi (`KhoGhi`). Phản hồi cho khách che MẢNH ≥ 8 ký tự không phân biệt hoa thường (không chỉ nguyên key). Đoạn dưới là thiết kế cũ.
- **Lớp che cuối** chạy trên **mọi chuỗi đi ra**: phản hồi thành công (kể cả `content`, `arguments`, `tool_calls[].id`), phản hồi lỗi, `orca.log`, `storage`, thông báo panel.
  1. Thay **mọi key đã lưu và token nội bộ** đang có trong bộ nhớ bằng so khớp chính xác.
  2. Sau đó, riêng với log, `storage` và panel, chạy thêm bảng `PATTERNS`. Phản hồi cho khách không chạy `PATTERNS`, để không làm hỏng mã hay văn bản bình thường do model viết ra.

  Với SSE, so khớp chạy trên **đoạn văn bản đã ghép của từng `choices[i]`**, và giữ lại phần đuôi dài bằng key dài nhất trừ 1 ký tự trước khi gửi. Nhờ vậy, một key bị model chia qua hai sự kiện vẫn được thay.
- **Giới hạn phải nói rõ:** lớp che chỉ thay **key và token cổng đang giữ**. Bí mật khác do khách tự đưa vào prompt rồi model nhắc lại thì vẫn đi qua. Thiết kế phân biệt **dữ liệu khách gửi vào** (không lọc ngoài so khớp chính xác) với **dữ liệu nhà cung cấp tự thêm** (lỗi, header, id, trường lạ: bỏ hết).

| Phép thử (key giả **không có tiền tố quen**, ví dụ 40 ký tự ngẫu nhiên, cùng token nội bộ giả) | Ca cố ý sai phải trượt |
|---|---|
| Máy chủ giả nhét key vào: thân lỗi JSON, lỗi kiểu RPC (`error.details[]`), header `x-debug`, sự kiện SSE lỗi **chia ba đoạn**, trường lạ trong sự kiện SSE thường. Dò `orca.log`, `storage`, `key.ds`, thông báo panel, phản hồi và luồng: không thấy key, không thấy token | chuyển nguyên văn thân lỗi; hoặc chuyển byte SSE nguyên văn; hoặc bỏ lớp so khớp chính xác (chỉ còn `PATTERNS`, nên key không tiền tố lọt) |
| **Phản hồi thành công, chạy ở cả hai chế độ không stream và SSE:** máy chủ giả đặt key giả vào `id`, `model`, `system_fingerprint`, `usage.prompt_tokens_details.x`, một trường lạ lồng trong `usage`, `choices[0].message.extra`, `tool_calls[0].id`, và header `x-request-id`. Khách nhận: `id` dạng `pc-…`, `model` đúng chuỗi đã yêu cầu, `usage` đúng ba số, không có key ở thân hay header | chép `id`/`model` của nhà; hoặc chép nguyên `usage`; hoặc chép header của nhà |
| Tách khỏi nội dung model: key giả nằm trong `content`, chia qua hai sự kiện SSE: khách nhận chuỗi đã thay. Một chuỗi bình thường giống mẫu `sk-…` nhưng không phải key đã lưu thì giữ nguyên | không giữ phần đuôi giữa hai sự kiện; hoặc chạy `PATTERNS` trên nội dung trả khách |
| `usage.total_tokens` là chuỗi hoặc số âm: trường bị bỏ hay lỗi `nha_tra_sai_dinh_dang`, không chép | không kiểm kiểu |
| Handler ném lỗi có key trong thông điệp: panel chỉ nhận mã | trả `e.message` |
| Header `x-ratelimit-remaining: abc<key>`: không lưu | lưu chuỗi thô |

### 6.5 Gọi ra ngoài: chặn chuyển hướng, dựng header mới (NẶNG 3)

- Mọi `fetch` đi qua **một hàm duy nhất** `goiRa(url, init)` với các luật:
  1. Kiểm `url` có nằm trong danh sách đích cho phép, gồm: bảng `base_url` của nhà cung cấp, cộng nguồn tin ở mục 8 khi công tắc tải tin đang bật.
  2. Luôn đặt `redirect: 'manual'`. Gặp 3xx (hay `type === 'opaqueredirect'`) thì báo lỗi `chuyen_huong`, **không đi theo**. Kiểm `response.redirected` sau khi gọi là quá muộn, nên không dựa vào nó.
  3. Header gửi đi **dựng mới hoàn toàn**: `Content-Type`, `Accept`, và khóa của đúng nhà đó (`Authorization: Bearer …`). Không chuyển token nội bộ, cookie hay bất kỳ header nào của khách.
- Bảng nhà cung cấp (viết cứng):
  - `generativelanguage.googleapis.com/v1beta/openai`
  - `api.groq.com/openai/v1`
  - `integrate.api.nvidia.com/v1`
  - `openrouter.ai/api/v1`
  - `api.cerebras.ai/v1`
  - `api.mistral.ai/v1`

  Không có ô nhập URL tùy ý. Ở chế độ thử, `base_url` được ghi đè sang máy chủ giả.
- Dò tĩnh "chỉ có một chỗ gọi `fetch`" giữ cho luật trên không bị đi vòng. Dò tĩnh **không thay** phép thử chạy dưới đây.

| Phép thử | Ca cố ý sai phải trượt |
|---|---|
| Hai máy chủ giả; máy 1 trả 307 rồi 308 về máy 2. Thử với chat, `key.thu` và `km.kiem`: máy 2 nhận **0** yêu cầu, khách nhận `chuyen_huong` | `redirect: 'follow'` |
| Khách gửi `Cookie`, `X-Foo`, và token nội bộ: máy chủ giả không nhận header nào trong số đó | chép header của khách |
| URL ngoài danh sách cho phép: `goiRa` từ chối, 0 kết nối | bỏ kiểm danh sách |
| Dò tĩnh: thư mục `key-api/` chỉ có `goiRa` gọi `fetch` | thêm một `fetch` trực tiếp |

### 6.6 Ngân sách gọi, hạn giờ, đồng thời (NẶNG 5)

Mỗi yêu cầu của khách:
1. **Bộ đếm lần gọi:** tăng **trước** mỗi lần gọi lên nhà cung cấp, tối đa 8. Danh sách ứng viên (key, model, nhà) được **bỏ trùng** trước khi chạy.
2. **Một hạn giờ chung 45 giây**, tính từ lúc nhận yêu cầu tới byte đầu tiên trả cho khách. Không đặt lại theo key hay theo nhà.
3. **Khách ngắt** (sửa theo xác nhận hẹp NẶNG 5): **không dựa vào `req.on('close')` đơn thuần**. `IncomingMessage` phát `close` cả khi thân yêu cầu đã đọc xong bình thường, nên hủy theo nó sẽ cắt luồng hợp lệ. Chỉ coi là khách ngắt khi gặp một trong hai trường hợp:
   - **Đang nhận thân:** `req` phát `close` mà `req.complete === false`. Hủy, gọi nhà cung cấp 0 lần.
   - **Đã nhận đủ thân:** `res` phát `close` mà `res.writableFinished === false` (phản hồi chưa ghi xong mà kết nối đã đóng), hoặc `res` phát `error`. Gọi `controller.abort()` cho lệnh gọi lên đang chạy, đánh dấu lượt «khách ngắt», không gọi thêm lần nào.

   Gom vào một hàm `khachDaNgat(req, res)` gắn đúng một `AbortController` cho cả lượt. Hạn giờ 45 giây và `abort` khi khách ngắt cùng dùng controller này. `res` phát `close` sau khi đã ghi xong (`writableFinished === true`) là kết thúc bình thường, không làm gì.
4. **Đã gửi header hay byte đầu tiên cho khách:** không gọi thêm lần nào nữa. Lỗi giữa luồng thì đóng luồng bằng sự kiện lỗi tự dựng.
5. **Không gửi lại khi chưa rõ kết quả.** Lệnh gọi đã gửi đi rồi mất kết nối hay quá giờ, chưa nhận mã HTTP: trả `khong_ro_ket_qua`, **không thử key hay nhà khác**, vì nhà trước có thể đã xử lý và đã tính phí. Chỉ thử tiếp khi đã nhận **mã HTTP rõ ràng** (429, 402, 401, 403, 5xx).
6. **Lỗi 403:**
   - key hỏng (theo `isKeyAuthError`): nghỉ cả key;
   - model bị cấm: nghỉ cặp key+model 24 giờ.

   Cả hai trường hợp đều không thử lại cùng cặp trong lượt đó.

Toàn cổng:
- **Giới hạn đồng thời:** tối đa 4 lệnh gọi lên nhà cung cấp cùng lúc, 2 cho mỗi key. Vượt thì trả ngay `cong_ban` (429 nội bộ), không xếp hàng.
- **Ngân sách tổng theo ngày:** cho mỗi key, mỗi nhà và toàn cổng; mặc định 500, 1.000 và 2.000 lượt, đổi được trên bảng. Hết ngân sách thì trả `het_ngan_sach`, gọi nhà cung cấp 0 lần.
- **Thời gian nghỉ ghi ngay vào bộ nhớ** khi nhận lỗi; `storage` chỉ là bản lưu theo lô. Nghỉ theo **đúng phạm vi hạn mức**:

  | Lỗi | Nghỉ ở phạm vi |
  |---|---|
  | 429 theo phút | cặp key+model |
  | hết ngày | cả key; với Gemini tính tới nửa đêm Pacific |
  | HTTP 402 khi gọi model | cặp key/model |
  | «Thử key» trả 402 hoặc mã khác báo hết tiền (ví dụ 429 insufficient_quota) | cả key |
  | hạn mức tính theo dự án (Gemini: các key cùng project chung hạn mức) | cả nhóm key mà anh gắn chung «dự án» trên bảng |

- **Tất cả key đang nghỉ:** trả lỗi ngay, gọi nhà cung cấp 0 lần.

**Xoay khi chạm 90% hạn mức** (quy tắc anh Dũng đặt 17/12/2026):
- **Khi đo được** hạn mức của một key (header `x-ratelimit-limit-*` và `x-ratelimit-remaining-*` của lần gọi trước, hoặc giới hạn anh nhập cho key, so với bộ đếm của cổng) và **đã dùng ≥ 90%** ở bất kỳ cửa sổ nào (yêu cầu/token, phút/ngày): coi key đó **đang nghỉ** tới lúc cửa sổ đặt lại. Giờ đặt lại lấy từ `x-ratelimit-reset-*` (số giây, mốc epoch, hoặc thời lượng của Groq/OpenAI như `2m59.56s`, `7.66s`, `250ms`: `docThoiLuong` trong `loi.ts`); không đọc được thì tới hết cửa sổ. Yêu cầu kế dùng key khác **ngay**, không đợi 429.
- Áp dụng tương tự cho **cả nhà** (hay nhóm «dự án») khi hạn mức chung chạm 90%.
- Chuyển sang nhà khác vẫn chỉ khi dự phòng đã bật (mục 6.3). Nếu không còn key nào dưới 90%, trả `nha_429`, **không** dùng tiếp 10% còn lại. Giờ đặt lại sớm nhất chỉ ghi trong thân lỗi (`dat_lai_luc`) và trên bảng, **không** đặt thành header `Retry-After`: giờ đó là ước tính của cổng, không phải lời hẹn của nhà cung cấp.
- **Không đo được** hạn mức thì giữ luật cũ: xoay khi gặp 429.
- Trên bảng, cột «Đã dùng» hiện phần trăm khi đo được, và «không đo được» khi không.

| Phép thử | Ca cố ý sai phải trượt |
|---|---|
| Chuỗi ứng viên trùng nhau dài 12: số lần gọi ≤ 8, không lặp cặp | bỏ bỏ-trùng hoặc bỏ trần 8 |
| 403 model bị cấm: cặp đó không được gọi lại trong lượt | coi 403 như 429 |
| Mọi key đang nghỉ: 0 lần gọi, trả lỗi ngay | không kiểm trước khi gọi |
| Máy chủ giả treo (đồng hồ giả): hủy ở giây 45, đúng 1 lần gọi, khách nhận `khong_ro_ket_qua`, không gọi key thứ hai | thử tiếp sau khi quá giờ |
| Hai nhà, mỗi nhà tốn 30 giây trước 429: hạn giờ không đặt lại khi sang nhà 2 | mỗi nhà một đồng hồ |
| Hai khách cùng lúc với giới hạn 1: khách thứ hai nhận `cong_ban`, máy chủ giả nhận 1 | bỏ giới hạn đồng thời |
| **Không ngắt:** POST gửi đủ thân rồi chờ; máy chủ giả trả SSE chậm (10 sự kiện, mỗi sự kiện cách 500 ms): khách nhận đủ 10 sự kiện và `[DONE]`; lệnh gọi lên không bị hủy | hủy theo `req.on('close')` không kiểm `req.complete` (luồng bị cắt sau khi đọc xong thân) |
| **Ngắt thật giữa luồng:** khách hủy socket sau sự kiện thứ 3: máy chủ giả thấy kết nối bị hủy trong vòng 200 ms, không có lần gọi tiếp, lượt ghi «khách ngắt» | không nối `res` `close` (khi `writableFinished === false`) với `abort` |
| **Ngắt khi đang gửi thân:** khách gửi nửa thân rồi hủy: nhà cung cấp nhận 0 | chỉ kiểm sau khi đọc xong thân |
| Phản hồi không stream ghi xong rồi `res` mới `close`: không ghi «khách ngắt», không gọi `abort` | coi mọi `close` là ngắt |
| Lỗi sau khi đã gửi byte đầu: 0 lần gọi thêm | cho xoay sau byte đầu |
| Ngân sách key bằng 0: 0 lần gọi | không kiểm ngân sách |
| **90%:** lần gọi trước trả `limit=100, remaining=9`: yêu cầu kế dùng key 2. `remaining=11`: vẫn dùng key 1. Mọi key ≥ 90%: 0 lần gọi | bỏ kiểm 90%; đổi ngưỡng thành `>` 90% (ca ranh giới `remaining=10` phải sang key 2) |
| `retry-hint`: hai 429 trong đó một lần thiếu thời gian chờ; 500 lẫn 429; chưa gọi lần nào: không hứa `Retry-After` | bỏ cờ `unknown` |

### 6.7 Lối vào và trạng thái

- `GET /v1/models`: chỉ các `nhà/model` và `chuoi:*` đang bật.
- `POST /v1/chat/completions`: có và không stream.
- Trạng thái lưu trong `storage`, ghi theo lô tối đa 10 giây một lần, gồm:
  - số lượt và số 429 theo ngày;
  - số hạn mức đo được;
  - giờ hết nghỉ;
  - mã lỗi gần nhất.

  **Không lưu** prompt, nội dung trả lời hay thân lỗi.

## 7. Tab trong plugin

Panel thứ hai trong `plugin/orca-plugin.json`: id `key-api`, tiêu đề «Key API», icon `plug`, `ui: components`. Mã đặt ở `plugin/src/key-api/`:

| Tệp | Việc |
|---|---|
| `kho-key.ts` | thêm, xóa, tạm tắt, che; nơi **duy nhất** gọi `secrets.*` |
| `nha-cung-cap.ts` | bảng nhà cung cấp: `base_url`, link lấy key, đánh dấu trung gian |
| `goi-ra.ts` | `goiRa`: danh sách đích, `redirect: 'manual'`, header dựng mới |
| `loi.ts` | nhận diện lỗi, thời gian nghỉ, `Retry-After`, ngưỡng 90% |
| `che.ts` | lớp che (so khớp chính xác, rồi `PATTERNS`) |
| `cong.ts` | máy chủ, kiểm cửa vào, chọn ứng viên, ngân sách, SSE dựng lại |
| `khuyen-mai.ts` | tải tin (khi bật), lọc, so bản trước |
| `panel.tsx` | giao diện; chỉ nhập `orca` và tệp tương đối |

Lệnh worker, chỉ nhận từ panel `key-api`:
- `key.ds`, `key.them`, `key.xoa`, `key.bat`, `key.thu`
- `chuoi.ds`, `chuoi.dat`
- `cong.trangThai`, `cong.doiToken`, `cong.thuHoi`
- `km.ds`, `km.kiem`

Nội dung bảng:
1. **Cổng:** đang nghe hay không, địa chỉ, lượt hôm nay, ngân sách còn lại, nút «Đổi token» và «Thu hồi».
2. **Key:** nhà, nhãn, `…abcd`, trạng thái, gồm:
   - **xanh:** dùng được;
   - **vàng:** đang nghỉ tới HH:MM, hoặc đã dùng ≥ 90%;
   - **đỏ:** key hỏng, hoặc hết ngày;
   - **xám:** tạm tắt.

   Mỗi dòng có thêm: «Đã dùng» (% hoặc «không đo được»), 429 hôm nay, mã lỗi gần nhất, các nút «Tạm tắt», «Thử», «Xóa» (xóa phải xác nhận).
3. **Chuỗi:** nhà/model theo thứ tự, công tắc «Nhóm dự phòng» kèm cảnh báo gửi cả lịch sử hội thoại sang nhà khác.
4. **Khuyến mại:** mục 8.

**Khả năng chạy chưa đo (VỪA 7)**, Đợt 1 bước 0, bằng một worker thử với máy chủ giả trên Orca thật:
- `listen` và `fetch` trong worker;
- đóng panel, cổng vẫn chạy;
- lưu tệp làm worker tải lại, rồi tắt plugin: cổng được giải phóng (nối lại bị từ chối), lịch hẹn bị hủy, luồng đang chạy bị hủy.

Bỏ việc chép clipboard nên không cần đo API đó. Phép kiểm đồ thị nhập trong `src/hoan-thien.test.ts` hiện chỉ đi từ `src/panel.tsx`; phải sửa để **duyệt mọi `entry` panel trong manifest**.

| Phép thử | Ca cố ý sai phải trượt |
|---|---|
| Đồ thị nhập của mọi panel trong manifest không kéo `node:` | thêm `import 'node:fs'` vào `key-api/panel.tsx` |
| `deactivate`: cổng đóng, không còn lịch hẹn, luồng giả bị hủy | bỏ `server.close()` |

## 8. Mục «Khuyến mại»

Chạy bằng mã trong worker, không dùng AI.

### 8.1 Sự đồng ý (VỪA 8)

- Công tắc riêng **«Tải tin khuyến mại»** trong cài đặt plugin, **mặc định tắt**. Tắt thì không có lệnh gọi mạng nào cho mục này.
- Bật thì tải mỗi ngày một lần, cộng nút «Kiểm ngay».
- Sửa `description` trong manifest, vì câu "không dùng mạng" sẽ sai. Câu mới nêu rõ đích:
  - nhà cung cấp mà anh đã thêm key;
  - khi bật tải tin: `www.youtube.com` (RSS) và `raw.githubusercontent.com` (3 kho bên dưới).
- RSS và hai danh mục chỉ là **đầu mối**, không chứng minh ưu đãi có thật. Bảng ghi rõ câu "chưa kiểm".

**Nguồn:** URL cố định, đi qua `goiRa`, mỗi lần tối đa 2 MB, quá 15 giây thì bỏ.

| Nguồn | URL | Lấy gì |
|---|---|---|
| RSS DEVKIT-AI | `https://www.youtube.com/feeds/videos.xml?channel_id=UC30RbSbz2RSeYSQ_1SeAUHg` (trả 200 `text/xml`, đo 17/12) | tiêu đề, ngày, link video, tên miền trích từ mô tả (chỉ hiện dạng chữ) |
| nejib1/Free-LLM | `raw.githubusercontent.com/…/data/providers.json` | nhà mới hoặc đổi `free_tier`, `website` |
| ClawLabsAI/free-ai-models | `…/data/models.json` | model free mới so với hôm trước |
| mvalentsev/awesome-free-ai-coding | `…/blocklist.yaml`, `…/watchlist.yaml` | bộ lọc |

### 8.2 Lọc (VỪA 9)

- **Đọc YAML** bằng mã nhỏ tự viết:
  - mỗi mục bắt đầu ở `- domain:`;
  - `reason` có thể nhiều dòng (khối `>-` hay dòng thụt lề), đọc tới mục kế;
  - watchlist đọc thêm `checked_on`.

  **Không có ngưỡng chịu lỗi** (sửa theo xác nhận hẹp VỪA 9). Bản tải mới chỉ được **thay** bản tốt khi qua đủ cả 4 điều kiện:
  1. HTTP 200, thân là UTF-8 và nhỏ hơn 2 MB;
  2. **mọi** mục đều có `domain` hợp lệ: tên miền chữ thường, có dấu chấm, không có `/`, `@` hay khoảng trắng;
  3. có ít nhất 1 mục;
  4. số mục không giảm quá 20% so với bản tốt gần nhất. Kho nguồn dọn bớt thật thì anh bấm «Nhận bản mới» trên bảng; kể cả khi đó, các tên miền đã chặn vẫn giữ theo luật cộng dồn bên dưới.

  Sai một điều kiện bất kỳ thì **bỏ cả bản mới**, giữ bản tốt và ghi lý do. Một mục hỏng trong 53 mục cũng đủ để bỏ.
- **Chuẩn hóa tên máy:** `new URL()`, chỉ nhận `https:`, chữ thường, bỏ dấu chấm cuối. URL có thông tin đăng nhập (`user:pass@`) thì xếp **đỏ**.
- **So khớp:** đúng tên miền, hoặc đuôi có dấu chấm (`host === d || host.endsWith('.' + d)`). Nhờ vậy `notkenari.id` **không** khớp `kenari.id`.
- **Thứ tự xét:**
  1. **Đỏ** (blocklist): luôn thắng, kể cả khi tên miền có trong danh sách chính chủ.
  2. **Vàng:** watchlist còn hạn (`checked_on` + 90 ngày), bên trung chuyển chưa kiểm, tên miền lạ. Mục watchlist quá 90 ngày hiện vàng «cần xét lại».
  3. **Xanh:** danh sách nhà chính chủ của plugin.
- **Xét lại lúc bấm:** nút «Mở trang đăng ký» chạy lại bộ lọc với danh sách hiện có ngay lúc bấm. Tin cũ vừa bị chặn thì không mở.
- **Chặn chỉ cộng dồn, không tự gỡ.** Tập tên miền bị chặn mà cổng dùng là hợp của ba nguồn:
  - **bản nền đóng gói sẵn** trong plugin (`key-api/blocklist-nen.json`, 53 tên miền lấy ngày 17/12/2026, kèm ngày lấy);
  - bản tốt gần nhất;
  - mọi tên miền **đã từng** có trong một bản tốt.

  Một tên miền biến mất khỏi bản mới vẫn giữ màu đỏ, hiện «đã rời blocklist ngày …, giữ chặn». Chỉ gỡ khi anh bấm «Gỡ chặn» cho đúng tên miền đó. Nhờ vậy, bản tải lỗi hay bị sửa xấu không gỡ được chặn nào.
- **Khi chưa xác minh được danh sách:** chỉ cho mở link của nhà chính chủ; mọi link khác hiện dạng chữ, kèm lý do. «Chưa xác minh được» là một trong các trường hợp:
  - chưa từng có bản tải hợp lệ (mất mạng lần đầu; khi đó vẫn chặn theo bản nền);
  - lần tải gần nhất bị bỏ vì sai điều kiện;
  - bản tốt gần nhất cũ hơn 7 ngày.

  Watchlist dùng cùng luật nhận bản. Watchlist hỏng thì mọi tên miền lạ coi là vàng và không có link.
- **Hiển thị:** nút mở gọi `shell.openExternal` **chỉ trong hàm xử lý lúc bấm**; Orca còn hỏi lại với tên miền mới. Anh hủy hộp thoại thì không tự mở lại. Link trong mô tả video chỉ là chữ. Tin giữ 30 ngày; có nút «Đã xem».
- **Giới hạn cứng:**
  - không tự đăng ký;
  - không tự mở trang;
  - không đưa trang lạ cho tác tử AI;
  - không quét kho hay issue tìm key của người khác.

| Phép thử | Ca cố ý sai phải trượt |
|---|---|
| Công tắc tắt: `fetch` giả đếm 0 lần trong một ngày giả | tải không kiểm công tắc |
| Công tắc bật: chỉ các URL định sẵn được gọi | thêm URL lấy từ mô tả video |
| `api.kenari.id` và `kenari.id.` đỏ; `notkenari.id` không đỏ | so bằng `includes` hay `endsWith(d)` không có dấu chấm |
| `https://user:pw@good.com` đỏ; `http://` không có link | bỏ kiểm giao thức hay thông tin đăng nhập |
| YAML có `reason` nhiều dòng và mục thiếu `domain`: đọc đúng số mục | đọc từng dòng đơn |
| Mục watchlist quá 90 ngày: vàng «cần xét lại» | bỏ `checked_on` |
| Mất mạng lần đầu: chỉ mở được link chính chủ; `kenari.id` vẫn đỏ nhờ bản nền | coi danh sách rỗng là sạch; hoặc không nạp bản nền |
| Bản mới có 53 mục, **một mục mất `domain`** (chính là mục `kenari.id`): bản mới bị bỏ, `kenari.id` vẫn đỏ, link ngoài nhà chính chủ bị khóa | chấp nhận bản mới khi số mục hỏng dưới 10% |
| Bản mới là tệp rỗng, hoặc chỉ có chú thích: bị bỏ, giữ bản tốt, khóa link | coi 0 mục là hợp lệ |
| Bản mới hợp lệ nhưng không còn `kenari.id`: `kenari.id` vẫn đỏ, hiện «đã rời blocklist» | thay hẳn tập chặn bằng bản mới |
| Bản mới chỉ còn 30 mục (giảm hơn 20%): bị bỏ | bỏ kiểm số mục giảm |
| Bản tốt gần nhất 8 ngày tuổi (đồng hồ giả): khóa link ngoài nhà chính chủ | bỏ kiểm tuổi |
| Tin cũ, rồi tên miền của nó vào blocklist: bấm không mở | dùng màu đã lưu |
| Không bấm thì không có `openExternal`; hủy hộp thoại thì không gọi lại | gọi `openExternal` lúc nạp |

## 9. Bảng tổng các phép thử

Các phép thử nằm ở mục 5.3, 6.2–6.6, 7 và 8.2. Thêm hai phép cho điểm NHẸ:
- `maskKey`:
  - key 40 ký tự chỉ lộ 4 ký tự cuối;
  - key 12 ký tự ra `****`;
  - ca sai: dùng nguyên bản gốc, lộ 4 ký tự đầu.
- Ghi công:
  - so `THIRD_PARTY_NOTICES.md` với LICENSE ở `294c23f`;
  - mỗi tệp chép có dòng ghi công;
  - ca sai: xóa một dòng ghi công.

Mọi ca cố ý sai được thêm vào `cong-cu/thu-ca-sai.sh` (chạy trên bản sao tạm, báo riêng "CA HỎNG").

## 10. Đợt sau (chỉ kế hoạch)

- **Đợt 2, kiểu Anthropic** `/v1/messages` (cùng `count_tokens`) cho Claude Code hồ sơ `claude-free`:
  - chuyển `system`, `messages`, `tool_use`/`tool_result` ↔ `tool_calls`, cùng SSE theo sự kiện Anthropic (cũng dựng lại, không chuyển nguyên văn);
  - đọc CHUNG-TT-02 trước;
  - không sửa `~/.claude/settings.json` toàn cục;
  - model không phải Claude thì mất prompt caching.
- **Đợt 3:**
  - hàm bọc Python `goi_model_free()` dựng trên `goi_cong.goi_model` (đã có ở Đợt 1, xác minh trên chính kết nối, mục 6.2), thêm chặn thư mục cấm (pháp lý, Zalo, D:\CLAUDE);
  - nối OpenCode qua trạm chuyển tiếp đã có (`goi_cong.py opencode -- …`), thử với OpenCode thật;
  - tùy chọn tách cổng thành tiến trình riêng.

## 11. Ước công sức

Nhận ước của Codex: **26–42 giờ cho Đợt 1**. Ước cũ (14–19 giờ) chỉ hợp với bản thử chưa có các lớp chặn ở mục 5–8.

| Phần | Công |
|---|---|
| Bước 0: đo host (`secrets.protection` và khởi động lại, `listen`/`fetch` trong worker, tải lại hoặc tắt plugin, `keyring` đọc Credential Manager) | 2–4 giờ |
| Kho key, lọc panel, bảng Key, Đổi/Thu hồi token, script Credential Manager | 5–8 giờ |
| Cổng: kiểm cửa vào, chọn ứng viên và dự phòng, ngân sách, hạn giờ, đồng thời, ngưỡng 90%, SSE dựng lại, chặn chuyển hướng, cùng phép thử | 10–16 giờ |
| Khuyến mại: công tắc, tải, YAML, lọc, xét lại lúc bấm, phép thử | 6–9 giờ |
| Hồi quy, ca cố ý sai, ghi công | 3–5 giờ |
| **Cộng Đợt 1** (chưa tính chờ duyệt, vòng soát và thử với key thật) | **26–42 giờ** |
| Đợt 2: `/v1/messages`, stream, công cụ | 8–12 giờ |
| Đợt 3: hàm bọc Python có tra tiến trình nghe cổng, OpenCode, chạy thử một tuần | 4–6 giờ, rồi rải rác |
| Anh: đăng ký nhà cung cấp, tạo key, dán vào tab | 1–2 giờ |

Đo lại ước sau bước 0 và sau luồng hoàn chỉnh đầu tiên (có hủy giữa chừng), tách giờ làm khỏi giờ chờ.

## 12. Chưa kiểm được, cần anh quyết

- **Anh duyệt:** quyền `secrets:own`; nội dung `description` mới của manifest (có dùng mạng).
- **Anh chọn:** nhà cung cấp cho `chuoi:mac-dinh` (một nhà); bật nhóm dự phòng hay không.
- **Đã đổi theo Codex:** token nội bộ dùng **cách B** (Credential Manager), có Đổi và Thu hồi. Không dùng biến môi trường toàn tài khoản, không dùng clipboard.
- **Chưa đo (bước 0):**
  - backend thật của `secrets` (chưa được viết "DPAPI");
  - `listen`/`fetch` và vòng đời worker;
  - `keyring` đọc được target Credential Manager.
- **Chưa kiểm với key thật:**
  - điểm cuối kiểu OpenAI của Gemini với `tools` và stream;
  - nhà nào trả header `x-ratelimit-*` (quyết định ngưỡng 90% đo được ở đâu);
  - hạn mức hiện hành.

## 13. Sửa theo Codex kiểm mù vòng 1 (PR #6 tại 1c43bc6e)

Luật mới thêm vào thiết kế (mỗi luật có phép thử trong `vong1.test.ts` hay `test_vong1.py`, và ca cố ý sai `v1-*` trong `cong-cu/thu-ca-sai-key-api.py`):

- **Mọi trường tự nhập** (nhãn, dự án, tên model, tên và đích của chuỗi, tên miền gỡ chặn) đi qua cùng một luật: không chuỗi chữ/số liền ≥ 16 (với nhãn, dự án), không chứa mảnh ≥ 8 ký tự của key đang nhập hay **bất kỳ** bí mật đã lưu (`BoChe.coManh`). Metadata, model, chuỗi đã lưu từ trước mà chứa mảnh của key mới thì bị lọc khi nạp, khi thêm key và trước khi trả. Bộ dò gọi **mọi** lệnh trong `giao-thuc.ts` với key ở mọi trường chữ; lệnh mới mà thiếu mẫu dò thì phép kiểm trượt.
- **SSE:** lựa chọn đã có `finish_reason` thì mọi delta có nội dung sau đó bị từ chối (luồng thành sự kiện lỗi); chunk `usage` không có lựa chọn vẫn nhận. Header 200 chỉ gửi khi có byte dữ liệu đầu tiên; trước đó hạn giờ 45 giây vẫn chạy và lỗi trả JSON. Trần 1 MiB mỗi sự kiện tính theo **byte**, kiểm trước khi phân tích. Hết luồng mà chưa có `[DONE]` và còn lựa chọn mở: luồng bị cắt, sự kiện lỗi `khong_ro_ket_qua`, không ghi `ok`, không thử lại. Một phép dò ngẫu nhiên 40 luồng (key chia nhiều mảnh, `finish_reason` ở vị trí bất kỳ, content và arguments) giữ lớp lỗi này.
- **Token:** Đổi và Thu hồi chạy tuần tự; Thu hồi khóa xác thực **ngay khi lệnh đến** và tăng số thế hệ, lệnh Đổi đang chờ không thể bật lại token.
- **OpenCode:** tạo và kiểm Job Object trước; sinh tiến trình con ở trạng thái **tạm dừng**; gán vào Job; chỉ cho chạy khi gán thành công; lỗi thì hủy con và đóng handle. Trạm theo dõi socket khách song song, khách ngắt thì cắt ngay kết nối lên cổng (cả khi đang chờ header lẫn giữa hai sự kiện SSE).
- **Ngân sách:** đánh dấu cần lưu ngay khi trừ lượt; tắt plugin hay đổi cổng thì dừng nhận, hủy lượt đang chạy, ghi trạng thái lần cuối rồi mới bỏ đối tượng cổng; lưu lỗi thì giữ cờ để ghi lại.
- **Xóa key:** tắt và đánh dấu chờ xóa trước; chỉ bỏ metadata sau khi kho bí mật xóa thành công; lỗi thì trả `xoa_loi`, key chờ xóa không được dùng. Key mà kho bí mật **đọc** lỗi cũng theo luật này: `secrets.delete` lỗi thì key không bị «quên» (còn trong danh sách, còn trong bộ che), vì quên thì key nằm lại trong kho bí mật mà bảng hết đường xóa (Duet NHẸ 2).
- **Phạm vi nghỉ** (thay bảng ở §6.6): `cap` (5xx, model bị cấm, HTTP 402 khi gọi model) · `key` (lỗi xác thực, «Thử key» trả 402 hoặc mã khác báo hết tiền) · `nhom` (hết ngày: chung dự án) · `capNhom` (429 theo phút: chung dự án trên cùng model). Hạn mức đo được qua header của key gắn dự án lưu và tra **theo dự án**.
- Hạn 402 đã lưu trên cả key vẫn chạy đến hết hạn. Bảng đếm riêng cặp nghỉ do 403 và 402, chỉ hiện số lượng và giờ thử lại sớm nhất của từng loại. Thiếu `nghiModel402` được hiểu như `null`.
- **Thử tiếp** chỉ khi nhận HTTP 401/402/403/429/5xx; 400, 404, 413… không gửi lịch sử sang key hay nhà khác, kể cả khi thân lỗi nói «api key not valid».
- **Bảng:** sửa đích và thứ tự của chuỗi, chọn nhà được nhận khi bật dự phòng, ô ngân sách ngày, giới hạn lượt/ngày cho từng key (lệnh mới `key.gioiHan`), ô gỡ chặn tên miền.
- **Vòng đời:** một tín hiệu hủy theo vòng đời worker; `key.thu` và tải tin gắn vào đó, tắt plugin thì hủy ngay và không tải nguồn kế. Phép kiểm tĩnh: mọi lệnh gọi `goiRa` trong `worker-key.ts` và `khuyen-mai.ts` có `signal` nối với vòng đời.
- **Lỗi lặp lại khác đã chặn bằng máy:** tệp nguồn Key API phải là LF (sửa bằng Python chế độ văn bản trên Windows ghi CRLF, gặp hai lần); bộ chạy ca cố ý sai có lượt **đối chứng** (bản sao không sửa gì phải đạt) để ca «trượt vì lỗi môi trường» không bị tính là trượt đúng.
