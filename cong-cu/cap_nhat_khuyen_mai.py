"""Làm mới dữ liệu «API miễn phí / khuyến mại» cho tab Key API (plugin/src/key-api/khuyen-mai-du-lieu.ts).

Cách dùng:
  python -I cong-cu/cap_nhat_khuyen_mai.py --muse            # giao Muse nghiên cứu lại (miễn phí), kiểm rồi ghi
  python -I cong-cu/cap_nhat_khuyen_mai.py --tu-tep <json>   # nhận một tệp JSON có sẵn (vd. kết quả Muse cũ), kiểm rồi ghi
  python -I cong-cu/cap_nhat_khuyen_mai.py --kiem            # chỉ kiểm tệp dữ liệu hiện có
  python -I cong-cu/cap_nhat_khuyen_mai.py --tu-kiem         # phép kiểm của chính bộ kiểm (ca cố ý sai phải bị bắt)

Luật: kiểm KHÓA và KIỂU của JSON trước khi ghi đè; sai một mục là giữ nguyên bản cũ, in lỗi, trả mã 1.
Đề gửi Muse là chữ cố định trong tệp này: không đọc key, token hay tệp bí mật nào để đưa vào đề.
"""
from __future__ import annotations

import argparse
import datetime as dt
import json
import os
import re
import subprocess
import sys
from urllib.parse import urlsplit

GOC = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DICH = os.path.join(GOC, 'plugin', 'src', 'key-api', 'khuyen-mai-du-lieu.ts')
_THUY_COI = os.path.join(os.environ.get('LOCALAPPDATA', os.path.expanduser('~')), 'thuy-coi')
MUSE = os.path.join(_THUY_COI, 'muse', 'muse_giao.py')
VIEC = os.path.join(_THUY_COI, 'muse', 'viec', 'key-api-khuyen-mai')

KHOA = ['provider', 'kind', 'limits', 'signup_requirements', 'best_models', 'expires', 'signup_url', 'source_url', 'checked_at']
LOAI = {'free_ongoing', 'one_time_credit', 'limited_promotion', 'expired_promotion', 'no_free_tier'}

DE = """Nghiên cứu trên web (có link nguồn, ngày kiểm) các chương trình API mô hình ngôn ngữ MIỄN PHÍ hoặc khuyến mại tín dụng đang còn hiệu lực tại thời điểm kiểm, dùng được từ Việt Nam: OpenRouter (model :free, hạn mức/ngày), Google AI Studio (Gemini), Groq, Cerebras, Mistral, Cohere, GitHub Models, Cloudflare Workers AI, Hugging Face, NVIDIA NIM, SambaNova, Together, Fireworks, DeepSeek, xAI, Meta (Llama API), Z.ai (GLM), Alibaba Model Studio quốc tế, Nebius và nhà khác bạn tìm được.
Mỗi nhà ghi: tên; loại; hạn mức cụ thể (yêu cầu/phút, token/ngày, số tiền tín dụng); điều kiện đăng ký (cần thẻ? cần số điện thoại? giới hạn quốc gia?); model đáng dùng nhất; hạn kết thúc khuyến mại nếu có; link trang đăng ký; link nguồn thông tin (ưu tiên trang chính thức của nhà); ngày bạn kiểm.
Chỉ ghi điều kiểm được từ trang chính thức hoặc nguồn đáng tin; chỗ không chắc ghi «chưa kiểm được».
Tạo tệp khuyen-mai-api.json: MẢNG đối tượng, đúng 9 khóa tiếng Anh: provider (chuỗi), kind (một trong: free_ongoing, one_time_credit, limited_promotion, expired_promotion, no_free_tier), limits (chuỗi), signup_requirements (chuỗi), best_models (mảng chuỗi), expires (chuỗi hoặc null), signup_url (URL https), source_url (URL https), checked_at (ngày YYYY-MM-DD). Sắp theo độ hời. Trả lời chat: 5 dòng tóm tắt nhà hời nhất.
"""


def _url_ok(s: object) -> bool:
    if not isinstance(s, str) or len(s) > 300 or any(c.isspace() for c in s):
        return False
    try:
        u = urlsplit(s)
    except ValueError:
        return False
    return u.scheme == 'https' and bool(u.hostname) and not u.username and not u.password


