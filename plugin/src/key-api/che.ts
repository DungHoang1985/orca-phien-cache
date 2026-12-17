// Lớp che (THIET-KE.md §6.4, đổi ở lần 5 theo NGUYEN-NHAN-GOC.md): 1) mảnh ≥ 8 ký tự, không phân biệt hoa thường,
// của mọi key đã nhận và token nội bộ (trừ mảnh của từ công khai); 2) riêng log chạy thêm bảng PATTERNS.
// PATTERNS chép/chỉnh từ FreeLLMAPI (MIT, © 2026 Tashfeen Ahmed), server/src/lib/log-redaction.ts@294c23f (dòng 31–84).
// maskKey KHÔNG chép nguyên server/src/lib/crypto.ts@294c23f (bản gốc lộ 4 ký tự đầu): chỉ hiện `…` + 4 ký tự cuối.

import { TU_CONG_KHAI } from './tu-cong-khai'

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

/** Hạ chữ thường CHỈ chữ ASCII: giữ nguyên độ dài chuỗi để vị trí mảnh khớp vị trí trong chuỗi gốc
 *  (`toLowerCase` của Unicode có thể đổi độ dài, vd. «İ»). Key và token đều là ASCII in được. */
export const haThuong = (s: string) => s.replace(/[A-Z]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 32))

/** Mảnh 8 ký tự của các từ công khai (tu-cong-khai.ts): không phải bí mật, không đưa vào so khớp. */
const MANH_CONG_KHAI = new Set(TU_CONG_KHAI.flatMap((w) => Array.from({ length: Math.max(0, w.length - 7) }, (_, i) => w.slice(i, i + 8))))

/** Mọi mảnh MANH ký tự (chữ thường ASCII) của một bí mật, trừ mảnh nằm trọn trong một từ công khai. */
export function manhCua(b: string): Set<string> {
  const t = haThuong(b)
  const ra = new Set<string>()
  for (let i = 0; i + MANH <= t.length; i++) {
    const m = t.slice(i, i + MANH)
    if (!MANH_CONG_KHAI.has(m)) ra.add(m)
  }
  return ra
}

/** Chuỗi có chứa mảnh nào trong tập không (không phân biệt hoa thường). */
export function coManhTrong(s: string, manh: Set<string>): boolean {
  if (typeof s !== 'string' || !manh.size) return false
  const t = haThuong(s)
  for (let i = 0; i + MANH <= t.length; i++) if (manh.has(t.slice(i, i + MANH))) return true
  return false
}

/** Đánh dấu mọi vị trí của `s` nằm trong một mảnh bí mật; thay mỗi đoạn liền bị đánh dấu bằng DA_CHE.
 *  `tu`: chỉ trả phần từ vị trí này (phần trước là ngữ cảnh đã gửi). */
function cheDoan(s: string, manh: Set<string>, tu = 0, den = s.length): string {
  const t = haThuong(s)
  const dau = new Uint8Array(s.length)
  for (let i = 0; i + MANH <= t.length; i++) if (manh.has(t.slice(i, i + MANH))) dau.fill(1, i, i + MANH)
  let out = ''
  for (let i = tu; i < den; i++) {
    if (!dau[i]) out += s[i]
    // Đầu một đoạn bị che (vị trí trước nằm trong ngữ cảnh đã gửi mà cũng bị che: đã gửi DA_CHE rồi).
    else if (i === 0 || !dau[i - 1]) out += DA_CHE
  }
  return out
}

/** Tập bí mật đang giữ trong bộ nhớ (key đã nhận + token nội bộ). Một bản dùng chung toàn worker.
 *  Mọi phép so là theo MẢNH ≥ 8 ký tự, không phân biệt hoa thường (NGUYEN-NHAN-GOC.md §3). */
export class BoChe {
  private bm = new Set<string>()
  private manh = new Set<string>()

  them(s: string | null | undefined): void {
    if (typeof s !== 'string' || s.length < DO_DAI_TOI_THIEU || this.bm.has(s)) return
    this.bm.add(s)
    this.sap()
  }
  bo(s: string | null | undefined): void {
    if (typeof s === 'string' && this.bm.delete(s)) this.sap()
  }
  private sap(): void {
    this.manh = new Set()
    for (const b of this.bm) for (const m of manhCua(b)) this.manh.add(m)
  }
  /** Có chứa một mảnh ≥ 8 ký tự liền (không phân biệt hoa thường) của bí mật nào đang giữ không. */
  coManh(s: string): boolean {
    return coManhTrong(s, this.manh)
  }
  /** Thay mọi đoạn thuộc mảnh bí mật bằng `[da-che]`. Dùng cho mọi chuỗi trả khách HTTP và log. */
  che(s: string): string {
    return this.manh.size ? cheDoan(s, this.manh) : s
  }
  /** Lớp mảnh + PATTERNS: cho log. Không dùng cho nội dung trả khách. */
  day(s: string): string {
    return chayPatterns(this.che(s))
  }
  /** Bộ che cho một dòng văn bản bị chia nhiều đoạn (SSE). */
  luong(): CheLuong {
    return new CheLuong(this)
  }
  /** Tập mảnh hiện hành (cho CheLuong). */
  manhHienTai(): Set<string> {
    return this.manh
  }
}

/**
 * Che một dòng văn bản bị chia qua nhiều sự kiện. Vị trí p chỉ xác định được khi mọi mảnh phủ p đã đủ ký tự:
 * mảnh bắt đầu từ p−7 tới p, nên GIỮ LẠI 7 ký tự cuối chưa gửi, và giữ thêm 7 ký tự NGỮ CẢNH đã gửi để mảnh
 * bắt đầu trong phần đã gửi vẫn phủ được phần đang giữ.
 */
export class CheLuong {
  private ngu = '' // ngữ cảnh đã gửi (≤ MANH-1 ký tự)
  private giu = '' // chưa gửi
  constructor(private bo: BoChe) {}
  day(doan: string): string {
    const gop = this.ngu + this.giu + doan
    const n = MANH - 1
    const tu = this.ngu.length
    if (gop.length - tu <= n) {
      this.giu = gop.slice(tu)
      return ''
    }
    let den = gop.length - n
    // Không cắt đôi một cặp surrogate UTF-16 (khách sẽ nhận nửa ký tự).
    if (/[\uD800-\uDBFF]/.test(gop[den - 1])) den--
    if (den <= tu) {
      this.giu = gop.slice(tu)
      return ''
    }
    const ra = cheDoan(gop, this.bo.manhHienTai(), tu, den)
    this.ngu = gop.slice(Math.max(0, den - n), den)
    this.giu = gop.slice(den)
    return ra
  }
  xa(): string {
    const gop = this.ngu + this.giu
    const r = cheDoan(gop, this.bo.manhHienTai(), this.ngu.length)
    this.ngu = ''
    this.giu = ''
    return r
  }
  get conGiu(): boolean {
    return this.giu.length > 0
  }
}
