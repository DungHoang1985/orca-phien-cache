# Đối chiếu GĐ2: so số worker báo (`orca plugin dev request plugin phien.ds`) với số tự tính bằng
# Python từ chính tệp nhật ký (cách cài độc lập với mã TypeScript; cùng các quy tắc đếm đã đo).
# Chỉ đọc trường số, giờ và id; không in nội dung hội thoại.
#
# Phạm vi so (siết sau phản biện GĐ2): Python đọc CẢ tệp, chỉ lấy các bước có giờ trong
# [buocDauLuc, buocCuoiLuc] mà worker báo, rồi đòi BẰNG ĐÚNG: số bước, ngữ cảnh bước cuối,
# giờ hết hạn cache (Claude: bước cuối + hạn 1h/5m của lần ghi cache gần nhất), tỷ lệ trúng
# (bỏ bước đầu của đoạn worker giữ, như lõi phien-cache).
#
# Dùng: orca plugin dev request plugin phien.ds --json | python -I cong-cu/doi-chieu-gd2.py
import glob
import json
import os
import sys
from datetime import datetime

sys.stdout.reconfigure(encoding='utf-8')
H = os.path.expanduser('~')
A = os.environ.get('APPDATA', '')
ds = json.load(sys.stdin)['result']['result']
TTL = {'5m': 5 * 60_000, '1h': 60 * 60_000}


def ms(s):
    try:
        return int(datetime.fromisoformat(s.replace('Z', '+00:00')).timestamp() * 1000 + 0.5)
    except Exception:
        return None


def tep(agent, sid):
    if agent == 'claude':
        f = glob.glob(os.path.join(H, '.claude', 'projects', '*', sid + '.jsonl'))
    elif agent == 'codex':
        f = glob.glob(os.path.join(H, '.codex', 'sessions', '*', '*', '*', '*-' + sid + '.jsonl'))
    else:
        f = glob.glob(os.path.join(H, '.gemini', 'antigravity*', 'brain', sid, '.system_generated', 'logs', 'transcript.jsonl')) + \
            glob.glob(os.path.join(A, 'orca', 'agy-sessions', '*', 'brain', sid, '.system_generated', 'logs', 'transcript.jsonl'))
    return max(f, key=os.path.getmtime) if f else None


def cac_buoc(agent, f):
    """Mỗi bước: (giờ ms, mới, đọc, ghi, ngữ cảnh, ttl)."""
    raw = open(f, 'rb').read()
    raw = raw[: raw.rfind(b'\n') + 1]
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
            c = u.get('cache_creation') or {}
            ttl = '1h' if c.get('ephemeral_1h_input_tokens', 0) > 0 else '5m' if c.get('ephemeral_5m_input_tokens', 0) > 0 else None
            moi, doc, ghi = u.get('input_tokens', 0), u.get('cache_read_input_tokens', 0), u.get('cache_creation_input_tokens', 0)
            k = o.get('requestId') or ('n', n)
            out.pop(k, None)
            out[k] = (ms(o.get('timestamp')), moi, doc, ghi, moi + doc + ghi, ttl)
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
            vao = last.get('input_tokens', 0)
            doc = min(last.get('cached_input_tokens', 0), vao)
            ghi = last.get('cache_write_input_tokens', 0)
            out[('n', n)] = (ms(o.get('timestamp')), vao - doc, doc, ghi, vao + ghi, None)
        else:
            if not isinstance(o.get('input_tokens'), (int, float)):
                continue
            moi, doc = o['input_tokens'], o.get('cache_read_tokens', 0)
            out[('n', n)] = (ms(o.get('created_at')), moi, doc, 0, moi + doc, None)
    return sorted((b for b in out.values() if b[0] is not None), key=lambda b: b[0])


khop = lech = 0
for r in ds:
    if r.get('tinhTrang') != 'theo-doi':
        print(f"{r['agent']:<12} {str(r.get('sessionId'))[:8]:<9} {r['tinhTrang']}")
        continue
    f = tep(r['agent'], r['sessionId'])
    v = [b for b in cac_buoc(r['agent'], f) if r['buocDauLuc'] <= b[0] <= r['buocCuoiLuc']] if f else []
    loi = []
    if len(v) != r['soBuoc']:
        loi.append(f"số bước {r['soBuoc']} ≠ {len(v)}")
    if v and v[-1][4] != r.get('nguCanh'):
        loi.append(f"ngữ cảnh {r.get('nguCanh')} ≠ {v[-1][4]}")
    sau = v[1:]
    tong = sum(b[1] + b[2] + b[3] for b in sau)
    ty = (sum(b[2] for b in sau) / tong if tong else 0) if sau else None
    if (ty is None) != (r.get('tyLeTrung') is None) or (ty is not None and abs(ty - r['tyLeTrung']) > 1e-9):
        loi.append(f"trúng cache {r.get('tyLeTrung')} ≠ {ty}")
    ttl = next((b[5] for b in reversed(v) if b[5]), None)
    het = v[-1][0] + TTL[ttl] if (v and ttl and r['agent'] == 'claude') else None
    het_w = (r.get('cache') or {}).get('hetLuc')
    if het != het_w:
        loi.append(f"hết hạn cache {het_w} ≠ {het}")
    ok = not loi
    khop += ok
    lech += not ok
    print(f"{r['agent']:<12} {r['sessionId'][:8]:<9} {r['soBuoc']} bước, ngữ cảnh {r.get('nguCanh')}, trúng {r.get('tyLeTrung')}, hết hạn {het_w} | {'KHỚP' if ok else 'LỆCH: ' + '; '.join(loi)}")
print(f'khớp {khop}, lệch {lech}')
sys.exit(1 if lech else 0)
