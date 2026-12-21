// Chép nguyên từ phien-cache 0.6.0 (hooks/logic.ts) ngày 15/12/2026; chỉ đổi đường import.
import type { Mode, Step, View } from './view'

export const MINUTE = 60_000
// Khoảng cách giữa hai lần làm ấm: chừa lề trước hạn 5 phút và 1 giờ.
export const INTERVAL: Record<Mode, number> = { '5m': 4 * MINUTE, '1h': 55 * MINUTE }
// Trần ngắn: lượt gửi lúc vắng mặt càng ít càng tốt.
export const MAX_CHOICES: Record<Mode, number[]> = { '5m': [15, 30], '1h': [60, 120, 240] }
export const CTX_CHOICES = [100_000, 50_000, 0]
export const TTL = { '5m': 5 * MINUTE, '1h': 60 * MINUTE }

export const START: View = {
  isOn: false,
  mode: '1h',
  max5m: 30,
  max1h: 120,
  minCtx: 100_000,
  now: 0,
  fails: 0,
  isPaused: false,
  parts: [],
  limits: [],
  model: '',
  sessionId: '',
  tab: 'steps',
  prompts: [],
  steps: [],
  tools: {},
  pings: [],
  isExpanded: false,
  isNaming: false,
  nameNote: '',
}

export type Plan = { isDue: boolean; reason: string; nextAt?: number }

/** Cài đặt lưu từ bản trước có thể vượt trần mới: đưa về mặc định. */
export function clampSaved(saved: Partial<View>): Partial<View> {
  const out = { ...saved }
  if (out.max5m !== undefined && !MAX_CHOICES['5m'].includes(out.max5m)) out.max5m = START.max5m
  if (out.max1h !== undefined && !MAX_CHOICES['1h'].includes(out.max1h)) out.max1h = START.max1h

  return out
}

/** Đã có lần tự kiểm đạt cho đúng loại cache đang dùng. */
export function isTrusted(v: View): boolean {
  return v.proof?.isOk === true && v.proof.ttl === v.cache?.ttl
}

/** Đã làm ấm sau tin thật gần nhất mà chưa biết việc đó có gia hạn cache hay không. */
export function isUnsure(v: View): boolean {
  return !isTrusted(v) && v.lastPingAt !== undefined && v.lastRealAt !== undefined && v.lastPingAt > v.lastRealAt
}

/**
 * Lúc cache hết hạn. Chỉ tính cả lần làm ấm khi đã tự kiểm đạt; chưa kiểm thì tính từ
 * tin thật, để không bao giờ gửi lượt làm ấm vào một cache có thể đã chết.
 */
export function expiry(v: View): number | undefined {
  if (!v.cache) return undefined
  const touched = isTrusted(v) ? Math.max(v.lastRealAt ?? 0, v.lastPingAt ?? 0) : (v.lastRealAt ?? 0)
  // Ưu tiên hạn chính xác do `prompt_cache.expires_at` cung cấp (học claude-dashboard, Item 50) nếu còn mới hơn lần chạm cuối.
  if (v.cache.expiresAt !== undefined && Number.isFinite(v.cache.expiresAt) && v.cache.expiresAt >= touched) {
    return v.cache.expiresAt
  }

  return touched > 0 ? touched + TTL[v.cache.ttl] : v.cache.expiresAt
}

/** Còn gửi được không: cache phải còn sống, nếu không lệnh làm ấm sẽ ghi lại cả phiên. */
export function blocker(v: View, now: number): string | undefined {
  const end = expiry(v)
  if (v.isPaused) return 'vừa nén hội thoại hoặc đổi model, chờ tin kế tiếp'
  if (end === undefined) return 'chưa biết cache, chờ một tin trả lời'
  if (now >= end) return 'cache đã hết hạn, không gửi (gửi sẽ tốn ghi lại)'
  if ((v.inFlightUntil ?? 0) > now) return 'đang gửi'

  return undefined
}

/** Lần tự kiểm cho đúng loại cache đang dùng đã cho thấy làm ấm không giữ được cache. */
export function isFailed(v: View): boolean {
  return v.proof?.isOk === false && v.proof.ttl === v.cache?.ttl
}

/**
 * Bấm tay "Làm ấm" lúc này có tác dụng không: một nguồn cho cả nút ở "Nên làm gì" và ở Cài đặt.
 * Ngoài `blocker`:
 * - chưa tự kiểm đạt mà đã làm ấm sau tin cuối: lượt nữa không giữ thêm được gì, chỉ tốn hạn mức;
 * - tự kiểm cho loại cache này đã hỏng;
 * - cache còn quá nửa đời: làm ấm lúc này chỉ đẩy hạn thêm ít, mỗi lần bấm vẫn tốn một lượt.
 * Ý kiến ngoài và phản biện 02/12/2026: trước đây nút vẫn hiện nên bấm lặp được.
 */
