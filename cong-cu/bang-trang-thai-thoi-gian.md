# Bảng trạng thái — quy tắc thời gian khi nạp (PR #9 vòng 6, bản 2 sau phản biện Opus chỉ đọc)

Bản 1 bị phản biện (1 VỪA + 8 NHẸ, có mô phỏng); bản 2 sửa theo: N1/N3 lấy MIN của hai cận dưới (theo lúc lưu / theo mốc gốc), bỏ `+ε` ở kiểm chéo `kl`, thêm nhánh kd0 null mà uptime đọc được, thêm ô và bất biến B5.

## Đại lượng

Bản lưu một chuỗi (đợt còn chạy lúc lưu):
- Mốc gốc `{ dai, kd0, g0 }`: độ dài đợt, đồng hồ khởi động (uptime) và giờ hệ thống đọc cùng lúc khi đặt đợt (hay khi lập mốc mới lúc nạp sau khởi động lại máy).
- `con`: phần còn lại lúc lưu, đo bằng đồng hồ TRONG PHIÊN (đơn điệu + phần ngủ đo bằng uptime). Không phụ thuộc giờ hệ thống. `daLuu = dai − con` = thời gian đã trôi từ mốc gốc tới lúc lưu.
- Mốc lưu `{ kl, gl }`: uptime và giờ hệ thống đọc lúc lưu (cùng lần đọc với `con`). `kl` = null nếu lúc lưu không đọc được uptime.

Lúc nạp: `kdNay` (uptime, null nếu không đọc được), `gNay` (giờ hệ thống). ε = 2 s.

Đồng hồ trong phiên (sau khi nạp) không dùng giờ hệ thống → đổi giờ SAU khi nạp không ảnh hưởng (đã khóa ở vòng 3).

## Hợp lệ của mốc lưu (đề xuất)

- `glHop`: có `con` và `gl` là số hữu hạn.
- `daLuu = dai − kẹp(con, 0, dai)`.
- `klHop`: có `con`, `kd0` không null, `kl` là số hữu hạn, `kl ≥ kd0` và KIỂM CHÉO `kl − kd0 ≤ daLuu` (KHÔNG cộng ε: cùng phiên thì `kdNay ≥ kl_thật ≥ kd0 + daLuu − 2 s`, nên kl được nhận không thể đẩy cùng phiên vào N1). Chỉ chặn phía TRÊN: `kl` lớn hơn mức hợp lý mới có thể biến cùng phiên thành «khởi động lại» (gửi sớm). `kl` đúng mà bị loại (uptime đi trước đồng hồ trong phiên tới 1 s do làm tròn) chỉ làm nhận ra khởi động lại kém đi (phía an toàn).
- Cặp mốc để nhận ra khởi động lại và «theo giờ»: `(klD, glD) = klHop && glHop ? (kl, gl) : (kd0, g0)` (luôn cùng một lần đọc). N1/N3 dùng `gl` khi `glHop` (không cần `kl`).

## Phân nhánh (đề xuất)

- `theoGio` (uptime suy từ giờ hệ thống, giờ lùi sau lưu): `kdNay ≠ null`, `klD ≠ null`, `gNay < glD`, `|(kdNay − klD) − (gNay − glD)| ≤ ε`.
- N1 khởi động lại chắc chắn: `kdNay ≠ null`, `klD ≠ null`, `kdNay < klD − ε`, không `theoGio`.
  - có `glHop` (và `con`): `t = min(A, B)`, `A = daLuu + max(0, kdNay, gNay − gl)` (đúng nếu giờ không đổi SAU lưu), `B = max(kdNay, gNay − g0, daLuu)` (đúng nếu giờ không đổi từ MỐC GỐC). Mỗi cái là cận dưới của thời gian thật theo một giả thiết; lấy min để chỉ ngắn hơn thật khi giờ tiến ở CẢ hai đoạn. `min ≥ max(kdNay, daLuu)` nên không dài hơn lúc lưu. Đổi giờ chỉ trước lưu (A đúng) hay lùi trước lưu rồi tiến lại sau lưu (B đúng) đều cho đúng thật; `gl` hỏng về quá khứ chỉ còn sai như B.
  - thiếu `gl` (bản lưu trước vòng 5): `t = max(kdNay, gNay − g0)`, rồi sàn `t ≥ daLuu` (như cũ).
  - Lập mốc mới `{ dai: còn lại, kd: kdNay, g: gNay }`.
