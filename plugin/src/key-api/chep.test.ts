// Kịch bản chép clipboard: chạy PowerShell THẬT với `Set-Clipboard` bị thay bằng hàm in ra (hàm che cmdlet), để kiểm
// chữ tiếng Việt và xuống dòng đi qua nguyên vẹn mà KHÔNG đè clipboard của máy.
import { spawnSync } from 'node:child_process'
import { test as testNode } from 'node:test'
import { assert } from 'orca/testing'
import { kichBanChep } from './chep'
import { MAU_OPENCODE } from './huong-dan'

// Máy không phải Windows: báo «bỏ qua», không tính là đạt (`test` của orca/testing không có tùy chọn này).
testNode('chữ tới Set-Clipboard đúng nguyên văn (dấu tiếng Việt, ngoặc kép, nháy đơn, nhiều dòng)', { skip: process.platform !== 'win32' }, () => {
  const gia = `function Set-Clipboard { param($Value) [Console]::Out.Write([Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($Value)) + ' ') }\n`
  const chu = `${MAU_OPENCODE}\n'nháy' "kép" $bien \`huyền\``
  const r = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(gia + kichBanChep(chu), 'utf16le').toString('base64')], { encoding: 'utf8', windowsHide: true, timeout: 30_000 })
  const [b64, ok] = r.stdout.trim().split(' ')
  assert.equal(ok, 'ok')
  assert.equal(Buffer.from(b64, 'base64').toString('utf8'), chu)
})
