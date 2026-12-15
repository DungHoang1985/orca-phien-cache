#!/usr/bin/env bash
# Chụp bảng GĐ3: 5 trạng thái × nền sáng/tối, bằng `orca plugin shot --scenario` (dữ liệu tự dựng
# trong plugin/src/panel.check.ts, không phải dữ liệu thật). Lệnh chụp chỉ chạy khi cửa sổ Orca
# đang thu nhỏ hoặc ẩn: kịch bản thử lại mỗi 5 giây, tối đa CHO_TOI_DA giây, không tự thu nhỏ gì.
# Dùng: bash cong-cu/chup-bang.sh   (chạy trong D:\orca-phien-cache)
set -u
CHO_TOI_DA=${CHO_TOI_DA:-240}
RA=plugin/.orca/shots
mkdir -p "$RA"
bat_dau=$(date +%s)
con=()
for sc in binh-thuong khong-co-agent chua-nhan-ra khong-theo-doi-duoc chi-tiet; do
  for th in dark light; do con+=("$sc:$th"); done
done
while [ ${#con[@]} -gt 0 ]; do
  moi=()
  for x in "${con[@]}"; do
    sc=${x%%:*}; th=${x##*:}
    out=$(cd plugin && orca plugin shot . --scenario "$sc" --theme "$th" --width 360 --out ".orca/shots/$sc-$th.png" --json 2>&1)
    if echo "$out" | grep -q '"ok": true'; then
      echo "đã chụp $sc $th: $(echo "$out" | python -c "import json,sys;r=json.load(sys.stdin)['result'];print('themeApplied',r.get('themeApplied'),'errors',r.get('errors'))")"
    else
      moi+=("$x")
    fi
  done
  con=("${moi[@]+"${moi[@]}"}")
  [ ${#con[@]} -eq 0 ] && break
  if [ $(( $(date +%s) - bat_dau )) -ge "$CHO_TOI_DA" ]; then
    echo "hết giờ chờ, còn thiếu: ${con[*]}"; exit 1
  fi
  sleep 5
done
echo "xong lúc $(date +%H:%M:%S)"