- N3 không có uptime (lúc nạp hoặc ở mốc gốc):
  - có `glHop` VÀ lúc lưu đọc được uptime (`kl` có): `t = min(daLuu + max(0, gNay − gl), max(0, gNay − g0, daLuu))`. Lúc lưu không có uptime thì `daLuu` không tính lúc ngủ (đơn điệu đứng yên khi ngủ trên macOS/Linux): chỉ dùng cận theo mốc gốc `max(0, gNay − g0, daLuu)` (phép thử bất biến kiểu «không», có ngủ, bắt được).
  - kd0 null nhưng `kl` hữu hạn và `kdNay ≥ kl − ε` (uptime lỗi lúc đặt, đọc được lúc lưu và lúc nạp, cùng phiên): `t = daLuu + max(0, kdNay − kl)` (đổi giờ không ảnh hưởng).
  - thiếu: `t = max(0, gNay − g0)`, rồi sàn `t ≥ daLuu`.
  - Lập mốc mới khi `kd0` null mà `kdNay` đọc được; còn lại giữ mốc.
- N2 cùng phiên (gồm mơ hồ: khởi động lại mà uptime mới ≥ `klD − ε`, và `theoGio`): `t = max(0, kdNay − kd0)`; sàn `t ≥ daLuu`, MIỄN sàn khi `kdNay ≥ klD`, không `theoGio` và `daLuu − t ≤ ε`. Giữ mốc gốc.
- Luôn: `còn lại = max(0, dai − t)`, không vượt `dai`.

## Kịch bản chuẩn để điền số

Uptime gốc U = 4000 s (máy đã chạy lâu), đợt 300 s đặt lúc T. Chạy thật 60 s rồi lưu → `con` = 240 s (đổi giờ trong phiên không ảnh hưởng `con`).
- Cùng phiên (khởi động lại plugin): plugin tắt 20 s rồi nạp → thật còn 220 s.
- Khởi động lại máy: sau lưu tắt máy 10 s, máy chạy lại 10 s rồi nạp (`kdNay` = 10 s) → thật còn 220 s.
- Đổi giờ Δ ∈ {+120 s, −120 s, +2 h, −2 h, 0}, tại: (a) trước lưu (trong phiên, sau khi đặt), (b) giữa lưu và nạp, (c) sau nạp (rồi chạy thêm 30 s: thật còn 190 s).
- Mốc lưu: đủ; thiếu `gl` (và `kl`) như bản lưu vòng 4; `kl` hỏng (+3 s, +2,001 s, 9e12, sai kiểu).

## Bảng (đồng hồ uptime đúng; «≥ thật» = an toàn, nghỉ dài hơn; «ngắn hơn» = giới hạn chấp nhận)

