"""Kiểm kiểu plugin bằng tsc với nhiều bản @types/node (mặc định 22, 24, 26).

1. Kiểm đầu vào TRƯỚC mọi bước cài: plugin/.orca/types/tsconfig.json (bộ kiểu Orca, không commit) phải có; thiếu thì
   báo cách tạo (`orca plugin types plugin`) và thoát 2.
2. Mỗi lần chạy dùng MỘT thư mục tạm riêng (tempfile.mkdtemp), xóa khi xong: cài typescript + @types/node từng bản vào
   đó và viết tệp cấu hình tsc vào đó. Không dùng lại thư mục cố định nào (hai lần chạy song song không giẫm nhau; trên
   máy dùng chung không ai đặt sẵn được tsc). Mỗi lần chạy tải lại gói npm (bộ nhớ đệm của npm giúp nhanh hơn).
In một dòng cho mỗi bản; thoát 1 nếu bản nào có lỗi.
Dùng: python -I %LOCALAPPDATA%/thuy-coi/cho_may.py --chay --nhe -- python -I cong-cu/kiem_tsc.py [22 24 26]
"""
from __future__ import annotations

import json
import os
import shutil
import subprocess
import sys
import tempfile

GOC = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PLUGIN = os.path.join(GOC, 'plugin').replace('\\', '/')
KIEU_ORCA = f'{PLUGIN}/.orca/types/tsconfig.json'
TS = '5.9.3'


class LoiCai(Exception):
    pass


def cai(ban: str, viec: str) -> str:
    """Cài typescript + @types/node@<bản> vào thư mục RIÊNG của lần chạy này (trong thư mục tạm `viec`, xóa khi xong):
    không dùng lại thư mục cố định nào trong %TEMP% (máy dùng chung: người khác có thể đặt sẵn tsc giả ở đó)."""
    dich = os.path.join(viec, f'node-{ban}')
    os.makedirs(dich)
    npm = 'npm.cmd' if os.name == 'nt' else 'npm'
    r = subprocess.run([npm, 'i', '--loglevel=error', '--no-audit', '--no-fund', '--ignore-scripts', f'typescript@{TS}', f'@types/node@{ban}'],
                       cwd=dich, capture_output=True, encoding='utf-8', errors='replace')
    if r.returncode:
        dong = [d for d in (r.stdout + r.stderr).splitlines() if 'npm error' in d and 'log of this run' not in d]
        raise LoiCai(f'npm không cài được typescript@{TS} + @types/node@{ban}: ' + ' | '.join(dong[:3]))
    return dich


def kiem(ban: str, viec: str) -> tuple[str, list[str], int]:
    cai_dat = cai(ban, viec)
    with open(os.path.join(cai_dat, 'node_modules', '@types', 'node', 'package.json'), encoding='utf-8') as f:
        that = json.load(f)['version']
    cfg = {
        'extends': KIEU_ORCA.replace('\\', '/'),
        'compilerOptions': {
            'noEmit': True,
            'typeRoots': [f'{PLUGIN}/.orca/types', os.path.join(cai_dat, 'node_modules', '@types').replace('\\', '/')],
            'types': ['orca', 'orca-host', 'orca-frame', 'orca-worker', 'orca-services', 'orca-testing', 'node'],
        },
        'include': [f'{PLUGIN}/src'],
    }
    tep = os.path.join(viec, f'tsconfig-{ban}.json')
    with open(tep, 'w', encoding='utf-8') as f:
        json.dump(cfg, f, indent=1)
    r = subprocess.run(['node', os.path.join(cai_dat, 'node_modules', 'typescript', 'bin', 'tsc'), '-p', tep],
                       capture_output=True, encoding='utf-8')
    loi = [d for d in (r.stdout + r.stderr).splitlines() if 'error TS' in d]
    return that, loi, r.returncode


def main() -> int:
    sys.stdout.reconfigure(encoding='utf-8')  # type: ignore[union-attr]
    if not os.path.isfile(KIEU_ORCA):
        print(f'Thiếu bộ kiểu Orca: {KIEU_ORCA}\n'
              f'Tạo bằng: orca plugin types {PLUGIN}   (thư mục .orca/ không commit; mỗi worktree tạo một lần)', flush=True)
        return 2
    hong = 0
    viec = tempfile.mkdtemp(prefix='kiem-tsc-')
    try:
        for ban in sys.argv[1:] or ['22', '24', '26']:
            try:
                that, loi, ma = kiem(ban, viec)
            except LoiCai as e:
                print(str(e), flush=True)
                hong = 1
                continue
            print(f'@types/node {that}: ' + ('sạch' if ma == 0 else f'{len(loi)} lỗi'), flush=True)
            for d in loi[:10]:
                print('  ' + d, flush=True)
            hong |= ma != 0
    finally:
        shutil.rmtree(viec, ignore_errors=True)
    return 1 if hong else 0


if __name__ == '__main__':
    raise SystemExit(main())
