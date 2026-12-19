// Dòng quy tắc `[phien-cache]`: nhận ra dòng có hiệu lực, và bằng chứng một phiên ĐÃ NẠP dòng đó.
// Thuần (không `node:`): dùng được ở bộ đọc, worker và phép thử.
//
// Nguyên tắc (kiểm mù Codex PR #10, 19/12/2026): FAIL-CLOSED. Chỉ mở làm ấm khi chắc chắn tác tử
// đã nạp dòng quy tắc. Không chắc (dòng trong chú thích, khối mã, trích dẫn, câu phủ định, phiên
// không ghi lại phần hướng dẫn đã nạp) thì coi như KHÔNG có.

/**
 * Bỏ phần Markdown không có hiệu lực như chỉ thị: chú thích HTML (cả nhiều dòng; Claude Code loại
 * chúng trước khi đưa vào ngữ cảnh), khối mã rào (``` hoặc ~~~), khối mã thụt lề (4 khoảng trắng
 * hoặc tab), trích dẫn (`>`). Trả các dòng còn lại. Thiên về bỏ: dòng thật bị bỏ nhầm chỉ làm khóa.
 */
export function dongHieuLuc(text: string): string[] {
  const s = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').replace(/<!--[\s\S]*?(?:-->|$)/g, '')
  const ra: string[] = []
  let rao: { kyTu: string; dai: number } | null = null
  for (const l of s.split('\n')) {
    const m = /^ {0,3}(`{3,}|~{3,})/.exec(l)
    if (rao) {
      if (m && m[1][0] === rao.kyTu && m[1].length >= rao.dai && /^ {0,3}[`~]+\s*$/.test(l)) rao = null
      continue
    }
    if (m) {
      rao = { kyTu: m[1][0], dai: m[1].length }
      continue
    }
    if (/^( {4}|\t)/.test(l)) continue
    if (/^ {0,3}>/.test(l)) continue
    ra.push(l)
  }
  return ra
}

/**
 * Một dòng là chỉ thị khẳng định theo mẫu đã thống nhất: có `[phien-cache]` và, NGOÀI đoạn mã nội
 * dòng, có «chỉ trả lời … "."» không đứng sau từ phủ định. Câu tin làm ấm trích trong `…` không tính.
 */
export function laDongQuyTac(l: string): boolean {
  if (!l.includes('[phien-cache]')) return false
  const ngoaiMa = l.replace(/`[^`]*`/g, ' ')
  const re = /chỉ trả lời[^"\n]{0,40}"\."/giu
  for (let m = re.exec(ngoaiMa); m; m = re.exec(ngoaiMa)) {
    const truoc = ngoaiMa.slice(Math.max(0, m.index - 24), m.index)
    if (/(không|chẳng|đừng|chớ|cấm|never|not|don't)[\s*_]*$/iu.test(truoc)) continue
    return true
  }
  return false
}

/** Văn bản (một tệp hướng dẫn) có dòng quy tắc có hiệu lực không. */
export function coQuyTacVanBan(text: string): boolean {
  return dongHieuLuc(text).some(laDongQuyTac)
}

/** Loại tệp Claude Code ghi trong bản ghi nạp hướng dẫn được tính (bộ nhớ tự động thì không). */
const LOAI_TEP_CLAUDE = new Set(['User', 'Project', 'Local', 'Managed'])
/** Tin hướng dẫn Codex gửi cho mô hình (đo trên 68 tin thật 19/12/2026). */
const TIN_CODEX = /^# AGENTS\.md instructions(?: for [^\n]*)?\n\n<INSTRUCTIONS>\n([\s\S]*)\n<\/INSTRUCTIONS>\s*$/

/**
 * Một dòng nhật ký phiên có phải bản ghi NẠP HƯỚNG DẪN chứa dòng quy tắc có hiệu lực không.
 * - Claude: `{"type":"attachment","attachment":{"type":"instructions","files":[{path,type,content}]}}`
 *   (Claude Code ghi mỗi khi nạp CLAUDE.md của người dùng / dự án).
 * - Codex: tin `response_item` vai `user` mở đầu `# AGENTS.md instructions` … `<INSTRUCTIONS>` … (chính
 *   phần Codex gửi cho mô hình, sau khi đã chọn override và cắt theo giới hạn).
 * - Antigravity: nhật ký không ghi phần quy tắc đã nạp (đo 19/12/2026) nên không bao giờ có bằng chứng.
 * Dòng hỏng, dòng khác: false. Rẻ: dòng không có chữ `[phien-cache]` bỏ ngay, không phân tích.
 */
export function laBanGhiNap(agent: string, dong: string): boolean {
  if (!dong.includes('[phien-cache]')) return false
  let o: any
  try {
    o = JSON.parse(dong)
  } catch {
    return false
  }
  if (agent === 'claude') {
    const a = o?.type === 'attachment' ? o.attachment : null
    if (a?.type !== 'instructions' || !Array.isArray(a.files)) return false
    return a.files.some((f: any) => LOAI_TEP_CLAUDE.has(f?.type) && typeof f?.content === 'string' && coQuyTacVanBan(f.content))
  }
  if (agent === 'codex') {
    const p = o?.type === 'response_item' ? o.payload : null
    if (p?.type !== 'message' || p.role !== 'user' || !Array.isArray(p.content)) return false
    return p.content.some((c: any) => {
      const m = typeof c?.text === 'string' && c.type === 'input_text' ? TIN_CODEX.exec(c.text) : null
      return !!m && coQuyTacVanBan(m[1])
    })
  }
  return false
}

/** Có bản ghi nạp chứa dòng quy tắc trong đoạn nhật ký (nhiều dòng JSONL) không. */
export function coBanGhiNap(agent: string, text: string): boolean {
  if (!text.includes('[phien-cache]')) return false
  return text.split('\n').some((d) => laBanGhiNap(agent, d))
}
