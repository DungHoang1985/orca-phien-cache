// Bộ đọc Codex: ~\.codex\sessions\YYYY\MM\DD\rollout-…-<id>.jsonl
// (pane do Orca quản lý tài khoản có thể ghi ở %APPDATA%\orca\codex-runtime-home).
//
// Đo ngày 15/12/2026 trên phiên thử:
// - Sự kiện `event_msg` / `payload.type = token_count`, `payload.info` có `total_token_usage`
//   (CỘNG DỒN, không dùng) và `last_token_usage` (từng lượt, dùng cái này).
// - `input_tokens` ĐÃ GỒM phần đọc cache (`cached_input_tokens`): total_tokens = input + output.
//   Nên đầu vào mới = input − cached.
// - `model_context_window` cho cửa sổ ngữ cảnh. Model lấy từ `turn_context.payload.model`.
// - Một token_count có thể lặp lại mà không có lượt mới: bỏ bản lặp (cùng tổng và cùng số từng lượt).
// - CHƯA XÁC MINH: `cache_write_input_tokens` có nằm trong `input_tokens` không (mọi sự kiện thật
//   đều bằng 0). Đang cộng riêng vào ngữ cảnh; gặp số khác 0 thì phải đo lại.
import { docHanPromptCache } from '../claude-dashboard'
import { cacDong, coLenhDieuPhoi, gio, so, type Buoc, type CuaSoHanMuc, type HanMucCodex, type KetQuaDoc } from '../model'

/** Nhớ giữa các lần đọc tăng dần: model đang dùng, tổng cộng dồn lần trước, và hạn mức Codex cục bộ. */
export type NhoCodex = { model?: string; tongTruoc?: string; sauLamAm?: boolean; dangDo?: boolean; hanMuc?: HanMucCodex }

const docCuaSoHanMuc = (w: any): CuaSoHanMuc | undefined => {
  if (!w || typeof w !== 'object') return undefined
  const pct = w.used_percent
  if (typeof pct !== 'number' || !Number.isFinite(pct)) return undefined
  const daDung = Math.max(0, Math.min(100, Math.round(pct)))
  const phut = typeof w.window_minutes === 'number' && Number.isFinite(w.window_minutes) && w.window_minutes > 0 ? Math.round(w.window_minutes) : undefined
  const datLaiLuc = docHanPromptCache(w.resets_at)
  return { daDung, ...(phut !== undefined ? { phut } : {}), ...(datLaiLuc !== undefined ? { datLaiLuc } : {}) }
}

const docHanMucCodex = (rl: any, luc?: number): HanMucCodex | undefined => {
  if (!rl || typeof rl !== 'object') return undefined
  const chinh = docCuaSoHanMuc(rl.primary)
  const phu = docCuaSoHanMuc(rl.secondary)
  if (!chinh && !phu) return undefined
  const goi = typeof rl.plan_type === 'string' && /^[a-z0-9_-]{1,24}$/i.test(rl.plan_type.trim()) ? rl.plan_type.trim() : undefined
  return { ...(goi ? { goi } : {}), ...(chinh ? { chinh } : {}), ...(phu ? { phu } : {}), ...(luc !== undefined ? { luc } : {}) }
}

