// Định dạng số, tách từ phien-cache 0.6.0 (hooks/charts.ts) ngày 15/12/2026.
// Phần vẽ SVG không chép: Orca không nhận SVG trong bảng components (đo ở GĐ0).

/** Số kiểu Việt Nam: dấu phẩy thập phân. */
export const dec = (n: number, places: number) => n.toFixed(places).replace('.', ',')

export const k = (n: number) =>
  !Number.isFinite(n) ? '—' : n >= 999_950 ? `${dec(n / 1e6, 2)}M` : n >= 999.5 ? `${dec(n / 1000, 1)}K` : `${Math.round(n)}`

/**
 * Đô la: đúng 0 là "$0"; dương dưới 0,05 xu là "< $0,001"; từ $1 (kể cả 0,9995 làm tròn lên) hai số lẻ,
 * dưới $1 ba số lẻ; số âm có dấu trừ.
 */
export const usd = (n: number) => {
  if (!Number.isFinite(n)) return '—'
  if (n === 0) return '$0'
  const a = Math.abs(n)
  if (n > 0 && a < 0.0005) return '< $0,001'

  return `${n < 0 ? '−' : ''}$${dec(a, a >= 0.9995 ? 2 : 3)}`
}
