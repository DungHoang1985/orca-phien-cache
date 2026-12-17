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
