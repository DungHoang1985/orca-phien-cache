"""Repo công khai: không tệp theo dõi nào được ghi đường dẫn thư mục người dùng có TÊN TÀI KHOẢN (ổ đĩa + Users + tên,
cả dạng Git Bash: gạch chéo, chữ ổ đĩa, gạch chéo, Users, tên). Ghi bằng %USERPROFILE%, %LOCALAPPDATA%, %TEMP%, ~ hay đường dẫn tương đối.
Chạy: python -I cong-cu/key-api/test_khong_lo_duong_dan.py (CI chạy mọi test_*.py trong thư mục này).
"""
from __future__ import annotations

import os
import re
import subprocess
import unittest

GOC = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
# Tên tài khoản: ít nhất một ký tự chữ/số/._- (không bắt chỗ giữ chỗ như <tên>); bỏ các thư mục chung của Windows.
MAU = re.compile(r'(?i)(?:\b[a-z]:|(?<![\w.])/[a-z])[\\/]+users[\\/]+(?!(?:public|default|all users)\b)[a-z0-9._-]+')


def quet(ten: str, noi_dung: str) -> list[str]:
    return [f'{ten}:{i}: {m.group(0)}' for i, dong in enumerate(noi_dung.splitlines(), 1) for m in MAU.finditer(dong)]


def tep_theo_doi() -> list[str]:
    r = subprocess.run(['git', '-C', GOC, 'ls-files', '-z'], capture_output=True, check=True)
    return [t for t in r.stdout.decode('utf-8').split('\0') if t]


class KhongLoDuongDan(unittest.TestCase):
    def test_tep_theo_doi_khong_lo_ten_tai_khoan(self) -> None:
        tim: list[str] = []
        for ten in tep_theo_doi():
            duong = os.path.join(GOC, ten)
            if not os.path.isfile(duong):
                continue
            with open(duong, 'rb') as f:
                b = f.read()
            if b'\0' in b:  # tệp nhị phân
                continue
            tim += quet(ten, b.decode('utf-8', errors='replace'))
        self.assertEqual(tim[:10], [], f'{len(tim)} chỗ lộ đường dẫn có tên tài khoản')

    def test_ca_co_y_sai_mau_bat_dung(self) -> None:
        # Ca cố ý sai: các dạng đường dẫn có tên tài khoản phải bị bắt.
        # Mẫu ghép từ mảnh để chính tệp này không chứa chuỗi bị quét.
        for mau in ['C:' + r'\Users\someone\x', 'c:' + '/users/an.b/y', 'D:' + '\\\\Users\\\\x_y', '`/c' + '/Users/abc/z`', 'C:' + '/Users/Admin']:
            self.assertTrue(quet('mau', mau), mau)
        # Không bắt: biến môi trường, chỗ giữ chỗ, thư mục chung, URL.
        for mau in ['%USERPROFILE%\\.claude', '%LOCALAPPDATA%/thuy-coi', 'C:/Users/<tên>', r'C:\Users\Public\x',
                    'https://example.com/users/abc', '~/.claude']:
            self.assertEqual(quet('mau', mau), [], mau)


if __name__ == '__main__':
    unittest.main()
