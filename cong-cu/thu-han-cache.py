# Đã ngừng 22/12/2026. Chỉ lưu để đối chiếu, không chạy.
# Thử hạn cache của Codex / Antigravity (anh Dũng chọn 2A, 15/12/2026), trên phiên thử riêng.
# Sau mỗi khoảng nghỉ, gửi một câu ngắn bằng `orca agent send`, chờ xong lượt, rồi đọc số token của
# lượt đó trong nhật ký: phần dùng lại cache lớn là cache còn, gần 0 là đã hết hạn.
# Chỉ ghi số và giờ; không ghi nội dung hội thoại.
#
# Dùng: python -I thu-han-cache.py <codex|antigravity> <orcaSessionId> <idGoc> <tệp kết quả .jsonl> [phút nghỉ ...]
raise SystemExit('Đã ngừng 22/12/2026: công cụ này gửi tin thật vào phiên agent, không chạy nữa.')
import glob
import json
import os
import subprocess
import sys
import time

agent, orca_id, goc, ra = sys.argv[1:5]
nghi = [float(x) for x in sys.argv[5:]] or [3, 6, 12, 30, 65]
H = os.path.expanduser('~')
A = os.environ.get('APPDATA', '')
CAU = 'Phiên thử đo hạn cache: chỉ trả lời đúng một chữ: ok. Không gọi công cụ.'
ORCA = os.environ.get('ORCA_CLI_COMMAND') or 'orca'


def tep():
    if agent == 'codex':
        f = glob.glob(os.path.join(H, '.codex', 'sessions', '*', '*', '*', '*-' + goc + '.jsonl'))
    else:
        f = glob.glob(os.path.join(A, 'orca', 'agy-sessions', '*', 'brain', goc, '.system_generated', 'logs', 'transcript.jsonl')) + \
            glob.glob(os.path.join(H, '.gemini', 'antigravity*', 'brain', goc, '.system_generated', 'logs', 'transcript.jsonl'))
    return max(f, key=os.path.getmtime) if f else None


def buoc_cuoi():
    """(số bước, đầu vào gồm cả phần cache, phần đọc cache) của lượt gọi model cuối."""
    f = tep()
    if not f:
        return None
    n, vao, doc = 0, None, None
    for l in open(f, encoding='utf-8', errors='replace'):
        try:
            o = json.loads(l)
        except Exception:
            continue
        if agent == 'codex':
            p = o.get('payload') or {}
            last = (p.get('info') or {}).get('last_token_usage')
            if o.get('type') == 'event_msg' and p.get('type') == 'token_count' and last:
                n += 1
                vao, doc = last.get('input_tokens', 0), last.get('cached_input_tokens', 0)
        elif isinstance(o.get('input_tokens'), (int, float)):
            n += 1
            doc = o.get('cache_read_tokens', 0)
            vao = o['input_tokens'] + doc  # Antigravity: input KHÔNG gồm phần đọc cache
    return n, vao, doc


def trang_thai():
    out = subprocess.run([ORCA, 'agent', 'list', '--json'], capture_output=True, text=True, encoding='utf-8').stdout
    for a in json.loads(out)['result']['agents']:
        if a['orcaSessionId'] == orca_id:
            return a.get('state')
    return None


def ghi(o):
    o['luc'] = time.strftime('%Y-%m-%d %H:%M:%S')
    with open(ra, 'a', encoding='utf-8') as f:
        f.write(json.dumps(o, ensure_ascii=False) + '\n')
    print(json.dumps(o, ensure_ascii=False), flush=True)


ghi({'agent': agent, 'su': 'bat-dau', 'buoc': buoc_cuoi()})
for p in nghi:
    time.sleep(p * 60)
    truoc = buoc_cuoi()
    r = subprocess.run([ORCA, 'agent', 'send', orca_id, CAU, '--json'], capture_output=True, text=True, encoding='utf-8')
    ok = '"ok": true' in r.stdout or '"ok":true' in r.stdout
    # Chờ lượt mới xuất hiện trong nhật ký và agent xong lượt (tối đa 5 phút).
    han = time.time() + 300
    while time.time() < han:
        time.sleep(5)
        b = buoc_cuoi()
        if b and truoc and b[0] > truoc[0] and trang_thai() == 'done':
            break
    b = buoc_cuoi()
    ty = (b[2] / b[1]) if b and b[1] else None
    ghi({'agent': agent, 'nghiPhut': p, 'guiDuoc': ok, 'buoc': b, 'tyLeDungLai': round(ty, 4) if ty is not None else None})
ghi({'agent': agent, 'su': 'xong'})
