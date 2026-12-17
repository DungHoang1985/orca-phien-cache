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

/** Chữ thay cho một chuỗi bị lọc (cùng chữ kho-key.ts dùng cho nhãn/dự án bị che). */
export const DA_CHE = 'da-che'

/**
 * HÀM LỌC CUỐI ở điểm ra (Codex xác nhận hẹp lần 3, lỗi lọt key lần thứ 4: thôi vá từng đường).
 * Mọi giá trị ghi storage và mọi dữ liệu trả bảng của Key API đi qua đây; `sach` hỏi danh sách bí mật
 * HIỆN HÀNH ngay lúc gọi (không dùng bản chụp), so mảnh không phân biệt hoa thường.
 * - chuỗi không sạch → `da-che` (giữ đủ trường của một mục: tin, metadata key);
 * - khóa đối tượng không sạch → bỏ mục đó (tên model, khóa trạng thái nghỉ…);
 * - phần tử chuỗi của mảng không sạch → bỏ (goChan, danh sách model id);
 * - phần tử khác: lọc đệ quy. Số, boolean, null giữ nguyên.
 */
export function locRa(v: unknown, sach: (s: string) => boolean): unknown {
  if (typeof v === 'string') return sach(v) ? v : DA_CHE
  if (Array.isArray(v)) return v.filter((x) => typeof x !== 'string' || sach(x)).map((x) => locRa(x, sach))
  if (v && typeof v === 'object') {
    const ra: Record<string, unknown> = {}
    for (const [k, x] of Object.entries(v)) if (sach(k)) ra[k] = locRa(x, sach)
    return ra
  }
  return v
}

type KhoGoc = KhoThuan & { keys(): Promise<string[]> }
export type KhoRa = KhoThuan & { quetLai(): Promise<void> }

/**
 * Kho ghi DUY NHẤT của worker Key API (kể cả danh mục key của kho-key.ts). Mọi lần ghi:
 *  1. xếp hàng tuần tự (không hai lần ghi chạy xen nhau);
 *  2. nếu danh sách bí mật đã đổi từ lần quét trước (`phienBan`), quét lại mọi khóa `keyApi.*` đã lưu;
 *  3. lọc giá trị bằng `locRa` NGAY lúc ghi; ghi xong mà danh sách bí mật đã đổi giữa chừng (key thêm trong
 *     lúc storage.set đang chạy) thì lọc lại và ghi lại.
 * `quetLai()` để worker gọi ngay sau khi thêm key.
 */
export function khoSach(kho: KhoGoc, sach: (s: string) => boolean, phienBan: () => number = () => 0, tienTo = 'keyApi.'): KhoRa {
  let hang: Promise<unknown> = Promise.resolve()
  let daQuet = phienBan()
  const xep = <T>(f: () => Promise<T>): Promise<T> => {
    const v = hang.then(f)
    hang = v.catch(() => {})
    return v
  }
  const ghi = async (k: string, v: unknown) => {
    for (let lan = 0; lan < 5; lan++) {
      const pb = phienBan()
      await kho.set(k, locRa(v, sach))
      if (phienBan() === pb) return
    }
  }
  // Chỉ đánh dấu đã quét khi quét TRỌN; lỗi giữa chừng thì lần ghi sau quét lại.
  const quet = async () => {
    const pb = phienBan()
    for (const k of await kho.keys()) {
      if (!k.startsWith(tienTo)) continue
      const v = await kho.get(k)
      if (JSON.stringify(locRa(v, sach)) !== JSON.stringify(v)) await ghi(k, v)
    }
    daQuet = pb
  }
  return {
    get: (k) => kho.get(k),
    set: (k, v) => {
      // Chỉ khóa `keyApi.*` (đúng phạm vi quét lại) và khóa sạch.
      if (!k.startsWith(tienTo) || !sach(k)) return Promise.reject(new Error('khoa_khong_hop_le'))
      const j = jsonThuan(v) ?? null
      return xep(async () => {
        // Quét lỗi không được làm mất lần ghi này (vd. danh mục key ngay sau khi thêm key).
        if (phienBan() !== daQuet) await quet().catch(() => {})
        await ghi(k, j)
      })
    },
    quetLai: () => xep(quet)
  }
}
