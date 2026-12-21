// Gửi tin làm ấm (chỉ worker dùng). Tách khỏi lam-am.ts ngày 16/12/2026: bảng (panel.tsx) nhập
// LOAI_DUOC_MO từ lam-am.ts, mà khung bảng chạy trong hộp cát chặn mọi `node:` nên bảng không nạp
// được ("Failed to fetch dynamically imported module: src/panel.tsx"). Phép kiểm `hoan-thien.test.ts`
// nay chặn mọi tệp bảng nhập (trực tiếp hay gián tiếp) có `node:`.
import { execFile } from 'node:child_process'
import { duongOrca } from './dat-ten'
import { TIN_LAM_AM } from './lam-am'
import type { XemChat } from './lam-am-chay'

/**
 * Tham số CLI: luôn nhắm Orca của chính máy này (`--environment local`), không theo ORCA_ENVIRONMENT /
 * ORCA_PAIRING_CODE kế thừa sang máy ghép đôi (xác nhận hẹp Neon 20/12/2026).
 */
export const thamSoGui = (idOrca: string) => ['agent', 'send', idOrca, TIN_LAM_AM, '--environment', 'local', '--json']
export const thamSoXem = (idOrca: string) => ['agent', 'show', idOrca, '--environment', 'local', '--json']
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
    execFile(duongOrca(), thamSoLichTuDong(), { timeout: 8_000, windowsHide: true, maxBuffer: 4 * 1024 * 1024 }, (loi, out) => {
      xong(loi ? null : docDanhSachLichTuDong(String(out)))
    })
  })
}

/**
 * Gửi đúng câu TIN_LAM_AM vào một phiên chat (id Orca) bằng `orca agent send`: plugin không có lệnh
 * gửi tin vào agent chat (GĐ5a phép thử 1); anh Dũng duyệt cách worker tự chạy `orca` (1A, 3A).
 * Không bao giờ gửi chuỗi khác.
 */
export function guiLamAm(idOrca: string): Promise<{ ok: boolean; ma?: string }> {
  return new Promise((xong) => {
    execFile(duongOrca(), thamSoGui(idOrca), { timeout: 30_000, windowsHide: true }, (loi, out) => {
      if (loi) return xong({ ok: false, ma: String((loi as { code?: unknown }).code ?? 'loi') })
      xong({ ok: /"ok"\s*:\s*true/.test(String(out)) })
    })
  })
}

/** Đọc kết quả `orca agent show <id> --json`; lỗi, không ok hay dữ liệu lạ thì null (cổng không gửi). */
export function docXemChat(out: string): XemChat | null {
  try {
    const d = JSON.parse(out)
    if (d?.ok !== true || typeof d.result !== 'object' || d.result === null) return null
    const places = Array.isArray(d.result.places) ? d.result.places.map((p: any) => ({ state: typeof p?.state === 'string' ? p.state : undefined })) : undefined
    return { kind: typeof d.result.kind === 'string' ? d.result.kind : undefined, places }
  } catch {
    return null
  }
}

/** Hỏi trực tiếp chat (chỉ đọc) ngay trước khi gửi: `orca agent show <id> --json`, hạn 10 giây. */
export function xemChatOrca(idOrca: string): Promise<XemChat | null> {
  return new Promise((xong) => {
    execFile(duongOrca(), thamSoXem(idOrca), { timeout: 10_000, windowsHide: true, maxBuffer: 4 * 1024 * 1024 }, (loi, out) => {
      xong(loi ? null : docXemChat(String(out)))
    })
  })
}
