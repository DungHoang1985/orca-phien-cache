// Tiền tố công khai của key một số nhà. Mã thuần (không `node:`, không kho bí mật): worker dùng để TỪ CHỐI key mang
// tiền tố của nhà khác (kho-key.ts), bảng dùng để HỎI LẠI trước khi gửi (trình hướng dẫn thêm key, DE-XUAT.md §4.1).
// Hai bên cùng một bảng tiền tố nên câu hỏi trên bảng và lệnh chặn của worker không lệch nhau.

/** Key mang tiền tố của nhà KHÁC thì không nhận (chọn nhầm nhà sẽ gửi key sang máy chủ của nhà khác khi «Thử key» /
 *  gọi cổng). Muse soát sơ bộ PR #7. */
export const TIEN_TO_NHA: Record<string, readonly string[]> = { openrouter: ['sk-or-'], groq: ['gsk_'], nvidia: ['nvapi-'], google: ['AIza', 'AQ.'], cerebras: ['csk-'] }

/** Key KHỚP DƯƠNG với tiền tố của chính nhà đã chọn. Không khớp (nhà không có tiền tố riêng, tiền tố lạ hay dạng dùng chung
 *  như `sk-`) thì KHÔNG được gửi khi anh chưa xác nhận tên máy nhận (fail-closed; kiểm mù Codex PR #17, NẶNG: key Google
 *  dạng mới `AQ.` từng được gửi sang Groq vì bảng chỉ chặn tiền tố đã biết của nhà khác). */
export const khopTienTo = (khoa: string, nha: string): boolean => (TIEN_TO_NHA[nha] ?? []).some((t) => khoa.startsWith(t))

/** Nhà mà phần đầu key cho biết (null: không nhận ra). */
export function nhaCuaTienTo(khoa: string): string | null {
  for (const [nha, ds] of Object.entries(TIEN_TO_NHA)) if (ds.some((t) => khoa.startsWith(t))) return nha
  return null
}
