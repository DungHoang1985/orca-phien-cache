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
  for (const d of cacDong(text)) {
    if ('hong' in d) {
      dongHong++
      continue
    }
    soDong++
    const o = d.o
    if (o?.type === 'USER_INPUT') {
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
  // Dừng giữa việc: chưa đo được dấu trong nhật ký Antigravity, nên không báo (undefined).
  return { buoc, soDong, dongHong, khongCoSo: soDong > 0 && buoc.length === 0, dieuPhoi }
}
