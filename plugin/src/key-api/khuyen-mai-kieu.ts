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

/** Một ngày, có thể kèm giờ (`T23:59`, ` 00:00`, `Z`). */
const NGAY_GIO = String.raw`(\d{4}-\d{2}-\d{2})(?!\d)(?:[T ]\d{1,2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?)?`
/** Dấu nối nói rõ «từ … tới …»: theo sau mà không phải ngày thì là khoảng mở/lạ. */
const NOI_KHOANG = String.raw`(?:(?:to|until|through|đến hết ngày|đến hết|đến ngày|đến|tới)(?!\p{L})|~|〜|～|\.{2,}|…|→|->|=>)`
/** Gạch cũng nối khoảng khi theo sau là ngày; theo sau là chữ thì chỉ là dấu câu. */
const GACH = String.raw`(?:–|—|-|\/)`
const DAU_CHUOI = new RegExp(String.raw`^(đến hết ngày|đến hết|đến ngày|đến|hết hạn|until|expires?(?: on)?)?\s*:?\s*${NGAY_GIO}`, 'iu')
const KHOANG = new RegExp(String.raw`^\s*(?:${NOI_KHOANG}|${GACH})\s*${NGAY_GIO}`, 'iu')
const KHOANG_MO = new RegExp(String.raw`^\s*${NOI_KHOANG}`, 'iu')
/** Gạch rồi tới chữ («2026-12-10 - TBD», «… / ongoing»): có thể là khoảng mở. */
const GACH_CHU = new RegExp(String.raw`^\s*${GACH}`, 'u')
/** Sau một khoảng đủ hai ngày, gạch chỉ tính là nối tiếp khi theo sau là chữ «chưa biết». */
const GACH_MO = new RegExp(String.raw`^\s*${GACH}\s*(?:tbd|tba|ongoing|present|nay|còn mở)(?![\p{L}\d])`, 'iu')
const MOC_BAT_DAU = /\b(?:start|starts|started|from|valid for|after)\b|bắt đầu|kể từ|từ ngày|sau khi|trong \d+ ngày/iu

/** Hạn TUYỆT ĐỐI rõ nghĩa trong `expires`: chuỗi BẮT ĐẦU bằng ngày (`2026-12-15 23:59 giờ Pacific`), hay «đến / hết hạn /
 *  until / expires» + ngày; khoảng «D1 ~ D2», «D1..D2», «D1 đến hết D2»… thì hạn là D2. Ngày nằm giữa lời mô tả
 *  (`30 days from 2026-12-10`) không phải hạn (xác nhận hẹp PR #8, A7). Khoảng lạ hay có ngày MUỘN hơn ở chỗ khác:
 *  null (chưa xác định — không báo «đã hết» khi có thể còn hạn). */
export function hanTuyetDoi(expires: string): number | null {
  const s = expires.trim()
  const dau = DAU_CHUOI.exec(s)
  if (!dau) return null
  const [doan, nhan, ngay] = dau
  const d1 = ngayThat(ngay)
  const sau = s.slice(doan.length)
  const k = KHOANG.exec(sau)
  if (k) {
    const d2 = ngayThat(k[1])
    const conLai = sau.slice(k[0].length)
    // Sau ngày cuối còn nối tiếp («..TBD», «~ ongoing»): khoảng mở, chưa xác định (kiểm mù PR #9, NHẸ).
    return d1 !== null && d2 !== null && d2 >= d1 && !KHOANG_MO.test(conLai) && !GACH_MO.test(conLai) && !coNgayMuonHon(conLai, d2) ? d2 : null
  }
  if (d1 === null || KHOANG_MO.test(sau) || coNgayMuonHon(sau, d1)) return null
  // Có nhãn «đến / until / hết hạn»: ngày đó là hạn. Không nhãn mà sau ngày là gạch nối sang chữ (khoảng mở) hay câu nói
  // tới mốc bắt đầu (ngày đầu là ngày BẮT ĐẦU): chưa xác định.
  return !nhan && (GACH_CHU.test(sau) || MOC_BAT_DAU.test(sau)) ? null : d1
}

const coNgayMuonHon = (chu: string, moc: number) => (chu.match(/\d{4}-\d{2}-\d{2}/g) ?? []).some((x) => (ngayThat(x) ?? Infinity) > moc)

/** Loại hiện trên bảng: khuyến mại có hạn mà hạn tuyệt đối (`hanTuyetDoi`) đã qua → «khuyến mại đã hết», kể cả khi ngày
 *  kiểm còn mới (hết hạn được ưu tiên). `expires` chỉ là lời mô tả (thời lượng, mốc bắt đầu) thì giữ loại gốc. */
export function loaiHienThi(m: Pick<MucKm, 'kind' | 'expires'>, now: number): LoaiKm {
  if (m.kind !== 'limited_promotion' || !m.expires) return m.kind
  const han = hanTuyetDoi(m.expires)
  return han !== null && han + 86_400_000 <= now ? 'expired_promotion' : m.kind
}
