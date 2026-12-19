"""Đo chỉ đọc tồn cũ; hồi quy dọn tạm với Node/Orca, không quét xóa Temp.

python -I cong-cu/kiem-don-tam.py --thong-ke
python -I cong-cu/kiem-don-tam.py --orca <orca.exe> --luot 3
"""
import argparse
from concurrent.futures import ThreadPoolExecutor
import json
import os
from pathlib import Path
import re
import shutil
import stat
import subprocess
import sys
import tempfile

REPO = Path(__file__).resolve().parents[1]
PREFIXES = ('td-', 'dt-', 'pc-', 'qt-', 'cm-', 'gd0-', 'phien-cache-thu-')


def la_lien_ket(s):
    return stat.S_ISLNK(s.st_mode) or bool(getattr(s, 'st_file_attributes', 0) & 0x400)


def lien_ket(p):
    return la_lien_ket(p.lstat())


# Bộ thử khác có thể đang tự dọn thư mục của nó giữa lúc quét: mục biến mất (FileNotFound),
# đang xóa dở trên Windows (PermissionError, delete-pending) hay bị tráo loại (NotADirectory) thì bỏ qua.
DANG_DON = (FileNotFoundError, PermissionError, NotADirectoryError)


def thong_ke(root):
    """Chỉ đọc. Mỗi đường dẫn lstat đúng một lần; không theo symlink/junction."""
    out = {}
    for p in root.iterdir():
        prefix = next((x for x in PREFIXES if p.name.startswith(x)), None)
        if not prefix:
            continue
        try:
            s = p.lstat()
        except DANG_DON:
            continue
        if la_lien_ket(s) or not stat.S_ISDIR(s.st_mode):
            continue
        row = out.setdefault(prefix, [0, 0, 0])
        row[0] += 1
        for base, dirs, files in os.walk(p, followlinks=False):
            giu = []
            for d in dirs:
                try:
                    if not la_lien_ket(Path(base, d).lstat()):
                        giu.append(d)
                except DANG_DON:
                    pass
            dirs[:] = giu
            for f in files:
                try:
                    st = Path(base, f).lstat()
                except DANG_DON:
                    continue
                if not la_lien_ket(st):
                    row[1] += 1
                    row[2] += st.st_size
    return out


def chay(cmd, env=None, mong=0):
    p = subprocess.run(cmd, cwd=REPO, env=env, capture_output=True, text=True,
                       encoding='utf-8', errors='replace', timeout=240)
    log = p.stdout + p.stderr
    tom = [s for s in log.splitlines() if re.search(r'(tests |pass |fail |cancelled |skipped |duration_ms |Ran \d+ tests|^OK)', s)]
    print(Path(cmd[0]).name, 'exit=' + str(p.returncode), ' | '.join(tom[-7:]), flush=True)
    if p.returncode != mong:
        raise AssertionError(log[-8000:])
    return log


FIXTURE = r"""
import { test, describe, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { promises as fs } from 'node:fs'
import path from 'node:path'
import { thuMucTam } from HELPER
const outside = process.env.OUTSIDE
if (process.env.FAIL_FIXTURE === '1') {
  describe('setup throws after allocation', () => {
    beforeEach(async t => {
      const dir = thuMucTam(t, 'td-')
      await fs.writeFile(path.join(dir, 'setup'), 'x'.repeat(3 * 1024 * 1024))
      throw new Error('intentional setup failure')
    })
    test('body must not run', () => assert.fail('body ran'))
  })
  test('assertion fails after allocation', async t => {
    const dir = thuMucTam(t, 'dt-')
    await fs.writeFile(path.join(dir, 'test'), 'x'.repeat(3 * 1024 * 1024))
    assert.fail('intentional assertion failure')
  })
} else {
  test('parallel owners keep their own data', { concurrency: true }, async t => {
    await Promise.all(['td-', 'dt-', 'pc-', 'qt-', 'cm-', 'pc-may-'].map(prefix =>
      t.test(prefix, async t => {
        const a = thuMucTam(t, prefix), b = thuMucTam(t, prefix)
        assert.notEqual(a, b)
        await fs.writeFile(path.join(a, 'data'), prefix)
        await fs.symlink(outside, path.join(b, 'outside'), 'junction')
        await new Promise(r => setTimeout(r, 40))
        assert.equal(await fs.readFile(path.join(a, 'data'), 'utf8'), prefix)
      })
    ))
  })
  test('root replaced by junction does not delete target', async t => {
    const dir = thuMucTam(t, 'pc-')
    await fs.rmdir(dir)
    await fs.symlink(outside, dir, 'junction')
  })
}
"""


