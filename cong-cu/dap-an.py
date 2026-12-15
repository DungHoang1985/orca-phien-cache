# Đáp án độc lập cho phép kiểm GĐ1: tính lại số token từ các mẫu đã làm sạch, viết bằng Python,
# không dùng mã TypeScript của bộ đọc. Ghi ra plugin/mau/dap-an.json.
# Quy tắc (đã đo 15/12/2026, xem các bộ đọc trong plugin/src/adapters):
#   Claude: dòng assistant có usage, bỏ isSidechain và model <synthetic>, khử trùng theo requestId.
#   Codex: token_count có last_token_usage, bỏ bản lặp có total_tokens cộng dồn không đổi;
#          mới = input - cached.
#   Antigravity: dòng có input_tokens là số; mới = input_tokens, đọc = cache_read_tokens.
import json
import sys

goc = sys.argv[1]  # plugin/mau


def dong(tep):
    text = open(f'{goc}/{tep}', encoding='utf-8').read()
    text = text[: text.rfind('\n') + 1]
    for l in text.split('\n'):
        if not l.strip():
            continue
        try:
            yield json.loads(l)
        except Exception:
            pass


def tom(buoc):
    if not buoc:
        return {'soBuoc': 0}
    moi = sum(b[0] for b in buoc)
    doc = sum(b[1] for b in buoc)
    ghi = sum(b[2] for b in buoc)
    return {'soBuoc': len(buoc), 'moi': moi, 'doc': doc, 'ghi': ghi, 'ra': sum(b[3] for b in buoc),
            'nguCuoi': buoc[-1][4], 'tyLeTrung': round(doc / (moi + doc + ghi), 6) if moi + doc + ghi else None}


def claude(tep):
    theo = {}
    dem = 0
    for o in dong(tep):
        if o.get('type') != 'assistant' or o.get('isSidechain') is True:
            continue
        m = o.get('message') or {}
        u = m.get('usage')
        if not u or not isinstance(u.get('input_tokens'), (int, float)) or m.get('model') == '<synthetic>':
            continue
        moi, doc, ghi = u.get('input_tokens', 0), u.get('cache_read_input_tokens', 0), u.get('cache_creation_input_tokens', 0)
        dem += 1
        k = o.get('requestId') or ('khong-req', dem)
        theo.pop(k, None)
        theo[k] = (moi, doc, ghi, u.get('output_tokens', 0), moi + doc + ghi, o.get('timestamp'))
    return tom(sorted(theo.values(), key=lambda b: b[5]))


def codex(tep):
    buoc, truoc = [], None
    for o in dong(tep):
        p = o.get('payload') or {}
        if o.get('type') != 'event_msg' or p.get('type') != 'token_count':
            continue
        info = p.get('info') or {}
        last = info.get('last_token_usage')
        if not last:
            continue
        tong = (info.get('total_token_usage') or {}).get('total_tokens')
        dau = (tong, json.dumps(last, sort_keys=True))
        if tong is not None and dau == truoc:
            continue
        truoc = dau
        vao = last.get('input_tokens', 0)
        doc = min(last.get('cached_input_tokens', 0), vao)
        ghi = last.get('cache_write_input_tokens', 0)
        buoc.append((vao - doc, doc, ghi, last.get('output_tokens', 0), vao + ghi))
    return tom(buoc)


def agy(tep):
    buoc = []
    for o in dong(tep):
        if not isinstance(o.get('input_tokens'), (int, float)):
            continue
        moi, doc = o['input_tokens'], o.get('cache_read_tokens', 0)
        buoc.append((moi, doc, 0, o.get('output_tokens', 0), moi + doc))
    return tom(buoc)


kq = {
    'claude.jsonl': claude('claude.jsonl'),
    'claude-agent-con.jsonl': claude('claude-agent-con.jsonl'),
    'codex.jsonl': codex('codex.jsonl'),
    'antigravity.jsonl': agy('antigravity.jsonl'),
    'antigravity-khong-so.jsonl': agy('antigravity-khong-so.jsonl'),
}
open(f'{goc}/dap-an.json', 'w', encoding='utf-8', newline='\n').write(json.dumps(kq, ensure_ascii=False, indent=1) + '\n')
print(json.dumps(kq, ensure_ascii=False))
