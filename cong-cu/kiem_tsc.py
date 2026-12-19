"""Kiểm kiểu plugin bằng tsc với nhiều bản @types/node (mặc định 22, 24, 26).

Dựng (một lần) thư mục %TEMP%/tsc-key-api-<bản> có typescript + @types/node@<bản>, viết tsconfig trỏ vào plugin của
worktree đang chạy, rồi chạy tsc --noEmit. In một dòng cho mỗi bản; thoát 1 nếu bản nào có lỗi.
Dùng: python -I C:/Users/Admin/AppData/Local/thuy-coi/cho_may.py --chay --nhe -- python -I cong-cu/kiem_tsc.py [22 24 26]
"""
from __future__ import annotations

import json
import os
import subprocess
import sys
import tempfile

GOC = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PLUGIN = os.path.join(GOC, 'plugin').replace('\\', '/')
TS = '5.9.3'


def dung(ban: str) -> str:
    thu_muc = os.path.join(tempfile.gettempdir(), f'tsc-key-api-{ban}')
    os.makedirs(thu_muc, exist_ok=True)
    if not os.path.isfile(os.path.join(thu_muc, 'node_modules', 'typescript', 'bin', 'tsc')):
        npm = 'npm.cmd' if os.name == 'nt' else 'npm'
        subprocess.run([npm, 'i', '--silent', '--no-audit', '--no-fund', f'typescript@{TS}', f'@types/node@{ban}'],
                       cwd=thu_muc, check=True, capture_output=True)
    cfg = {
        'extends': f'{PLUGIN}/.orca/types/tsconfig.json',
        'compilerOptions': {
            'noEmit': True,
            'typeRoots': [f'{PLUGIN}/.orca/types', os.path.join(thu_muc, 'node_modules', '@types').replace('\\', '/')],
            'types': ['orca', 'orca-host', 'orca-frame', 'orca-worker', 'orca-services', 'orca-testing', 'node'],
        },
        'include': [f'{PLUGIN}/src'],
    }
    tep = os.path.join(thu_muc, 'tsconfig.json')
    with open(tep, 'w', encoding='utf-8') as f:
        json.dump(cfg, f, indent=1)
    return thu_muc


def main() -> int:
    sys.stdout.reconfigure(encoding='utf-8')  # type: ignore[union-attr]
    hong = 0
    for ban in sys.argv[1:] or ['22', '24', '26']:
        thu_muc = dung(ban)
        with open(os.path.join(thu_muc, 'node_modules', '@types', 'node', 'package.json'), encoding='utf-8') as f:
            that = json.load(f)['version']
        r = subprocess.run(['node', os.path.join(thu_muc, 'node_modules', 'typescript', 'bin', 'tsc'), '-p',
                            os.path.join(thu_muc, 'tsconfig.json')], capture_output=True, encoding='utf-8')
        loi = [d for d in (r.stdout + r.stderr).splitlines() if 'error TS' in d]
        print(f'@types/node {that}: ' + ('sạch' if r.returncode == 0 else f'{len(loi)} lỗi'), flush=True)
        for d in loi[:10]:
            print('  ' + d, flush=True)
        hong |= r.returncode != 0
    return 1 if hong else 0


if __name__ == '__main__':
    raise SystemExit(main())
