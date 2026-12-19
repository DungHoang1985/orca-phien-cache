"""Kiểm ảnh chụp bảng plugin trước khi đưa vào repo công khai (kiểm mù PR #16, NẶNG: một ảnh «bảng» thật ra là thanh bên
của cửa sổ Orca, lộ tên bot, hội thoại và danh sách dự án riêng).

Ảnh đúng là ảnh `orca plugin shot --panel` chụp bảng ở giao diện tối. Luật (đo trên 26 ảnh thật bước 1–2):
- nền bảng (23, 23, 23) chiếm ≥ 30% cả ảnh và ≥ 30% MỖI nửa trái/phải (ảnh thật: nửa nào cũng ≥ 42%): chặn ảnh ghép
  nửa bảng + nửa cửa sổ khác;
- mỗi băng 16 hàng, dải mép trái (x 1–6) và dải mép phải trong thanh cuộn (x w−16…w−11) đều ≥ 75% nền bảng (ảnh thật:
  ≥ 91%): chặn thanh bên, cửa sổ lộ ở mép phải, thanh tiêu đề ở trên, thanh trạng thái hay terminal ở dưới.
Xác nhận hẹp PR #16 (VỪA): luật cũ chỉ xét cả ảnh và một cột mép trái nên lọt ba kiểu lộ trên.
GIỚI HẠN: chỉ xét màu. Một khung tối khác của Orca có nền đúng (23, 23, 23) vẫn có thể lọt: vẫn phải mở xem từng ảnh.
Chỉ dùng thư viện chuẩn (CI không cài Pillow): tự giải PNG 8 bit RGB/RGBA không xen kẽ.

Dùng: python -I cong-cu/kiem_anh_that.py [tệp.png …]   (không đối số: mọi ảnh trong thiet-ke/**/anh-that-*/)
Thoát 1 nếu có ảnh trượt.
"""
from __future__ import annotations

import glob
import os
import struct
import sys
import zlib
from collections import Counter

NEN = (23, 23, 23)  # nền bảng plugin, giao diện tối (đo trên 23 ảnh bước 1–2)
SAI_SO = 3
TI_LE_NEN_TOI_THIEU = 0.30  # nền bảng chiếm ít nhất 30% điểm ảnh (ảnh thật: 34–75%)
TI_LE_MEP = 0.75  # mỗi băng: dải mép trái và mép phải ít nhất 75% là nền bảng
BANG = 16  # chiều cao một băng (hàng)
NHO_NHAT = 40  # ảnh nhỏ hơn 40×40 không phải ảnh bảng
GOC = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


class AnhHong(ValueError):
    """Tệp không phải PNG đọc được (hỏng, cụt, kiểu chưa hỗ trợ). Mọi lỗi định dạng của doc_png đều về lớp này."""


def doc_png(du_lieu: bytes) -> tuple[int, int, list[list[tuple[int, int, int]]]]:
    """Trả (rộng, cao, hàng điểm RGB). Chỉ nhận PNG 8 bit, màu RGB (2) hay RGBA (6), không xen kẽ.
    Tệp hỏng hay cụt (xác nhận hẹp 2 PR #16: IDAT cụt từng ném IndexError) → AnhHong, không lỗi nào khác lọt ra."""
    if du_lieu[:8] != b'\x89PNG\r\n\x1a\n':
        raise AnhHong('không phải PNG')
    i, idat, w, h, bpp = 8, b'', 0, 0, 0
    while i < len(du_lieu):
        if i + 12 > len(du_lieu):
            raise AnhHong('khối PNG cụt')
        n, loai = struct.unpack('>I4s', du_lieu[i:i + 8])
        if i + 12 + n > len(du_lieu):
            raise AnhHong(f'khối {loai!r} cụt')
        khoi = du_lieu[i + 8:i + 8 + n]
        if loai == b'IHDR':
            if n != 13:
                raise AnhHong('IHDR sai độ dài')
            w, h, sau, mau, _, _, xen = struct.unpack('>IIBBBBB', khoi)
            if sau != 8 or mau not in (2, 6) or xen or not w or not h:
                raise AnhHong(f'PNG chưa hỗ trợ (độ sâu {sau}, kiểu màu {mau}, xen kẽ {xen}, {w}×{h})')
            bpp = 3 if mau == 2 else 4
        elif loai == b'IDAT':
            idat += khoi
        elif loai == b'IEND':
            break
        i += 12 + n
    if not w:
        raise AnhHong('thiếu IHDR')
    try:
        tho = zlib.decompress(idat)
    except zlib.error as e:
        raise AnhHong('dữ liệu ảnh nén hỏng') from e
    dong = w * bpp
    if len(tho) != h * (1 + dong):
        raise AnhHong(f'dữ liệu ảnh dài {len(tho)} byte, cần {h * (1 + dong)} (ảnh cụt?)')
    truoc = bytearray(dong)
    hang = []
    p = 0
    for _ in range(h):
        loc = tho[p]
        if loc > 4:
            raise AnhHong(f'kiểu lọc {loc} không hợp lệ')
        cur = bytearray(tho[p + 1:p + 1 + dong])
        p += 1 + dong
        for x in range(dong):
            a = cur[x - bpp] if x >= bpp else 0
            b = truoc[x]
            c = truoc[x - bpp] if x >= bpp else 0
            if loc == 1:
                cur[x] = (cur[x] + a) & 255
            elif loc == 2:
                cur[x] = (cur[x] + b) & 255
            elif loc == 3:
                cur[x] = (cur[x] + ((a + b) >> 1)) & 255
            elif loc == 4:
                pa, pb, pc = abs(b - c), abs(a - c), abs(a + b - 2 * c)
                cur[x] = (cur[x] + (a if pa <= pb and pa <= pc else b if pb <= pc else c)) & 255
        hang.append([tuple(cur[k:k + 3]) for k in range(0, dong, bpp)])
        truoc = cur
    return w, h, hang


