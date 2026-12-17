# Tab «Key API» trong plugin Phiên & cache: thiết kế

Viết 17/12/2026, task_156ab98f9ba0. Mới **nghiên cứu và thiết kế**: chưa viết mã plugin, chưa mở PR, chưa có key thật.
**Phiên sau:** kiểm lại trạng thái thật trước khi làm (FreeLLMAPI đổi mã hằng ngày; blocklist và danh mục free đổi hằng tuần; quyền plugin có thể đổi theo bản Orca).
**Kỹ năng nên gọi:** `orca-cli` và `orca skills get orca-plugin-authoring` (tham chiếu `host-api`, `components`, `testing`), `agent-skills:security-and-hardening` (phần lưu key và cổng), `claude-api` cùng CHUNG-TT-02 (khi làm `/v1/messages`).

Nguồn đã đọc:
- Mã FreeLLMAPI commit `294c23fd0a30803e038145fe984df40e7b28365f` (16/12/2026 23:06 UTC). Bản clone ở `%TEMP%\freellmapi-src`, chỉ đọc, không chạy.
- Báo cáo `thuy-coi/nghien-cuu/api-free-xoay-key-20261217.md` và phản biện `phan-bien-api-free-20261217.md`.
- Kiểu dữ liệu host API trong `plugin/.orca/types` và `orca skills get orca-plugin-authoring` (bản Orca đang cài).

## 1. Kết luận ngắn

1. **Không cài FreeLLMAPI.** Tự làm một cổng nhỏ ngay trong worker của plugin và chỉ chép lại khoảng 350 dòng có giá trị (mục 3). FreeLLMAPI có 70.411 dòng TypeScript ở `server/src`. Phần ta cần (xoay key, chuỗi dự phòng, đọc `Retry-After`) chỉ chiếm một phần nhỏ, lại dính chặt vào SQLite, Express và bộ chấm điểm định tuyến 2.866 dòng.
2. **FreeLLMAPI KHÔNG tự cập nhật khuyến mại.** Nó chỉ đồng bộ **danh mục model** (mục 2). Mục «Khuyến mại» phải tự làm.
3. **Lưu key:** dùng `secrets` của chính Orca (quyền `secrets:own`), không viết tệp mã hóa riêng (mục 5).
4. **Đợt 1 không cần chuyển đổi định dạng.** Mọi nhà cung cấp đợt đầu đều có điểm cuối kiểu OpenAI, kể cả Gemini qua `…/v1beta/openai/`. Chuyển đổi sang kiểu Anthropic để Đợt 2.
5. **Cần anh duyệt một quyền mới:** `secrets:own`. Theo luật dự án, em không tự duyệt.

## 2. FreeLLMAPI có tự cập nhật khuyến mại không?

**Không. Nó chỉ đồng bộ danh mục model.**

`server/src/services/catalog-sync.ts` gọi `https://api.freellmapi.co/v1/latest` mỗi 12 giờ, tắt được bằng `CATALOG_SYNC_DISABLED=1`.
- **Nội dung tải về:** danh mục đã ký Ed25519 gồm model chat, embedding, giọng nói, video, máy tìm kiếm, model quyết định. Mỗi dòng có nhãn hạn mức (`quotaLabel`), thứ tự ưu tiên và "quirks".
- **Bản miễn phí** nhận bản chụp hằng tháng. Model mới vào bản Premium (19 đô/năm) trước, 30 ngày sau mới tới bản miễn phí (trường `premiumSince`).
- **Nhà cung cấp mới:** dòng nào thuộc nhà cung cấp mà bản cài chưa biết thì bị bỏ qua (`hasProvider`, dòng 678 và 987). Muốn có nhà cung cấp mới thì phải **cập nhật ứng dụng**, đúng như `docs/providers/llmtr.md` ghi "Older app versions need an update to recognize the new provider".
- **Link đăng ký** là danh sách viết cứng trong giao diện, `client/src/components/keys/shared.tsx`, 105 nhà cung cấp, mỗi dòng `{value, label, url}`. Nó không phải nguồn tin.
- **Không có** luồng nào báo "ưu đãi mới", "credit tặng" hay "nhà cung cấp mới mở gói free". Chữ "promo" chỉ xuất hiện trong ghi chú tài liệu từng nhà cung cấp.