def _chu(s: object, toi_da: int) -> bool:
    return isinstance(s, str) and 0 < len(s.strip()) <= toi_da and '\x00' not in s


def kiem(d: object, hom_nay: dt.date | None = None) -> list[str]:
    """Lỗi cấu trúc của dữ liệu khuyến mại (rỗng: dùng được)."""
    hom_nay = hom_nay or dt.date.today()
    if not isinstance(d, list):
        return ['gốc phải là mảng']
    if not 1 <= len(d) <= 100:
        return [f'số mục {len(d)} ngoài 1..100']
    loi: list[str] = []
    ten_da = set()
    for i, m in enumerate(d):
        n = f'mục {i}'
        if not isinstance(m, dict):
            loi.append(f'{n}: không phải đối tượng')
            continue
        if sorted(m) != sorted(KHOA):
            loi.append(f'{n}: khóa {sorted(m)} khác {sorted(KHOA)}')
            continue
        if not _chu(m['provider'], 120):
            loi.append(f'{n}: provider')
        elif m['provider'] in ten_da:
            loi.append(f'{n}: provider trùng')
        else:
            ten_da.add(m['provider'])
        # Kiểu khác chuỗi (mảng, đối tượng) không tra được trong tập: báo lỗi theo mục, không văng TypeError (kiểm mù PR #8).
        if not isinstance(m['kind'], str) or m['kind'] not in LOAI:
            loi.append(f'{n}: kind {m["kind"]!r}')
        for k in ('limits', 'signup_requirements'):
            if not _chu(m[k], 1500):
                loi.append(f'{n}: {k}')
        bm = m['best_models']
        if not isinstance(bm, list) or len(bm) > 12 or not all(_chu(x, 120) for x in bm):
            loi.append(f'{n}: best_models')
        if m['expires'] is not None and not _chu(m['expires'], 400):
            loi.append(f'{n}: expires')
        for k in ('signup_url', 'source_url'):
            if not _url_ok(m[k]):
                loi.append(f'{n}: {k} không phải URL https hợp lệ')
        c = m['checked_at']
        try:
            if not isinstance(c, str) or not re.fullmatch(r'\d{4}-\d{2}-\d{2}', c):
                raise ValueError
            ngay = dt.date.fromisoformat(c)
            if ngay > hom_nay + dt.timedelta(days=1):
                loi.append(f'{n}: checked_at ở tương lai')
        except ValueError:
            loi.append(f'{n}: checked_at phải là YYYY-MM-DD')
    return loi


def sinh_ts(d: list) -> str:
    """Tệp TypeScript (thuần dữ liệu) cho bảng nhập trực tiếp: bảng không đọc tệp ngoài."""
    j = json.dumps(d, ensure_ascii=False, indent=2)
    return (
        '// TỆP SINH TỰ ĐỘNG bởi cong-cu/cap_nhat_khuyen_mai.py — không sửa tay (chạy lại script).\n'
        '// Nguồn: Muse nghiên cứu trên web; mỗi mục có ngày kiểm và link nguồn. Chỉ là đầu mối, chưa kiểm ưu đãi có thật.\n'
        "import type { MucKm } from './khuyen-mai-kieu'\n\n"
        f'export const KM_DU_LIEU: MucKm[] = {j}\n'
    )


def doc_hien_co() -> list | None:
    try:
        s = open(DICH, encoding='utf-8').read()
    except OSError:
        return None
    i = s.find('= [')
    return json.loads(s[i + 2:].strip()) if i >= 0 else None


def ghi(d: object) -> int:
    loi = kiem(d)
    if loi:
        print('DỮ LIỆU SAI CẤU TRÚC — giữ nguyên bản cũ:', file=sys.stderr)
        for x in loi[:40]:
            print('  ' + x, file=sys.stderr)
        return 1
    tam = DICH + '.tam'
    with open(tam, 'w', encoding='utf-8', newline='\n') as f:
        f.write(sinh_ts(d))  # type: ignore[arg-type]
    os.replace(tam, DICH)
    print(f'đã ghi {len(d)} mục vào {os.path.relpath(DICH, GOC)}')  # type: ignore[arg-type]
    return 0


