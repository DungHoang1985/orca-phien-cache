// Chép nguyên từ phien-cache 0.6.0 (hooks/insights.ts) ngày 15/12/2026; chỉ đổi đường import.
// Trạng thái phiên dùng chung cho mọi phần của bảng, và "Nên làm gì". Hàm thuần.
//
// Bài học từ phản biện 02/12/2026: trạng thái cache từng được suy ra ở ba nơi (đồng hồ, ô nhỏ,
// "Nên làm gì"), mỗi nơi xét một tập điều kiện, nên có lúc đồng hồ báo xấu mà "Nên làm gì" nói
// "đang tốt". Từ nay chỉ `cacheNow` và `ctxLevel` quyết; phép kiểm ghép trong tests chặn lặp lại.
// Mọi số tiền là ước tính theo tỷ lệ giá Claude, suy từ chi phí các bước gần nhất (`unitPrice`).
import type { Step, View } from './view'
import { k, usd } from './dinh-dang'
import { TTL, expiry, hitRate, isTrusted, isUnsure, stepNo, warmBlock } from './logic'

export type Insight = { tone: 'error' | 'warning' | 'success'; title: string; detail?: string; action?: 'warm' }

/**
 * none: chưa có số liệu cache. reset: vừa nén hội thoại hoặc đổi model, tin kế tiếp chắc chắn ghi lại.
 * unknown: có cache nhưng không biết hạn. warm / low: còn hạn (low là dưới 1/4 thời gian).
 * unsure: đã làm ấm sau tin cuối, chưa kiểm chứng. cold: đã hết hạn.
 */
export type CacheKind = 'none' | 'reset' | 'unknown' | 'warm' | 'low' | 'unsure' | 'cold'
export type CacheNow = { kind: CacheKind; left: number; life: number; end?: number; cool: number }

export function cacheNow(v: View): CacheNow {
  const life = v.cache ? TTL[v.cache.ttl] : 0
  if (!v.cache) return { kind: 'none', left: 0, life, cool: 2 }
  if (v.isPaused) return { kind: 'reset', left: 0, life, cool: 2 }
  const end = expiry(v)
  if (end === undefined) return { kind: 'unknown', left: 0, life, cool: 2 }
  const left = end - v.now
  if (left > 0) return { kind: left / life <= 0.25 ? 'low' : 'warm', left, life, end, cool: 1 - left / life }
  if (isUnsure(v)) return { kind: 'unsure', left: 0, life, end, cool: 2 }

  return { kind: 'cold', left: 0, life, end, cool: 2 }
}

/**
 * Ngữ cảnh nặng chưa: theo phần trăm cửa sổ (từ 50% nên /compact, từ 75% nên mở phiên mới),
 * và theo cỡ tuyệt đối vì mỗi bước đọc lại toàn bộ (từ 250K nên /compact, từ 500K nên mở mới).
 */
export function ctxLevel(v: View): { level: 0 | 1 | 2; short: string; pct?: number } {
  const ctx = v.ctxTokens ?? 0
  const pct = v.ctxWindow ? ctx / v.ctxWindow : v.ctxPercent !== undefined ? v.ctxPercent / 100 : undefined
  let level: 0 | 1 | 2 = 0
  if (pct !== undefined && pct >= 0.75) level = 2
  else if (pct !== undefined && pct >= 0.5) level = 1
  if (ctx >= 500_000) level = 2
  else if (ctx >= 250_000 && level < 1) level = 1

  return { level, short: ['cứ tiếp tục', 'nên /compact', 'nên mở phiên mới'][level]!, pct }
}

const RANK = { error: 0, warning: 1, success: 2 } as const
const DAYS = ['Chủ nhật', 'thứ Hai', 'thứ Ba', 'thứ Tư', 'thứ Năm', 'thứ Sáu', 'thứ Bảy']
const CONVO = 'Hội thoại'