Đối chiếu link đăng ký của FreeLLMAPI với `blocklist.yaml` của mvalentsev/awesome-free-ai-coding (đo 17/12): **4 tên miền bị chặn**, gồm `api.airforce`, `kenari.id`, `apinex.bond`, `tokenreply.com`. Ngoài ra FreeLLMAPI có bộ nối `router9` (9router, báo cáo đã xếp "không dùng"). Vì vậy không chép nguyên danh sách nhà cung cấp của nó.

## 3. Lấy lại phần nào (tái dùng được)

Đường dẫn tính từ `server/src/` của FreeLLMAPI. Mỗi tệp chép lại giữ đầu tệp: `// Chép/chỉnh từ FreeLLMAPI (MIT, © 2026 Tashfeen Ahmed), <đường dẫn>@294c23f`, và thêm `THIRD_PARTY_NOTICES.md` có nguyên văn giấy phép MIT.

| Phần | Nguồn (tệp · dòng) | Cỡ | Cách dùng |
|---|---|---|---|
| Đọc thời gian chờ từ `Retry-After` (giây hoặc ngày HTTP, trần 24 giờ) | `providers/base.ts` · `parseRetryAfterMs` 33–49 | ~20 | chép nguyên |
| Đọc thời gian chờ trong thân lỗi (`retryDelay: "17s"` của Gemini; câu "try again in 1m26s" của Groq) | `providers/base.ts` · `findStatedDelayMs`, `parseStatedRetryMs` 51–145 (hằng số từ 53, hai hàm ở 78 và 116) | ~90 | chép nguyên |
| Gộp lời hẹn chờ khi cả chuỗi hết: chỉ hứa `Retry-After` khi **mọi** lần thử đều 429 | `lib/retry-hint.ts` | 38 | chép nguyên |
| Nhận diện lỗi: 429, key hỏng (401/403), hết hạn mức ngày, 402 | `lib/error-classify.ts` · `isRateLimitSignal` 285, `isKeyAuthError` 402, `isDailyQuotaExhaustedError` 435, `isPaymentRequiredError` 658 | ~80 | chép chọn lọc |
| Bậc thời gian nghỉ theo loại lỗi (402: dài; key hỏng: 5 phút; hết ngày: tới nửa đêm, Gemini tới nửa đêm giờ Thái Bình Dương; 429 thường: theo `Retry-After`, không có thì 1–2–10–60 phút) | `lib/fallback-loop.ts` · `cooldownDecisionForError` 436–471, `services/ratelimit.ts` · `pacificMidnight` 53–61 | ~60 | viết lại theo cùng luật, bỏ các nhánh riêng cho Cloudflare, APINex |
| Nhận biết địa chỉ loopback | `lib/loopback.ts` · `isLoopbackAddress` | ~12 | chép nguyên |
| Mẫu che key trong log (`gsk_`, `nvapi-`, `AIza`, `sk-`, `Bearer …`, `x-goog-api-key`…) | `lib/log-redaction.ts` · bảng `PATTERNS` 31–84 | ~50 | chép bảng mẫu; không vá `console` toàn cục (worker dùng chung tiến trình với mã cũ) |
| Che key trên giao diện | `lib/crypto.ts` · `maskKey` 262–266 | 5 | chép nguyên |
| Link lấy key của nhà cung cấp chính chủ | `client/src/components/keys/shared.tsx` 92–114 | 6–8 dòng dữ liệu | chép dữ liệu cho Google AI Studio, Groq, Cerebras, NVIDIA, Mistral, OpenRouter |

Cộng khoảng **350 dòng** chép hoặc chỉnh. Phần tự viết thêm: bộ nối kiểu OpenAI tối giản (~150 dòng, chỉ `fetch` và chuyển tiếp luồng SSE nguyên văn), vòng xoay/dự phòng theo thứ tự cấu hình (~150 dòng), bảng và kho key.

## 4. Bỏ phần nào, vì sao