def gan(m: tuple[int, int, int], n: tuple[int, int, int] = NEN) -> bool:
    return all(abs(x - y) <= SAI_SO for x, y in zip(m, n))


def ti_le_nen(hang: list, xs: range, ys: range) -> float:
    n = sum(1 for y in ys for x in xs if gan(hang[y][x]))
    return n / max(1, len(xs) * len(ys))


def kiem_diem(w: int, h: int, hang: list) -> list[str]:
    """Lý do ảnh KHÔNG phải ảnh bảng plugin (rỗng: đạt)."""
    if w < NHO_NHAT or h < NHO_NHAT:
        return [f'ảnh {w}×{h} quá nhỏ để là ảnh bảng']
    loi = []
    tong = ti_le_nen(hang, range(w), range(h))
    if tong < TI_LE_NEN_TOI_THIEU:
        mau = Counter(px for r in hang for px in r).most_common(1)[0][0]
        loi.append(f'nền bảng {NEN} chỉ chiếm {tong:.0%} (màu nhiều nhất {mau})')
    for ten, xs in (('nửa trái', range(w // 2)), ('nửa phải', range(w // 2, w))):
        t = ti_le_nen(hang, xs, range(h))
        if t < TI_LE_NEN_TOI_THIEU:
            loi.append(f'{ten} chỉ {t:.0%} là nền bảng (ghép với cửa sổ khác?)')
    for ten, xs in (('mép trái', range(1, 7)), ('mép phải', range(w - 16, w - 10))):
        for y0 in range(0, h, BANG):
            ys = range(y0, min(h, y0 + BANG))
            t = ti_le_nen(hang, xs, ys)
            if t < TI_LE_MEP:
                loi.append(f'{ten} ở hàng {y0}–{ys[-1]} chỉ {t:.0%} là nền bảng (thanh bên, thanh tiêu đề/trạng thái hay cửa sổ khác?)')
                break
    return loi


def kiem_tep(duong: str) -> list[str]:
    with open(duong, 'rb') as f:
        w, h, hang = doc_png(f.read())
    return kiem_diem(w, h, hang)


def cac_anh() -> list[str]:
    return sorted(glob.glob(os.path.join(GOC, 'thiet-ke', '**', 'anh-that-*', '*.png'), recursive=True))


def main(ds: list[str]) -> int:
    ds = ds or cac_anh()
    hong = 0
    for d in ds:
        try:
            loi = kiem_tep(d)
        except AnhHong as e:
            loi = [f'ảnh hỏng: {e}']
        if loi:
            hong += 1
            print(f'TRƯỢT {os.path.relpath(d, GOC)}: {"; ".join(loi)}')
    print(f'kiểm {len(ds)} ảnh, {hong} trượt')
    return 1 if hong else 0


if __name__ == '__main__':
    sys.stdout.reconfigure(encoding='utf-8')
    sys.exit(main(sys.argv[1:]))
