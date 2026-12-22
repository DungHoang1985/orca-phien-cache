// Chép chữ vào clipboard của Windows (nút «Chép» trên bảng: bảng không có API clipboard). Chỉ worker nhập tệp này.
// Chỉ chép chữ do worker tự dựng (huong-dan.ts), không nhận chữ tùy ý từ bảng. Chữ đi trong kịch bản dưới dạng base64
// UTF-8 để giữ dấu tiếng Việt; chạy PowerShell cửa sổ ẩn.
import { spawn } from 'node:child_process'
import { POWERSHELL } from './cred'

export function kichBanChep(chu: string): string {
  const b = Buffer.from(chu, 'utf8').toString('base64')
  return `$ErrorActionPreference = 'Stop'\nSet-Clipboard -Value ([Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${b}')))\n[Console]::Out.Write('ok')\n`
}

export type Chep = (chu: string) => Promise<boolean>

export const chepClipboard: Chep = (chu) =>
  new Promise((ok) => {
    if (process.platform !== 'win32') return ok(false)
    const ma = Buffer.from(kichBanChep(chu), 'utf16le').toString('base64')
    const p = spawn(POWERSHELL, ['-NoProfile', '-NonInteractive', '-STA', '-EncodedCommand', ma], { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] })
    let out = ''
    p.stdout.on('data', (d) => (out += String(d)))
    const h = setTimeout(() => p.kill(), 15_000)
    const xong = (kq: boolean) => {
      clearTimeout(h)
      ok(kq)
    }
    p.on('error', () => xong(false))
    p.on('close', (code) => xong(code === 0 && out.trim().endsWith('ok')))
  })