| Bỏ | Lý do |
|---|---|
| `catalog-sync.ts` và mọi lệnh gọi `api.freellmapi.co` | Phản biện ghi máy chủ đó thấy IP, kèm khóa giấy phép. Spec cấm gọi máy chủ ngoài nào ngoài nhà cung cấp |
| `routes/update.ts` (gọi GitHub kiểm bản mới), ghi IP và User-Agent trong `app.ts` | Gọi ra ngoài; plugin không cần |
| SQLite cùng `lib/crypto.ts` (AES-256-GCM, khóa trong `.env` hoặc `.encryption-key` **cạnh DB**) | Đúng điểm yếu phản biện nêu: ai đọc được thư mục là giải mã được. Thay bằng `secrets` của Orca, khóa do hệ điều hành giữ |
| `config.ts`/`index.ts` nghe `::` hoặc `0.0.0.0` | Điểm yếu phản biện nêu. Cổng mới chỉ gọi `listen(port, '127.0.0.1')`, không có nhánh dự phòng |
| `services/router.ts` (2.866 dòng, chấm điểm theo tốc độ và độ trễ), hedging, fusion | Quá nặng cho một máy. Thứ tự anh cấu hình là đủ |
| 105 nhà cung cấp và bộ nối riêng từng nhà | Có nhà nằm trong blocklist. Đợt 1 chỉ cần bộ nối kiểu OpenAI chung |
| Nén prompt, cache phản hồi, media, tìm kiếm web, MCP, OIDC, dashboard React, Express | Ngoài phạm vi |
| `routes/anthropic.ts` (1.772 dòng) | Đợt 2 viết lại bản nhỏ; có thể chép chọn lọc phần ánh xạ `tool_use` ↔ `tool_calls` khi đó |

## 5. Lưu key an toàn trên Windows

**Cách chọn:** API `secrets` của Orca (`secrets.get/set/delete/protection`, quyền `secrets:own`, có ở worker và bảng).
- Kiểu dữ liệu ghi: lưu trong "encrypted secrets file" của plugin, `protection` trả `os-keyring` hoặc `unavailable`.
- Trên Windows, Electron giữ khóa bằng DPAPI theo tài khoản Windows. **Theo kiểu dữ liệu, chưa đo trên máy này.** Bước đầu Đợt 1 phải gọi `secrets.protection` và ghi kết quả.
- Không cần mô-đun gốc, không cần PowerShell, không có tệp khóa cạnh dữ liệu.

**Luật:**
1. `secrets.protection` khác `os-keyring` thì **từ chối thêm key** và báo trên bảng. Không lùi về lưu chữ trần.
2. Mỗi key một mục bí mật `key:<id>`.
   - Phần không bí mật để trong `storage`: nhà cung cấp, nhãn, 4 ký tự cuối, bật/tắt, trạng thái, lỗi gần nhất, giờ hết nghỉ.
   - Bảng chỉ nhận về bản che (`maskKey`).
   - Không có lệnh nào trả key đầy đủ về bảng.
3. **Nhập key:** ô nhập trên bảng gửi thẳng vào worker (`plugin.request('key.them')`); worker ghi `secrets.set` rồi xóa ô.
   - Key không đi qua chat, tác tử hay terminal.
   - Thêm key không gọi thử nhà cung cấp; nút «Thử key» là bước riêng, anh tự bấm.
4. **Log:** mọi chuỗi trước khi vào `orca.log` hoặc lỗi gần nhất đều qua hàm che (bảng `PATTERNS`), và chỉ ghi mã HTTP cùng loại lỗi, không ghi thân lỗi thô. Cách này nối tiếp nếp cũ của plugin (`ma(e)` chỉ ghi mã lỗi).
5. **Token nội bộ của cổng** (`pc-local-…`, 32 byte ngẫu nhiên) cũng nằm trong `secrets`.
   - Bảng có nút «Chép token» (cần bấm).
   - Cho script Python, anh chọn một trong hai:
     - **(A, khuyến nghị)** đặt biến môi trường người dùng bằng tay một lần.
     - **(B)** em viết thêm một script PowerShell nhỏ ghi vào Windows Credential Manager (`CredWriteW`), để `keyring.get_password("phien-cache-cong", "local")` đọc được.
   - Token bắt buộc vì 127.0.0.1 vẫn bị trình duyệt (CSRF, DNS rebinding) và tiến trình khác trên máy gọi tới.

## 6. Cổng nội bộ kiểu OpenAI

- **Chạy ở đâu:** trong worker `trusted-worker` có sẵn (worker sống suốt lúc plugin bật nhờ `statusBarItems`), dùng `node:http`, `listen(cong, '127.0.0.1')`.
  - Cổng mặc định 3101, đổi được trong cài đặt plugin.
  - Cổng bận thì báo lỗi trên bảng, **không tự dò cổng khác**, để cấu hình của OpenCode và script không trôi.
  - Đóng Orca hay tắt plugin thì cổng tắt theo. Đây là giới hạn đã chấp nhận ở Đợt 1.
