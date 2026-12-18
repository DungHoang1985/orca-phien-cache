// Kiểu và luật hiện dữ liệu «API miễn phí / khuyến mại» (khuyen-mai-du-lieu.ts, sinh bởi cong-cu/cap_nhat_khuyen_mai.py).
// Mã thuần, không nhập `node:` (bảng dùng).

export type LoaiKm = 'free_ongoing' | 'one_time_credit' | 'limited_promotion' | 'expired_promotion' | 'no_free_tier'

export type MucKm = {
  provider: string
  kind: LoaiKm | string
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

/** Số ngày từ lúc kiểm tới `now`; null nếu ngày kiểm hỏng (coi như cần cập nhật). */
export function tuoiNgay(checkedAt: string, now: number): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(checkedAt)) return null
  const t = Date.parse(`${checkedAt}T00:00:00Z`)
  return Number.isFinite(t) ? Math.floor((now - t) / 86_400_000) : null
}

export function canCapNhat(checkedAt: string, now: number): boolean {
  const n = tuoiNgay(checkedAt, now)
  return n === null || n > KM_CU_SAU_NGAY
}
