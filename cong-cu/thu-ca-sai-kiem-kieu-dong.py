"""Ca cố ý sai của cong-cu/kiem_kieu_dong.py: mỗi ca sửa một chỗ trên BẢN SAO tạm, phép thử phải trượt.

Dùng: python -I cong-cu/thu-ca-sai-kiem-kieu-dong.py            (chạy trọn, CI chạy)
      python -I cong-cu/thu-ca-sai-kiem-kieu-dong.py --kiem-doan (chỉ kiểm đoạn cần đổi có đúng một chỗ)
Thoát 0 khi đối chứng đạt và mọi ca đều làm phép thử trượt.
"""
import os
import shutil
import subprocess
import sys
import tempfile

GOC = os.path.dirname(os.path.abspath(__file__))
KIEM = os.path.join(GOC, 'kiem_kieu_dong.py')
THU = os.path.join(GOC, 'test_kiem_kieu_dong.py')

CA = [
    ('Không bỏ qua tệp nhị phân', "    return b'\\0' in b[:8000]", '    return False'),
    # GIT_LITERAL_PATHSPECS không có ca: git khớp cả tên nguyên văn nên bỏ nó không đổi kết quả (chỉ phòng xa).
    ('Không xét tệp đổi tên', "'--diff-filter=MR'", "'--diff-filter=M'"),
    ('Không chạy từ gốc repo', "    os.chdir(git('rev-parse', '--show-toplevel').decode().strip())\n", ''),
    ('Không dùng index tạm (bỏ luật autocrlf/giữ CRLF)', "            if os.path.exists(goc_idx):", "            if False:"),
    ('Không báo lật CRLF sang LF', "                if moi_kieu not in (cu, 'rong'):", "                if moi_kieu not in (cu, 'rong', 'lf'):"),
]


def chay_thu(kiem: str) -> subprocess.CompletedProcess:
    env = {**os.environ, 'KIEM_KIEU_DONG': kiem}
    return subprocess.run([sys.executable, '-I', os.path.join(GOC, 'chay_unittest_chat.py'), GOC, 'test_kiem_kieu_dong.py'],
                          capture_output=True, text=True, encoding='utf-8', errors='replace', env=env)


def main() -> int:
    sys.stdout.reconfigure(encoding='utf-8')
    kiem_doan = '--kiem-doan' in sys.argv[1:]
    goc = open(KIEM, encoding='utf-8', newline='').read()
    hong = 0
    # Tự kiểm: đoạn không có, hay có hai chỗ, phải bị coi là hỏng.
    for gia in ('đoạn không tồn tại 51c2', 'import '):
        if goc.count(gia) == 1:
            print('TỰ KIỂM HỎNG:', gia); return 1
    for ten, cu, _ in CA:
        if goc.count(cu) != 1:
            print(f'CA HỎNG: {ten} (đoạn cần đổi thấy {goc.count(cu)} chỗ)'); hong = 1
    if kiem_doan or hong:
        print(f'kiểm đoạn kiem_kieu_dong: {len(CA)} ca' + ('' if not hong else ' — có ca hỏng'))
        return hong
    tam = tempfile.mkdtemp(prefix='ca-sai-kkd-')
    try:
        if chay_thu(KIEM).returncode != 0:
            print('ĐỐI CHỨNG HỎNG: bản gốc vẫn trượt'); return 1
        print('đối chứng đạt')
        for ten, cu, moi in CA:
            p = os.path.join(tam, 'kiem_kieu_dong.py')
            with open(p, 'w', encoding='utf-8', newline='') as f:
                f.write(goc.replace(cu, moi, 1))
            r = chay_thu(p)
            if r.returncode == 0:
                print(f'HỞ  : {ten} (phép kiểm vẫn đạt)'); hong = 1
            elif 'FAILED' not in r.stdout + r.stderr:
                print(f'LỖI CÔNG CỤ (ca HỎNG): {ten}'); hong = 1
            else:
                print(f'TRƯỢT đúng: {ten}')
    finally:
        shutil.rmtree(tam, ignore_errors=True)
    return hong


if __name__ == '__main__':
    sys.exit(main())
