import childProcess from 'node:child_process'
import { duongOrca } from './dat-ten'

/**
 * Tham số CLI: luôn nhắm Orca của chính máy này (`--environment local`), không theo ORCA_ENVIRONMENT /
 * ORCA_PAIRING_CODE kế thừa sang máy ghép đôi (xác nhận hẹp Neon 20/12/2026).
 */
export const thamSoLichTuDong = () => ['automations', 'runs', '--limit', '100', '--environment', 'local', '--json']

/** Tập mã nhận diện các cuộc chạy lịch tự động (chỉ giữ id kỹ thuật, không đọc tiêu đề hay prompt). */
export type LichTuDongIds = {
  chats: ReadonlySet<string>
  terminals: ReadonlySet<string>
  panes: ReadonlySet<string>
}

/** Đọc kết quả `orca automations runs --json`; lỗi hay không ok thì null. */
export function docDanhSachLichTuDong(out: string): LichTuDongIds | null {
  try {
    const d = JSON.parse(out)
    if (d?.ok !== true || !Array.isArray(d?.result?.runs)) return null
    const chats = new Set<string>()
    const terminals = new Set<string>()
    const panes = new Set<string>()
    for (const r of d.result.runs) {
      if (!r || typeof r !== 'object') continue
      if (typeof r.chatSessionId === 'string' && r.chatSessionId.trim()) chats.add(r.chatSessionId.trim().toLowerCase())
      if (typeof r.terminalSessionId === 'string' && r.terminalSessionId.trim()) terminals.add(r.terminalSessionId.trim().toLowerCase())
      if (typeof r.terminalPaneKey === 'string' && r.terminalPaneKey.trim()) panes.add(r.terminalPaneKey.trim().toLowerCase())
    }
    return { chats, terminals, panes }
  } catch {
    return null
  }
}

/** Đọc các cuộc chạy lịch tự động gần nhất trên Orca của chính máy này (chỉ đọc), hạn 8 giây. */
export function docLichTuDongOrca(): Promise<LichTuDongIds | null> {
  return new Promise((xong) => {
    childProcess.execFile(duongOrca(), thamSoLichTuDong(), { timeout: 8_000, windowsHide: true, maxBuffer: 4 * 1024 * 1024 }, (loi, out) => {
      xong(loi ? null : docDanhSachLichTuDong(String(out)))
    })
  })
}
