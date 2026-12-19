#!/usr/bin/env bash
# Chạy các ca cố ý sai của GĐ1, mỗi ca trên một BẢN SAO TẠM của plugin (không sửa thư mục dùng
# chung, bài học GĐ0). Mỗi ca phải làm `orca plugin test` trượt; ca nào vẫn đạt là phép kiểm hở.
# Dùng: bash cong-cu/thu-ca-sai.sh plugin
#       bash cong-cu/thu-ca-sai.sh plugin --kiem-doan   (chỉ kiểm đoạn cần đổi còn khớp; không cần Orca)
#       bash cong-cu/thu-ca-sai.sh plugin --phan K/N    (chỉ chạy ca thứ i với i % N == K; CI chia N máy; không kèm ca Key API)
set -u
GOC="$1"
KIEM_DOAN=0
PHAN_K=0
PHAN_N=1
case "${2:-}" in
  '') ;;
  --kiem-doan) KIEM_DOAN=1 ;;
  --phan)
    if [[ "${3:-}" =~ ^([0-9]+)/([1-9][0-9]*)$ ]] && [ "${BASH_REMATCH[1]}" -lt "${BASH_REMATCH[2]}" ]; then
      PHAN_K=${BASH_REMATCH[1]}; PHAN_N=${BASH_REMATCH[2]}
    else
      echo "--phan cần K/N với 0 <= K < N, nhận: ${3:-}" >&2; exit 2
    fi ;;
  *) # Gõ nhầm cờ mà im lặng thì thành chạy trọn bộ (kiểm PR #13).
     echo "Cờ lạ: $2. Dùng: bash cong-cu/thu-ca-sai.sh plugin [--kiem-doan | --phan K/N]" >&2; exit 2 ;;
esac
so_chay=0
hong=0
so_ca=0
khop=0
if [ "$KIEM_DOAN" = 0 ]; then
# Một vùng riêng mỗi lượt; bẫy được đăng ký trước mkdir/cp/chạy bộ thử.
LUOT=$(mktemp -d) || exit 1
trap 'rm -rf -- "$LUOT"' EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
# Phép thử Key API (chu-cam.test.ts, nút «Chép») đọc các thư mục CẠNH plugin/ trong repo: bản sao ở
# $LUOT/ca-XXX thì cạnh nó là $LUOT. Chép một lần các thư mục đó (thiếu thì đối chứng hỏng, gặp 19/12/2026).
REPO_GOC=$(cd "$GOC/.." && pwd) || exit 1
mkdir -p -- "$LUOT/cong-cu" || exit 1
cp -r "$REPO_GOC/cong-cu/key-api" "$LUOT/cong-cu/" || exit 1
cp "$REPO_GOC/cong-cu/cap_nhat_khuyen_mai.py" "$LUOT/cong-cu/" || exit 1
cp -r "$REPO_GOC/thiet-ke" "$REPO_GOC/docs" "$LUOT/" || exit 1
# Đối chứng: bản sao KHÔNG sửa gì phải đạt; trượt thì mọi «TRƯỢT đúng» bên dưới vô nghĩa (thêm 17/12/2026).
DC="$LUOT/doi-chung"
mkdir -- "$DC" && cp -r "$GOC/." "$DC/" || exit 1
if ! orca plugin test "$DC" --json >"$LUOT/doi-chung.ra" 2>&1; then
  # In phép thử trượt (không in cả đầu ra): CI không xem được tệp tạm (gặp 19/12/2026).
  echo "ĐỐI CHỨNG HỎNG: bản sao không sửa vẫn trượt"
  grep -E '^✖|^ +(Error|AssertionError|TypeError)|ERR_MODULE|SyntaxError' "$LUOT/doi-chung.ra" | head -40
  rm -r -- "$DC"; exit 1
