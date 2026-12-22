Đã ngừng 22/12/2026

# Phương án gốc: một cổng duy nhất quyết định «được gửi tin làm ấm vào chat X cho phiên S không»

Viết 20/12/2026, sau kiểm mù Neon PR #10 tại 7bfa98b (3 NẶNG cùng loại «gửi nhầm/sai phiên»). Đây là lần thứ hai
loại lỗi này bị bắt (lần đầu: phản biện Opus vòng 1), nên không vá từng chỗ mà đổi thiết kế. Bản 2 (duyệt có điều kiện, đã áp): sửa theo phản
biện Opus phương án (CHƯA DUYỆT bản 1).

## Nguyên nhân gốc
Quyết định gửi **rải ở nhiều nơi và dựa vào dữ liệu cũ, không xác minh lúc gửi**:
1. `worker.ts trangThaiMoi`: lấy mục ĐẦU khớp `sessionId` trong `agents.list`, bỏ qua mục trùng và `terminalId`.
   `kiemSauGui` cũng dùng hàm này.
2. `idGuiDuoc`:
   - tin hai bảng id lưu bền, có thể còn từ lần chạy worker trước;
   - đọc ngoài hàng đợi ghi, nên có thể đọc trạng thái dở dang.
3. Sự kiện chat thiếu `sessionId` bị bỏ qua; lỗi ghi storage bị nuốt.
4. Không có bước nào hỏi Orca ngay lúc gửi «chat X hiện là gì, ở đâu».
5. `sua()` đọc-sửa-ghi bảng công tắc không tuần tự. Đọc công tắc và ghi lần gửi là hai bước riêng.

## Dữ kiện (đo 20/12/2026)
- `agents.list` (host API) cho `sessionId` (của hãng), `terminalId` (null với chat) và `state`. Không có id chat.
- `orca agent show <idChat> --json` cho `kind`, `places[]` (`state`, `worktreeId`, `paneKey`, `workspace`). Không
  có `sessionId` của hãng.
