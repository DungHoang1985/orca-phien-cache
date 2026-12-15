# Làm sạch mẫu nhật ký thật cho phép kiểm GĐ1: CHỈ giữ các trường trong danh sách cho phép
# (số token, model, giờ, loại dòng, id). Mọi trường khác bị bỏ, nên nội dung hội thoại không thể lọt.
# Dòng không phải JSON được giữ nguyên dạng "dòng hỏng" giả (không chép chữ gốc).
#
# Dùng: python -I lam-sach-mau.py <claude|codex|antigravity> <tệp nguồn> <tệp đích> [số dòng cuối]
import json
import sys

loai, nguon, dich = sys.argv[1], sys.argv[2], sys.argv[3]
so_dong = int(sys.argv[4]) if len(sys.argv) > 4 else 0

SO = (int, float)


def chon(o, mau):
    """Giữ các khóa trong `mau`. mau[k] = True: giữ số; 'str': giữ chuỗi; dict: lồng."""
    if not isinstance(o, dict):
        return None
    out = {}
    for k, m in mau.items():
        if k not in o:
            continue
        v = o[k]
        if m is True and isinstance(v, SO) and not isinstance(v, bool):
            out[k] = v
        elif m == 'bool' and isinstance(v, bool):
            out[k] = v
        elif m == 'str' and isinstance(v, str):
            out[k] = v[:80]
        elif isinstance(m, dict):
            c = chon(v, m)
            if c:
                out[k] = c
    return out


USAGE_CLAUDE = {
    'input_tokens': True, 'output_tokens': True, 'cache_read_input_tokens': True,
    'cache_creation_input_tokens': True,
    'cache_creation': {'ephemeral_5m_input_tokens': True, 'ephemeral_1h_input_tokens': True},
}
MAU = {
    'claude': {'type': 'str', 'requestId': 'str', 'timestamp': 'str', 'isSidechain': 'bool',
               'message': {'model': 'str', 'usage': USAGE_CLAUDE}},
    'codex': {'type': 'str', 'timestamp': 'str',
              'payload': {'type': 'str', 'model': 'str',
                          'info': {'total_token_usage': {'input_tokens': True, 'cached_input_tokens': True, 'cache_write_input_tokens': True, 'output_tokens': True, 'reasoning_output_tokens': True, 'total_tokens': True},
                                   'last_token_usage': {'input_tokens': True, 'cached_input_tokens': True, 'cache_write_input_tokens': True, 'output_tokens': True, 'reasoning_output_tokens': True, 'total_tokens': True},
                                   'model_context_window': True}}},
    'antigravity': {'step_index': True, 'type': 'str', 'status': 'str', 'created_at': 'str', 'model': 'str',
                    'input_tokens': True, 'cache_read_tokens': True, 'output_tokens': True},
}[loai]

# Giá trị chuỗi chỉ được là các trường kỹ thuật này; khóa 'payload.type' của Codex giữ loại sự kiện.
lines = open(nguon, encoding='utf-8', errors='replace').read().split('\n')
if lines and lines[-1] == '':
    lines = lines[:-1]
if so_dong:
    lines = lines[-so_dong:]
out = []
for l in lines:
    if not l.strip():
        continue
    try:
        o = json.loads(l)
    except Exception:
        out.append('{"dong-hong-gia": ')
        continue
    c = chon(o, MAU)
    if loai == 'codex' and c.get('payload', {}).get('type') not in ('token_count', None) and c.get('type') != 'turn_context':
        c['payload'] = {'type': c['payload']['type']}  # chỉ giữ loại sự kiện
    if loai == 'codex' and c.get('type') == 'turn_context':
        c['payload'] = {k: v for k, v in c.get('payload', {}).items() if k == 'model'}
    out.append(json.dumps(c, ensure_ascii=False, separators=(',', ':')))
open(dich, 'w', encoding='utf-8', newline='\n').write('\n'.join(out) + '\n')
print(loai, 'dong', len(out))
