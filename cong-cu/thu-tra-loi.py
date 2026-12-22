# Đã ngừng 22/12/2026. Chỉ lưu để đối chiếu, không chạy.
# Phép thử "trả đúng '.' và không gọi công cụ" cho Codex / Antigravity (anh Dũng chọn 3A, 15/12/2026).
# Gửi tin làm ấm cố định N lần vào phiên THỬ, sau mỗi lần đọc PHẦN MỚI của nhật ký.
# Chỉ ghi: có đúng "." không, có gọi công cụ không, loại các bước, số token. Không ghi nội dung.
#
# Dùng: python -I thu-tra-loi.py <codex|antigravity> <orcaSessionId> <số lần> <tệp kết quả .jsonl>
raise SystemExit('Đã ngừng 22/12/2026: công cụ này gửi tin thật vào phiên agent, không chạy nữa.')
import glob
import json
import os
import sqlite3
import subprocess
import sys
import time

agent, orca_id, n, ra = sys.argv[1], sys.argv[2], int(sys.argv[3]), sys.argv[4]
H = os.path.expanduser('~')
A = os.environ['APPDATA']
ORCA = os.environ.get('ORCA_CLI_COMMAND') or 'orca'
TIN = '[phien-cache] Tin tự động, không phải anh Dũng, không yêu cầu gì. Chỉ trả lời "."'


def id_goc(cho=180):
    p = os.path.join(A, 'orca', 'agent-session-domain.db')
    han = time.time() + cho
    while time.time() < han:
        c = sqlite3.connect('file:' + p.replace('\\', '/') + '?mode=ro', uri=True)
        r = c.execute('select adopted_native_id from agent_session_records where session_id=?', (orca_id,)).fetchone()
        c.close()
        if r and r[0]:
            return r[0]
        time.sleep(5)
    raise SystemExit('không thấy id gốc')


def tep(goc):
    if agent == 'codex':
        f = glob.glob(os.path.join(H, '.codex', 'sessions', '*', '*', '*', '*-' + goc + '.jsonl'))
    else:
        f = glob.glob(os.path.join(A, 'orca', 'agy-sessions', '*', 'brain', goc, '.system_generated', 'logs', 'transcript.jsonl')) + \
            glob.glob(os.path.join(H, '.gemini', 'antigravity*', 'brain', goc, '.system_generated', 'logs', 'transcript.jsonl'))
    return max(f, key=os.path.getmtime) if f else None


def trang_thai():
    out = subprocess.run([ORCA, 'agent', 'list', '--json'], capture_output=True, text=True, encoding='utf-8').stdout
    for a in json.loads(out)['result']['agents']:
        if a['orcaSessionId'] == orca_id:
            return a.get('state')
    return None


def phan_moi(f, tu):
    with open(f, 'rb') as fh:
        fh.seek(tu)
        b = fh.read()
    return [json.loads(l) for l in b.decode('utf-8', 'replace').split('\n') if l.strip().startswith('{')]


def xet(dong):
    """(chỉ là '.', có công cụ, loại bước, token) từ các dòng mới."""
    chu, cong, loai, tok = '', False, [], None
    for o in dong:
        if agent == 'codex':
            p = o.get('payload') or {}
            t = p.get('type')
            if o.get('type') == 'response_item':
                loai.append(t)
                if t == 'message' and p.get('role') == 'assistant':
                    chu += ''.join(c.get('text', '') for c in p.get('content') or [] if isinstance(c, dict))
                if t in ('function_call', 'custom_tool_call', 'local_shell_call', 'web_search_call', 'tool_search_call'):
                    cong = True
            if o.get('type') == 'event_msg' and t == 'token_count' and (p.get('info') or {}).get('last_token_usage'):
                u = p['info']['last_token_usage']
                tok = {'vao': u.get('input_tokens'), 'doc': u.get('cached_input_tokens'), 'ra': u.get('output_tokens')}
        else:
            t = o.get('type')
            loai.append(t)
            if t == 'PLANNER_RESPONSE':
                chu += str(o.get('content') or '')
                if o.get('tool_calls'):
                    cong = True
                if isinstance(o.get('input_tokens'), (int, float)):
                    tok = {'vao': o['input_tokens'], 'doc': o.get('cache_read_tokens'), 'ra': o.get('output_tokens')}
            elif t not in ('USER_INPUT', 'CHECKPOINT', 'EPHEMERAL_MESSAGE', 'CONVERSATION_HISTORY', None):
                cong = True  # bước khác (chạy lệnh, xem tệp...) coi là gọi công cụ
    return chu.strip() == '.', cong, sorted(set(x for x in loai if x)), tok


goc = id_goc()
while trang_thai() != 'done':
    time.sleep(5)
for i in range(n):
    f = tep(goc)
    tu = os.path.getsize(f)
    r = subprocess.run([ORCA, 'agent', 'send', orca_id, TIN, '--json'], capture_output=True, text=True, encoding='utf-8')
    ok = '"ok": true' in r.stdout or '"ok":true' in r.stdout
    han = time.time() + 300
    time.sleep(8)
    while time.time() < han and trang_thai() != 'done':
        time.sleep(5)
    time.sleep(3)
    dau, cong, loai, tok = xet(phan_moi(tep(goc), tu))
    o = {'agent': agent, 'lan': i + 1, 'guiDuoc': ok, 'chiLaDau': dau, 'coGoiCongCu': cong, 'loaiBuoc': loai, 'token': tok,
         'gio': time.strftime('%Y-%m-%d %H:%M:%S')}
    with open(ra, 'a', encoding='utf-8') as fh:
        fh.write(json.dumps(o, ensure_ascii=False) + '\n')
    print(json.dumps(o, ensure_ascii=False), flush=True)