- **Kiểm mỗi yêu cầu:**
  - địa chỉ nguồn là loopback (`isLoopbackAddress`);
  - header `Host` là `127.0.0.1:<cổng>` hoặc `localhost:<cổng>`;
  - `Authorization: Bearer <token nội bộ>`;
  - thân tối đa 4 MB.
  Sai thì trả 401/403/413, không chuyển đi đâu.
- **Lối vào:** `GET /v1/models` trả các model trong chuỗi đang bật, cộng tên ảo `auto`; `POST /v1/chat/completions`, có và không stream.
- **Chuỗi dự phòng:** danh sách có thứ tự gồm các mục (nhà cung cấp, model), ví dụ:
  1. Gemini `gemini-…-flash`
  2. Groq
  3. NVIDIA
  4. OpenRouter `:free`

  Model `auto` đi hết chuỗi. Tên model cụ thể thì chỉ dùng các mục có model đó.
- **Mỗi lượt:**
  1. Với mục hiện tại, lần lượt thử các key đang bật và không trong thời gian nghỉ.
  2. Gặp 429, 402 hay hết ngày thì đặt thời gian nghỉ cho cặp key+model theo bậc ở mục 3 rồi thử key kế.
  3. Gặp 401 thì nghỉ key 5 phút, ghi «key hỏng?».
  4. Gặp 5xx hay hết giờ thì sang mục kế.
  5. Lỗi 400 do yêu cầu sai thì trả ngay cho khách, không xoay.
  6. Trần: 8 lần thử, 45 giây.
  7. Hết chuỗi: trả 429 kèm `Retry-After` theo `retry-hint` nếu hợp lệ, nếu không trả 503.
  8. Stream: chỉ xoay **trước byte đầu tiên**; đã gửi dữ liệu cho khách thì không đổi nhà giữa chừng.
- **Đích mạng:** chỉ `base_url` trong bảng nhà cung cấp viết sẵn trong mã:
  - `generativelanguage.googleapis.com/v1beta/openai`
  - `api.groq.com/openai/v1`
  - `integrate.api.nvidia.com/v1`
  - `openrouter.ai/api/v1`
  - `api.cerebras.ai/v1`
  - `api.mistral.ai/v1`

  Không có ô nhập URL tùy ý ở Đợt 1, nên không có đích lạ.
- **Trạng thái lưu:** trong `storage`, ghi theo lô, mỗi khi số đếm thay đổi, tối đa mỗi 10 giây một lần:
  - đếm lượt và 429 theo ngày;
  - giờ hết nghỉ;
  - lỗi gần nhất (đã che);
  - `x-ratelimit-remaining-*` nếu nhà cung cấp trả.

  Không lưu prompt, không lưu nội dung trả lời.

## 7. Tab trong plugin

Thêm panel thứ hai vào `plugin/orca-plugin.json` (tối đa 64 panel): id `key-api`, tiêu đề «Key API», icon `plug`, `ui: components`. Panel thứ hai hiện thành tab riêng ở thanh bên phải. Mã đặt trong thư mục `plugin/src/key-api/`, tách khỏi phần Phiên & cache:

| Tệp | Việc |
|---|---|
| `key-api/kho-key.ts` | thêm, xóa, tạm tắt, che; đọc ghi `secrets` và `storage` |
| `key-api/nha-cung-cap.ts` | bảng nhà cung cấp: `base_url`, link lấy key, mẫu che |
| `key-api/loi.ts` | nhận diện lỗi, thời gian nghỉ, `Retry-After` (phần chép ở mục 3) |
| `key-api/cong.ts` | máy chủ `node:http`, kiểm loopback/Host/token, vòng xoay và dự phòng |
| `key-api/khuyen-mai.ts` | tải nguồn tin, lọc, so bản trước (mục 8) |
| `key-api/panel.tsx` | giao diện, chỉ nhập `orca` và tệp tương đối (bảng không được kéo `node:`; phép kiểm đồ thị nhập sẵn có sẽ bắt) |

Lệnh worker cho bảng:
- `key.ds`
- `key.them`
- `key.xoa`
- `key.bat` (bật hoặc tạm tắt)
- `key.thu` (gọi `/models` của nhà cung cấp bằng key đó)
- `chuoi.ds` và `chuoi.dat`
- `cong.trangThai`
- `km.ds` và `km.kiem`

