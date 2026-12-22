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
# Hạn như từng ca (-k 10: Windows có thể bỏ qua SIGTERM); bản gốc treo thì báo, không kẹt cả job.
if ! timeout -k 10 600 orca plugin test "$DC" --json >"$LUOT/doi-chung.ra" 2>&1; then
  # In phép thử trượt (không in cả đầu ra): CI không xem được tệp tạm (gặp 19/12/2026).
  echo "ĐỐI CHỨNG HỎNG: bản sao không sửa vẫn trượt"
  grep -E '^✖|^ +(Error|AssertionError|TypeError)|ERR_MODULE|SyntaxError' "$LUOT/doi-chung.ra" | head -40
  rm -r -- "$DC"; exit 1
fi
rm -r -- "$DC"; echo "đối chứng đạt"
fi
# khop_doan <tệp> <cũ>: đoạn cần đổi còn có trong tệp không (không ghi gì).
khop_doan() {
  # Như ca(): tắt đổi đường MSYS (đoạn mở đầu bằng / bị đổi thành C:/Program Files/Git/…) và đổi đường tệp sang
  # dạng Windows, để kiểm khô và chạy thật xét cùng một chuỗi (kiểm mù Neon 20/12/2026).
  local tepDung; tepDung=$(cygpath -m "$1" 2>/dev/null || echo "$1")
  MSYS_NO_PATHCONV=1 python -I - "$tepDung" "$2" <<'PY'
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
  # Hạn mỗi ca: một bản đột biến làm bộ thử treo thì báo TREO (ca hỏng), không treo cả job (CI 20/12/2026).
  local ma=0
  timeout -k 10 600 orca plugin test "$T" --json >"$T.ra" 2>&1 || ma=$?
  if [ "$ma" = 0 ]; then
    echo "HỞ  : $ten (phép kiểm vẫn đạt)"; hong=1
  elif [ "$ma" = 124 ] || [ "$ma" = 137 ]; then
    echo "TREO (quá 600 giây, ca HỎNG): $ten"; hong=1
  # Mục trượt mang tên TỆP thử (`✖ x.test.ts (…)`): tệp hỏng lúc dựng bộ thử (TypeError khi nạp), không phải khẳng định sai.
  elif grep -qE 'ERR_MODULE_NOT_FOUND|ERR_INVALID_TYPESCRIPT_SYNTAX|SyntaxError:|cannot import' "$T.ra" || ! grep -qE '^ℹ fail [1-9]' "$T.ra" || grep -qE '^✖ [^ ]+\.test\.tsx? \(' "$T.ra"; then
    echo "LỖI CÔNG CỤ (không đo được, ca HỎNG): $ten"; hong=1
  else
    echo "TRƯỢT đúng: $ten"
  fi
  rm -f -- "$T.ra"
  rm -r -- "$T"
}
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
ca "Bảng đếm cả phiên đang chạy là cần chú ý" src/panel.tsx "export const canChuY = (d: DongTom) =>
  baoDong(d) || d.trangThai === 'waiting' || d.trangThai === 'blocked'" "export const canChuY = (d: DongTom) =>
  d.cache?.kind === 'low' || d.trangThai === 'waiting' || d.trangThai === 'blocked'"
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
ca "Không có câu nên làm gì ở trang tổng" src/panel.tsx "if (baoDong(d)) return 'Nhắn tiếp trước khi cache nguội' + (so ? \`: để nguội \${dongTu}\${so}\` : '')" ""
# Đặt tên phiên (3A)
ca "Đổi tên cả phiên cũ" src/dat-ten.ts "if (dau === undefined || dau < moc) {" "if (dau === undefined) {"
ca "Đổi tên một phiên nhiều lần" src/dat-ten.ts "      if (da.includes(idOrca)) return null" ""
ca "Không đếm lại khi sang ngày" src/dat-ten.ts "const theo = dem.ngay === hom ? { ...dem.theo } : {}" "const theo = { ...dem.theo }"
ca "Đổi tên lỗi mà vẫn tính số" src/dat-ten.ts "      if (!(await this.doiTen(idOrca, ten))) {" "      if (!(await this.doiTen(idOrca, ten)) && false) {"
ca "Đổi tên cả pane terminal" src/dat-ten.ts "const PANE = /^structured-agent-session-([0-9a-f-]{36}):/i" "const PANE = /([0-9a-f-]{36})/i"
ca "Claude nhiều tệp khớp vẫn chọn một" src/tim-tep.ts "    return hits.length === 1 ? hits[0] : null // nhiều thư mục" "    return hits.length >= 1 ? hits[0] : null // nhiều thư mục"
ca "Antigravity nhiều chỗ khớp vẫn chọn một" src/tim-tep.ts "  return hits.length === 1 ? hits[0] : null // nhiều chỗ" "  return hits[0] ?? null // nhiều chỗ"
ca "Lời nhắc thanh trạng thái vượt 256 ký tự" src/theo-doi.ts "tooltip: chon.join('\\n').slice(0, TOOLTIP_TOI_DA)" "tooltip: dong.join('\\n')"
ca "Phiên mới phải chờ 2 phút mới tìm tệp" src/theo-doi.ts "const moi = m.thayLuc !== undefined && bay - m.thayLuc < MOI_THAY_MS" "const moi = false"
ca "Danh sách chờ đặt tên không lưu storage" src/worker.ts "      choDatTen.set(p.sessionId, id)
      await luuCho()" "      choDatTen.set(p.sessionId, id)"