const pad = (n: number) => String(n).padStart(2, '0')
export const hourMinute = (ms: number) => {
  const d = new Date(ms)

  return `${pad(d.getHours())}:${pad(d.getMinutes())}`
}

/** Lúc đặt lại hạn mức, đọc thành lời: "lúc 21:00" trong 24 giờ tới, xa hơn thì "thứ Năm 08:00"; đã qua thì không nói. */
export function when(iso: string, now: number): string | undefined {
  const at = Date.parse(iso)
  if (!Number.isFinite(at) || at <= now) return undefined

  return at - now < 24 * 3_600_000 ? `lúc ${hourMinute(at)}` : `${DAYS[new Date(at).getDay()]} ${hourMinute(at)}`
}

/** Tên hạn mức cho người đọc; loại lạ không lộ mã tiếng Anh. */
export function limitName(kind: string): string {
  const names: Record<string, string> = {
    five_hour: '5 giờ',
    seven_day: '7 ngày',
    seven_day_opus: '7 ngày (Opus)',
    seven_day_sonnet: '7 ngày (Sonnet)',
    spend_limit: 'chi tiêu',
  }

  return names[kind] ?? 'khác'
}

/**
 * Giá một token đầu vào (USD), suy từ 5 bước có giá gần nhất của cùng model với bước cuối
 * (bước cũ không ghi model thì coi như cùng model). Vừa nén hoặc đổi model thì chưa biết giá
 * mới (model mới chỉ biết từ bước kế tiếp), nên không đoán: trả `undefined`, bảng không in số $.
 */
export function unitPrice(v: View): number | undefined {
  if (v.isPaused) return undefined
  const w = v.cache?.ttl === '1h' ? 2 : 1.25
  const model = v.steps.at(-1)?.model
  const priced = v.steps
    .filter(s => s.usd !== undefined && Number.isFinite(s.usd) && (s.model === undefined || s.model === model))
    .slice(-5)
  const money = priced.reduce((a, s) => a + (s.usd ?? 0), 0)
  const weight = priced.reduce((a, s) => a + s.input + s.write * w + s.read * 0.1 + s.output * 5, 0)

  return money > 0 && weight > 0 ? money / weight : undefined
}

/**
 * Tin kế tiếp, chỉ tính phần ngữ cảnh cũ (chưa gồm câu hỏi mới và phần Claude viết ra):
 * - warm: còn ấm, đọc lại `tokens` từ cache.
 * - cold: đã nguội, riêng tiền ghi lại `recache` token.
 * - extra: để nguội thì tốn thêm bao nhiêu, tính trên cùng `recache` token (đọc 0,1 thành ghi w).
 */
export function nextCost(v: View): { tokens: number; recache: number; warm?: number; cold?: number; extra?: number } {
  const unit = unitPrice(v)
  const tokens = v.ctxTokens ?? 0
  const recache = v.cache?.recacheTokens ?? tokens
  const w = v.cache?.ttl === '1h' ? 2 : 1.25

  return unit === undefined || tokens <= 0
    ? { tokens, recache }
    : { tokens, recache, warm: tokens * 0.1 * unit, cold: recache * w * unit, extra: recache * (w - 0.1) * unit }
}

/**
 * Bước trượt cache: không phải bước đầu (lần đầu luôn phải ghi), đầu vào từ 10K, đọc lại dưới 50%.
 * Một nguồn duy nhất cho dấu đỏ ở biểu đồ và ở "Hoạt động".
 */
export function isMissStep(s: Step, n: number): boolean {
  return n > 1 && s.input + s.read + s.write >= 10_000 && hitRate([s]) < 0.5
}

/**
 * Các bước tính tỷ lệ đọc cache: bỏ đúng bước #1 của phiên, không phải bước cũ nhất còn giữ
 * trong danh sách đã cắt. Một nguồn cho con số và đường nhỏ của ô "Đầu vào đọc từ cache"
 * (phản biện 0.5.2: đường nhỏ còn dùng slice(1) nên lệch với con số khi phiên dài).
 */
