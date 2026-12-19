"""Chặn đổi kiểu xuống dòng (CRLF <-> LF) của tệp đã có trong kho.

Kho dùng `* -text` (không tự đổi), nhiều tệp nguồn là CRLF. Sửa bằng `sed -i` hay Python chế độ văn
bản trên Windows từng lật cả tệp sang LF (gặp hai lần ngày 19/12/2026), làm diff phình cả tệp và
ca cố ý sai khớp sai. Phép kiểm này so bản git sẽ lưu của từng tệp đã đổi với bản ở mốc so sánh.

Dùng: python -I cong-cu/kiem_kieu_dong.py [mốc]   (mặc định: merge-base với origin/main)
Thoát 0 khi không tệp nào bị lật kiểu, 1 khi có (in tên tệp).
"""
import subprocess
import sys


def kieu(b: bytes) -> str:
    crlf = b.count(b'\r\n')
    lf = b.count(b'\n') - crlf
    if crlf and lf:
        return 'tron'
    return 'crlf' if crlf else 'lf' if lf else 'rong'


def git(*a: str) -> bytes:
    return subprocess.run(['git', *a], capture_output=True, check=True).stdout


def main() -> int:
    sys.stdout.reconfigure(encoding='utf-8')
    if len(sys.argv) > 1:
        moc = sys.argv[1]
    else:
        moc = git('merge-base', 'HEAD', 'origin/main').decode().strip()
    ten = [t for t in git('diff', '--name-only', '--diff-filter=M', '-z', moc).decode('utf-8').split('\0') if t]
    lat = []
    for t in ten:
        cu = kieu(git('show', f'{moc}:{t}'))
        if cu not in ('crlf', 'lf'):
            continue
        # So bản git SẼ lưu (qua bộ lọc autocrlf/.gitattributes), không so tệp thô: tệp ở gốc kho được
        # git tự đổi CRLF khi lấy ra, nên tệp thô CRLF chưa chắc là lật.
        moi = kieu(git('cat-file', 'blob', git('hash-object', '-w', '--', t).decode().strip()))
        if moi not in (cu, 'rong'):
            lat.append(f'{t}: {cu} -> {moi}')
    for x in lat:
        print('LẬT KIỂU XUỐNG DÒNG:', x)
    print(f'kiểu xuống dòng: {len(ten)} tệp đã đổi, {len(lat)} tệp bị lật')
    return 1 if lat else 0


if __name__ == '__main__':
    sys.exit(main())