ca "Bộ đọc không gắn cờ lượt làm ấm" src/adapters/claude.ts "sauLamAm = dau.startsWith('[phien-cache]')" "sauLamAm = false"
ca "Coi tin thật ngay sau làm ấm là làm ấm" src/adapters/claude.ts "sauLamAm = dau.startsWith('[phien-cache]')" "if (dau.startsWith('[phien-cache]')) sauLamAm = true"
ca "Đặt tên hai phiên song song không nối tiếp" src/dat-ten.ts "    const viec = this.hang.then(() => this.xetMot(idOrca, tep, duAn))" "    const viec = this.xetMot(idOrca, tep, duAn)"
ca "Tin đường dẫn orca lạ từ biến môi trường" src/dat-ten.ts "path.basename(bien).toLowerCase() === 'orca.exe' ? bien : macDinh" "true ? (bien || macDinh) : macDinh"
# Hạn ước lượng Codex/Antigravity
ca "Codex không có hạn ước lượng" src/model.ts "  codex: 30 * 60_000," ""
ca "Không báo sắp nguội với hạn ước lượng" src/theo-doi.ts "d.cache = { kind: loaiCache(con, han)," "d.cache = { kind: con <= 0 ? 'cold' : 'warm',"
ca "Codex không gắn cờ lượt làm ấm" src/adapters/codex.ts "if (typeof t === 'string' && !t.startsWith('<')) sauLamAm = t.startsWith('[phien-cache]')" ""
ca "Antigravity không nhận tin làm ấm bọc trong thẻ" src/adapters/antigravity.ts " || c.includes('\\n[phien-cache]')" ""
# Hoàn thiện 16/12/2026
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
ca "Không nhận dấu dừng giữa việc (Claude)" src/adapters/claude.ts "dungGiua = dau.startsWith('[Request interrupted by user')" "dungGiua = false"
ca "Codex không nhớ lượt dở qua lần đọc" src/adapters/codex.ts "let dangDo = nho.dangDo ?? false" "let dangDo = false"
# Báo sắp nguội 10 phút, lối cho máy (anh Dũng 16/12/2026)
ca "Ngưỡng sắp nguội về lại 25% hạn (15 phút)" src/model.ts "Math.min(SAP_NGUOI_MS, Math.round(han * 0.4))" "Math.round(han * 0.25)"
ca "Hạn 5 phút mà vẫn báo ở 10 phút" src/model.ts "Math.min(SAP_NGUOI_MS, Math.round(han * 0.4))" "SAP_NGUOI_MS"
ca "Claude bỏ ngưỡng chung, dùng loại của lõi cũ" src/core/insights.ts "loaiCache(left, life)" "left / life <= 0.25 ? 'low' : 'warm'"
ca "Phút còn lại làm tròn lên" src/may.ts "Math.max(0, Math.floor((hetLuc - now) / 60_000))" "Math.max(0, Math.ceil((hetLuc - now) / 60_000))"
ca "Phút còn lại âm khi đã quá hạn" src/may.ts "Math.max(0, Math.floor((hetLuc - now) / 60_000))" "Math.floor((hetLuc - now) / 60_000)"
ca "Tệp sắp nguội liệt kê cả phiên ấm" src/may.ts "const sap = ds.filter((x) => x.sapNguoi)" "const sap = ds.filter((x) => !x.daNguoi)"
ca "Tệp sắp nguội không xếp nguội sớm lên đầu" src/may.ts ".sort((a, b) => (a.hetLuc ?? Infinity) - (b.hetLuc ?? Infinity))" ""
ca "Tệp không ghi ngay khi danh sách đổi" src/may.ts "if (dau === this.dauCu && now - this.lanCuoi < this.moiMs) return false" "if (now - this.lanCuoi < this.moiMs) return false"
ca "Tệp ghi thẳng, không qua tệp tạm" src/may.ts "  await fs.writeFile(tam, JSON.stringify(noiDung, null, 1), 'utf8')
  await fs.rename(tam, duong)" "  await fs.writeFile(tam, JSON.stringify(noiDung, null, 1), 'utf8')"
