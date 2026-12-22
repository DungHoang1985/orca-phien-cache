// Ghi/xóa token nội bộ trong Windows Credential Manager (THIET-KE.md §6.2, cách B). Chỉ worker nhập tệp này.
// - Token qua STDIN, không bao giờ qua đối số dòng lệnh; không in token ra đâu cả.
// - Kịch bản PowerShell nhúng sẵn, chạy bằng -EncodedCommand (không phụ thuộc đường dẫn tệp của plugin);
//   đối số chỉ có lệnh và tên target (đã kiểm mẫu). Cửa sổ ẩn: không bật cửa sổ lên màn hình anh.
// - Định dạng tương thích `keyring` (WinVaultKeyring): CRED_TYPE_GENERIC, TargetName = dịch vụ,
//   UserName = 'local', CredentialBlob = UTF-16LE.
import { spawn } from 'node:child_process'
import * as path from 'node:path'
import type { GhiCred } from './kho-key'

/** Đường dẫn đầy đủ: gọi tên trần thì tệp trùng tên đứng trước trong thứ tự tìm sẽ nhận token. */
export const POWERSHELL = path.win32.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe')

export const MAU_TARGET = /^phien-cache-cong(-[a-z0-9-]{1,32})?$/

const THAN = `$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class PhienCacheCred {
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
  public struct CREDENTIAL {
    public uint Flags; public uint Type; public string TargetName; public string Comment;
    public System.Runtime.InteropServices.ComTypes.FILETIME LastWritten;
    public uint CredentialBlobSize; public IntPtr CredentialBlob; public uint Persist;
    public uint AttributeCount; public IntPtr Attributes; public string TargetAlias; public string UserName;
  }
  [DllImport("advapi32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
  public static extern bool CredWriteW(ref CREDENTIAL c, uint flags);
  [DllImport("advapi32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
  public static extern bool CredDeleteW(string target, uint type, uint flags);
  public static int Ghi(string target, string token) {
    byte[] b = System.Text.Encoding.Unicode.GetBytes(token);
    IntPtr p = Marshal.AllocHGlobal(b.Length);
    try {
      Marshal.Copy(b, 0, p, b.Length);
      CREDENTIAL c = new CREDENTIAL();
      c.Type = 1; c.TargetName = target; c.UserName = "local"; c.Persist = 2;
      c.CredentialBlobSize = (uint)b.Length; c.CredentialBlob = p;
      return CredWriteW(ref c, 0) ? 0 : Marshal.GetLastWin32Error();
    } finally {
      for (int i = 0; i < b.Length; i++) Marshal.WriteByte(p, i, 0);
      Array.Clear(b, 0, b.Length);
      Marshal.FreeHGlobal(p);
    }
  }
  public static int Xoa(string target) {
    if (CredDeleteW(target, 1, 0)) return 0;
    int e = Marshal.GetLastWin32Error();
    return e == 1168 ? 0 : e; // ERROR_NOT_FOUND: đã không có thì coi như đã xóa
  }
}
'@
if ($Lenh -eq 'ghi') {
  $t = [Console]::In.ReadLine()
  if (-not $t -or $t -notmatch '^[A-Za-z0-9_\-]{32,128}$') { [Console]::Out.Write('token_sai'); exit 2 }
  $r = [PhienCacheCred]::Ghi($Target, $t)
  $t = $null
} else {
  $r = [PhienCacheCred]::Xoa($Target)
}
if ($r -ne 0) { [Console]::Out.Write("loi_$r"); exit 1 }
[Console]::Out.Write('ok')
exit 0
`

export function kichBan(lenh: 'ghi' | 'xoa', target: string): string {
  if (!MAU_TARGET.test(target)) throw new Error('target_sai')
  return `$Lenh = '${lenh}'\n$Target = '${target}'\n${THAN}`
}

export function taoGhiCred(target = 'phien-cache-cong'): GhiCred {
  return (lenh, token) =>
    new Promise((ok) => {
      if (process.platform !== 'win32' || !MAU_TARGET.test(target)) return ok(false)
      const ma = Buffer.from(kichBan(lenh, target), 'utf16le').toString('base64')
      const p = spawn(POWERSHELL, ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', ma], {
        windowsHide: true,
        stdio: ['pipe', 'pipe', 'ignore']
      })
      let out = ''
      p.stdout.on('data', (d) => (out += String(d)))
      const h = setTimeout(() => p.kill(), 30_000)
      p.on('error', () => {
        clearTimeout(h)
        ok(false)
      })
      p.on('close', (code) => {
        clearTimeout(h)
        ok(code === 0 && out.trim().endsWith('ok'))
      })
      p.stdin.end(lenh === 'ghi' ? `${token ?? ''}\n` : '')
    })
}