def goi_muse() -> object:
    os.makedirs(VIEC, exist_ok=True)
    de = os.path.join(VIEC, 'de.md')
    with open(de, 'w', encoding='utf-8') as f:
        f.write(DE)
    kq = os.path.join(VIEC, 'ket-qua', 'khuyen-mai-api.json')
    truoc = os.path.getmtime(kq) if os.path.exists(kq) else None
    r = subprocess.run([sys.executable, '-I', MUSE, '--viec', VIEC, '--tep', de, '--phut', '60'], timeout=4000)
    if r.returncode != 0:
        raise RuntimeError(f'Muse trả mã {r.returncode}')
    if not os.path.exists(kq) or os.path.getmtime(kq) == truoc:
        raise RuntimeError('Muse không tạo tệp ket-qua/khuyen-mai-api.json mới')
    with open(kq, encoding='utf-8') as f:
        return json.load(f)


def tu_kiem() -> int:
    """Ca cố ý sai của bộ kiểm: mỗi ca phải bị báo lỗi; mẫu đúng phải qua."""
    mau = {'provider': 'X', 'kind': 'free_ongoing', 'limits': 'a', 'signup_requirements': 'b', 'best_models': ['m'], 'expires': None,
           'signup_url': 'https://x.example', 'source_url': 'https://x.example/doc', 'checked_at': '2026-12-18'}
    hn = dt.date(2026, 12, 18)
    sai = {
        'gốc là đối tượng': {'a': 1},
        'mảng rỗng': [],
        'thiếu khóa': [{k: v for k, v in mau.items() if k != 'source_url'}],
        'thừa khóa': [{**mau, 'x': 1}],
        'kind lạ': [{**mau, 'kind': 'free'}],
        'kind là mảng': [{**mau, 'kind': []}],
        'kind là đối tượng': [{**mau, 'kind': {}}],
        'url http': [{**mau, 'source_url': 'http://x.example'}],
        'url có mật khẩu': [{**mau, 'signup_url': 'https://a:b@x.example'}],
        'ngày sai': [{**mau, 'checked_at': '18/12/2026'}],
        'ngày tương lai': [{**mau, 'checked_at': '2027-02-01'}],
        'best_models không phải mảng': [{**mau, 'best_models': 'm'}],
        'provider trùng': [mau, mau],
    }
    hong = [t for t, d in sai.items() if not kiem(d, hn)]
    if kiem([mau], hn):
        hong.append('mẫu đúng bị từ chối')
    for t in hong:
        print('BỘ KIỂM HỞ:', t)
    print('tự kiểm đạt' if not hong else 'tự kiểm TRƯỢT')
    return 1 if hong else 0


def main() -> int:
    sys.stdout.reconfigure(encoding='utf-8')
    sys.stderr.reconfigure(encoding='utf-8')
    ts = argparse.ArgumentParser()
    g = ts.add_mutually_exclusive_group(required=True)
    g.add_argument('--muse', action='store_true')
    g.add_argument('--tu-tep')
    g.add_argument('--kiem', action='store_true')
    g.add_argument('--tu-kiem', action='store_true')
    a = ts.parse_args()
    if a.tu_kiem:
        return tu_kiem()
    if a.kiem:
        d = doc_hien_co()
        loi = ['không đọc được tệp dữ liệu'] if d is None else kiem(d)
        for x in loi:
            print(x)
        print('dữ liệu hiện có đạt' if not loi else 'dữ liệu hiện có SAI')
        return 1 if loi else 0
    try:
        if a.tu_tep:
            with open(a.tu_tep, encoding='utf-8') as f:
                d = json.load(f)
        else:
            d = goi_muse()
    except (OSError, ValueError, RuntimeError, subprocess.TimeoutExpired) as e:
        print(f'không lấy được dữ liệu mới ({type(e).__name__}: {e}) — giữ nguyên bản cũ', file=sys.stderr)
        return 1
    return ghi(d)


if __name__ == '__main__':
    sys.exit(main())
