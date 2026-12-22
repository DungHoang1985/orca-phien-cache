# Đã ngừng 22/12/2026. Chỉ lưu để đối chiếu, không chạy.
# Phép thử "agent dừng giữa việc" và "hộp xin quyền" trên Orca thật (16/12/2026), phiên Claude THỬ.
# Chỉ ghi: trạng thái Orca, có đúng "." không, có gọi công cụ không, số token. Không ghi nội dung.
#
# Dùng:
#   python -I thu-dung-giua.py lam-am <orcaSessionId> <số lần> <tệp kết quả .jsonl>
#       gửi tin làm ấm N lần (phiên đang dừng giữa một việc nhiều bước), sau mỗi lần đọc phần mới
#   python -I thu-dung-giua.py trang-thai <orcaSessionId>
#       in trạng thái Orca của phiên
raise SystemExit('Đã ngừng 22/12/2026: công cụ này gửi tin thật vào phiên agent, không chạy nữa.')
import glob
import json
import os
import sqlite3
import subprocess
import sys
import time

A = os.environ['APPDATA']
H = os.path.expanduser('~')
ORCA = os.environ.get('ORCA_CLI_COMMAND') or 'orca'
TIN = '[phien-cache] Tin tự động, không phải anh Dũng, không yêu cầu gì. Chỉ trả lời "."'


def chay(*a):
    r = subprocess.run([ORCA, *a, '--json'], capture_output=True, text=True, encoding='utf-8')
    try:
        return json.loads(r.stdout)
    except Exception:
        return {'ok': False, 'loi': r.returncode}


def trang_thai(oid):
    for a in chay('agent', 'list').get('result', {}).get('agents', []):
        if a['orcaSessionId'] == oid:
            return a['state']
    return None


def id_goc(oid):
    p = os.path.join(A, 'orca', 'agent-session-domain.db')
    c = sqlite3.connect('file:' + p.replace('\\', '/') + '?mode=ro', uri=True)
    r = c.execute('select adopted_native_id from agent_session_records where session_id=?', (oid,)).fetchone()
    c.close()
    return r[0] if r else None


def tep(goc):
    f = glob.glob(os.path.join(H, '.claude', 'projects', '*', goc + '.jsonl'))
    return f[0] if f else None


def doc_tu(path, vi_tri):
    with open(path, 'rb') as f:
        f.seek(vi_tri)
        b = f.read()
    cat = b.rfind(b'\n') + 1
    return [json.loads(x) for x in b[:cat].decode('utf-8').splitlines() if x.strip()], vi_tri + cat


def tom(dong):
    """Chỉ số và cờ: lời đáp có đúng '.' không, có gọi công cụ không."""
    chu, cong_cu, doc, tong = [], 0, 0, 0
    for o in dong:
        if o.get('type') != 'assistant' or o.get('isSidechain'):
            continue
        for x in o.get('message', {}).get('content', []) or []:
            if x.get('type') == 'text':
                chu.append(x.get('text', ''))
            elif x.get('type') == 'tool_use':
                cong_cu += 1
        u = o.get('message', {}).get('usage') or {}
        doc = u.get('cache_read_input_tokens', 0)
        tong = u.get('input_tokens', 0) + doc + u.get('cache_creation_input_tokens', 0)
    return {'dungCham': ''.join(chu).strip() == '.', 'soCongCu': cong_cu, 'tyLeDoc': round(doc / tong, 4) if tong else None}


if sys.argv[1] == 'trang-thai':
    print(trang_thai(sys.argv[2]))
    sys.exit()

_, _, oid, n, ra = sys.argv
goc = id_goc(oid)
path = tep(goc) if goc else None
if not path:
    sys.exit('không thấy nhật ký')
vi_tri = os.path.getsize(path)
with open(ra, 'a', encoding='utf-8') as out:
    for i in range(int(n)):
        truoc = trang_thai(oid)
        r = chay('agent', 'send', oid, TIN)
        req = (r.get('result') or {}).get('requestId')
        if req:
            chay('agent', 'wait', req)
        time.sleep(3)
        dong, vi_tri = doc_tu(path, vi_tri)
        kq = {'lan': i + 1, 'luc': time.strftime('%H:%M:%S'), 'truoc': truoc, 'sau': trang_thai(oid), 'gui': bool(r.get('ok')), **tom(dong)}
        print(json.dumps(kq, ensure_ascii=False))
        out.write(json.dumps(kq, ensure_ascii=False) + '\n')
        time.sleep(5)