ca "D1: máy báo đang làm ấm" src/may.ts "    lamAm: false," "    lamAm: true,"
ca "Dòng cho máy không báo khóa" src/may.ts "    khoa: true," "    khoa: false,"
ca "Worker không ghi tệp sắp nguội" src/worker.ts "      await tepSapNguoi.capNhat(await dsMay(), Date.now())" ""
ca "Thanh trạng thái không báo động đỏ" src/theo-doi.ts "    tone: canhBao ? 'danger' : 'neutral'," "    tone: canhBao ? 'warning' : 'neutral',"
ca "Bảng không đổi nền đỏ khi sắp nguội" src/panel.tsx "background={baoDong(d) ? 'danger' : undefined}" ""
ca "Bảng báo động cả khi agent đang chạy" src/panel.tsx "export const baoDong = (d: DongTom) => canBaoSapNguoi(d)" "export const baoDong = (d: DongTom) => d.cache?.kind === 'low'"
ca "Claude tính cả công cụ ghi tệp là điều phối" src/adapters/claude.ts "(x.name === 'Bash' || x.name === 'PowerShell') && coLenhDieuPhoi(x.input?.command)" "coLenhDieuPhoi(JSON.stringify(x.input), true)"
ca "Nhận lệnh giao việc ở giữa câu (không ở đầu câu lệnh)" src/model.ts "export const LENH_DIEU_PHOI = new RegExp(String.raw" "export const LENH_DIEU_PHOI = new RegExp(ORCA + LENH) || new RegExp(String.raw"
ca "Codex tính cả công cụ sửa tệp là điều phối" src/adapters/codex.ts ": p.name === 'exec' || p.name === 'shell' || p.name === 'exec_command' ? (p.input ?? p.arguments) : undefined" ": (p.input ?? p.arguments)"
ca "Phép kiểm dựng worker ghi đè tệp thật" src/dat-ten.test.ts "process.env.PHIEN_CACHE_SAP_NGUOI = path.join(" "const _bo = path.join("
ca "Claude 12 phút còn lại báo sắp nguội (ngưỡng 15 phút cũ)" src/model.ts "export const SAP_NGUOI_MS = 10 * 60_000" "export const SAP_NGUOI_MS = 15 * 60_000"
ca "Không bỏ thân heredoc khi dò lệnh giao việc" src/model.ts ".test(boThanHeredoc(lenh))" ".test(lenh)"
ca "Bỏ cả lệnh nằm sau heredoc" src/model.ts "[\\s\\S]*?(?:\\n[ \\t]*\\2[ \\t]*(?=\\n|\$)|\$)/g, '<<\\n')" "[\\s\\S]*\$/g, '<<\\n')"
# Anh Dũng 16/12/2026: ẩn phiên đã nguội quá 1 giờ
ca "Ẩn phiên nguội từ 59 phút (ngưỡng 30 phút)" src/theo-doi.ts "export const AN_SAU_NGUOI_MS = 60 * 60_000" "export const AN_SAU_NGUOI_MS = 30 * 60_000"
ca "Không ẩn phiên nguội quá 1 giờ" src/theo-doi.ts "  return now - d.cache.hetLuc <= AN_SAU_NGUOI_MS" "  return true"
ca "Phiên working (có thể kẹt) không bị ẩn" src/theo-doi.ts "  return now - d.cache.hetLuc <= AN_SAU_NGUOI_MS" "  return d.trangThai === 'working' || now - d.cache.hetLuc <= AN_SAU_NGUOI_MS"
ca "Ẩn hẳn (thôi theo dõi) thay vì chỉ ẩn" src/theo-doi.ts "      if ((wsDaHoi.has(m.workspaceId) && !thay.has(khoa)) || quaLau) this.muc.delete(khoa)" "      if ((wsDaHoi.has(m.workspaceId) && !thay.has(khoa)) || quaLau || this.tom().some((d) => d.sessionId === m.sessionId && !conHien(d, bay))) this.muc.delete(khoa)"
ca "Bảng (phien.ds) trả cả phiên ẩn" src/worker.ts "    return JSON.parse(JSON.stringify(td.tomHien()))" "    return JSON.parse(JSON.stringify(td.tom()))"
ca "Lối cho máy (phien.may) trả cả phiên ẩn" src/worker.ts "    const ds = td.tomHien().filter((d): d is DongTom" "    const ds = td.tom().filter((d): d is DongTom"
ca "sap-nguoi: capNhat không xếp hàng" src/may.ts '    const p = this.hang.then(() => this.capNhatMot(ds, now))' '    const p = this.capNhatMot(ds, now)'
ca "sap-nguoi: một lần ghi lỗi làm kẹt hàng" src/may.ts '    this.hang = p.catch(() => {})' '    this.hang = p'
ca "Tin bảng id từ lần chạy trước" src/bang-id-chat.ts "      if (this.daXacMinh.get(x) !== sid) return { id: null, lyDo: LY_DO_CHUA_XAC_MINH }
" ""
ca "Bỏ qua lỗi ghi storage" src/bang-id-chat.ts "    if (this.khongTin.has(\`c:\${x}\`) || this.khongTin.has(\`s:\${sid}\`)) return" "    if (false) return"
ca "Thiếu chiều ngược coi như đúng phiên" src/bang-id-chat.ts "    if (chu !== sid) {" "    if (chu && chu !== sid) {"
ca "Bảng id ghi không tuần tự (chạy chồng ghi đè)" src/bang-id-chat.ts "    const p = this.hangId.then(f)" "    const p = f()"
ca "nhoIdOrca không ghi chiều ngược" src/bang-id-chat.ts "        await this.ghiCuoi(KHOA_PHIEN_CUA_ID, x, sessionId)
" ""
ca "Bảng id không đưa mục vừa thấy lên cuối" src/bang-id-chat.ts "    if (!doi && keys[keys.length - 1] === k) return false
    delete m[k]
