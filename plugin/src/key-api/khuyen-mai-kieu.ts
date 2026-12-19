// Kiểu và luật hiện dữ liệu «API miễn phí / khuyến mại» (khuyen-mai-du-lieu.ts, sinh bởi cong-cu/cap_nhat_khuyen_mai.py).
// Mã thuần, không nhập `node:` (bảng dùng).

export type LoaiKm = 'free_ongoing' | 'one_time_credit' | 'limited_promotion' | 'expired_promotion' | 'no_free_tier'

export type MucKm = {
  provider: string
  kind: LoaiKm
  limits: string
  signup_requirements: string
  best_models: string[]
  expires: string | null
  signup_url: string
  source_url: string
  /** Ngày kiểm, YYYY-MM-DD. */
  checked_at: string
}

export const LOAI_KM_CHU: Record<string, string> = {
  free_ongoing: 'miễn phí lâu dài',
  one_time_credit: 'tín dụng tặng một lần',
  limited_promotion: 'khuyến mại có hạn',
  expired_promotion: 'khuyến mại đã hết',
  no_free_tier: 'không còn miễn phí'
}

/** Dữ liệu cũ hơn mức này thì ghi rõ «cần cập nhật». */
export const KM_CU_SAU_NGAY = 14

/** Ngày lịch THẬT dạng YYYY-MM-DD → mốc 0 giờ UTC; null nếu sai dạng hay không có ngày đó (2026-02-30). */
function ngayThat(s: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return null
  const t = Date.parse(`${s}T00:00:00Z`)
  return Number.isFinite(t) && new Date(t).toISOString().slice(0, 10) === s ? t : null
}

/** Số ngày từ lúc kiểm tới `now`; null nếu ngày kiểm hỏng (coi như cần cập nhật). */
export function tuoiNgay(checkedAt: string, now: number): number | null {
  const t = ngayThat(checkedAt)
  return t === null ? null : Math.floor((now - t) / 86_400_000)
}

/** Cần cập nhật: ngày kiểm hỏng, cũ quá KM_CU_SAU_NGAY, hoặc ở TƯƠNG LAI (quá một ngày lệch múi giờ: dữ liệu sai, không
 *  coi là mới — kiểm mù PR #8, NHẸ). */
export function canCapNhat(checkedAt: string, now: number): boolean {
  const n = tuoiNgay(checkedAt, now)
  return n === null || n > KM_CU_SAU_NGAY || n < -1
}

/** Hạn TUYỆT ĐỐI rõ nghĩa trong `expires`: chuỗi BẮT ĐẦU bằng ngày (`2026-12-15 23:59 giờ Pacific`), hay «đến / hết hạn /
 *  until / expires» + ngày. Ngày nằm giữa lời mô tả (`30 days from 2026-12-10`: ngày BẮT ĐẦU kèm thời lượng) không phải
 *  hạn: null (xác nhận hẹp PR #8, A7 — lấy ngày lớn nhất bất kỳ từng báo hết hạn khi còn hạn). */
export function hanTuyetDoi(expires: string): number | null {
  // Khoảng ngày «D1 to D2» / «D1 – D2» / «D1 đến D2»: hạn là ngày KẾT THÚC (xác nhận hẹp PR #8 lượt 2, A7).
  const k = /^\s*(\d{4}-\d{2}-\d{2})\s*(?:to|until|through|đến|tới|–|—|-)\s*(\d{4}-\d{2}-\d{2})\b/iu.exec(expires)
  if (k) return ngayThat(k[2])
  // Ngày là MỐC BẮT ĐẦU (start, from, kể từ, bắt đầu, valid for…, sau khi…): mô tả mơ hồ → không phải hạn, giữ loại gốc.
  if (/\b(?:start|starts|started|from|valid for|after)\b|bắt đầu|kể từ|từ ngày|sau khi|trong \d+ ngày/iu.test(expires)) return null
  const m = /^\s*(?:(?:đến|hết hạn|until|expires?)\s*:?\s*)?(\d{4}-\d{2}-\d{2})\b/iu.exec(expires)
  return m ? ngayThat(m[1]) : null
}

/** Loại hiện trên bảng: khuyến mại có hạn mà hạn tuyệt đối (`hanTuyetDoi`) đã qua → «khuyến mại đã hết», kể cả khi ngày
 *  kiểm còn mới (hết hạn được ưu tiên). `expires` chỉ là lời mô tả (thời lượng, mốc bắt đầu) thì giữ loại gốc. */
export function loaiHienThi(m: Pick<MucKm, 'kind' | 'expires'>, now: number): LoaiKm {
  if (m.kind !== 'limited_promotion' || !m.expires) return m.kind
  const han = hanTuyetDoi(m.expires)
  return han !== null && han + 86_400_000 <= now ? 'expired_promotion' : m.kind
}
