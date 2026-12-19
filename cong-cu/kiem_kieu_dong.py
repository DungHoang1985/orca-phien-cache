"""Chặn đổi kiểu xuống dòng (CRLF <-> LF) của tệp đã có trong kho.

Kho dùng `* -text` (không tự đổi) ở plugin/, nhiều tệp nguồn là CRLF. Sửa bằng `sed -i` hay Python
chế độ văn bản trên Windows từng lật cả tệp sang LF (gặp ba lần ngày 19/12/2026), làm diff phình
cả tệp và ca cố ý sai khớp sai.

Phép kiểm so bản git SẼ LƯU của từng tệp đã đổi (hoặc đổi tên) với bản ở mốc so sánh. Bản sẽ lưu
dựng bằng `git add` vào một index TẠM (sao từ index thật): đúng mọi luật của git (autocrlf,
.gitattributes, giữ CRLF khi bản trong index đã là CRLF), không đụng index thật. `git add` ghi
object rời vào kho; `git gc` dọn sau.

Dùng: python -I cong-cu/kiem_kieu_dong.py [mốc]   (mặc định: merge-base với origin/main)
Chạy được từ thư mục con. Thoát 0 khi không tệp nào bị lật kiểu, 1 khi có (in tên tệp).
"""
import os
import shutil
import subprocess
import sys
import tempfile


def kieu(b: bytes) -> str:
    crlf = b.count(b'\r\n')
    lf = b.count(b'\n') - crlf
    if crlf and lf:
        return 'tron'
    return 'crlf' if crlf else 'lf' if lf else 'rong'


def nhi_phan(b: bytes) -> bool:
    """Tệp nhị phân (ảnh, …) không có khái niệm kiểu xuống dòng: như git, có byte NUL ở 8000 byte đầu."""
    return b'\0' in b[:8000]


def git(*a: str, env=None) -> bytes:
    return subprocess.run(['git', *a], capture_output=True, check=True, env=env).stdout


def main() -> int:
    sys.stdout.reconfigure(encoding='utf-8')
    os.chdir(git('rev-parse', '--show-toplevel').decode().strip())
    moc = sys.argv[1] if len(sys.argv) > 1 else git('merge-base', 'HEAD', 'origin/main').decode().strip()
    # -z --name-status -M: "M\0tên\0" hoặc "R<điểm>\0tên cũ\0tên mới\0".
    tach = git('diff', '--name-status', '-M', '--diff-filter=MR', '-z', moc).decode('utf-8').split('\0')
    cap = []  # (tên ở mốc, tên hiện tại)
    i = 0
    while i < len(tach) and tach[i]:
        if tach[i].startswith('R'):
            cap.append((tach[i + 1], tach[i + 2]))
            i += 3
        else:
            cap.append((tach[i + 1], tach[i + 1]))
            i += 2
    lat = []
    if cap:
        tam = tempfile.mkdtemp()
        try:
            idx = os.path.join(tam, 'index')
            goc_idx = git('rev-parse', '--git-path', 'index').decode().strip()
            if os.path.exists(goc_idx):  # kho chưa có index thì git add dựng index mới
                shutil.copyfile(goc_idx, idx)
            # Tên tệp là chữ thật, không phải mẫu glob (tệp tên có [ ] * ? vẫn đúng một tệp).
            env = {**os.environ, 'GIT_INDEX_FILE': idx, 'GIT_LITERAL_PATHSPECS': '1'}
            # Danh sách tệp qua tệp (NUL), không qua dòng lệnh: nhiều tệp vượt giới hạn dòng lệnh Windows.
            ds = os.path.join(tam, 'tep')
            with open(ds, 'wb') as f:
                f.write(b'\0'.join(moi.encode('utf-8') for _, moi in cap))
            git('add', f'--pathspec-from-file={ds}', '--pathspec-file-nul', env=env)
            for cu_ten, moi in cap:
                blob_cu = git('show', f'{moc}:{cu_ten}')
                cu = kieu(blob_cu)
                if cu not in ('crlf', 'lf') or nhi_phan(blob_cu):
                    continue
                dong = git('ls-files', '-s', '--', moi, env=env).decode().split()
                # Chỉ tệp thường (100644/100755); submodule, symlink hay không còn trong index thì bỏ qua.
                if len(dong) < 2 or dong[0] not in ('100644', '100755'):
                    continue
                blob_moi = git('cat-file', 'blob', dong[1])
                if nhi_phan(blob_moi):
                    continue
                moi_kieu = kieu(blob_moi)
                if moi_kieu not in (cu, 'rong'):
                    lat.append(f'{moi}: {cu} -> {moi_kieu}')
        finally:
            shutil.rmtree(tam, ignore_errors=True)
    for x in lat:
        print('LẬT KIỂU XUỐNG DÒNG:', x)
    print(f'kiểu xuống dòng: {len(cap)} tệp đã đổi, {len(lat)} tệp bị lật')
    return 1 if lat else 0


if __name__ == '__main__':
    try:
        sys.exit(main())
    except subprocess.CalledProcessError as e:  # vd. core.safecrlf=true từ chối, mốc không có
        sys.stdout.reconfigure(encoding='utf-8')
        print('KHÔNG KIỂM ĐƯỢC:', ' '.join(e.cmd[:3]), '->', (e.stderr or b'').decode('utf-8', 'replace').strip()[:300])
        sys.exit(2)