export function docCodex(text: string, nho: NhoCodex = {}): KetQuaDoc {
  const buoc: Buoc[] = []
  let model = nho.model
  let tongTruoc = nho.tongTruoc
  let soDong = 0
  let dongHong = 0
  /** Tin người dùng gần nhất có phải tin làm ấm không (chỉ xét tiền tố, không giữ chữ). */
  let sauLamAm = nho.sauLamAm ?? false
  /** Lượt đã bắt đầu (task_started) mà chưa xong (task_complete): bị dừng, hay đang chạy. */
  let dangDo = nho.dangDo ?? false
  let hanMuc = nho.hanMuc
  let dieuPhoi = false
  for (const d of cacDong(text)) {
    if ('hong' in d) {
      dongHong++
      continue
    }
    soDong++
    const o = d.o
    const p = o?.payload
    if (o?.type === 'response_item' && p?.type === 'message' && p?.role === 'user') {
      const t = (p.content ?? []).find((c: any) => c?.type === 'input_text')?.text
      // Bỏ qua khối ngữ cảnh môi trường Codex tự chèn; chỉ tin thật của người dùng quyết định.
      if (typeof t === 'string' && !t.startsWith('<')) sauLamAm = t.startsWith('[phien-cache]')
      continue
    }
    if (o?.type === 'event_msg' && p?.type === 'task_started') {
      dangDo = true
      continue
    }
    if (o?.type === 'event_msg' && p?.type === 'task_complete') {
      dangDo = false
      continue
    }
    if (o?.type === 'response_item' && (p?.type === 'custom_tool_call' || p?.type === 'function_call' || p?.type === 'local_shell_call')) {
      // Chỉ công cụ chạy lệnh (đo 16/12/2026: `exec` nhận đoạn mã JS có chuỗi lệnh). Không xét
      // công cụ sửa tệp, để mã hay tài liệu có nhắc lệnh không bị nhận nhầm.
      const lenh = p.type === 'local_shell_call' ? [p.action?.command].flat().join(' ') : p.name === 'exec' || p.name === 'shell' || p.name === 'exec_command' ? (p.input ?? p.arguments) : undefined
      if (!dieuPhoi) dieuPhoi = coLenhDieuPhoi(lenh, true)
      continue
    }
    if (o?.type === 'turn_context' && typeof p?.model === 'string') {
      model = p.model
      continue
    }
    if (o?.type !== 'event_msg' || p?.type !== 'token_count') continue
    // Hạn mức Codex (`rate_limits`) nằm ngay trong sự kiện `token_count` cục bộ: ưu tiên `limit_id === 'codex'`
    // (không gọi mạng, không đọc tệp auth, không chạy `codex exec`).
    if (p.rate_limits) {
      const idLm = p.rate_limits.limit_id
      const chinhThuc = idLm === undefined || idLm === null || idLm === 'codex'
      if (chinhThuc || !hanMuc) {
        const hm = docHanMucCodex(p.rate_limits, gio(o.timestamp))
        if (hm) hanMuc = hm
      }
    }
    const last = p.info?.last_token_usage
    if (!last) continue
    // Bản lặp: cùng tổng cộng dồn VÀ cùng số từng lượt (chưa gặp trên 90 sự kiện thật, 15/12/2026;
    // giữ để an toàn). Khác số từng lượt thì vẫn là bước mới.
    const tong = p.info?.total_token_usage?.total_tokens
    const dau = `${typeof tong === 'number' ? tong : '?'}|${JSON.stringify(last)}`
    if (typeof tong === 'number' && dau === tongTruoc) continue
    tongTruoc = dau
    const at = gio(o.timestamp)
    if (at === undefined) continue
    const vao = so(last.input_tokens)
    const doc = Math.min(so(last.cached_input_tokens), vao)
    const ghi = so(last.cache_write_input_tokens)
    const moi = vao - doc
    buoc.push({
      at,
      model,
      moi,
      doc,
      ghi,
      ra: so(last.output_tokens),
      ngu: vao + ghi,
      cuaSo: so(p.info?.model_context_window) || undefined,
      ...(sauLamAm ? { lamAm: true } : {}),
      khoa: `${o.timestamp}|${dau}`
    })
  }
  nho.model = model
  nho.tongTruoc = tongTruoc
  nho.sauLamAm = sauLamAm
  nho.dangDo = dangDo
  nho.hanMuc = hanMuc
  return { buoc, soDong, dongHong, khongCoSo: false, dieuPhoi, dungGiua: dangDo, ...(hanMuc ? { hanMucCodex: hanMuc } : {}) }
}