| # | Phiên | Đổi giờ | Mốc lưu | Đo được | Nhánh | Còn lại phải là |
|---|---|---|---|---|---|---|
| 1 | cùng phiên | không | đủ | kdNay−kd0 = 80 s | N2 | 220 (đúng) |
| 2 | cùng phiên | (a) ±120 s / ±2 h | đủ | như 1 (uptime không theo giờ) | N2 | 220 |
| 3 | cùng phiên | (b) ±120 s / ±2 h | đủ | như 1; gNay−gl = 20+Δ (không dùng) | N2 | 220 |
| 4 | cùng phiên | (c) ±120 s / ±2 h | đủ | nạp 220, trong phiên không theo giờ | N2 | 190 sau 30 s |
| 5 | cùng phiên | mọi chỗ | thiếu gl | như 1 | N2 (klD = kd0) | 220 |
| 6 | cùng phiên | mọi chỗ | kl +2,001 s / +3 s / 9e12 / sai kiểu | kl − kd0 > daLuu (kiểm chéo không ε) hay không phải số → không hợp lệ → cặp (kd0, g0) | N2 | 220 |
| 7 | cùng phiên | mọi chỗ | kl +1,5 s | kl − kd0 = 61,5 > daLuu = 60 → cũng bị loại (kiểm chéo không ε) → cặp (kd0, g0) | N2 | 220 |
| 8 | khởi động lại | không | đủ | kdNay 10, gNay−gl 20 | N1 | 220 |
| 9 | khởi động lại | (a) +120 s / +2 h | đủ | gNay−gl = 20 (đổi trước lưu không tính) | N1 | 220 (VỪA Codex: bản cũ 100 / 0) |
| 10 | khởi động lại | (a) −120 s / −2 h | đủ | A = 80, B = max(10, giờNay − g0 < 0, daLuu 60) = 60 → t = 60 | N1 | 240 (≥ thật 220: nghỉ dài hơn thật 20 s khi giờ lùi trước lưu; không dài hơn lúc lưu) |
| 11 | khởi động lại | (b) +120 s | đủ | gNay−gl = 140 | N1 | 100 — ngắn hơn thật đúng bằng bước tiến (giới hạn chấp nhận: không nguồn nào khác sống qua khởi động lại máy) |
| 12 | khởi động lại | (b) +2 h | đủ | gNay−gl = 7220 | N1 | 0 (giới hạn như 11) |
| 13 | khởi động lại | (b) −120 s / −2 h | đủ | A = 60 + max(0, 10, < 0) = 70, B = max(10, < 0, 60) = 60 → t = 60 | N1 | 240 (≥ thật 220) |
| 14 | khởi động lại | (a) +120 rồi (b) −120 | đủ | gNay−gl = −100 | N1 | 230 |
| 15 | khởi động lại | (c) ±120 s / ±2 h | đủ | nạp như 8, mốc mới | N1 | 190 sau 30 s |
| 16 | khởi động lại | không | thiếu gl | gNay−g0 = 80, kdNay 10 | N1 cũ | 220 |
| 17 | khởi động lại | (a) +120 s | thiếu gl | gNay−g0 = 200 | N1 cũ | 100 (bản lưu trước vòng 5: giới hạn còn lại, chấp nhận) |
| 18 | khởi động lại | (a) −120 s | thiếu gl | gNay−g0 = −40 → sàn daLuu 60 | N1 cũ | 240 (≥ thật) |
| 19 | khởi động lại | (b) ± | thiếu gl | như 11–13 theo g0 | N1 cũ | +120: 100; −120: 240 |
| 20 | khởi động lại | mọi chỗ | kl hỏng (+3 s, 9e12) | klD = kd0 = 4000 > kdNay | N1 (vẫn nhận ra nhờ kd0) | như 8–15 |
| 21 | khởi động lại, máy chạy lại 4070 s (≥ kl, mơ hồ) | không | đủ | kdNay ≥ klD−ε, t = kdNay−kd0 = 70 | N2 | 230 (≥ thật 0; ≤ 240) — xem ghi chú |
| 22 | khởi động lại; kd0 31 s, chạy 100 s, lưu (con 200), tắt 10 s, nạp ở uptime 60 s | không | đủ | kdNay 60 < kl 131 − ε | N1 | 130 (= thật; uptime bước 1 s mà kl bị loại → như 23, xem ô 24) |
| 23 | như 22 | không | thiếu kl/gl | klD = kd0 31 ≤ 60 → N2 mơ hồ, t = 29 < daLuu 100, chênh > ε → sàn | N2 | 200 (≥ thật 130, = lúc lưu) |
| 23b | như 22, nạp ở uptime 129 s | không | thiếu kl/gl | t = 98, daLuu − t = 2 ≤ ε, kdNay ≥ klD → miễn sàn | N2 | 202 (dài hơn lúc lưu 2 s, đúng B3) |
| 33 | khởi động lại | (a) −120 s rồi (b) +120 s (giờ sai lúc lưu, chỉnh lại sau) | đủ | A = 60+140 = 200, B = max(10, 80, 60) = 80 | N1 | 220 |
| 34 | khởi động lại | (a) −2 h rồi (b) +2 h | đủ | A = 7280, B = 80 | N1 | 220 |
| 35 | khởi động lại | (a) +120 s rồi (b) −120 s | đủ | A = 60 + max(0, 10, −100) = 70, B = max(10, 80, 60) = 80 | N1 | 230 (≥ thật) |
| 36 | khởi động lại | không | `gl` hỏng = 0 (quá khứ xa) | A rất lớn, B = 80 | N1 | 220 |
| 37 | khởi động lại | không | `gl` hỏng = 9e15 (tương lai) | A = 70, B = 80 | N1 | 230 (≥ thật) |
| 38 | cùng phiên, nạp khi uptime trong [kl − ε, kl) | không | đủ | N2, không miễn sàn | N2 | 240 (≥ thật) |
| 39 | cùng phiên, máy NGỦ lúc plugin tắt (20 s) | không | đủ | uptime có tính ngủ | N2 | 220 |
| 40 | chạy liên tục (không lưu/nạp) | đổi giờ ±120 s / ±2 h bất kỳ lúc nào | — | đồng hồ trong phiên | — | đúng thật (vòng 3, phép liệt kê 18 660 chuỗi) |
| 41 | N3 thiếu gl | (a) +120 s / −120 s | thiếu gl | gNay − g0 = 200 / −40 | N3 cũ | 100 (giới hạn bản lưu cũ) / 240 |
| 42 | Windows Fast Startup (ngủ đông, uptime không về 0) | — | đủ | uptime chạy tiếp hay đứng: chưa kiểm trên máy thật | N2 | ≥ thật nếu uptime không tính lúc ngủ đông; = thật nếu có tính |

Ghi chú 21: máy chạy lại ≥ uptime lúc lưu thì không phân biệt được với cùng phiên; N2 `t = kdNay − kd0` không vượt thời gian thật → an toàn, không dài hơn lúc lưu (t ≥ daLuu nên sàn không cần). Ca uptime mới chỉ nhỉnh hơn kl và chênh ≤ ε được miễn sàn: dài hơn lúc lưu < ε mỗi lần.

