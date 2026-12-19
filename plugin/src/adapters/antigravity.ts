// Bộ đọc Antigravity: …\brain\<id>\.system_generated\logs\transcript.jsonl
// (ở ~\.gemini\antigravity, antigravity-cli, antigravity-ide, và %APPDATA%\orca\agy-sessions\<ô>\brain).
//
// Đo ngày 15/12/2026 trên 1.088 tệp thật:
// - Mỗi dòng là một bước, trường phẳng: `model`, `input_tokens`, `cache_read_tokens`,
//   `output_tokens`, `created_at`. Bước có số là `PLANNER_RESPONSE` và `CHECKPOINT`.
// - GIẢ ĐỊNH CHƯA KIỂM: `CHECKPOINT` (201 so với 47.880 PLANNER_RESPONSE) là một lần gọi model thật,
//   nên được tính như một bước.
// - `input_tokens` KHÔNG gồm phần đọc cache: ở 44.539/45.025 bước có đọc cache, phần đọc
//   lớn hơn input.
// - Nhiều tệp không có bước nào có số token: ghi "không có dữ liệu", không ghi 0.
// - Gemini cache ngầm: không có số ghi cache, không đếm ngược.
import { cacDong, coLenhDieuPhoi, gio, so, type Buoc, type KetQuaDoc } from '../model'

export function docAntigravity(text: string): KetQuaDoc {
  const buoc: Buoc[] = []
  let soDong = 0
  let dongHong = 0
  /** Bước USER_INPUT gần nhất có phải tin làm ấm không (chỉ xét tiền tố). */
  let sauLamAm = false
  let dieuPhoi = false
  /**
   * Dừng giữa việc (đo 20/12/2026 trên 1.116 nhật ký thật): bước bị hủy có `status: CANCELED` (27 bước, 16 tệp
   * kết thúc bằng bước đó); lượt đứt vì lỗi kết thúc bằng `ERROR_MESSAGE` («stream was interrupted. please
   * continue…», 25 tệp). Chỉ USER_INPUT mới đặt lại (phản biện phương án: chưa đo được bước «DONE» nào sau CANCELED
   * có phải là làm tiếp thật không, nên chặn kín). Phần đọc không có bước nào quyết định thì để undefined.
   */
  let dungGiua: boolean | undefined
  for (const d of cacDong(text)) {
    if ('hong' in d) {
      dongHong++
      continue
    }
    soDong++
    const o = d.o
    const loai = String(o?.type ?? '').toUpperCase()
    const trangThai = String(o?.status ?? '').toUpperCase()
    const huy = trangThai === 'CANCELED' || loai === 'ERROR_MESSAGE'
    if (huy) dungGiua = true
    if (loai === 'USER_INPUT') {
      // Chỉ tin nhắn người dùng KHÔNG bị hủy mới gỡ cờ (xác nhận hẹp Neon: USER_INPUT có status CANCELED).
      if (!huy) dungGiua = false
      const c = typeof o.content === 'string' ? o.content : ''
      sauLamAm = c.trimStart().startsWith('[phien-cache]') || c.includes('\n[phien-cache]')
      continue
    }
    // Chỉ xét lệnh thật trong tool_calls; chữ "thinking" có nhắc lệnh thì không tính (đo 16/12/2026).
    if (!dieuPhoi && Array.isArray(o?.tool_calls)) dieuPhoi = o.tool_calls.some((t: any) => t?.name === 'run_command' && coLenhDieuPhoi(t?.args?.CommandLine, true))
    if (typeof o?.input_tokens !== 'number') continue
    const at = gio(o.created_at)
    if (at === undefined) continue
    const moi = so(o.input_tokens)
    const doc = so(o.cache_read_tokens)
    buoc.push({
      at,
      model: typeof o.model === 'string' ? o.model : undefined,
      moi,
      doc,
      ghi: 0,
      ra: so(o.output_tokens),
      ngu: moi + doc,
      khoa: `${o.step_index}|${o.created_at}`,
      ...(sauLamAm ? { lamAm: true } : {})
    })
  }
  return { buoc, soDong, dongHong, khongCoSo: soDong > 0 && buoc.length === 0, dieuPhoi, dungGiua }
}