export function laterSteps(v: View): Step[] {
  return v.steps.filter((_, i) => stepNo(v.steps, i) > 1)
}

/**
 * Tỷ lệ đầu vào đọc từ cache, bỏ bước đầu. Một nguồn cho ô chỉ số và "Nên làm gì":
 * ý kiến ngoài 02/12/2026 chỉ ra ô tính cả bước đầu nên báo vàng trong khi "Nên làm gì" báo xanh.
 */
export function hitNow(v: View): { rate?: number; isGood: boolean } {
  const later = laterSteps(v)
  const rate = later.length > 0 ? hitRate(later) : undefined

  return { rate, isGood: rate === undefined || rate >= 0.8 }
}

const pctOf = (x: number) => `${Math.round(x * 100)}%`
const cap = (s: string) => s[0]!.toUpperCase() + s.slice(1)

export function insights(v: View): Insight[] {
  const out: Insight[] = []
  const now = cacheNow(v)
  const next = nextCost(v)
  const unit = unitPrice(v)
  const ctx = v.ctxTokens ?? 0
  const w = v.cache?.ttl === '1h' ? 2 : 1.25
  const convo = v.parts.find(p => p.name === CONVO)?.tokens

  // Cache. Số tiền đã nói ở khối cache phía trên; ở đây chỉ nói việc nên làm.
  if (now.kind === 'reset')
    out.push({
      tone: 'warning',
      title: 'Vừa nén hội thoại hoặc đổi model: tin kế tiếp sẽ ghi lại cache.',
      detail: 'Chỉ một lần; từ tin sau, cache lại được đọc lại rẻ như thường.',
    })
  if (now.kind === 'unsure')
    out.push({
      tone: 'warning',
      title: 'Chưa biết cache còn hay đã nguội.',
      detail: 'Đã làm ấm sau tin cuối nhưng chưa kiểm chứng lần làm ấm đó; tin kế tiếp sẽ cho biết.',
    })
  if (now.kind === 'cold') {
    const fixed = convo !== undefined ? Math.max(0, ctx - convo) : undefined
    out.push({
      tone: 'error',
      title: 'Cache đã nguội: tin kế tiếp sẽ ghi lại cache.',
      detail:
        ctx > 0 && fixed !== undefined && fixed < next.recache
          ? `Nếu sắp làm việc khác hẳn: phiên mới chỉ phải ghi khoảng ${k(fixed)} token (phần ngoài hội thoại) thay vì ${k(next.recache)}.`
          : undefined,
    })
  }
  if (now.kind === 'low') {
    const isTry = !isTrusted(v)
    // Cùng một điều kiện với nút ở Cài đặt.
    const canPress = warmBlock(v, v.now) === undefined
    out.push({
      tone: 'warning',
      title: `Gửi tin trước ${hourMinute(now.end!)} để giữ cache.`,
      detail: canPress
        ? isTry
          ? 'Hoặc bấm Làm ấm thử: gửi một lượt ngắn, tính vào hạn mức; chưa kiểm chứng là giữ được cache.'
          : 'Hoặc bấm Làm ấm: gửi một lượt ngắn, tính vào hạn mức.'
        : isUnsure(v)
          ? 'Đã làm ấm 1 lần sau tin cuối nhưng chưa kiểm chứng, nên hạn vẫn tính từ tin cuối.'
          : undefined,
      action: canPress ? 'warm' : undefined,
    })
  }

  // Hạn mức gói: gộp một mục (nhiều mục hạn mức từng đẩy mục cache ra khỏi 3 chỗ).
  // So ngưỡng trên số đã làm tròn, khớp số in ra (79,6 in "80%" thì cũng phải nhắc).
  const high = v.limits
    .filter(l => Number.isFinite(l.percentUsed) && Math.round(l.percentUsed) >= 80)
    .map(l => ({ ...l, p: Math.round(l.percentUsed) }))
    .sort((a, b) => b.p - a.p)
  if (high.length > 0) {
    const [top, ...rest] = high
    const reset = top!.resetsAt ? when(top!.resetsAt, v.now) : undefined
    out.push({
      tone: top!.p >= 95 ? 'error' : 'warning',
      title: `Hạn mức ${limitName(top!.kind)} đã dùng ${top!.p}%.`,
      detail: `Còn ${Math.max(0, 100 - top!.p)}%${reset ? `, đặt lại ${reset}` : ''}.${rest.map(l => ` ${cap(limitName(l.kind))}: ${l.p}%.`).join('')}`,
    })
  }

  // Ngữ cảnh. Hội thoại dưới 30% thì /compact hay phiên mới đều không bớt được nhiều.
  const level = ctxLevel(v)
  const pctText = level.pct !== undefined ? ` (${pctOf(level.pct)} cửa sổ)` : ''
  const isFixedHeavy = convo !== undefined && ctx > 0 && convo < 0.3 * ctx
  if (level.level > 0 && isFixedHeavy)
    out.push({
      tone: 'warning',
      title: 'Ngữ cảnh nặng chủ yếu do phần ngoài hội thoại.',
      detail: `Hội thoại chỉ ${k(convo!)} trong ${k(ctx)} token${pctText}: /compact hay mở phiên mới đều không bớt được nhiều. Tắt bớt công cụ, MCP không dùng mới giảm được.`,
    })
  else if (level.level === 2)
    out.push({
      tone: 'error',
      title: 'Ngữ cảnh quá nặng: nên mở phiên mới hoặc /compact trước việc tiếp theo.',
      detail: `Mỗi bước đọc lại ${k(ctx)} token${pctText}${unit !== undefined ? `, khoảng ${usd(ctx * 0.1 * unit)}` : ''}.`,
    })
  else if (level.level === 1)
    out.push({
      tone: 'warning',
      title: 'Xong việc đang làm thì /compact.',
      detail:
        convo !== undefined
          ? `Hội thoại chiếm ${k(convo)} trong ${k(ctx)} token${pctText}.${
              unit !== undefined
                ? ` Rút gọn thì mỗi bước bớt tối đa khoảng ${usd(convo * 0.1 * unit)}; bước ngay sau có thể phải ghi lại cache, tới khoảng ${usd(ctx * w * unit)}.`
                : ''
            }`
          : `Ngữ cảnh đã ${k(ctx)} token${pctText}.`,
    })

  // Bước trượt cache đã qua không nằm ở đây (không còn việc gì để làm): có dấu đỏ ở biểu đồ và "Hoạt động".
  if (out.length === 0) {
    const hit = hitNow(v)
    const isSure = now.kind === 'warm' || (now.kind === 'none' && v.steps.length > 0)
    if (v.steps.length === 0 && now.kind === 'none')
      out.push({ tone: 'success', title: 'Chưa có số liệu.', detail: 'Bảng bắt đầu đo từ tin trả lời đầu tiên.' })
    else if (isSure && level.pct !== undefined && hit.isGood)
      out.push({
        tone: 'success',
        title: 'Phiên đang tốt, không cần làm gì.',
        detail: `${hit.rate !== undefined ? `Đầu vào đọc từ cache ${pctOf(hit.rate)}; ` : ''}ngữ cảnh mới dùng ${pctOf(level.pct)} cửa sổ.`,
      })
    else if (!hit.isGood)
      out.push({
        tone: 'success',
        title: 'Không có gì cần gấp.',
        detail: `Cache mới đọc lại ${pctOf(hit.rate!)} đầu vào; bước trượt cache có dấu đỏ ở biểu đồ và phần Hoạt động.`,
      })
    else out.push({ tone: 'success', title: 'Không có gì cần gấp.' })
  }

  return out.sort((a, b) => RANK[a.tone] - RANK[b.tone]).slice(0, 3)
}
