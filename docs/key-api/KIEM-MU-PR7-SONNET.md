# Kiểm mù hẹp PR #7: DungHoang1985/orca-phien-cache, head ee364e78 (viết 18/12/2026)

Phiên sau: kiểm lại head thật của nhánh trước khi dùng kết luận này.
Kỹ năng nên gọi: agent-skills:frontend-ui-engineering (sửa bảng), agent-skills:test-driven-development (bịt ca hở).

## Kết luận: CHƯA ĐẠT (1 điểm NẶNG, 4 điểm VỪA)

## Cách kiểm
- Đọc diff origin/main...head và các tệp đầy đủ. Không sửa, commit, push hay nạp plugin.
- Chạy trên bản sao trong thư mục nháp: `orca plugin test plugin` **264/264 đạt** (mô tả PR ghi 261); 9 ca lb-1..lb-9 **9/9 trượt đúng**.
- Viết 7 phép dò nối với worker thật (cả 7 tái hiện được hành vi đã dò) và 8 đột biến bổ sung.
- Gọi `/models` của 6 nhà bằng key bịa, chỉ xem mã HTTP.

## Năm câu hỏi
1. **Lọt key / mảnh ≥ 8 ký tự:** chưa thấy đường nào PR này mở thêm trong log, storage, phản hồi bảng hay chữ worker trả về. Bảng chỉ hiện `…` + 4 ký tự cuối. (Ô Nhãn / Dự án: xem NHẸ 6.)
2. **Log mới:** chỉ có tên lệnh và mã cố định, không có đầu vào.
3. **Nhãn tự đặt, kiểm tiền tố:** không lách được `giongBiMat` / `KhoGhi`. Nhãn tự đặt vẫn qua `kiemNhan`; `key_khac_nha` trả về trước khi ghi bất cứ gì. Nhưng kiểm tiền tố còn hở (VỪA 3).
4. **Người dùng còn kẹt:** NẶNG 1, VỪA 1, 2, 4.
5. **Phép thử:** lb-1..lb-9 không đạt suông; nhiều hành vi khác của PR không có phép thử giữ (NHẸ 7).

## NẶNG

### N1. «Thử key» báo «ĐẠT: key dùng được» cho key bịa ở OpenRouter (nhà mặc định) và NVIDIA
`plugin/src/key-api/worker-key.ts:255-269`, `panel.tsx:241` và `:331`, `nha-cung-cap.ts:34,37`
- `key.thu` gọi `GET {base}/models`, `r.ok` là ĐẠT.
- Đo ngày 18/12: OpenRouter và NVIDIA trả **200 với key bịa và cả khi không có key**. Groq, Cerebras, Mistral trả 401. `openrouter.ai/api/v1/key` với key bịa trả 401.
- Kịch bản: anh chép thiếu vài ký tự của key OpenRouter → lưu được → «Thử key» → ĐẠT → gọi cổng thì `key_hong`. Anh đi tìm lỗi ở chỗ khác.
- Phép thử «ĐẠT / LỖI» dùng máy giả trả 401 nên không bắt được.
- Lệnh gọi có từ trước PR, nhưng PR đưa nó thành bước kiểm chính («Bấm Thử key để kiểm»).
- Gợi ý: mỗi nhà một điểm kiểm cần xác thực (OpenRouter: `/key`); nhà không có thì ghi «chưa kiểm được key», không ghi ĐẠT.

## VỪA

### V1. Làm đúng 3 bước vẫn không dùng được cổng
`panel.tsx:242`; `cong.ts:293-294`; `cong-cu/key-api/goi_cong.py:23-25`
- Lưu key không tự tạo token nội bộ (phép dò B: `coToken=false`). Mọi yêu cầu bị `chua_xac_thuc` tới khi bấm «Đổi token» ở thẻ Cổng. Ba bước không nhắc việc này.
- Câu «OpenCode hay script gọi http://…/v1 với token nội bộ (thẻ «Cổng»)» sai với OpenCode: theo thiết kế OpenCode **không nhận token**, phải chạy `python goi_cong.py opencode -- opencode` (qua trạm chuyển tiếp). Thẻ «Cổng» cũng không hiện token để chép.
- Kịch bản: anh đặt baseURL 127.0.0.1:3101 vào OpenCode, không tìm thấy token ở đâu → kẹt.