Nội dung bảng:
1. **Cổng:** đang nghe hay không, địa chỉ, số lượt hôm nay, nút «Chép token».
2. **Key:** nhà cung cấp, nhãn, `…abcd`, trạng thái, gồm:
   - **xanh:** dùng được;
   - **vàng:** đang nghỉ tới HH:MM;
   - **đỏ:** key hỏng, hoặc hết ngày tới HH:MM;
   - **xám:** tạm tắt.

   Mỗi dòng có: lượt, 429 hôm nay, còn lại (nếu nhà cung cấp báo), lỗi gần nhất, các nút «Tạm tắt», «Thử», «Xóa» (xóa phải xác nhận).
3. **Chuỗi dự phòng:** danh sách mục, nút lên/xuống.
4. **Khuyến mại** (mục 8).

## 8. Mục «Khuyến mại»

Toàn bộ chạy bằng mã trong worker, không dùng AI. Một lần mỗi ngày, cộng nút «Kiểm ngay».

**Nguồn:** URL cố định trong mã, mỗi lần tải tối đa 2 MB, hết giờ sau 15 giây.

| Nguồn | URL | Lấy gì |
|---|---|---|
| RSS DEVKIT-AI | `https://www.youtube.com/feeds/videos.xml?channel_id=UC30RbSbz2RSeYSQ_1SeAUHg` (trả 200 `text/xml`, đo 17/12) | video mới: tiêu đề, ngày, link video, tên miền trích từ mô tả |
| nejib1/Free-LLM | `data/providers.json` (schema 2, 92 nhà cung cấp, đo 17/12) | nhà cung cấp mới hoặc đổi `free_tier`, `website` |
| ClawLabsAI/free-ai-models | `data/models.json` (17 model free, đo 17/12) | model free mới so với hôm trước |
| mvalentsev/awesome-free-ai-coding | `blocklist.yaml` (53 tên miền, đo 17/12), `watchlist.yaml` | danh sách chặn và danh sách theo dõi để lọc |

Tải tệp GitHub qua `raw.githubusercontent.com` (không cần token; API không xác thực có trần 60 lượt/giờ, dùng 4–5 lượt/ngày là đủ). Đọc YAML bằng mã tự viết nhỏ, chỉ lấy dòng `- domain:` và `reason:`, không thêm thư viện.

**Lọc và tô màu:** so tên miền theo đuôi, như blocklist quy ước (`kenari.id` chặn cả `api.kenari.id`).
- **Đỏ:** có trong blocklist. Hiện lý do, **không hiện nút mở link**.
- **Vàng:**
  - có trong watchlist;
  - bên trung chuyển chưa kiểm (danh sách riêng: `agent.devkit.vn`, `100milionseek.top` …);
  - tên miền lạ.
- **Xanh:** nằm trong danh sách nhà cung cấp chính chủ của plugin (mục 6).

**Hiển thị:** mỗi dòng gồm nguồn tin, tên, ngày, màu, và nút «Mở trang đăng ký» (`shell.openExternal`).
- Nút cần anh bấm. Orca còn hỏi lại khi mở tên miền lần đầu.
- Link lấy từ trường `website` của dữ liệu hoặc từ bảng nhà cung cấp, **không lấy link trong mô tả video**. Tên miền trong mô tả chỉ hiện dạng chữ.
- Giữ 30 ngày. Có nút «Đã xem» để ẩn.

**Giới hạn cứng:**
- Không tự đăng ký, không tự mở trang nào.
- Không đưa trang lạ cho tác tử AI đọc (bài học gonka-api.org).
- Không thu gom key của người khác: chỉ tải đúng các tệp dữ liệu nêu trên, không quét kho hay issue tìm key.

## 9. Phép thử Đợt 1

Mỗi phép thử phải có ca cố ý sai, và ca đó phải trượt. Nối vào `cong-cu/thu-ca-sai.sh` (chạy trên bản sao tạm).

