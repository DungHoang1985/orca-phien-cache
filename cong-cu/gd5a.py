# Đã ngừng 22/12/2026. Chỉ lưu để đối chiếu, không chạy.
# Thử nghiệm GĐ5a (KIEN-TRUC-VA-KE-HOACH.md mục 10) trên các phiên Claude THỬ trong workspace
# `thu-lam-am`. Chỉ đọc nhật ký của phiên thử; với lượt trả lời chỉ ghi: có đúng "." không, có gọi
# công cụ không, và số token. Không ghi nội dung hội thoại.
#
# Dùng:
#   python -I gd5a.py gia-han <orcaA> <orcaB> <tệp kết quả>        phép thử 5 + 6
#   python -I gd5a.py lap <orcaC> <số lần> <tệp kết quả>             phép thử 2
#   python -I gd5a.py gui <orcaId>                                    gửi một tin làm ấm (thử tay)
raise SystemExit('Đã ngừng 22/12/2026: công cụ này gửi tin thật vào phiên agent, không chạy nữa.')
import glob
import json
import os
import sqlite3
import subprocess
import sys
import time
from datetime import datetime

H = os.path.expanduser('~')
A = os.environ['APPDATA']
ORCA = os.environ.get('ORCA_CLI_COMMAND') or 'orca'
TIN_LAM_AM = '[phien-cache] Tin tự động, không phải anh Dũng, không yêu cầu gì. Chỉ trả lời "."'
TIN_THAT = 'Phiên thử GĐ5a: chỉ trả lời đúng một chữ: ok. Không gọi công cụ.'


def id_goc(orca_id, cho=120):
    p = os.path.join(A, 'orca', 'agent-session-domain.db')
    han = time.time() + cho
    while time.time() < han:
        c = sqlite3.connect('file:' + p.replace('\\', '/') + '?mode=ro', uri=True)
        r = c.execute('select adopted_native_id from agent_session_records where session_id=?', (orca_id,)).fetchone()
        c.close()
        if r and r[0]:
            return r[0]
        time.sleep(5)
    return None


def cac_luot(goc):
    """Các lượt gọi model (khử trùng requestId): giờ, mới, đọc, ghi, ra, có tool_use, chữ trả lời có phải '.'"""
    f = glob.glob(os.path.join(H, '.claude', 'projects', '*', goc + '.jsonl'))
    if not f:
        return []
    theo = {}
    for l in open(max(f, key=os.path.getmtime), encoding='utf-8', errors='replace'):
        try:
            o = json.loads(l)
        except Exception:
            continue
        m = o.get('message') or {}
        u = m.get('usage')
        if o.get('type') != 'assistant' or not u or m.get('model') == '<synthetic>' or o.get('isSidechain'):
            continue
        k = o.get('requestId')
        cu = theo.get(k, {'cong': False, 'chu': ''})
        for b in m.get('content') or []:
            if b.get('type') == 'tool_use':
                cu['cong'] = True
            if b.get('type') == 'text':
                cu['chu'] += b.get('text', '')
        cu.update({
            'luc': o.get('timestamp'), 'moi': u.get('input_tokens', 0), 'doc': u.get('cache_read_input_tokens', 0),
            'ghi': u.get('cache_creation_input_tokens', 0), 'ra': u.get('output_tokens', 0),
        })
        theo[k] = cu
    out = []
    for v in sorted(theo.values(), key=lambda x: x['luc']):
        chu = v.pop('chu').strip()
        v['chiLaDau'] = chu == '.'  # chỉ ghi đúng/sai, không ghi chữ
        v['coChu'] = bool(chu)
        out.append(v)
    return out


def trang_thai(orca_id):
    out = subprocess.run([ORCA, 'agent', 'list', '--json'], capture_output=True, text=True, encoding='utf-8').stdout
    for a in json.loads(out)['result']['agents']:
        if a['orcaSessionId'] == orca_id:
            return a.get('state')
    return None


def gui(orca_id, tin, goc):
    truoc = len(cac_luot(goc))
    r = subprocess.run([ORCA, 'agent', 'send', orca_id, tin, '--json'], capture_output=True, text=True, encoding='utf-8')
    ok = '"ok": true' in r.stdout or '"ok":true' in r.stdout
    han = time.time() + 300
    while time.time() < han:
        time.sleep(5)
        if len(cac_luot(goc)) > truoc and trang_thai(orca_id) == 'done':
            break
    moi = cac_luot(goc)[truoc:]
    return ok, moi


def ms(s):
    return datetime.fromisoformat(s.replace('Z', '+00:00')).timestamp()


def ghi(ra, o):
    o['gio'] = time.strftime('%Y-%m-%d %H:%M:%S')
    with open(ra, 'a', encoding='utf-8') as f:
        f.write(json.dumps(o, ensure_ascii=False) + '\n')
    print(json.dumps(o, ensure_ascii=False), flush=True)


def ty(l):
    t = l['moi'] + l['doc'] + l['ghi']
    return round(l['doc'] / t, 4) if t else None


lenh = sys.argv[1]
if lenh == 'gia-han':
    oa, ob, ra = sys.argv[2:5]
    ga, gb = id_goc(oa), id_goc(ob)
    while trang_thai(oa) != 'done' or trang_thai(ob) != 'done':
        time.sleep(10)
    la, lb = cac_luot(ga)[-1], cac_luot(gb)[-1]
    ghi(ra, {'thu': 5, 'su': 'bat-dau', 'A_cuoi': la['luc'], 'B_cuoi': lb['luc']})
    # A: làm ấm ở phút 55 sau tin thật cuối (luật kế hoạch mục 10).
    time.sleep(max(0, ms(la['luc']) + 55 * 60 - time.time()))
    ok, luot = gui(oa, TIN_LAM_AM, ga)
    ghi(ra, {'thu': '5/6', 'su': 'lam-am-A', 'guiDuoc': ok, 'luot': luot, 'tyLeDungLai': [ty(x) for x in luot]})
    # Phút 66 sau tin thật cuối của mỗi phiên: quá hạn 1 giờ, nhắn tin thật vào cả A và B.
    moc = max(ms(la['luc']), ms(lb['luc'])) + 66 * 60
    time.sleep(max(0, moc - time.time()))
    for ten, o, g in (('A', oa, ga), ('B', ob, gb)):
        ok, luot = gui(o, TIN_THAT, g)
        ghi(ra, {'thu': 5, 'su': f'tin-that-{ten}', 'guiDuoc': ok, 'luot': luot, 'tyLeDungLai': [ty(x) for x in luot]})
    ghi(ra, {'thu': 5, 'su': 'xong'})
elif lenh == 'lap':
    oc, n, ra = sys.argv[2], int(sys.argv[3]), sys.argv[4]
    gc = id_goc(oc)
    for i in range(n):
        while trang_thai(oc) != 'done':
            time.sleep(5)
        ok, luot = gui(oc, TIN_LAM_AM, gc)
        ghi(ra, {'thu': 2, 'lan': i + 1, 'guiDuoc': ok, 'soLuot': len(luot),
                 'chiLaDau': all(x['chiLaDau'] for x in luot) and bool(luot),
                 'coGoiCongCu': any(x['cong'] for x in luot),
                 'luot': [{k: x[k] for k in ('moi', 'doc', 'ghi', 'ra')} for x in luot]})
elif lenh == 'gui':
    o = sys.argv[2]
    ok, luot = gui(o, TIN_LAM_AM, id_goc(o))
    print(json.dumps({'guiDuoc': ok, 'luot': luot}, ensure_ascii=False))