def hoi_quy(orca, luot, bash=None):
    # TemporaryDirectory của trình đo là vùng sở hữu duy nhất của trình đo.
    with tempfile.TemporaryDirectory(prefix='kiem-don-') as tmp:
        base = Path(tmp)
        roots = base / 'roots'
        roots.mkdir()
        outside = base / 'outside'
        outside.mkdir()
        sentinel = outside / 'giu-nguyen'
        sentinel.write_bytes(b'outside must survive\x00\xff')
        fixture = base / 'cleanup.test.mts'
        helper = (REPO / 'plugin/src/thu-muc-tam.ts').as_uri()
        fixture.write_text(FIXTURE.replace('HELPER', json.dumps(helper)), encoding='utf-8')
        env = dict(os.environ, TMP=str(roots), TEMP=str(roots), TMPDIR=str(roots), OUTSIDE=str(outside))

        def kiem_trong(vung=roots):
            assert sentinel.read_bytes() == b'outside must survive\x00\xff'
            ton = list(vung.iterdir())
            assert not ton, 'Còn sót: ' + ', '.join(p.name for p in ton)
            print('Sau lượt: 0 thư mục, 0 byte; tệp ngoài nguyên vẹn', flush=True)

        print('Trước lượt: 0 thư mục, 0 byte', flush=True)
        for i in range(luot):
            print('Hồi quy lượt', i + 1, flush=True)
            chay([shutil.which('node'), '--test', '--test-reporter=spec', str(fixture)], env)
            kiem_trong()
            log = chay([shutil.which('node'), '--test', '--test-reporter=spec', str(fixture)],
                       dict(env, FAIL_FIXTURE='1'), mong=1)
            assert re.search(r'fail 2\b', log) and re.search(r'cancelled 0\b', log), log[-3000:]
            kiem_trong()
        # Ca cố ý sai (kiểm mù Duet + Neon PR #15): helper đăng ký dọn TRỄ (timer 60 s, unref nên tiến
        # trình thoát trước khi kịp đăng ký) thì cả hai ca lỗi (td- setup, dt- test) phải để sót, và
        # chính kiem_trong phải trượt. Chạy trong vùng riêng roots-tre để không dọn tay xen vào roots.
        goc = (REPO / 'plugin/src/thu-muc-tam.ts').read_text(encoding='utf-8')
        assert goc.count('t.after(don)') == 1, 'thu-muc-tam.ts đổi dạng: sửa ca cố ý sai'
        tre = base / 'thu-muc-tam-tre.ts'
        tre.write_text(goc.replace('t.after(don)',
                                   'setTimeout(() => { try { t.after(don) } catch {} }, 60_000).unref()'),
                       encoding='utf-8')
        fixture_tre = base / 'cleanup-tre.test.mts'
        fixture_tre.write_text(FIXTURE.replace('HELPER', json.dumps(tre.as_uri())), encoding='utf-8')
        roots_tre = base / 'roots-tre'
        roots_tre.mkdir()
        env_tre = dict(env, TMP=str(roots_tre), TEMP=str(roots_tre), TMPDIR=str(roots_tre), FAIL_FIXTURE='1')
        log = chay([shutil.which('node'), '--test', '--test-reporter=spec', str(fixture_tre)], env_tre, mong=1)
        assert re.search(r'fail 2\b', log) and re.search(r'cancelled 0\b', log), log[-3000:]
        sot = sorted(p.name[:3] for p in roots_tre.iterdir())
        if sot != ['dt-', 'td-']:
            raise AssertionError(f'Ca cố ý sai «đăng ký dọn trễ» không để sót đúng td- và dt-: {sot}')
        try:
            kiem_trong(roots_tre)
        except AssertionError:
            print('Ca cố ý sai (đăng ký dọn trễ): kiem_trong trượt đúng, sót td- và dt-', flush=True)
        else:
            raise AssertionError('Ca cố ý sai «đăng ký dọn trễ» KHÔNG bị bắt: phép kiểm hở')
        kiem_trong()  # roots chung không bị ca trễ đụng; roots-tre dọn cùng TemporaryDirectory
        if bash:
            # Lỗi sao chép setup và lỗi đối chứng: EXIT phải dọn cả hai.
            fake_bin = base / 'bin'
            fake_bin.mkdir()
            (fake_bin / 'orca').write_text('#!/bin/sh\nexit 1\n', encoding='utf-8')
            (fake_bin / 'orca').chmod(0o755)
            shell_env = dict(env, PATH=str(fake_bin) + os.pathsep + env['PATH'])
            for source in (str(base / 'khong-ton-tai'), str(REPO / 'plugin')):
                chay([bash, 'cong-cu/thu-ca-sai.sh', source], shell_env, mong=1)
                kiem_trong()
        if orca:
            for i in range(luot):
                print('Orca lượt', i + 1, flush=True)
                for plugin in ('plugin', 'gd0-tham-do'):
                    chay([orca, 'plugin', 'test', plugin], env)
                kiem_trong()
            print('Hai bộ Orca đồng thời', flush=True)
            with ThreadPoolExecutor(max_workers=2) as pool:
                futures = [pool.submit(chay, [orca, 'plugin', 'test', 'plugin'], env) for _ in range(2)]
                for f in futures:
                    f.result()
            kiem_trong()


if __name__ == '__main__':
    sys.stdout.reconfigure(encoding='utf-8')
    sys.stderr.reconfigure(encoding='utf-8')
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument('--thong-ke', action='store_true')
    ap.add_argument('--orca')
    ap.add_argument('--bash', help='Kiểm thêm dọn bản sao shell khi setup/đối chứng lỗi')
    ap.add_argument('--luot', type=int, default=3)
    args = ap.parse_args()
    if args.thong_ke:
        for prefix, (dirs, files, size) in sorted(thong_ke(Path(tempfile.gettempdir())).items()):
            print(f'{prefix}: {dirs} thư mục; {files} tệp; {size} byte ({size / 1024**3:.3f} GiB)')
    else:
        if args.luot < 1:
            ap.error('--luot phải >= 1')
        hoi_quy(args.orca, args.luot, args.bash)