| Phép thử | Ca cố ý sai phải trượt |
|---|---|
| Máy chủ giả cục bộ trả 429 kèm `Retry-After: 30` cho key 1: yêu cầu đi sang key 2, key 1 nghỉ khoảng 30 giây | bỏ dòng đặt thời gian nghỉ: key 1 bị gọi lại |
| Cả hai key của nhà A trả 429: chuyển sang nhà B theo thứ tự chuỗi | đảo thứ tự: B bị gọi trước |
| Hết chuỗi, mọi lần đều 429: trả 429 kèm `Retry-After` nhỏ nhất | một lần 500: không được hứa `Retry-After` |
| `server.address().address === '127.0.0.1'`; nghe trên địa chỉ LAN của máy thì kết nối bị từ chối | đổi thành `0.0.0.0`: phép thử phải đỏ |
| Header `Host: evil.com`, thiếu hoặc sai token: 403/401, máy chủ giả không nhận yêu cầu nào | bỏ bước kiểm Host |
| Key giả `gsk_TEST…`, `AIzaTEST…` gây lỗi: không có trong `orca.log`, `storage`, phản hồi lỗi, `key.ds` | ghi thẳng thông điệp lỗi thô vào log |
| `secrets.protection = unavailable`: `key.them` từ chối | bỏ bước kiểm |
| Khuyến mại: `api.kenari.id` ra đỏ, không có link; mục mới so với hôm trước được báo | bỏ so theo đuôi tên miền |
| Dò tĩnh: thư mục `key-api/` không chứa URL ngoài bảng nhà cung cấp và nguồn tin cho phép | thêm một `fetch` tới tên miền lạ |

Máy chủ giả dùng `node:http` trên 127.0.0.1 trong phép thử. Bảng nhà cung cấp nhận `base_url` ghi đè **chỉ trong chế độ thử**.

## 10. Đợt sau (chỉ kế hoạch)

- **Đợt 2, kiểu Anthropic** `/v1/messages` (cùng `count_tokens`) cho Claude Code hồ sơ `claude-free`:
  - chuyển `system`, `messages`, `tool_use`/`tool_result` ↔ `tool_calls`, cùng luồng SSE theo sự kiện Anthropic;
  - đọc CHUNG-TT-02 trước;
  - không sửa `~/.claude/settings.json` toàn cục;
  - model không phải Claude thì mất prompt caching.
- **Đợt 3:**
  - hàm bọc Python `goi_model_free()` chặn thư mục cấm (pháp lý, Zalo, D:\CLAUDE);
  - nối OpenCode;
  - tùy chọn tách cổng thành tiến trình riêng, nếu cần chạy cả khi Orca đóng.

## 11. Ước công sức

| Đợt | Việc | Công |
|---|---|---|
| 1a | Kho key qua `secrets`, tab (danh sách, thêm/xóa/tạm tắt, che), phép thử che key | 4–6 giờ |
| 1b | Cổng 127.0.0.1 `/v1/models` và `/v1/chat/completions` (có stream), xoay key, chuỗi dự phòng, máy chủ giả, phép thử 429/loopback/Host | 6–8 giờ |
| 1c | Khuyến mại: tải 4 nguồn, lọc blocklist/watchlist, so bản trước, mục trên bảng, phép thử | 4–5 giờ |
| | Cộng Đợt 1, chưa tính vòng Codex soát | **14–19 giờ** |
| 2 | `/v1/messages` kiểu Anthropic, stream và công cụ, phép thử với Claude Code thật | 6–10 giờ |
| 3 | Hàm bọc Python, nối OpenCode, chạy thử một tuần, đo tỉ lệ 429 | 3–4 giờ, rồi rải rác |
| anh | Đăng ký nhà cung cấp, tạo key, dán key vào tab | 1–2 giờ |

## 12. Chưa kiểm được, cần anh quyết

- **Anh duyệt:** quyền mới `secrets:own`. Plugin sẽ xin duyệt lại khi nạp.
- **Anh chọn:** cách đưa token nội bộ cho Python, A hoặc B ở mục 5.
- **Chưa đo trên máy:**
  - `secrets.protection` thật sự trả `os-keyring` (DPAPI) chưa;
  - worker gọi `fetch` ra ngoài và `listen` được trong worker của bản Orca này chưa (worker là Node tin cậy, plugin đã dùng `node:child_process`; điều "No network" trong hướng dẫn nói về panel).
- **Chưa kiểm với key thật:**
  - điểm cuối kiểu OpenAI của Gemini có đủ `tools` và stream không;
  - hạn mức hiện hành từng nhà cung cấp.
- Thiết kế này là quyết định kiến trúc: nên cho một tác tử khác phản biện trước khi viết Đợt 1, theo nguyên tắc chung.
