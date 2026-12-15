# Đối chiếu GĐ2: so số worker báo (`orca plugin dev request plugin phien.ds`) với số tự tính bằng
# Python từ chính tệp nhật ký (cách cài độc lập với mã TypeScript).
# Chỉ đọc trường số, giờ và id; không in nội dung hội thoại.
# Dùng: orca plugin dev request plugin phien.ds --json | python -I cong-cu/doi-chieu-gd2.py
import glob
import json
import os
import sys
sys.stdout.reconfigure(encoding="utf-8")

H = os.path.expanduser('~')
A = os.environ.get('APPDATA', '')
d = json.load(sys.stdin)
ds = d['result']['result']


def tep(agent, sid):
    if agent == 'claude':
        f = glob.glob(os.path.join(H, '.claude', 'projects', '*', sid + '.jsonl'))
    elif agent == 'codex':
        f = glob.glob(os.path.join(H, '.codex', 'sessions', '*', '*', '*', '*-' + sid + '.jsonl'))
    else:
        f = glob.glob(os.path.join(H, '.gemini', 'antigravity*', 'brain', sid, '.system_generated', 'logs', 'transcript.jsonl')) + \
            glob.glob(os.path.join(A, 'orca', 'agy-sessions', '*', 'brain', sid, '.system_generated', 'logs', 'transcript.jsonl'))
    return max(f, key=os.path.getmtime) if f else None


def buoc(agent, f):
    raw = open(f, 'rb').read()
    raw = raw[: raw.rfind(b'\n') + 1]
    if len(raw) > 2 * 1024 * 1024:  # worker cũng chỉ đọc 2 MiB cuối lần đầu
        raw = raw[-2 * 1024 * 1024:]
        raw = raw[raw.find(b'\n') + 1:]
    out = {}
    n = 0
    truoc = None
    for l in raw.decode('utf-8', 'replace').split('\n'):
        try:
            o = json.loads(l)
        except Exception:
            continue
        n += 1
        if agent == 'claude':
            m = o.get('message') or {}
            u = m.get('usage')
            if o.get('type') != 'assistant' or o.get('isSidechain') is True or not u or m.get('model') == '<synthetic>':
                continue
            k = o.get('requestId') or ('n', n)
            out.pop(k, None)
            out[k] = (o.get('timestamp'), u.get('input_tokens', 0) + u.get('cache_read_input_tokens', 0) + u.get('cache_creation_input_tokens', 0))
        elif agent == 'codex':
            p = o.get('payload') or {}
            info = p.get('info') or {}
            last = info.get('last_token_usage')
            if o.get('type') != 'event_msg' or p.get('type') != 'token_count' or not last:
                continue
            dau = ((info.get('total_token_usage') or {}).get('total_tokens'), json.dumps(last, sort_keys=True))
            if dau[0] is not None and dau == truoc:
                continue
            truoc = dau
            out[('n', n)] = (o.get('timestamp'), last.get('input_tokens', 0) + last.get('cache_write_input_tokens', 0))
        else:
            if not isinstance(o.get('input_tokens'), (int, float)):
                continue
            out[('n', n)] = (o.get('created_at'), o['input_tokens'] + o.get('cache_read_tokens', 0))
    v = sorted(out.values(), key=lambda x: x[0])[-200:]
    return len(v), (v[-1][1] if v else None), len(open(f, 'rb').read()) > 2 * 1024 * 1024


khop = lech = 0
for r in ds:
    if r.get('tinhTrang') != 'theo-doi':
        print(f"{r['agent']:<12} {str(r.get('sessionId'))[:8]:<9} {r['tinhTrang']}")
        continue
    f = tep(r['agent'], r['sessionId'])
    n, ngu, lon = buoc(r['agent'], f) if f else (None, None, False)
    # Tệp > 2 MiB: Python chỉ thấy 2 MiB cuối của tệp HIỆN TẠI, còn worker giữ cả các bước đã đọc
    # từ lần đầu (tối đa 200). Khi đó chỉ đòi worker có ít nhất bằng số bước Python thấy.
    ok = ngu == r.get('nguCanh') and n is not None and (r['soBuoc'] >= n if lon else n == r['soBuoc'])
    khop += ok
    lech += not ok
    print(f"{r['agent']:<12} {r['sessionId'][:8]:<9} worker: {r['soBuoc']} bước, ngữ cảnh {r.get('nguCanh')} | python: {n} bước, ngữ cảnh {ngu} | {'KHỚP' if ok else 'LỆCH'}{' (tệp > 2 MiB: so ≥)' if lon else ''}")
print(f'khớp {khop}, lệch {lech}')
