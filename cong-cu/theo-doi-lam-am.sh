#!/usr/bin/env bash
# Theo dõi thử trọn vòng làm ấm: mỗi 60 giây đọc trạng thái làm ấm của các phiên thử (lamAm.xem)
# và dòng nhật ký [lamAm] của plugin. Chỉ đọc, không gửi tin.
# Dùng: bash cong-cu/theo-doi-lam-am.sh <số phút> <tệp ids.json> <tệp kết quả>
PHUT=$1; IDS=$2; RA=$3
het=$(( $(date +%s) + PHUT*60 ))
while [ "$(date +%s)" -lt "$het" ]; do
  for t in claude codex antigravity; do
    sid=$(python -c "import json,sys;print(json.load(open(sys.argv[1]))[sys.argv[2]])" "$IDS" "$t")
    orca plugin dev request plugin lamAm.xem --data "{\"sessionId\":\"$sid\"}" --json 2>/dev/null | python -c "
import json,sys,time;r=json.load(sys.stdin)['result']['result']
r.pop('cau',None);print(json.dumps({'gio':time.strftime('%H:%M:%S'),'agent':sys.argv[1],**r},ensure_ascii=False))" "$t" >> "$RA"
  done
  sleep 60
done
orca plugin logs local.phien-cache --json 2>/dev/null | python -c "
import json,sys,time
for l in json.load(sys.stdin)['result']['lines']:
    if 'lamAm' in l['line']: print(time.strftime('%H:%M:%S',time.localtime(l['ts']/1000)),l['line'])" >> "$RA"