### V2. Sau khi lưu lỗi, lời dặn «bấm Lưu key lại» nhưng nút đã tắt, không nói lý do
`panel.tsx:137` (xóa ô key), `:280` (`disabled`), `:83` (câu `key_khac_nha`)
- Kịch bản (phép dò A): chọn Groq, dán key OpenRouter → «Chọn đúng nhà cung cấp … rồi bấm «Lưu key» lại» → chọn OpenRouter → nút xám, ô key trống.
- Cũng xảy ra với `nhan_sai`, `du_an_sai`, `quet_loi`: sửa ô nhãn xong thì nút vẫn xám.
- Gợi ý: câu lỗi nói «ô key đã được xóa, dán lại»; dưới nút tắt ghi «Dán key vào ô trên để bật nút».

### V3. Chặn key nhà khác còn hở, key vẫn có thể bị gửi sang nhà sai
`kho-key.ts:40-43`, `:241-242`
- Thiếu `csk-` (Cerebras), dù `che.ts:26` đã biết tiền tố này. Nhà mặc định là OpenRouter, nên dán key Cerebras mà quên đổi nhà thì lưu được, và «Thử key» gửi nó sang openrouter.ai rồi báo ĐẠT (N1).
- Dán `GROQ_API_KEY=gsk_…` hoặc `"gsk_…"` (có nháy) cũng lọt, vì chỉ xét `startsWith`; `sk-proj-…`, `ghp_…` cũng được nhận dưới OpenRouter (phép dò D).

### V4. Nhiều lỗi vẫn chỉ hiện ở đầu bảng, xa chỗ thao tác
`panel.tsx:147-150`, `:157`, `:347`, `:522`; `:208`, `:236`
- Tạm tắt / Bật / Xóa / Đặt giới hạn / «Trang lấy key» báo qua `thongBao` ở đỉnh bảng. PR thêm khối hướng dẫn và form phía trên nên các dòng key càng xa đỉnh.
- Kịch bản: «Xác nhận xóa» gặp `xoa_loi` → người dùng đang ở cuối bảng không thấy gì.
- Bảng nay mở ở thẻ Key, nên lỗi `cong_dang_ban` (chỉ ở thẻ Cổng) bị khuất; Bước 3 còn ghi địa chỉ dự phòng `127.0.0.1:3101` như thể cổng đang chạy, trong khi chương trình khác có thể đang giữ cổng đó.

## NHẸ
1. `worker-key.ts:269`: Google trả **400** với key sai (đo ngày 18/12) → «LỖI: Nhà cung cấp lỗi.», không nói key sai.
2. `panel.tsx:312`: `het_gio`, `khong_ro_ket_qua`, `nha_tra_sai_dinh_dang`, `khach_ngat`, `yeu_cau_sai` không có trong `MA_CHU` → vẫn hiện «Mã: …», trái mô tả PR.
3. `kho-key.ts:244`: nhãn tự đặt bị trùng. Lưu 2 key, xóa key 1, lưu thêm → hai «openrouter 2» (phép dò C).
4. `panel.tsx:284`: «Đã lưu key (dòng mới ở bảng bên dưới)» còn nguyên sau khi đã xóa key đó (phép dò G). `:259`, `:331`: «đang thử…» hiện màu đỏ.
5. `panel.tsx:242`, `worker-key.ts:91-94`: chỉ lưu key Groq (hay nhà khác ngoài OpenRouter) thì `chuoi:mac-dinh` không chạy, model của nhà đó đang tắt; hướng dẫn không nói phải bật ở thẻ Chuỗi. Chuỗi mặc định chỉ có 1 model nên «tự xoay model» cũng chưa đúng.
6. `panel.tsx:278-279` (có từ trước): dán nhầm key vào ô Nhãn hay Dự án thì key hiện chữ trần và ở lại trên bảng sau khi lỗi. Nếu ô Key trống, nút tắt mà không nói vì sao.
7. Phép thử hở. Các đột biến sau, chạy cả thư mục `src/key-api`, **vẫn đạt**:
   - một lệnh lỗi làm trống cả bảng (mất tác dụng `allSettled`);
   - nút «Lưu key» không tắt khi ô key trống;
   - không ghi log khi `KhoGhi` từ chối;
   - ghi log cả lệnh đọc;
   - cột «Lỗi gần nhất» hiện lại mã;
   - bỏ nút «Trang lấy key».

   Riêng `panel-that.test.tsx:51`: `s.includes('Lưu key')` khớp cả chữ trong khối hướng dẫn, nên chạy riêng phép thử «mở bảng» thì bỏ hẳn nút vẫn đạt.