- Id chat chỉ đến từ `paneKey` của sự kiện (`structured-agent-session-<uuid>:…`), kèm `sessionId` khi Orca biết.
- **Chưa đo được:** `worktreeId` của CLI có cùng dạng với id `workspace.list` mà plugin dùng hay không. Sự kiện có
  cả `workspaceId` lẫn `workspaceListId`, và một mục CLI dùng `\`. Vì vậy cổng KHÔNG so workspace: so sai dạng thì
  tính năng chết lặng lẽ.
- Antigravity hiện chỉ chạy dạng terminal (`kind: terminal`), mà `orca agent send` chỉ gửi được vào chat. Cổng
  không bao giờ làm ấm Antigravity cho tới khi Orca chạy được Antigravity dạng chat. Đây là giới hạn có từ trước.

## Thiết kế

### Một cổng: `LamAm.guiNeuDuoc(sid, dl)`, nơi DUY NHẤT gọi `p.gui`
Ba pha. **Không** gọi CLI trong khi giữ hàng đợi.

**Pha A (trong hàng đợi id `noiTiep`), đọc tĩnh:**
- `idOrca[S] = X` và `phienCuaId[X] = S`.
- Cặp (X→S) có trong `daXacMinh`: bảng trong bộ nhớ, ghi khi một sự kiện của CHÍNH lần chạy worker này báo chat X
  mang phiên S.
- X và S không nằm trong `khongTin` (lỗi ghi storage).
- Lấy số đời của cặp: số đời riêng của chat X và của phiên S. Số này chỉ tăng khi một lần ghi đổi thật mục có X hay S;
  ghi lại y nguyên thì không tăng. Nhờ vậy sự kiện của chat khác không chặn việc gửi (phản biện phương án, điều kiện 1).
- `phienCuaId[X]` là phiên khác và cặp đó đã có trong `daXacMinh` thì tự tắt S; còn lại chỉ không gửi.

**Pha B (ngoài hàng đợi), hỏi Orca, mỗi lời gọi có hạn giờ (10 giây):**
- `danhBa(workspaceS)` (`agents.list`): các mục có `sessionId = S` phải là ĐÚNG MỘT mục, `terminalId = null` và
  `state = done`.
- `xemChat(X)` (`orca agent show X --json`): `ok`, `kind = chat`, đúng MỘT chỗ, chỗ đó `state = done`.
- Mọi lỗi, hết giờ hay dữ liệu lạ: không gửi.

**Pha C (trong hàng đợi id), gửi:**
- Số đời của X và S chưa đổi, và (X→S) vẫn trong `daXacMinh`.
- Trong hàng đợi công tắc `hangTrang`, chạy một thao tác nguyên tử: công tắc còn bật → ghi `daGui += now`, trả
  «được»; tắt thì trả «không».
- Kiểm LẠI toàn bộ luật «được gửi» trên số liệu MỚI NHẤT của phiên, đồng bộ, không còn `await` nào trước `p.gui`:
  trạng thái, giờ đổi trạng thái, điều phối, chưa rõ điều phối, dừng giữa việc, lịch, trần. Luật chặn thì bỏ lần ghi
  vừa rồi và không gửi.
  - Lý do (xác nhận hẹp Neon 20/12/2026): sự kiện đổi trạng thái đến trong lúc pha B chờ Orca chỉ đổi số liệu trong
    bộ nhớ, không đổi bảng id nên số đời không tăng.
- Được thì `p.gui(X)` (hạn 30 giây, có sẵn) rồi ghi kết quả.
- Hàng đợi id được giữ suốt lúc gửi để không có sự kiện đổi bảng chen vào. `hangTrang` không bao giờ chờ `noiTiep`.
  Thứ tự lồng duy nhất là `noiTiep` → `hangTrang`, nên không khóa chết.
- Không hàm nào chạy bên trong `noiTiep` lại gọi `noiTiep`. Các hàm đọc dùng bản «không xếp hàng» riêng, có phép
  thử bằng hạn giờ.

**Sau khi gửi:** `kiemSauGui` dùng cùng bộ lọc `danhBa`. Hơn một mục, có mục `waiting`/`blocked`, hay lỗi thì tự
tắt.

### Mọi nơi khác chỉ được đọc, không được gửi
- Bảng tổng, `lamAm.xem` và giờ «lần gửi tới» dùng pha A (không gọi CLI). Thiếu thì nêu lý do, không hứa giờ.
  Ví dụ: «chờ hoạt động mới của chat sau khi plugin khởi động lại».
- Lối cho máy (`phien.may`, tệp sap-nguoi.json): Thủy Còi dùng `idOrca` để nhận diện phiên trong báo cáo và tin
  điều phối của chính nó. Đó là việc của Thủy Còi, không phải tin làm ấm.
  - Giữ trường này nhưng chỉ đưa id đã qua pha A.
  - Sửa chú thích: «nhận diện phiên; KHÔNG phải quyền gửi tin làm ấm».
- Phép kiểm đọc mã:
  - Trong `plugin/src`, chỉ `worker.ts` được nhập `guiLamAm`, và chỉ `guiNeuDuoc` được gọi `this.p.gui`.
  - Chỗ có chữ `'agent', 'send'` trong `plugin/src` chỉ được nằm ở `gui-lam-am.ts` (và `dat-ten.ts` nếu có).
  - Script `cong-cu/*.py` có `agent send` là công cụ đo tay (`thu-han-cache.py`…), không chạy trong plugin; ghi
    vào danh sách cho phép có lý do.

### Sự kiện (worker.ts)
- Lời gọi vào hàng đợi đặt NGAY đầu hàm xử lý, trước mọi `await`, để giữ thứ tự sự kiện.
- Chat có `sessionId`: `nhoIdOrca(S, X)`.
  - Ghi chiều ngược trước, chiều xuôi sau.
  - S đổi chat thì xóa chiều ngược cũ của S.
  - Ghi (X→S) vào `daXacMinh` (thay cặp cũ của X).
- Chat KHÔNG có `sessionId`: `xoaChat(X)`. Bỏ chủ cũ của X ở hai bảng và ở `daXacMinh`; ghi nhật ký một lần.
- Pane không phải chat có `sessionId`: `quenIdOrca(S)`, bỏ cả ở `daXacMinh`.
- Lỗi ghi storage: thêm khóa của X và S vào `khongTin`, ghi nhật ký mã lỗi. Chỉ lần ghi thành công có chứa
  chính khóa đó mới gỡ ra (phản biện phương án, điều kiện 2).
- Id chat chuẩn hóa chữ thường (`idChat`).
- `theo-doi.ts` cập nhật `workspaceId` của mục đã có.

### Antigravity dừng giữa việc (đọc nối đuôi, 3 giá trị)
- `true`: gặp bước `status = CANCELED` hay `ERROR_MESSAGE`.
- `false`: chỉ khi gặp USER_INPUT. Chưa đo được bước DONE nào sau CANCELED có phải làm tiếp thật không, nên chặn
  kín (phản biện phương án, điều kiện 3).
- `undefined`: đoạn mới không có bước nào quyết định (giữ giá trị cũ).
- Xét theo thứ tự trong đoạn.
- Đo 1.116 nhật ký thật: 27 bước CANCELED; 16 tệp kết thúc bằng CANCELED; 25 tệp kết thúc bằng ERROR_MESSAGE
  «stream was interrupted…». Trạng thái được ghi bằng dòng mới (bước sau CANCELED có số thứ tự riêng).
- Tin làm ấm thêm «không làm tiếp việc đang dở».
- Thử thật lại Claude và Codex. Antigravity chỉ thử bộ đọc `dungGiua`, vì chưa gửi được: nó chỉ chạy dạng terminal.

## Phép thử và ca cố ý sai (chạy trong CI)
Mỗi điều kiện của pha A/B/C có một phép thử «hỏng điều kiện này thì không gửi» và một ca cố ý sai bỏ đúng điều kiện
đó. Thêm các phép thử:
- `noiTiep` không bị gọi lồng (hạn giờ);
- `sua` và `dat(false)` chạy chồng;
- công tắc và `daGui` trong một thao tác;
- lối cho máy (gọi `w.request('phien.may')` với home giả);
- sự kiện chat thiếu `sessionId`;
- lỗi ghi storage;
- `kiemSauGui` có mục trùng;
- Antigravity 3 giá trị;
- phép kiểm đọc mã «chỉ một chỗ gửi».

## Rủi ro còn lại (chấp nhận, ghi rõ)
- Chat X bị `/clear` sang phiên mới mà Orca chưa phát sự kiện, phiên S vẫn ở chỗ khác và mọi điều kiện còn khớp.
  Thu hẹp: chỉ tin cặp đã thấy trong lần chạy này. Phản biện gợi ý gắn thêm bằng `lastAssistantMessage`/`updatedAt`
  của `agent show` so với nhật ký S. Chưa làm: sau một lần làm ấm, câu trả lời là «.» trùng giữa nhiều phiên, khớp
  giờ cần đo thêm. Ghi lại để làm sau.
- Sau mỗi lần plugin nạp lại hay Orca khởi động lại, chat rảnh không được làm ấm tới khi có hoạt động mới.
- Tin tự mang lời dặn, nên nếu lọt vẫn chỉ nhận «.».
- Pha C giữ hàng đợi id suốt lúc gửi (tối đa 30 giây). Trong lúc đó bảng, `lamAm.xem` và tệp sap-nguoi.json phải chờ.
  Không khóa chết. Chấp nhận.
