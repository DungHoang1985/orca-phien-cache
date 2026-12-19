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

/** Loại hiện trên bảng: khuyến mại có hạn mà trong `expires` có ngày (YYYY-MM-DD) đã qua → «khuyến mại đã hết», kể cả khi
 *  ngày kiểm còn mới (hết hạn được ưu tiên). `expires` chỉ là lời mô tả thì giữ loại gốc. */
export function loaiHienThi(m: Pick<MucKm, 'kind' | 'expires'>, now: number): LoaiKm {
  if (m.kind !== 'limited_promotion' || !m.expires) return m.kind
  const ngay = (m.expires.match(/\b\d{4}-\d{2}-\d{2}\b/g) ?? []).map(ngayThat).filter((t): t is number => t !== null)
  return ngay.length && Math.max(...ngay) + 86_400_000 <= now ? 'expired_promotion' : m.kind
}
