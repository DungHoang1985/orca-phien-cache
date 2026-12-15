// Bộ đọc Codex: ~\.codex\sessions\YYYY\MM\DD\rollout-…-<id>.jsonl
// (pane do Orca quản lý tài khoản có thể ghi ở %APPDATA%\orca\codex-runtime-home).
//
// Đo ngày 15/12/2026 trên phiên thử:
// - Sự kiện `event_msg` / `payload.type = token_count`, `payload.info` có `total_token_usage`
//   (CỘNG DỒN, không dùng) và `last_token_usage` (từng lượt, dùng cái này).
// - `input_tokens` ĐÃ GỒM phần đọc cache (`cached_input_tokens`): total_tokens = input + output.
//   Nên đầu vào mới = input − cached.
// - `model_context_window` cho cửa sổ ngữ cảnh. Model lấy từ `turn_context.payload.model`.
// - Một token_count có thể lặp lại mà không có lượt mới (total không đổi): bỏ bản lặp.
import { cacDong, gio, so, type Buoc, type KetQuaDoc } from '../model'

/** Nhớ giữa các lần đọc tăng dần: model đang dùng và tổng cộng dồn lần trước. */
export type NhoCodex = { model?: string; tongTruoc?: number }

export function docCodex(text: string, nho: NhoCodex = {}): KetQuaDoc {
  const buoc: Buoc[] = []
  let model = nho.model
  let tongTruoc = nho.tongTruoc
  let soDong = 0
  let dongHong = 0
  for (const d of cacDong(text)) {
    if ('hong' in d) {
      dongHong++
      continue
    }
    soDong++
    const o = d.o
    const p = o?.payload
    if (o?.type === 'turn_context' && typeof p?.model === 'string') {
      model = p.model
      continue
    }
    if (o?.type !== 'event_msg' || p?.type !== 'token_count') continue
    const last = p.info?.last_token_usage
    if (!last) continue
    const tong = p.info?.total_token_usage?.total_tokens
    if (typeof tong === 'number') {
      if (tong === tongTruoc) continue // bản lặp, không có lượt mới
      tongTruoc = tong
    }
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
      cuaSo: so(p.info?.model_context_window) || undefined
    })
  }
  nho.model = model
  nho.tongTruoc = tongTruoc
  return { buoc, soDong, dongHong, khongCoSo: false }
}