export function warmBlock(v: View, now: number): string | undefined {
  if (isUnsure(v)) return 'đã làm ấm 1 lần sau tin cuối, chờ tin kế tiếp kiểm chứng'
  const blocked = blocker(v, now)
  if (blocked) return blocked
  if (isFailed(v)) return 'lần tự kiểm cho thấy làm ấm không giữ được cache'
  const end = expiry(v)!
  if (v.cache && end - now > TTL[v.cache.ttl] / 2) return 'cache còn hơn nửa thời gian, chưa cần làm ấm'

  return undefined
}

export function plan(v: View, now: number, isBusy: boolean): Plan {
  const no = (reason: string): Plan => ({ isDue: false, reason })
  if (!v.isOn) return no('tự làm ấm đang tắt')
  if (isBusy) return no('phiên đang chạy')
  // Xét trước `blocker`: hết hạn tính từ tin thật nhưng đã làm ấm thì là "chưa rõ", không phải "hết hạn".
  if (isUnsure(v)) return no('đã làm ấm 1 lần; chưa tự kiểm đạt nên không gửi tiếp')
  const blocked = blocker(v, now)
  if (blocked) return no(blocked)
  if (v.lastRealAt === undefined) return no('chờ một tin trả lời')
  if (isFailed(v)) return no('lần tự kiểm cho thấy làm ấm không giữ được cache')
  // Chu kỳ phải khớp loại cache thật: lệch thì gửi thừa (1 giờ mà chọn 5 phút) hoặc vô ích.
  if (v.cache && v.mode !== v.cache.ttl) return no('loại cache đã chọn khác loại cache của phiên')
  const max = (v.mode === '5m' ? v.max5m : v.max1h) * MINUTE
  const nextAt = Math.max(v.lastRealAt, v.lastPingAt ?? 0) + INTERVAL[v.mode]
  if (nextAt - v.lastRealAt > max || now - v.lastRealAt > max) return no('đã đủ thời gian nghỉ tối đa, ngừng làm ấm')
  if ((v.ctxTokens ?? 0) < v.minCtx) return no('ngữ cảnh dưới ngưỡng, không đáng làm ấm')
  // Lỗi tạm thời: thử lại sau 1 phút, không dồn dập.
  if (v.lastTryAt !== undefined && now - v.lastTryAt < MINUTE) return no('chờ thử lại')
  if (now < nextAt) return { isDue: false, reason: 'chờ đến giờ', nextAt }

  return { isDue: true, reason: 'đến giờ làm ấm', nextAt }
}

/** Đạt khi ít nhất 80% đầu vào được đọc từ cache. */
export function isHit(read: number, write: number, input: number): boolean {
  const all = read + write + input

  return all > 0 && read / all >= 0.8
}

/**
 * Tin thật này có kiểm được tác dụng làm ấm không: đã quá hạn (thêm 1 phút lề) tính từ
 * tin thật trước, nhưng còn trong hạn tính từ lần làm ấm.
 */
export function isProofStep(v: View, at: number): boolean {
  if (!v.cache || v.isPaused || v.lastPingAt === undefined || v.lastRealAt === undefined) return false

  return at - v.lastRealAt > TTL[v.cache.ttl] + MINUTE && at - v.lastPingAt < TTL[v.cache.ttl]
}

/**
 * Còn giữ được hội thoại khi đọc lại ít nhất 90% đầu vào của tin thật trước. Phần lời hệ
 * thống và công cụ có thể còn ấm riêng, nên ngưỡng thấp hơn sẽ báo đạt nhầm.
 */
export function isKept(read: number, before: number | undefined, write: number, input: number): boolean {
  return before ? read >= 0.9 * before : isHit(read, write, input)
}

/** Trượt cache mà engine chỉ ra nguyên nhân khác hết hạn thì không đổ cho việc làm ấm. */
export function isOtherCause(causes: string[] | undefined): boolean {
  return causes?.some(c => !c.startsWith('ttl_expired')) ?? false
}

export function warning(v: View): string | undefined {
  if (isFailed(v)) return 'lần tự kiểm gần nhất cho thấy làm ấm KHÔNG giữ được cache. Không nên bật.'
  if (!v.cache) return undefined
  if (v.mode === '5m' && v.cache.ttl === '1h') return 'cache phiên này sống 1 giờ: hãy chọn "1 giờ"; để 5 phút thì sẽ không gửi.'
  if (v.mode === '1h' && v.cache.ttl === '5m') return 'cache phiên này chỉ sống 5 phút: hãy chọn "5 phút"; để 1 giờ thì sẽ không gửi.'

  return undefined
}

/**
 * Số thứ tự trong cả phiên của bước ở vị trí `i` (`-1`: chưa có bước nào, ra 0). Danh sách chỉ
 * giữ 200 bước cuối, nên dùng số lưu trong bước; dữ liệu cũ không có số thì theo vị trí.
 */
export function stepNo(steps: Step[], i: number): number {
  return i < 0 ? 0 : (steps[i]?.n ?? i + 1)
}

export const hitRate = (steps: Step[]): number => {
  const all = steps.reduce((s, x) => s + x.read + x.write + x.input, 0)

  return all > 0 ? steps.reduce((s, x) => s + x.read, 0) / all : 0
}
