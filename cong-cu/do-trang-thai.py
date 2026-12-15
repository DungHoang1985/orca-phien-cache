# Đo trạng thái Orca của một phiên theo thời gian (chỉ đọc `orca agent list`, không gửi tin).
# Dùng để biết phiên điều phối đang chờ worker báo về thì ở trạng thái gì.
# Dùng: python -I do-trang-thai.py <orcaSessionId> <số phút> <tệp kết quả>
import json, os, subprocess, sys, time
oid, phut, ra = sys.argv[1], float(sys.argv[2]), sys.argv[3]
ORCA = os.environ.get('ORCA_CLI_COMMAND') or 'orca'
cuoi = None
han = time.time() + phut * 60
while time.time() < han:
    out = subprocess.run([ORCA, 'agent', 'list', '--json'], capture_output=True, text=True, encoding='utf-8').stdout
    st = next((a.get('state') for a in json.loads(out)['result']['agents'] if a['orcaSessionId'] == oid), None)
    if st != cuoi:
        with open(ra, 'a', encoding='utf-8') as f:
            f.write(json.dumps({'gio': time.strftime('%H:%M:%S'), 'trangThai': st}) + '\n')
        cuoi = st
    time.sleep(10)