fi
rm -r -- "$DC"; echo "đối chứng đạt"
fi
# khop_doan <tệp> <cũ>: đoạn cần đổi còn có trong tệp không (không ghi gì).
khop_doan() {
  python -I - "$1" "$2" <<'PY'
import sys
with open(sys.argv[1], encoding='utf-8', newline='') as f:
    s = f.read()
cu = sys.argv[2].replace('\n', '\r\n') if '\r\n' in s else sys.argv[2]
# Đúng MỘT chỗ như lúc chạy thật: trước đây chỉ xét «có mặt», đoạn trùng hai chỗ lọt kiểm khô (CI 20/12/2026).
sys.exit(0 if s.count(cu) == 1 else 1)
PY
}
ca() { # ca <tên> <tệp> <python-replace: cũ> <mới>
  local ten="$1" tep="$2" cu="$3" moi="$4"
  local T
  so_ca=$((so_ca + 1))
  if [ "$KIEM_DOAN" = 1 ]; then
    if khop_doan "$GOC/$tep" "$cu"; then khop=$((khop + 1)); else echo "CA HỎNG: $ten (không thấy đoạn cần đổi)"; hong=1; fi
    return
  fi
  # Chia phần cho CI: ca không thuộc phần này thì bỏ (đếm riêng để biết mỗi phần chạy bao nhiêu ca).
  if [ $(( (so_ca - 1) % PHAN_N )) -ne "$PHAN_K" ]; then return; fi
  so_chay=$((so_chay + 1))
  T=$(mktemp -d "$LUOT/ca-XXXXXX") || exit 1
  cp -r "$GOC/." "$T/" || exit 1
  # MSYS_NO_PATHCONV: Git Bash đổi tham số mở đầu bằng / thành đường Windows (gặp 19/12/2026: "/chỉ trả lời"
  # thành "C:/Program Files/Git/chỉ trả lời" làm mã đột biến hỏng cú pháp, ca bị tính LỖI CÔNG CỤ).
  # Đường tệp thì tự đổi sang dạng Windows (cygpath; máy không có cygpath thì giữ nguyên).
  local tepDung; tepDung=$(cygpath -m "$T/$tep" 2>/dev/null || echo "$T/$tep")
  if ! MSYS_NO_PATHCONV=1 python -I - "$tepDung" "$cu" "$moi" <<'PY'
import sys
p, cu, moi = sys.argv[1], sys.argv[2], sys.argv[3]
s = open(p, encoding='utf-8', newline='').read()  # giữ LF (chế độ văn bản sinh CRLF trên Windows)
if '\r\n' in s:  # tệp CRLF có sẵn trong kho: đổi đoạn cần thay theo đúng kiểu dòng của tệp
    cu, moi = cu.replace('\n', '\r\n'), moi.replace('\n', '\r\n')
# Đúng MỘT chỗ: đoạn trùng nhiều chỗ thì ca có thể đổi nhầm chỗ (phản biện 19/12/2026).
assert s.count(cu) == 1, 'đoạn cần đổi không thấy, hoặc thấy %d chỗ: %s' % (s.count(cu), cu[:60])
open(p, 'w', encoding='utf-8', newline='').write(s.replace(cu, moi, 1))
PY
  then
    # Mã đã đổi mà ca chưa sửa theo: báo riêng (gặp 16/12/2026, trước đây lẫn vào "HỞ").
    echo "CA HỎNG: $ten (không thấy đoạn cần đổi)"; hong=1
    rm -r -- "$T"; return
  fi
  # Chỉ tính «bắt đúng» khi bộ thử chạy xong và có phép thử trượt; lỗi nạp tệp / không có tổng kết là LỖI CÔNG CỤ
  # (kiểm mù PR #8: trước đây mọi mã thoát khác 0 đều được coi là phép kiểm bắt được lỗi).
  if orca plugin test "$T" --json >"$T.ra" 2>&1; then
    echo "HỞ  : $ten (phép kiểm vẫn đạt)"; hong=1
  # Mục trượt mang tên TỆP thử (`✖ x.test.ts (…)`): tệp hỏng lúc dựng bộ thử (TypeError khi nạp), không phải khẳng định sai.
  elif grep -qE 'ERR_MODULE_NOT_FOUND|ERR_INVALID_TYPESCRIPT_SYNTAX|SyntaxError:|cannot import' "$T.ra" || ! grep -qE '^ℹ fail [1-9]' "$T.ra" || grep -qE '^✖ [^ ]+\.test\.tsx? \(' "$T.ra"; then
    echo "LỖI CÔNG CỤ (không đo được, ca HỎNG): $ten"; hong=1
  else
    echo "TRƯỢT đúng: $ten"
  fi
  rm -f -- "$T.ra"
  rm -r -- "$T"
}
ca "Quét lỗi vẫn đánh dấu đã quét" src/theo-doi.ts "        } catch {
          /* tệp đang bị khóa" "        } catch {
          m.quetTep = tep
          /* tệp đang bị khóa"
ca "Không quét lại khi không có chữ mới" src/theo-doi.ts "      if (r.text) {
" "      if (!r.text) return
      if (r.text) {
"
ca "Claude không khử trùng requestId" src/adapters/claude.ts "theoReq.set(o.requestId, b)" "theoReq.set(o.requestId + Math.random(), b)"
ca "Claude tính cả agent con" src/adapters/claude.ts "o.isSidechain === true" "false"
ca "Nhận dòng ghi dở" src/model.ts "const end = text.lastIndexOf('\n')" "const end = text.length"
ca "Antigravity không có số mà coi là 0" src/adapters/antigravity.ts "khongCoSo: soDong > 0 && buoc.length === 0" "khongCoSo: false"
ca "Codex dùng số cộng dồn" src/adapters/codex.ts "const last = p.info?.last_token_usage" "const last = p.info?.total_token_usage"
ca "Codex không trừ phần đọc cache" src/adapters/codex.ts "const moi = vao - doc" "const moi = vao"
ca "Mẫu còn sót nội dung" mau/codex.jsonl '{"type":"session_meta"' '{"content":"bí mật","type":"session_meta"'
# Hai lớp chặn trùng nhau (so cỡ, và so 32 byte trước vị trí): bỏ một lớp thì lớp kia vẫn bắt, nên ca này bỏ cả hai.
ca "Không phát hiện tệp bị cắt ngắn" src/doc-tang.ts "let docLai = !truoc || size < truoc.offset
    if (!docLai && truoc) {" "let docLai = !truoc
    if (false) {"
ca "Codex không bỏ bản lặp" src/adapters/codex.ts "if (typeof tong === 'number' && dau === tongTruoc) continue" ""
ca "Codex bỏ cả bước cùng tổng mà số khác" src/adapters/codex.ts "const dau = \`\${typeof tong === 'number' ? tong : '?'}|\${JSON.stringify(last)}\`" "const dau = String(tong)"
ca "Codex không chặn đọc cache lớn hơn đầu vào" src/adapters/codex.ts "Math.min(so(last.cached_input_tokens), vao)" "so(last.cached_input_tokens)"
ca "Claude tính dòng <synthetic>" src/adapters/claude.ts "if (model === '<synthetic>') continue" ""
ca "Claude sai loại cache" src/adapters/claude.ts "ttl: g1h > 0 ? '1h' : g5m > 0 ? '5m' : undefined" "ttl: g1h > 0 ? '5m' : g5m > 0 ? '1h' : undefined"
ca "Không sắp theo giờ" src/adapters/claude.ts ".sort((a, b) => a.at - b.at)" ""
ca "Antigravity coi input đã gồm cache" src/adapters/antigravity.ts "ngu: moi + doc," "ngu: moi,"
ca "Gộp không thay bản cùng khóa" src/model.ts "const giu = khoaMoi.size ? cu.filter((b) => !b.khoa || !khoaMoi.has(b.khoa)) : cu" "const giu = cu"
ca "Không giới hạn 200 bước" src/model.ts "return buoc.length > n ? buoc.slice(-n) : buoc" "return buoc"
ca "Codex mất cửa sổ ngữ cảnh" src/adapters/codex.ts "cuaSo: so(p.info?.model_context_window) || undefined," "cuaSo: undefined,"
ca "Đọc tăng dần tính vị trí theo chuỗi (lỗi UTF-8)" src/doc-tang.ts "      buf = nl < 0 ? Buffer.alloc(0) : buf.subarray(nl + 1)
      start = nl < 0 ? size : start + nl + 1" "      const s = buf.toString('utf8'); const i = s.indexOf('\\n')
      buf = i < 0 ? Buffer.alloc(0) : Buffer.from(s.slice(i + 1))
      start = i < 0 ? size : start + Buffer.byteLength(s.slice(0, i + 1))"
ca "Không nhận ra tệp bị ghi lại cùng/lớn cỡ" src/doc-tang.ts "if (moc.toString('base64') !== truoc.moc) docLai = true" ""
ca "Máy kiểm riêng tư bỏ qua chuỗi ở gốc" src/kiem-rieng-tu.ts "if (duong === '\$') loi.push('chuỗi ở gốc \$')" ""
ca "Máy kiểm riêng tư nhận chữ có khoảng trắng" src/kiem-rieng-tu.ts "else if (!CHUOI_KY_THUAT.test(x))" "else if (false)"
# GĐ2: worker
ca "Coi workspace SSH như trên máy" src/theo-doi.ts "const xa = (!!w.hostId && w.hostId !== 'local') ||" "const xa = false &&"
ca "Không bỏ phiên done quá 2 giờ" src/theo-doi.ts "const quaLau = m.trangThai === 'done' && bay - m.doiLuc > BO_SAU_DONE" "const quaLau = false"
ca "Lộ tiêu đề phiên" src/theo-doi.ts "            tenWs: w.name," "            tenWs: w.name + String((a as any).title ?? ''),"
ca "Tệp ghi lại mà không dựng lại số" src/theo-doi.ts "      if (r.docLai) {
        m.buoc = []" "      if (false) {
        m.buoc = []"
ca "Không xếp phiên cần chú ý lên đầu" src/theo-doi.ts "return out.sort((a, b) => diem(b) - diem(a))" "return out"
ca "Sự kiện không đổi trạng thái" src/theo-doi.ts "    m.trangThai = p.state
    // Cùng" "    // Cùng"
ca "Sai chữ thanh trạng thái" src/theo-doi.ts "if (sapNguoi) phan.push(\`\${sapNguoi} sắp nguội\`)" ""
# GĐ2, sau phản biện và Codex review
ca "Không làm mới lại khi có yêu cầu giữa chừng" src/theo-doi.ts "      this.ban = true
      return this.dangLamMoi" "      return this.dangLamMoi"
ca "agents.list lỗi thì xóa phiên của workspace đó" src/theo-doi.ts "if ((wsDaHoi.has(m.workspaceId) && !thay.has(khoa)) || quaLau)" "if (!thay.has(khoa) || quaLau)"
ca "Tệp biến mất mà vẫn giữ số cũ" src/theo-doi.ts "      m.viTri = undefined
      m.buoc = []" "      m.viTri = undefined"
ca "Quét lại thư mục mỗi chu kỳ" src/theo-doi.ts "if (m.file === null && m.timLuc !== undefined && !moi && bay - m.timLuc < TIM_LAI_MS) return" ""
ca "Cảnh báo cả khi agent đang chạy" src/theo-doi.ts "if (d.trangThai !== 'working') canhBao = true" "canhBao = true"
# GĐ3: bảng
ca "Bảng đếm cả phiên đang chạy là cần chú ý" src/panel.tsx "  (d.cache?.kind === 'low' && d.trangThai !== 'working') ||" "  (d.cache?.kind === 'low') ||"
ca "Bảng ghi Codex là chưa rõ hạn" src/panel.tsx "{ chu: 'hạn cache không rõ', tone: 'neutral' }" "{ chu: 'chưa rõ hạn', tone: 'neutral' }"
ca "Bảng cho mở chi tiết phiên không đọc được" src/panel.tsx "        {coChiTiet ? (
          <Button" "        {true ? (
          <Button"
ca "Nút Trang tổng không quay về" src/panel.tsx "  set(chonAtom, null)
  set(chiTietAtom, null)" "  set(chiTietAtom, null)"
ca "Bảng bỏ mất tình trạng không theo dõi được" src/panel.tsx "'khong-theo-doi-duoc': 'Không theo dõi được (máy khác/WSL)'" "'khong-theo-doi-duoc': ''"
# GĐ3, sau phản biện và Codex review
ca "Trả lời chi tiết muộn ghi đè phiên đang chọn" src/panel.tsx "if (read(chonAtom) === id) set(chiTietAtom, kq)" "set(chiTietAtom, kq)"
ca "Chia phần cột làm tròn riêng, tổng vượt" src/panel.tsx "  while (du > 0) {" "  while (false) {"
ca "Đoạn nhỏ của cột thành 0" src/panel.tsx "(x > 0 ? Math.max(2, Math.floor((x / tong) * cot)) : 0)" "Math.floor((x / tong) * cot)"
ca "Không có câu nên làm gì ở trang tổng" src/panel.tsx "if (d.cache?.kind === 'low' && d.trangThai !== 'working') return 'Nhắn tiếp trước khi cache nguội'" ""
# Đặt tên phiên (3A)
ca "Đổi tên cả phiên cũ" src/dat-ten.ts "if (dau === undefined || dau < moc) {" "if (dau === undefined) {"
ca "Đổi tên một phiên nhiều lần" src/dat-ten.ts "      if (da.includes(idOrca)) return null" ""
ca "Không đếm lại khi sang ngày" src/dat-ten.ts "const theo = dem.ngay === hom ? { ...dem.theo } : {}" "const theo = { ...dem.theo }"
ca "Đổi tên lỗi mà vẫn tính số" src/dat-ten.ts "      if (!(await this.doiTen(idOrca, ten))) {" "      if (!(await this.doiTen(idOrca, ten)) && false) {"
ca "Đổi tên cả pane terminal" src/dat-ten.ts "const PANE = /^structured-agent-session-([0-9a-f-]{36}):/i" "const PANE = /([0-9a-f-]{36})/i"
ca "Claude nhiều tệp khớp vẫn chọn một" src/tim-tep.ts "    return hits.length === 1 ? hits[0] : null // nhiều thư mục" "    return hits.length >= 1 ? hits[0] : null // nhiều thư mục"
ca "Antigravity nhiều chỗ khớp vẫn chọn một" src/tim-tep.ts "  return hits.length === 1 ? hits[0] : null // nhiều chỗ" "  return hits[0] ?? null // nhiều chỗ"
ca "Quét cả tệp lỗi không giãn cách" src/theo-doi.ts "(!m.quetLoi || this.now() - m.quetLoi.luc >= cho)" "true"
ca "Lời nhắc thanh trạng thái vượt 256 ký tự" src/theo-doi.ts "tooltip: chon.join('\\n').slice(0, TOOLTIP_TOI_DA)" "tooltip: dong.join('\\n')"
ca "Phiên mới phải chờ 2 phút mới tìm tệp" src/theo-doi.ts "const moi = m.thayLuc !== undefined && bay - m.thayLuc < MOI_THAY_MS" "const moi = false"
ca "Danh sách chờ đặt tên không lưu storage" src/worker.ts "      choDatTen.set(p.sessionId, id)
      await luuCho()" "      choDatTen.set(p.sessionId, id)"
# Làm ấm (luật)
ca "Đổi một chữ trong câu làm ấm" src/lam-am.ts "trả lời câu hỏi nào. Chỉ trả lời" "trả lời câu hỏi nào, Chỉ trả lời"
ca "Tin làm ấm thiếu lời dặn (chỉ còn tiền tố)" src/lam-am.ts " Tin tự động của plugin giữ ấm cache, không phải lời anh Dũng; không phải duyệt hay trả lời câu hỏi nào. Chỉ trả lời \".\" rồi dừng, không gọi công cụ.'" "'"
ca "Antigravity dùng ngưỡng trượt của Claude" src/lam-am.ts "antigravity: 0.8 }" "antigravity: 0.9 }"
ca "Làm ấm khi agent đang chờ anh" src/lam-am.ts "if (v.trangThai !== 'done') return khong(\`agent đang \${v.trangThai}\`)" ""
ca "Mặc định bật làm ấm" src/lam-am.ts "if (!v.bat) return khong('chưa bật')" ""
ca "Gửi lần thứ ba (giữ ấm quá 2 giờ)" src/lam-am.ts "export const GIU_TOI_DA = 120 * PHUT" "export const GIU_TOI_DA = 180 * PHUT"
ca "Làm ấm khi cache đã nguội" src/lam-am.ts "if (v.cacheKind !== 'warm' && v.cacheKind !== 'low') return khong('cache đã nguội hoặc chưa rõ: không làm ấm')" ""
ca "Coi lượt làm ấm là tin thật" src/lam-am.ts "for (let i = buoc.length - 1; i >= 0; i--) if (!buoc[i].lamAm) return buoc[i].at" "for (let i = buoc.length - 1; i >= 0; i--) return buoc[i].at"
ca "Bộ đọc không gắn cờ lượt làm ấm" src/adapters/claude.ts "sauLamAm = dau.startsWith('[phien-cache]')" "sauLamAm = false"
ca "Coi tin thật ngay sau làm ấm là làm ấm" src/adapters/claude.ts "sauLamAm = dau.startsWith('[phien-cache]')" "if (dau.startsWith('[phien-cache]')) sauLamAm = true"
ca "Đặt tên hai phiên song song không nối tiếp" src/dat-ten.ts "    const viec = this.hang.then(() => this.xetMot(idOrca, tep, duAn))" "    const viec = this.xetMot(idOrca, tep, duAn)"
ca "Tin đường dẫn orca lạ từ biến môi trường" src/dat-ten.ts "path.basename(bien).toLowerCase() === 'orca.exe' ? bien : macDinh" "true ? (bien || macDinh) : macDinh"
# Hạn ước lượng Codex/Antigravity
ca "Codex không có hạn ước lượng" src/model.ts "  codex: 30 * 60_000," ""
ca "Không báo sắp nguội với hạn ước lượng" src/theo-doi.ts "d.cache = { kind: loaiCache(con, han)," "d.cache = { kind: con <= 0 ? 'cold' : 'warm',"
# Làm ấm: luật cũ mục 6
ca "Làm ấm cả ngữ cảnh nhỏ" src/lam-am.ts "if (cuoiThat.moi !== undefined && ngu < NGU_TOI_THIEU) return khong('ngữ cảnh nhỏ, không đáng làm ấm')" ""
ca "Làm ấm khi vừa đổi model" src/lam-am.ts "if (truocThat?.model && cuoiThat.model && truocThat.model !== cuoiThat.model) return khong('vừa đổi model: không làm ấm')" ""
ca "Trượt cache mà không tự tắt" src/lam-am.ts "if (truot >= (SO_LAN_TRUOT_TAT[v.agent] ?? 1)) return" "if (false) return"
# Làm ấm: phần chạy
ca "Khóa tổng đóng mà vẫn gửi" src/lam-am-chay.ts "        if (!this.p.mo || !LOAI_DUOC_MO.includes(dl.agent)) {" "        if (false) {"
ca "Không hỏi lại trạng thái trước khi gửi" src/lam-am-chay.ts "        if (moi !== 'done') continue" ""
ca "Không tự tắt khi agent chờ anh sau tin làm ấm" src/lam-am-chay.ts "    if (tt === 'waiting' || tt === 'blocked') {" "    if (false) {"
ca "Không ghi lần gửi trước khi gửi" src/lam-am-chay.ts "        await this.sua(sid, (x) => ({ ...x, daGui: [...x.daGui, now].slice(-50) }))" ""
ca "Bảng cho bật làm ấm khi đang khóa" src/lam-am-chay.ts "    if (!this.p.mo) return 'Làm ấm đang khóa" "    if (false) return 'Làm ấm đang khóa"
# Làm ấm Codex/Antigravity
ca "Codex không gắn cờ lượt làm ấm" src/adapters/codex.ts "if (typeof t === 'string' && !t.startsWith('<')) sauLamAm = t.startsWith('[phien-cache]')" ""
ca "Antigravity không nhận tin làm ấm bọc trong thẻ" src/adapters/antigravity.ts " || c.includes('\\n[phien-cache]')" ""
ca "Lịch Codex sai (làm ấm muộn ở phút 55)" src/lam-am.ts "codex: 30 * PHUT," "codex: 57 * PHUT,"
# Sửa theo review trước mở khóa
ca "Không có trần cứng mỗi lần bật" src/lam-am.ts "  if (v.batLuc !== undefined && v.daGui.filter((g) => g >= v.batLuc!).length >= TRAN_MOI_LAN_BAT)" "  if (false)"
ca "Gửi dù chat đã chuyển sang phiên khác" src/lam-am-chay.ts "    if (phien === sessionId) return { id: idOrca }" "    return { id: idOrca }"
ca "Thiếu chiều ngược coi như đúng phiên" src/lam-am-chay.ts "    if (phien === sessionId) return { id: idOrca }" "    if (!phien || phien === sessionId) return { id: idOrca }"
ca "Chat chuyển phiên mà không tự tắt phiên cũ" src/lam-am-chay.ts "          if (khac) await this.sua(" "          if (false) await this.sua("
ca "nhoIdOrca không ghi chiều ngược" src/lam-am-chay.ts "      await this.ghiCuoi(KHOA_PHIEN_CUA_ID, idOrca, sessionId)
" ""
ca "Bảng id ghi không tuần tự (chạy chồng ghi đè)" src/lam-am-chay.ts "    const p = this.hangId.then(f)" "    const p = f()"
ca "Bảng id không đưa mục vừa thấy lên cuối" src/lam-am-chay.ts "    if (m[k] === v && keys[keys.length - 1] === k) return
    delete m[k]
" "    if (m[k] === v) return
"
ca "Thiếu id chat mà không ghi nhật ký" src/lam-am-chay.ts "          else if (!this.daBaoThieuId.has(sid)) this.p.log(" "          else if (false) this.p.log("
ca "Có lại id mà không bỏ cờ đã báo thiếu" src/lam-am-chay.ts "        if (idOrca) this.daBaoThieuId.delete(sid)" "        if (false) this.daBaoThieuId.delete(sid)"
ca "Lối cho máy đọc thẳng bảng id chat" src/worker.ts "(await lamAm.idGuiDuoc(d.sessionId)).id ?? undefined" "((await orca.storage.get('lamAm.idOrca')) as any)?.[d.sessionId]"
ca "quenIdOrca xóa chiều ngược của phiên khác" src/lam-am-chay.ts "      if (n[cu] === sessionId) {" "      if (n[cu] !== undefined) {"
ca "Worker không quên id chat khi phiên sang terminal" src/worker.ts "    else if (p.sessionId && p.paneKey) await lamAm.quenIdOrca(p.sessionId).catch(() => {})
" ""
ca "Bảng hứa giờ gửi dù thiếu id chat" src/lam-am-chay.ts "    return id ? r : { lyDoKhong: khac ? LY_DO_CHUYEN_PHIEN : LY_DO_THIEU_ID }" "    return r"
ca "Bảng tổng dùng lanToi bỏ qua id chat" src/lam-am-chay.ts "    const lt = await this.lanToiDu(sid, tt)" "    const lt = this.lanToi(sid, tt)"
ca "Không đọc lại công tắc trước khi gửi" src/lam-am-chay.ts "        if (!(await this.trang())[sid]?.bat) continue" ""
ca "Claude trượt cache mà không tắt ngay" src/lam-am.ts "{ claude: 1, codex: 3, antigravity: 3 }" "{ claude: 3, codex: 3, antigravity: 3 }"
ca "Ghi storage có trường undefined (Orca từ chối)" src/lam-am-chay.ts "    await this.p.kho.set(KHOA_LAM_AM, JSON.parse(JSON.stringify(t)))" "    await this.p.kho.set(KHOA_LAM_AM, t)"
ca "Đếm cả lượt trượt trước lúc bật" src/lam-am.ts "(v.batLuc === undefined || b.at >= v.batLuc) && " ""
ca "Bảng báo giờ gửi dù luật sẽ chặn" src/lam-am-chay.ts "    return k.gui ? { luc } : { lyDoKhong: k.lyDo }" "    return { luc }"
# Hoàn thiện 16/12/2026
ca "Bảng kéo theo node: qua lam-am.ts (lỗi nạp bảng thật 16/12)" src/lam-am.ts "export const PHUT = 60_000" "import { execFile } from 'node:child_process'
export const _x = execFile
export const PHUT = 60_000"
ca "Bảng kéo theo node: viết kiểu import nhiều dòng" src/model.ts "export type LoaiAgent" "import {
  readFileSync
} from 'node:fs'
export const _y = readFileSync
export type LoaiAgent"
ca "Không nhận ra phiên điều phối (Claude)" src/adapters/claude.ts "if (!dieuPhoi && Array.isArray(nd)) dieuPhoi =" "if (false) dieuPhoi ="
ca "Nhận nhầm lời dặn trong tin người dùng là điều phối" src/adapters/claude.ts "sauLamAm = dau.startsWith('[phien-cache]')" "sauLamAm = dau.startsWith('[phien-cache]'); dieuPhoi = dieuPhoi || coLenhDieuPhoi(dau)"
ca "Nhận dispatch-show là lệnh giao việc" src/model.ts "(?:worker-start|dispatch|run-create)(?![\w-])" "(?:worker-start|dispatch|run-create)"
ca "Codex không nhận ra phiên điều phối" src/adapters/codex.ts "if (!dieuPhoi) dieuPhoi = coLenhDieuPhoi(lenh, true)" ""
ca "Antigravity tính cả lệnh trong nội dung ghi tệp" src/adapters/antigravity.ts "t?.name === 'run_command' && coLenhDieuPhoi(t?.args?.CommandLine, true)" "coLenhDieuPhoi(JSON.stringify(t?.args), true)"
ca "Luật làm ấm bỏ qua phiên điều phối" src/lam-am.ts "  if (v.dieuPhoi) return" "  if (false) return"
ca "Bảng cho bật làm ấm phiên điều phối" src/lam-am-chay.ts "    if (dl.dieuPhoi) return" "    if (false) return"
ca "Không nhận dấu dừng giữa việc (Claude)" src/adapters/claude.ts "dungGiua = dau.startsWith('[Request interrupted by user')" "dungGiua = false"
ca "Codex không nhớ lượt dở qua lần đọc" src/adapters/codex.ts "let dangDo = nho.dangDo ?? false" "let dangDo = false"
ca "Luật làm ấm gửi cả khi dừng giữa việc" src/lam-am.ts "  if (v.dungGiua) return" "  if (false) return"
ca "Worker không chuyển cờ dừng giữa việc cho luật" src/lam-am-chay.ts "chuaRoDieuPhoi: dl.chuaRoDieuPhoi, dungGiua: dl.dungGiua })
        if (k.tat)" "chuaRoDieuPhoi: dl.chuaRoDieuPhoi })
        if (k.tat)"
ca "Công tắc trang tổng không khóa khi có lý do" src/panel.tsx "  const khoa = !ct.bat && !!ct.khoaLyDo" "  const khoa = false && !!ct.khoaLyDo"
ca "Công tắc trang tổng khóa mà không nêu lý do" src/panel.tsx "      {khoa ? <Text size=\"xs\" tone=\"warning\">{\`Khóa: \${ct.khoaLyDo}\`}</Text> : null}" ""
ca "Trang tổng không có công tắc làm ấm" src/panel.tsx "      {d.sessionId && LOAI_DUOC_MO.includes(d.agent) ? <CongTacDong id={d.sessionId} /> : null}" ""
ca "Bấm công tắc bị từ chối mà không báo lý do" src/panel.tsx "    return r.ok ? con : { ...con, [id]: r.lyDo ?? 'Không bật được.' }" "    return con"
# Báo sắp nguội 10 phút, lối cho máy (anh Dũng 16/12/2026)
ca "Ngưỡng sắp nguội về lại 25% hạn (15 phút)" src/model.ts "Math.min(SAP_NGUOI_MS, Math.round(han * 0.4))" "Math.round(han * 0.25)"
ca "Hạn 5 phút mà vẫn báo ở 10 phút" src/model.ts "Math.min(SAP_NGUOI_MS, Math.round(han * 0.4))" "SAP_NGUOI_MS"
ca "Claude bỏ ngưỡng chung, dùng loại của lõi cũ" src/theo-doi.ts "d.cache = { kind: loaiCache(c.left, c.life)," "d.cache = { kind: c.kind,"
ca "Phút còn lại làm tròn lên" src/may.ts "Math.max(0, Math.floor((hetLuc - now) / 60_000))" "Math.max(0, Math.ceil((hetLuc - now) / 60_000))"
ca "Phút còn lại âm khi đã quá hạn" src/may.ts "Math.max(0, Math.floor((hetLuc - now) / 60_000))" "Math.floor((hetLuc - now) / 60_000)"
ca "Tệp sắp nguội liệt kê cả phiên ấm" src/may.ts "const sap = ds.filter((x) => x.sapNguoi)" "const sap = ds.filter((x) => !x.daNguoi)"
ca "Tệp sắp nguội không xếp nguội sớm lên đầu" src/may.ts ".sort((a, b) => (a.hetLuc ?? Infinity) - (b.hetLuc ?? Infinity))" ""
ca "Tệp không ghi ngay khi danh sách đổi" src/may.ts "if (dau === this.dauCu && now - this.lanCuoi < this.moiMs) return false" "if (now - this.lanCuoi < this.moiMs) return false"
ca "Tệp ghi thẳng, không qua tệp tạm" src/may.ts "  await fs.writeFile(tam, JSON.stringify(noiDung, null, 1), 'utf8')
  await fs.rename(tam, duong)" "  await fs.writeFile(tam, JSON.stringify(noiDung, null, 1), 'utf8')"
ca "Dòng cho máy báo sai trạng thái làm ấm" src/may.ts "    lamAm: ct?.bat === true," "    lamAm: false,"
ca "Dòng cho máy không báo khóa" src/may.ts "    khoa: ct ? !ct.bat && !!ct.khoaLyDo : true," "    khoa: false,"
ca "Worker không ghi tệp sắp nguội" src/worker.ts "      await tepSapNguoi.capNhat(await dsMay(), Date.now())" ""
ca "Thanh trạng thái không báo động đỏ" src/theo-doi.ts "    tone: canhBao ? 'danger' : 'neutral'," "    tone: canhBao ? 'warning' : 'neutral',"
ca "Bảng không đổi nền đỏ khi sắp nguội" src/panel.tsx "background={baoDong(d) ? 'danger' : undefined}" ""
ca "Bảng báo động cả khi agent đang chạy" src/panel.tsx "export const baoDong = (d: DongTom) => d.cache?.kind === 'low' && d.trangThai !== 'working'" "export const baoDong = (d: DongTom) => d.cache?.kind === 'low'"
ca "Claude tính cả công cụ ghi tệp là điều phối" src/adapters/claude.ts "(x.name === 'Bash' || x.name === 'PowerShell') && coLenhDieuPhoi(x.input?.command)" "coLenhDieuPhoi(JSON.stringify(x.input), true)"
ca "Nhận lệnh giao việc ở giữa câu (không ở đầu câu lệnh)" src/model.ts "export const LENH_DIEU_PHOI = new RegExp(String.raw" "export const LENH_DIEU_PHOI = new RegExp(ORCA + LENH) || new RegExp(String.raw"
ca "Codex tính cả công cụ sửa tệp là điều phối" src/adapters/codex.ts ": p.name === 'exec' || p.name === 'shell' || p.name === 'exec_command' ? (p.input ?? p.arguments) : undefined" ": (p.input ?? p.arguments)"
ca "Phép kiểm dựng worker ghi đè tệp thật" src/dat-ten.test.ts "process.env.PHIEN_CACHE_SAP_NGUOI = path.join(" "const _bo = path.join("
ca "Claude 12 phút còn lại báo sắp nguội (ngưỡng 15 phút cũ)" src/model.ts "export const SAP_NGUOI_MS = 10 * 60_000" "export const SAP_NGUOI_MS = 15 * 60_000"
ca "Không bỏ thân heredoc khi dò lệnh giao việc" src/model.ts ".test(boThanHeredoc(lenh))" ".test(lenh)"
ca "Bỏ cả lệnh nằm sau heredoc" src/model.ts "[\\s\\S]*?(?:\\n[ \\t]*\\2[ \\t]*(?=\\n|\$)|\$)/g, '<<\\n')" "[\\s\\S]*\$/g, '<<\\n')"
# Codex review gd5: quét cả tệp tìm lệnh giao việc
ca "Không quét cả tệp tìm lệnh giao việc" src/theo-doi.ts "          if (await this.quet(tep, co)) m.dieuPhoi = true" "          await this.quet(tep, co)"
ca "Quét bỏ sót dòng có lệnh" src/quet-dieu-phoi.ts "if (dong.includes('orchestration') && coDieuPhoi(dong + '\\n')) return true" "if (!dong.includes('orchestration') && coDieuPhoi(dong + '\\n')) return true"
ca "Luật làm ấm gửi khi chưa rõ phiên điều phối" src/lam-am.ts "  if (v.chuaRoDieuPhoi) return khong" "  if (false) return khong"
ca "Bảng cho bật làm ấm khi chưa rõ phiên điều phối" src/lam-am-chay.ts "    if (dl.chuaRoDieuPhoi) return" "    if (false) return"
ca "Tệp bị ghi lại mà không quét lại lệnh giao việc" src/theo-doi.ts "        m.quetTep = undefined" ""
# Anh Dũng 16/12/2026: ẩn phiên đã nguội quá 1 giờ
ca "Ẩn phiên nguội từ 59 phút (ngưỡng 30 phút)" src/theo-doi.ts "export const AN_SAU_NGUOI_MS = 60 * 60_000" "export const AN_SAU_NGUOI_MS = 30 * 60_000"
ca "Không ẩn phiên nguội quá 1 giờ" src/theo-doi.ts "  return now - d.cache.hetLuc <= AN_SAU_NGUOI_MS" "  return true"
ca "Phiên working (có thể kẹt) không bị ẩn" src/theo-doi.ts "  return now - d.cache.hetLuc <= AN_SAU_NGUOI_MS" "  return d.trangThai === 'working' || now - d.cache.hetLuc <= AN_SAU_NGUOI_MS"
ca "Ẩn hẳn (thôi theo dõi) thay vì chỉ ẩn" src/theo-doi.ts "      if ((wsDaHoi.has(m.workspaceId) && !thay.has(khoa)) || quaLau) this.muc.delete(khoa)" "      if ((wsDaHoi.has(m.workspaceId) && !thay.has(khoa)) || quaLau || this.tom().some((d) => d.sessionId === m.sessionId && !conHien(d, bay))) this.muc.delete(khoa)"
ca "Bảng (phien.ds) trả cả phiên ẩn" src/worker.ts "    return JSON.parse(JSON.stringify(td.tomHien()))" "    return JSON.parse(JSON.stringify(td.tom()))"
ca "Lối cho máy (phien.may) trả cả phiên ẩn" src/worker.ts "    const ds = td.tomHien().filter((d): d is DongTom" "    const ds = td.tom().filter((d): d is DongTom"
ca "sap-nguoi: capNhat không xếp hàng" src/may.ts '    const p = this.hang.then(() => this.capNhatMot(ds, now))' '    const p = this.capNhatMot(ds, now)'
ca "sap-nguoi: một lần ghi lỗi làm kẹt hàng" src/may.ts '    this.hang = p.catch(() => {})' '    this.hang = p'
if [ "$KIEM_DOAN" = 1 ]; then
  # Tự kiểm: đoạn không tồn tại phải bị bắt.
  if khop_doan "$GOC/src/model.ts" "đoạn không tồn tại 7f3a"; then echo "TỰ KIỂM HỎNG: đoạn không tồn tại vẫn khớp"; exit 1; fi
  # Tự kiểm: đoạn có HAI chỗ phải bị bắt (lúc chạy thật ca đó hỏng).
  TRUNG=$(mktemp) || exit 1
  printf 'dong trung 9c1e\ndong trung 9c1e\n' >"$TRUNG"
  if khop_doan "$TRUNG" "dong trung 9c1e"; then echo "TỰ KIỂM HỎNG: đoạn trùng hai chỗ vẫn khớp"; rm -f -- "$TRUNG"; exit 1; fi
  rm -f -- "$TRUNG"
  echo "kiểm đoạn: $khop/$so_ca ca khớp (Key API: thu-ca-sai-key-api.py --kiem-doan)"
  [ "$so_ca" -gt 0 ] || hong=1
  exit $hong
fi
echo "phần $PHAN_K/$PHAN_N: đã chạy $so_chay/$so_ca ca"
[ "$so_chay" -gt 0 ] || { echo "PHẦN RỖNG: không chạy ca nào"; hong=1; }
# Key API (Đợt 1) và điểm 6 (script Python, OpenCode): các ca nằm trong thu-ca-sai-key-api.py. Chỉ chạy
# khi chạy trọn (không --phan): trên CI bộ này quá 60 phút và còn ca hở/hỏng của Key API (báo 20/12/2026).
if [ "$PHAN_N" = 1 ]; then python -I "$(dirname "$0")/thu-ca-sai-key-api.py" || hong=1; fi
exit $hong
