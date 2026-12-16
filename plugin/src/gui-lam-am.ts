// Gửi tin làm ấm (chỉ worker dùng). Tách khỏi lam-am.ts ngày 16/12/2026: bảng (panel.tsx) nhập
// LOAI_DUOC_MO từ lam-am.ts, mà khung bảng chạy trong hộp cát chặn mọi `node:` nên bảng không nạp
// được ("Failed to fetch dynamically imported module: src/panel.tsx"). Phép kiểm `hoan-thien.test.ts`
// nay chặn mọi tệp bảng nhập (trực tiếp hay gián tiếp) có `node:`.
import { execFile } from 'node:child_process'
import { duongOrca } from './dat-ten'
import { TIN_LAM_AM } from './lam-am'

/**
 * Gửi đúng câu TIN_LAM_AM vào một phiên chat (id Orca) bằng `orca agent send`: plugin không có lệnh
 * gửi tin vào agent chat (GĐ5a phép thử 1); anh Dũng duyệt cách worker tự chạy `orca` (1A, 3A).
 * Không bao giờ gửi chuỗi khác.
 */
export function guiLamAm(idOrca: string): Promise<{ ok: boolean; ma?: string }> {
  return new Promise((xong) => {
    execFile(duongOrca(), ['agent', 'send', idOrca, TIN_LAM_AM, '--json'], { timeout: 30_000, windowsHide: true }, (loi, out) => {
      if (loi) return xong({ ok: false, ma: String((loi as { code?: unknown }).code ?? 'loi') })
      xong({ ok: /"ok"\s*:\s*true/.test(String(out)) })
    })
  })
}
