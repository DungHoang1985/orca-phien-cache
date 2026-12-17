// Lớp che (THIET-KE.md §6.4): 1) so khớp chính xác mọi key đã lưu và token nội bộ đang giữ;
// 2) riêng log, storage và panel chạy thêm bảng PATTERNS.
// PATTERNS chép/chỉnh từ FreeLLMAPI (MIT, © 2026 Tashfeen Ahmed), server/src/lib/log-redaction.ts@294c23f (dòng 31–84).
// maskKey KHÔNG chép nguyên server/src/lib/crypto.ts@294c23f (bản gốc lộ 4 ký tự đầu): chỉ hiện `…` + 4 ký tự cuối.

export const DA_CHE = '[da-che]'
const REDACTED = '[redacted-key]'

/** Che key cho giao diện: key > 12 ký tự hiện `…abcd`; ngắn hơn hiện `****`. */
export function maskKey(key: string): string {
  if (typeof key !== 'string' || key.length <= 12) return '****'
  return '…' + key.slice(-4)
}

/** Bí mật ngắn hơn mức này không đưa vào so khớp (tránh phá chữ thường); key và token thật đều dài hơn. */
export const DO_DAI_TOI_THIEU = 8
/** Độ dài mảnh bí mật coi là lộ (Codex vòng 1, điểm 1). */
export const MANH = 8

const PATTERNS: Array<[RegExp, string]> = [
  [/\bsk-[A-Za-z0-9_\-/+=]{8,}/g, REDACTED],
  [/\bsk_[A-Za-z0-9_\-]{8,}/g, REDACTED],
  [/\bgsk_[A-Za-z0-9_\-]{8,}/g, REDACTED],
  [/\bcsk-[A-Za-z0-9_\-]{8,}/g, REDACTED],
  [/\bnvapi-[A-Za-z0-9_\-]{8,}/g, REDACTED],
  [/\bAIza[0-9A-Za-z_\-]{20,}/g, REDACTED],
  [/\bgithub_pat_[A-Za-z0-9_]{20,}/g, REDACTED],
  [/\bghp_[A-Za-z0-9]{20,}/g, REDACTED],
  [/\bhf_[A-Za-z0-9]{16,}/g, REDACTED],
  [/\bBearer\s+(?!\[redacted)[A-Za-z0-9._~+/\-]+=*/gi, 'Bearer [redacted]'],
  [/(\bx-goog-api-key\b["']?\s*[:=]\s*["']?)(?!\[redacted)[^"',\s}\]&]+/gi, `$1${REDACTED}`],
  [/(\bx-api-key\b["']?\s*[:=]\s*["']?)(?!\[redacted)[^"',\s}\]&]+/gi, `$1${REDACTED}`],
  [
    /(["']?\b(?:api[_-]?key|access[_-]?token|refresh[_-]?token|auth[_-]?token|token|secret|password|encryption[_-]?key|key)\b["']?\s*[:=]\s*["']?)(?!\[redacted)([^"',\s}\]&]{6,})/gi,
    `$1${REDACTED}`
  ],
  [/\b[A-Za-z0-9_-]{16,}\.[A-Za-z0-9_-]{16,}\.[A-Za-z0-9_-]{16,}\b/g, '[redacted-token]'],
  [/\b[A-Za-z0-9]{24,}\.[A-Za-z0-9_\-]{16,}\b/g, '[redacted-token]'],
  [/\b(?!([A-Za-z0-9])\1{31})[A-Za-z0-9]{32,}\b/g, '[redacted-token]']
]

export function chayPatterns(s: string): string {
  let out = s
  for (const [re, thay] of PATTERNS) out = out.replace(re, thay)
  return out
}

/** Tập bí mật đang giữ trong bộ nhớ (key đã lưu + token nội bộ). Một bản dùng chung toàn worker. */
export class BoChe {
  private bm = new Set<string>()
  private ds: string[] = []

  them(s: string | null | undefined): void {
    if (typeof s !== 'string' || s.length < DO_DAI_TOI_THIEU || this.bm.has(s)) return
    this.bm.add(s)
    this.sap()
  }
  bo(s: string | null | undefined): void {
    if (typeof s === 'string' && this.bm.delete(s)) this.sap()
  }
  private manh = new Set<string>()
  /** Tăng mỗi lần danh sách bí mật đổi: kho ghi (json-thuan.ts khoSach) dựa vào đây để quét lại. */
  phienBan = 0
  private sap(): void {
    this.phienBan++
    this.ds = [...this.bm].sort((a, b) => b.length - a.length)
    this.manh = new Set()
    this.manhThuong = new Set()
    for (const b of this.ds)
      for (let i = 0; i + MANH <= b.length; i++) {
        this.manh.add(b.slice(i, i + MANH))
        this.manhThuong.add(b.slice(i, i + MANH).toLowerCase())
      }
  }
  private manhThuong = new Set<string>()
  /** Như coManh nhưng không phân biệt hoa thường (tên miền bị hạ chữ thường). */
  coManhThuong(s: string): boolean {
    if (typeof s !== 'string') return false
    const t = s.toLowerCase()
    for (let i = 0; i + MANH <= t.length; i++) if (this.manhThuong.has(t.slice(i, i + MANH))) return true
    return false
  }
  /** Có chứa một mảnh ≥ 8 ký tự liền của bí mật nào đang giữ không (cho mọi trường tự nhập: nhãn, dự án, model…). */
  coManh(s: string): boolean {
    if (typeof s !== 'string') return false
    for (let i = 0; i + MANH <= s.length; i++) if (this.manh.has(s.slice(i, i + MANH))) return true
    return false
  }
  /** Độ dài bí mật dài nhất (gồm cả token nội bộ), để giữ phần đuôi khi che luồng. */
  get daiNhat(): number {
    return this.ds[0]?.length ?? 0
  }
  /** Lớp 1: thay mọi bí mật bằng so khớp chính xác. Dùng cho mọi chuỗi trả khách. */
  chinhXac(s: string): string {
    let out = s
    for (const b of this.ds) if (out.includes(b)) out = out.split(b).join(DA_CHE)
    return out
  }
  /** Lớp 1 + lớp 2 (PATTERNS): cho log, storage và panel. Không dùng cho nội dung trả khách. */
  day(s: string): string {
    return chayPatterns(this.chinhXac(s))
  }
  /** Có chứa bí mật nào không (dùng trong kiểm nhãn). */
  coBiMat(s: string): boolean {
    return this.ds.some((b) => s.includes(b))
  }
  /** Bộ che cho một dòng văn bản bị chia nhiều đoạn (SSE). */
  luong(): CheLuong {
    return new CheLuong(this)
  }
}

/** Che một dòng văn bản bị chia qua nhiều sự kiện: giữ lại đuôi dài bằng bí mật dài nhất trừ 1. */
export class CheLuong {
  private giu = ''
  constructor(private bo: BoChe) {}
  day(doan: string): string {
    const gop = this.bo.chinhXac(this.giu + doan)
    const n = Math.max(0, this.bo.daiNhat - 1)
    if (gop.length <= n) {
      this.giu = gop
      return ''
    }
    this.giu = n ? gop.slice(gop.length - n) : ''
    return n ? gop.slice(0, gop.length - n) : gop
  }
  xa(): string {
    const r = this.bo.chinhXac(this.giu)
    this.giu = ''
    return r
  }
  get conGiu(): boolean {
    return this.giu.length > 0
  }
}