" "    if (!doi) return false
"
ca "Phiên đổi chat không dọn chiều ngược cũ" src/bang-id-chat.ts "        if (cuCuaS && cuCuaS !== x) {" "        if (false) {"
ca "Lỗi ghi bảng id bị nuốt im" src/bang-id-chat.ts "      for (const k of khoa) this.khongTin.add(k)
      this.p.log(" "      this.p.log("
ca "Gỡ lỗi ghi sai khóa" src/bang-id-chat.ts "      for (const k of khoa) this.khongTin.delete(k)" "      this.khongTin.clear()"
ca "xoaChat không bỏ chủ cũ" src/bang-id-chat.ts "        delete nguoc[x]
" ""
ca "quenIdOrca xóa chiều ngược của phiên khác" src/bang-id-chat.ts "        if (nguoc[cu] === sessionId) {" "        if (nguoc[cu] !== undefined) {"
ca "Worker không quên id chat khi phiên sang terminal" src/worker.ts "      : p.sessionId && p.paneKey ? bangId.quenIdOrca(p.sessionId)" "      : p.sessionId && p.paneKey ? undefined"
ca "Worker bỏ qua sự kiện chat thiếu phiên" src/worker.ts "      : id ? bangId.xoaChat(id)" "      : id ? undefined"
ca "Id chat không chuẩn chữ thường" src/dat-ten.ts "  return m ? m[1].toLowerCase() : null" "  return m ? m[1] : null"
ca "Lối cho máy đọc thẳng bảng id chat" src/worker.ts "(await bangId.idGuiDuoc(d.sessionId)).id ?? undefined" "((await orca.storage.get('lamAm.idOrca')) as any)?.[d.sessionId]"
ca "Antigravity không nhận dừng giữa việc" src/adapters/antigravity.ts "    if (huy) dungGiua = true" "    if (false) dungGiua = true"
ca "Antigravity không nhận ERROR_MESSAGE" src/adapters/antigravity.ts "trangThai === 'CANCELED' || loai === 'ERROR_MESSAGE'" "trangThai === 'CANCELED'"
ca "Antigravity: USER_INPUT không đặt lại" src/adapters/antigravity.ts "      if (!huy) dungGiua = false
" ""
ca "Codex: cùng id ở hai gốc vẫn chọn một" src/tim-tep.ts "      await timTheoDuoi(root, \`-\${id}.jsonl\`, sau, hits)
    }" "      await timTheoDuoi(root, \`-\${id}.jsonl\`, sau, hits)
      if (hits.length) return hits[0]
    }"
ca "Antigravity: tin người dùng bị hủy vẫn gỡ cờ" src/adapters/antigravity.ts "      if (!huy) dungGiua = false" "      dungGiua = false"
ca "Phiên chuyển workspace vẫn thuộc danh bạ cũ" src/theo-doi.ts "          cu.workspaceId = w.id
" ""
ca "Lỗi đọc bảng id bị nuốt im" src/bang-id-chat.ts "      this.p.log(\`[lamAm] loi doc bang id \${String((e as { code?: string })?.code ?? 'loi')}\`)
" ""
# Item 50 (21/12/2026): học claude-dashboard (MIT) — expires_at, resolveContextBasis, hạn mức Codex cục bộ
ca "Item 50: resolveContextBasis luôn trả cửa sổ đầy đủ" src/claude-dashboard.ts "  if (configuredWindow && configuredWindow <= windowSize && fits(configuredWindow)) {
    return configuredWindow
  }
  const matched = [windowSize, ...DEFAULT_COMPACT_WINDOWS]
    .filter((size) => size <= windowSize && fits(size))
    .sort((a, b) => distance(a) - distance(b))[0]
  if (matched) return matched" "  return windowSize"
ca "Item 50: compactWindowFromSettings bỏ ưu tiên biến môi trường" src/claude-dashboard.ts "  const fromEnv = parseWindowSize(envWindow)
  if (fromEnv) return fromEnv
" ""
ca "Item 50: expiry bỏ qua prompt_cache.expires_at" src/core/logic.ts "  if (v.cache.expiresAt !== undefined && Number.isFinite(v.cache.expiresAt) && v.cache.expiresAt >= touched) {
    return v.cache.expiresAt
  }
" ""
ca "Item 50: docCodex không đọc hạn mức rate_limits" src/adapters/codex.ts "    if (p.rate_limits) {" "    if (false && p.rate_limits) {"
ca "Item 50: bảng không hiện huy hiệu hạn mức Codex" src/panel.tsx "        {hm ? <Badge tone={hm.tone}>{hm.chu}</Badge> : null}
" ""
ca "Item 50: mã nguồn thêm lệnh codex exec 1+1=" src/adapters/codex.ts "export function docCodex(" "const _cam = ['codex', 'exec', '1+1=']
export function docCodex("
# Item 59 (21/12/2026): không báo «sắp nguội» cho phiên done và cuộc chạy lịch tự động
ca "Item 59: báo sắp nguội cả phiên done (canBaoSapNguoi)" src/model.ts "    d.trangThai !== 'done' &&
" ""
ca "Item 59: báo sắp nguội cả phiên lịch tự động (canBaoSapNguoi)" src/model.ts "    d.lichTuDong !== true
" "    true
"
ca "Item 59: thanh trạng thái báo sắp nguội phiên done/lịch tự động" src/theo-doi.ts "      if (d.trangThai === 'done' || d.lichTuDong) amIt++
      else {" "      if (false) am++
      else {"
ca "Item 59: bảng vẫn hiện nhãn đỏ sắp nguội cho phiên done/lịch tự động" src/panel.tsx "      if (d.trangThai === 'done' || d.lichTuDong) return { chu: 'còn ấm ít phút', tone: 'neutral' }
" ""
ca "Item 59: sap-nguoi.json bỏ lọc canBaoSapNguoi" src/may.ts "    sapNguoi: canBaoSapNguoi(d)," "    sapNguoi: kind === 'low',"
ca "Item 59: đọc lịch tự động không nhắm Orca của máy này" src/lich-tu-dong.ts "['automations', 'runs', '--limit', '100', '--environment', 'local', '--json']" "['automations', 'runs', '--limit', '100', '--json']"
ca "Item 59: đọc lịch tự động bỏ qua ok:false" src/lich-tu-dong.ts "    if (d?.ok !== true || !Array.isArray(d?.result?.runs)) return null" "    if (!Array.isArray(d?.result?.runs)) return null"
ca "D2: dùng hạn mức đã đặt lại" src/panel.tsx "c.datLaiLuc !== undefined && c.datLaiLuc <= now" "false"
ca "D2: lọc bỏ mọi lời nhắc" src/theo-doi.ts "|| (dong.agent === 'claude' && canBaoSapNguoi(dong))" ""
ca "D2: bỏ số token" src/panel.tsx "d.nguCanh && d.nguCanh > 0 ?" "false ?"
ca "D2: in cả số 0" src/panel.tsx "d.nguCanh && d.nguCanh > 0 ?" "d.nguCanh !== undefined ?"
ca "D2: nhãn done vẫn xanh" src/panel.tsx "chu: 'còn ấm ít phút', tone: 'neutral'" "chu: 'cache ấm', tone: 'success'"
ca "D2: đếm gộp phiên done" src/theo-doi.ts "|| d.lichTuDong) amIt++" "|| d.lichTuDong) am++"
ca "D2: bỏ lịch đang chờ" src/panel.tsx "baoDong(d) || d.trangThai === 'waiting' || d.trangThai === 'blocked'" "baoDong(d) || (!d.lichTuDong && (d.trangThai === 'waiting' || d.trangThai === 'blocked'))"
ca "D1: bỏ dọn công tắc" src/worker.ts "  void donCongTacCu()" ""
ca "D1: dọn nhầm id chat" src/worker.ts "orca.storage.set('lamAm.phien', {})" "orca.storage.set('lamAm.idOrca', {})"
ca "D1: đưa lại lệnh gửi" src/lich-tu-dong.ts "export const thamSoLichTuDong" "const _cam = ['agent', 'send']
export const thamSoLichTuDong"
ca "Nợ PR27: gửi bằng spawn" src/lich-tu-dong.ts "    childProcess.execFile(duongOrca(), thamSoLichTuDong()," "    if (process.env.PHIEN_CACHE_ORCA_GIA) childProcess.spawn(duongOrca(), ['agent', 'se' + 'nd'])
    childProcess.execFile(duongOrca(), thamSoLichTuDong(),"
ca "Nợ PR27: gửi qua host API từ bộ hẹn giờ" src/worker.ts "  hen = setInterval(() => void capNhat(), CHU_KY_MS)" "  hen = setInterval(() => { void orca.host.call('agents.' + 'send' as any, {} as any).catch(() => {}); void capNhat() }, CHU_KY_MS)"
ca "Nợ PR27: qua giờ đặt lại không báo bảng" src/worker.ts "quaDatLai: [daQua(d.hanMucCodex?.chinh), daQua(d.hanMucCodex?.phu)]" "quaDatLai: []"
ca "Nợ PR27: bỏ cờ cửa sổ phụ" src/worker.ts ", daQua(d.hanMucCodex?.phu)]" "]"
ca "Nợ PR27: báo bảng lặp theo đồng hồ" src/worker.ts "quaDatLai: [daQua(d.hanMucCodex?.chinh), " "quaDatLai: [daQua(d.hanMucCodex?.chinh) && now, "
ca "Nợ PR27: trang tổng bỏ dòng đã đặt lại" src/panel.tsx "{hm?.cu ? <Text muted size=\"xs\">{hm.cu}</Text> : null}" ""
ca "Nợ PR27: trang chi tiết bỏ dòng đã đặt lại" src/panel.tsx "...(hm?.cu ? [{ label: 'Hạn mức Codex', value: hm.cu }] : [])," ""
ca "D1: đưa lại lệnh gửi qua biến" src/lich-tu-dong.ts "    childProcess.execFile(duongOrca(), thamSoLichTuDong()," "    const lenh = 'send'
    if (process.env.PHIEN_CACHE_ORCA_GIA) childProcess.execFile(duongOrca(), ['agent', lenh, 'gia', 'thu'], {}, () => {})
    childProcess.execFile(duongOrca(), thamSoLichTuDong(),"
if [ "$KIEM_DOAN" = 1 ]; then
  # Tự kiểm: đoạn không tồn tại phải bị bắt.
  if khop_doan "$GOC/src/model.ts" "đoạn không tồn tại 7f3a"; then echo "TỰ KIỂM HỎNG: đoạn không tồn tại vẫn khớp"; exit 1; fi
  # Tự kiểm: đoạn mở đầu bằng / phải khớp nguyên văn (MSYS không được đổi thành C:/Program Files/Git/…).
  CHEO=$(mktemp) || exit 1
  printf '/thu muc gia 7e1\n' >"$CHEO"
  if ! khop_doan "$CHEO" "/thu muc gia 7e1"; then echo "TỰ KIỂM HỎNG: đoạn mở đầu bằng / không khớp (MSYS đổi đường)"; rm -f -- "$CHEO"; exit 1; fi
  rm -f -- "$CHEO"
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
