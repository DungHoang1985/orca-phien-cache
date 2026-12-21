// Dựng "View" (dạng mà lõi phien-cache làm việc) từ dạng chung Phien, để dùng lại nguyên
// cacheNow, ctxLevel, hitNow, insights.
//
// Khác với Claude desktop:
// - Không có `usd` từng bước (app desktop báo, Orca không): `unitPrice` trả undefined, bảng không
//   in số $ cho tới khi có bảng giá theo model (GĐ sau).
// - Chỉ Claude có hạn cache biết chắc. Codex và Antigravity: không dựng `cache`, nên `cacheNow`
//   trả 'none' — không đếm ngược, không nhắc "sắp nguội" (kế hoạch mục 4).
// - `isPaused` (vừa nén hội thoại hay đổi model) chưa suy từ nhật ký: để false. Việc của GĐ2.
import type { Phien } from '../model'
import { START } from './logic'
import type { Step, View } from './view'

export function tuPhien(p: Phien, now: number): View {
  const steps: Step[] = p.buoc.map((b, i) => ({
    n: i + 1,
    at: b.at,
    turn: i + 1,
    input: b.moi,
    read: b.doc,
    write: b.ghi,
    output: b.ra,
    ms: 0,
    tools: [],
    model: b.model
  }))
  const cuoi = p.buoc.at(-1)
  // Loại ghi cache: lấy từ bước gần nhất có ghi; hạn chính xác lấy từ bước gần nhất có prompt_cache.expires_at còn mới hơn bước cuối.
  const ttl = [...p.buoc].reverse().find((b) => b.ttl)?.ttl
  const hetChinhXac = cuoi ? [...p.buoc].reverse().find((b) => b.hetCacheLuc !== undefined && b.hetCacheLuc >= cuoi.at)?.hetCacheLuc : undefined
  return {
    ...START,
    now,
    model: cuoi?.model ?? '',
    sessionId: p.sessionId,
    steps,
    ctxTokens: cuoi?.ngu,
    ctxWindow: cuoi?.cuaSo,
    ctxPercent: cuoi?.phanTramNguCanh,
    lastRealAt: cuoi?.at,
    lastSize: cuoi ? cuoi.ngu : undefined,
    cache:
      p.hanCache === 'chac' && cuoi && (ttl || hetChinhXac !== undefined)
        ? { ttl: ttl ?? '1h', ...(hetChinhXac !== undefined ? { expiresAt: hetChinhXac } : {}), recacheTokens: cuoi.ngu }
        : undefined
  }
}
