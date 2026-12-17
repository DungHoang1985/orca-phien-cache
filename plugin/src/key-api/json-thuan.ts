// Chỉ JSON thuần đi qua ranh giới bảng ↔ worker và vào storage. Orca từ chối `undefined` (invalid_params /
// "persist values must be plain JSON"). Lỗi này gặp HAI lần khi viết Key API (17/12/2026: storage của kho
// key, rồi `plugin.request` của bảng), nên mọi lần ghi storage và gọi worker trong key-api/ phải đi qua
// hai hàm dưới đây; phép kiểm tĩnh trong key-api.tinh.test.ts cấm gọi thẳng.
export function jsonThuan<T>(v: T): T {
  return v === undefined ? v : (JSON.parse(JSON.stringify(v)) as T)
}

type KhoThuan = { get(k: string): Promise<unknown>; set(k: string, v: any): Promise<void> }
/** Bọc storage: mọi lần ghi làm sạch về JSON thuần trước. */
export function khoJson(kho: { get(k: string): Promise<unknown>; set(k: string, v: any): Promise<void> }): KhoThuan {
  return { get: (k) => kho.get(k), set: (k, v) => kho.set(k, jsonThuan(v)) }
}

/** Có chuỗi (khóa hay giá trị) nào không `sach`, ở bất kỳ độ sâu nào. */
function coBan(v: unknown, sach: (s: string) => boolean): boolean {
  if (typeof v === 'string') return !sach(v)
  if (Array.isArray(v)) return v.some((x) => coBan(x, sach))
  if (v && typeof v === 'object') return Object.entries(v).some(([k, x]) => !sach(k) || coBan(x, sach))
  return false
}

/** Bỏ mọi chuỗi không `sach` khỏi một giá trị JSON. Phần tử mảng dính mảnh bí mật thì bỏ NGUYÊN phần tử
 *  (không để lại một mục tin thiếu `id`/`tieuDe`); trong đối tượng thì bỏ mục có khóa hay giá trị chuỗi
 *  không sạch, còn giá trị lồng thì lọc tiếp. */
export function locSach(v: unknown, sach: (s: string) => boolean): unknown {
  if (typeof v === 'string') return sach(v) ? v : undefined
  if (Array.isArray(v)) return v.filter((x) => !coBan(x, sach))
  if (v && typeof v === 'object') {
    const ra: Record<string, unknown> = {}
    for (const [k, x] of Object.entries(v)) {
      if (!sach(k)) continue
      const y = locSach(x, sach)
      if (y !== undefined) ra[k] = y
    }
    return ra
  }
  return v
}

/** Lỗi lặp lại (Codex vòng 1 và xác nhận hẹp lần 1, lần 2, PR #6): mảnh key lọt vào dữ liệu lưu qua một
 *  đường ghi trạng thái mới hay một bản đọc cũ. Mọi lần ghi storage của worker Key API (trừ danh mục key
 *  của kho-key.ts) đi qua bọc này: hỏi `sach` NGAY lúc ghi, nên dữ liệu đọc trước khi thêm key vẫn bị lọc.
 *  Phép kiểm tĩnh trong key-api.tinh.test.ts cấm dựng kho khác. */
export function khoSach(kho: KhoThuan, sach: (s: string) => boolean): KhoThuan {
  return {
    get: (k) => kho.get(k),
    set: (k, v) => {
      if (!sach(k)) return Promise.reject(new Error('khoa_khong_sach'))
      const y = locSach(jsonThuan(v), sach)
      return kho.set(k, y === undefined ? null : y)
    }
  }
}
