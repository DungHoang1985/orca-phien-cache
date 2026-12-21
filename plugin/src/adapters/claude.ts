// Bộ đọc Claude Code: ~\.claude\projects\<dự án>\<sessionId>.jsonl
//
// Đo ngày 15/12/2026:
// - Một lời đáp ghi nhiều dòng `assistant` cùng `requestId` (mỗi khối nội dung một dòng), cùng
//   số `usage`. Cộng thẳng sẽ đếm lặp (một tệp thật: 28 dòng nhưng 12 requestId). Khử trùng theo
//   requestId, giữ dòng sau cùng.
// - Agent con ghi `isSidechain: true`: không tính vào phiên chính.
// - Claude chat trong Orca ghi cache loại 1 giờ (`cache_creation.ephemeral_1h_input_tokens`).
// - `input_tokens` KHÔNG gồm phần đọc cache.
import { docHanPromptCache } from '../claude-dashboard'
import { cacDong, coLenhDieuPhoi, gio, so, type Buoc, type KetQuaDoc } from '../model'

export function docClaude(text: string): KetQuaDoc {
  const theoReq = new Map<string, Buoc>()
  const khongReq: Buoc[] = []
  let soDong = 0
  let dongHong = 0
  /** Tin người dùng gần nhất có phải tin làm ấm của plugin không (chỉ xét tiền tố). */
  let sauLamAm = false
  let dieuPhoi = false
  /** Tin người dùng có chữ gần nhất có phải dấu "bị dừng" không; vắng nếu đoạn này không có tin nào. */
  let dungGiua: boolean | undefined
  for (const d of cacDong(text)) {
    if ('hong' in d) {
      dongHong++
      continue
    }
    soDong++
    const o = d.o
    if (o?.type === 'user' && o.isSidechain !== true) {
      const c = o.message?.content
      const dau = typeof c === 'string' ? c : Array.isArray(c) ? (c.find((x: any) => x?.type === 'text')?.text ?? null) : null
      // Tin có chữ (không phải kết quả công cụ) thì quyết định lượt sau là làm ấm hay tin thật.
      if (typeof dau === 'string') {
        sauLamAm = dau.startsWith('[phien-cache]')
        // Anh bấm dừng: Claude Code ghi tin "[Request interrupted by user]" (có thể kèm " for tool use").
        dungGiua = dau.startsWith('[Request interrupted by user')
      }
      continue
    }
    if (o?.type !== 'assistant' || o.isSidechain === true) continue
    const nd = o.message?.content
    if (!dieuPhoi && Array.isArray(nd)) dieuPhoi = nd.some((x: any) => x?.type === 'tool_use' && (x.name === 'Bash' || x.name === 'PowerShell') && coLenhDieuPhoi(x.input?.command))
    const u = o.message?.usage
    if (!u || typeof u.input_tokens !== 'number') continue
    const model = typeof o.message?.model === 'string' ? o.message.model : undefined
    if (model === '<synthetic>') continue // dòng do app tự sinh, không gọi model
    const at = gio(o.timestamp)
    if (at === undefined) continue
    const c = u.cache_creation ?? {}
    const g1h = so(c.ephemeral_1h_input_tokens)
    const g5m = so(c.ephemeral_5m_input_tokens)
    const moi = so(u.input_tokens)
    const doc = so(u.cache_read_input_tokens)
    const ghi = so(u.cache_creation_input_tokens)
    const hetCacheLuc = docHanPromptCache(
      o.prompt_cache?.expires_at ?? o.message?.prompt_cache?.expires_at ?? u.prompt_cache?.expires_at ?? u.cache_expires_at
    )
    const cuaSo = so(o.context_window?.context_window_size) || undefined
    const pct = o.context_window?.used_percentage
    const phanTramNguCanh = typeof pct === 'number' && Number.isFinite(pct) && pct > 0 && pct <= 100 ? pct : undefined
    const b: Buoc = {
      at,
      model,
      moi,
      doc,
      ghi,
      ttl: g1h > 0 ? '1h' : g5m > 0 ? '5m' : undefined,
      ...(hetCacheLuc !== undefined ? { hetCacheLuc } : {}),
      ra: so(u.output_tokens),
      ngu: moi + doc + ghi,
      ...(cuaSo !== undefined ? { cuaSo } : {}),
      ...(phanTramNguCanh !== undefined ? { phanTramNguCanh } : {}),
      khoa: typeof o.requestId === 'string' ? o.requestId : undefined,
      ...(sauLamAm ? { lamAm: true } : {})
    }
    if (typeof o.requestId === 'string') {
      theoReq.delete(o.requestId) // giữ thứ tự theo lần xuất hiện cuối
      theoReq.set(o.requestId, b)
    } else khongReq.push(b)
  }
  const buoc = [...theoReq.values(), ...khongReq].sort((a, b) => a.at - b.at)
  return { buoc, soDong, dongHong, khongCoSo: false, dieuPhoi, dungGiua }
}