## Kiểu đồng hồ khác

| # | Kiểu | Tình huống | Còn lại phải là |
|---|---|---|---|
| 24 | uptime bước 1 s (Linux/macOS) | mọi ô trên | không SỚM quá 1 s (có ngủ trong phiên: 2 s), không dồn qua N vòng lưu–nạp. Có thể DÀI hơn thật: thời gian chạy có phần lẻ thì kl − kd0 vượt daLuu tới 1 s → kl bị loại (khoảng một nửa số lần lưu) → nhận ra khởi động lại theo kd0; khởi động lại mà uptime mới trong [kd0, kl) thành mơ hồ (ô 22: kd0 31,6 s, chạy 100,5 s, nạp ở uptime 60,4 s → 199,5 s thay vì 129,5 s). An toàn. |
| 25 | uptime suy từ giờ hệ thống (macOS không chỉnh mốc) | chạy 100 s, lưu (con 200), plugin tắt `x` s, (b) lùi Δ | còn = con − max(0, x − Δ): x = 0 → 200 cả Δ = 3/50/99 s; x = 20 → Δ 3 s: 183 (thật 180), Δ 50/99 s: 200 — đều ≥ thật |
| 26 | suy từ giờ | (a) lùi 120 s trước lưu, nạp cùng phiên 20 s sau | kl = kd0 − 60 < kd0 → không hợp lệ → cặp (kd0, g0); kdNay − kd0 = −40 = gNay − g0 → `theoGio` → N2, t = 0, sàn chặt | 240 (≥ thật 220) |
| 27 | suy từ giờ | (a)/(b) tiến | uptime nhảy tới → t lớn → ngắn hơn thật đúng bằng bước tiến (giới hạn đã ghi) |
| 28 | không đọc được uptime lúc nạp (đọc được lúc đặt và lúc lưu) | không đổi giờ / (a) +120 s, +2 h | N3 có kl: min(A, B) = A → 220 |
| 28b | như 28 | (a) −120 s / −2 h | B = daLuu 60 → 240 (≥ thật) |
| 29 | không đọc được uptime lúc nạp | (b) +120 / −120 | 100 (giới hạn) / 240 |
| 30 | không đọc được uptime lúc lưu (kl null, kd0 có) | khởi động lại | klD = kd0 → nhận ra nếu kdNay < kd0 − ε; N1 có gl → như 8–15 |
| 31 | uptime lỗi lúc đặt (kd0 null), đọc được lúc lưu và lúc nạp, cùng phiên | mọi chỗ, kể cả (b) +2 h | t = daLuu + (kdNay − kl) → 220; lập mốc mới |
| 31b | uptime không đọc được lúc lưu (kl null; kd0 null hay có) | (a) hay (b) +120 s / −120 s | N3 thiếu kl: chỉ theo mốc gốc → 100 (sớm đúng bằng bước tiến) / 240 |
| 32 | máy ảo tạm dừng | — | phần dừng không tính (≥ thật, ≤ đợt) |

## Bất biến

- B1: Không bao giờ còn lại > `dai`; không âm.
- B2: Không bao giờ ngắn hơn thật, TRỪ: giờ tiến sau lưu khi khởi động lại máy (ô 11–12) hay khi không có uptime (ô 29); uptime suy từ giờ khi giờ tiến (ô 27); bản lưu thiếu `gl` khi giờ tiến trước lưu (ô 17); làm tròn bước 1 s (< 1 s, có ngủ < 2 s).
- B3: Nạp xong không dài hơn lúc lưu, TRỪ miễn sàn N2 (≤ ε, chỉ khi `kdNay ≥ klD`).
- B4: N lần lưu/nạp cùng phiên, giờ không đổi: hạn không đổi (lệch như B2, không dồn).
- B5: N lần khởi động lại máy (nhận ra được), giờ không đổi, có ngủ trong mỗi phiên với uptime bước 1 s: sớm hơn thật ≤ ~1,3 s, không dồn theo N (mô phỏng phản biện 8 lần; khóa bằng phép thử 7 lần).
- B2 thêm ngoại lệ: không đọc được uptime lúc lưu và giờ tiến từ mốc gốc (cả TRƯỚC lưu) → sớm đúng bằng bước tiến (ô 31b, 41; chủ ý — ca p18-4: phiên không có uptime thì `daLuu` không tính lúc ngủ); dữ liệu lưu hỏng mà vẫn qua kiểm (gl hỏng đồng thời giờ tiến từ mốc gốc); bản lưu thiếu `gl` khi giờ tiến trước lưu (ô 17, 41).
