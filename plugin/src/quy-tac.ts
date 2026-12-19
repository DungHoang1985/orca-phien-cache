// Dòng quy tắc `[phien-cache]`: nhận ra dòng có hiệu lực, và bằng chứng một phiên ĐANG nạp dòng đó.
// Thuần (không `node:`): dùng được ở bộ đọc, worker và phép thử.
//
// Nguyên tắc (kiểm mù Codex PR #10, 19/12/2026): FAIL-CLOSED. Chỉ mở làm ấm khi chắc chắn tác tử
// đã nạp dòng quy tắc và chưa nạp bản mới bỏ dòng. Không chắc (dòng trong chú thích, khối mã, trích
// dẫn, khối HTML, câu không đúng mẫu, phiên không ghi lại phần hướng dẫn đã nạp) thì coi như KHÔNG có.
import { TIN_LAM_AM } from './lam-am'

/** Thẻ HTML mà khối chỉ đóng ở thẻ đóng (CommonMark kiểu 1); thẻ khác đóng ở dòng trống. */
const HTML_DONG_THE = /^ {0,3}<(script|pre|style|textarea)\b/i

/**
 * Bỏ phần Markdown không có hiệu lực như chỉ thị: chú thích HTML (cả nhiều dòng; Claude Code loại
 * chúng trước khi đưa vào ngữ cảnh), khối mã rào (đóng bằng đúng loại ký tự, đủ dài, chỉ kèm khoảng
 * trắng), khối mã thụt lề, trích dẫn (kể cả dòng tiếp nối lười tới dòng trống), khối HTML (tới dòng
 * trống, hay tới thẻ đóng với script/pre/style/textarea). Thiên về bỏ: dòng thật bị bỏ nhầm chỉ làm khóa.
 */
export function dongHieuLuc(text: string): string[] {
  // Chú thích thay bằng dấu NUL: dòng còn dấu này (chú thích chung dòng với chữ khác, hay phần còn lại
  // quanh chú thích nhiều dòng) bị bỏ cả dòng. Codex gửi AGENTS.md nguyên văn nên mô hình vẫn đọc chú
  // thích (vd. «Chỉ trả lời "." <!-- KHÔNG còn áp dụng -->»): không biết chắc thì không tính.
  const s = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').replace(/<!--[\s\S]*?(?:-->|$)/g, '\u0000')
  const ra: string[] = []
  let rao: { kyTu: string; dai: number } | null = null
  let html: RegExp | null = null
  let trichDan = false
  for (const l of s.split('\n')) {
    if (l.includes('\u0000')) continue
    if (rao) {
      const d = /^ {0,3}(`{3,}|~{3,})[ \t]*$/.exec(l)
      if (d && d[1][0] === rao.kyTu && d[1].length >= rao.dai) rao = null
      continue
    }
    if (html) {
      if (html.source === '^$' ? !l.trim() : html.test(l)) html = null
      continue
    }
    if (trichDan) {
      if (!l.trim()) trichDan = false
      continue
    }
    const m = /^ {0,3}(`{3,}|~{3,})/.exec(l)
    if (m) {
      rao = { kyTu: m[1][0], dai: m[1].length }
      continue
    }
    const h = HTML_DONG_THE.exec(l)
    if (h) {
      const dong = new RegExp(`</${h[1]}>`, 'i')
      if (!dong.test(l.slice(h.index + h[0].length))) html = dong
      continue
    }
    if (/^ {0,3}<\/?[A-Za-z]/.test(l)) {
      html = /^$/
      continue
    }
    if (/^( {4}|\t)/.test(l)) continue
    if (/^ {0,3}>/.test(l)) {
      trichDan = true
      continue
    }
    ra.push(l)
  }
  return ra
}

/**
 * Câu chỉ thị đã thống nhất, đứng CUỐI dòng và mở đầu một câu: «Chỉ trả lời [đúng] [một] [dấu] "."
 * [rồi dừng][, không gọi công cụ].». Mọi biến thể khác (phủ định trước, phủ định sau, gạch ngang,
 * thêm chữ) đều không tính: khóa, sửa lại dòng cho đúng mẫu.
 */
const CAU_CHI_THI = /(?:^|[.;:!?])\s*(?:\*\*\s*)?chỉ trả lời (?:đúng )?(?:một )?(?:dấu )?"\."(?: rồi dừng)?(?:,? không gọi công cụ)?\s*[.!]?\s*$/iu

/**
 * Một dòng là chỉ thị khẳng định theo mẫu đã thống nhất: có `[phien-cache]`, câu cuối dòng đúng
 * CAU_CHI_THI, và không phải chính câu tin làm ấm chép lại. Mẫu neo cả đầu câu lẫn cuối dòng nên
 * dòng gạch ngang (`~~…~~`) hay câu nằm trong mã nội dòng (`…`) tự không khớp (đã thử, ca cố ý sai
 * bỏ riêng từng lớp đó không đổi kết quả: lớp thừa, đã bỏ 19/12/2026).
 */
export function laDongQuyTac(l: string): boolean {
  if (!l.includes('[phien-cache]')) return false
  if (l.includes(TIN_LAM_AM.replace('[phien-cache] ', ''))) return false
  const m = CAU_CHI_THI.exec(l.replace(/\s+$/, ''))
  if (!m) return false
  // Phủ định / bãi bỏ ngay trước dấu mở câu («(đã bỏ): chỉ trả lời "."», «Không làm vậy nữa: …»). Giới
  // hạn: regex không hiểu được mọi cách nói phủ định; mẫu câu chặt + kiểm mù là lớp chính.
  return !PHU_DINH_TRUOC.test(l.slice(0, m.index))
}

const PHU_DINH_TRUOC = /(bỏ|bãi|cũ|không|chẳng|đừng|chớ|cấm|nữa|never|not|no longer|deprecated)[\s)\]*_]*$/iu

/** Văn bản (một tệp hướng dẫn) có dòng quy tắc có hiệu lực không. */
export function coQuyTacVanBan(text: string): boolean {
  return dongHieuLuc(text).some(laDongQuyTac)
}

/** Loại tệp Claude Code ghi trong bản ghi nạp hướng dẫn được tính (bộ nhớ tự động thì không). */
const LOAI_TEP_CLAUDE = new Set(['User', 'Project', 'Local', 'Managed'])
/** Tin hướng dẫn Codex gửi cho mô hình (đo trên 86 tin thật 19/12/2026). */
const TIN_CODEX = /^# AGENTS\.md instructions(?: for [^\n]*)?\n\n<INSTRUCTIONS>\n([\s\S]*)\n<\/INSTRUCTIONS>\s*$/

/**
 * Trạng thái nạp hướng dẫn của một phiên, dựng lại theo ĐÚNG thứ tự các dòng nhật ký:
 * - Claude: nội dung mới nhất của từng tệp (theo `path`). Claude Code ghi bản ghi
 *   `{"type":"attachment","attachment":{"type":"instructions","files":[{path,type,content}]}}` lúc mở
 *   phiên, sau `/compact`, và khi một CLAUDE.md đổi (bản ghi khi đó chỉ có tệp đã đổi). Gặp
 *   `compact_boundary` thì xóa hết, chờ bản ghi mới.
 * - Codex: tin hướng dẫn mới nhất (`*`). Chỉ nhận tin `response_item` vai `user` gồm HAI mục: mục đầu
 *   `# AGENTS.md instructions … <INSTRUCTIONS>`, mục sau `<environment_context>` (đúng dạng Codex
 *   tự ghi; tin gõ tay hay `orca agent send` chỉ có một mục, không giả được). Dạng một mục không tính.
 * - Antigravity: nhật ký không ghi phần quy tắc đã nạp (đo 19/12/2026): không bao giờ có bằng chứng.
 */
export type TrangNap = Record<string, boolean>

/** Áp một dòng nhật ký vào trạng thái nạp. Rẻ: dòng không có dấu hiệu liên quan thì bỏ ngay. */
export function apDongNap(agent: string, tt: TrangNap, dong: string): void {
  if (agent === 'claude') {
    const lq = dong.includes('"instructions"') || dong.includes('compact_boundary')
    if (!lq) return
    const o = docJson(dong)
    if (o?.type === 'system' && o.subtype === 'compact_boundary') {
      for (const k of Object.keys(tt)) delete tt[k]
      return
    }
    const a = o?.type === 'attachment' ? o.attachment : null
    if (a?.type !== 'instructions' || !Array.isArray(a.files)) return
    // Bản ghi đầu phiên gặp bảng rỗng, bản ghi ngay sau compact gặp bảng vừa xóa: cả hai tự là bản đầy
    // đủ. Bản ghi sau đó chỉ có tệp vừa đổi: thay theo từng tệp. Tệp thôi được nạp mà Claude không ghi
    // lại (resume ở thư mục khác) thì lớp kiểm đĩa (lam-am-chay.ts kiemQuyTacDia, bắt buộc cùng lúc) bắt.
    for (const f of a.files) {
      if (typeof f?.path !== 'string') continue
      tt[f.path] = LOAI_TEP_CLAUDE.has(f?.type) && typeof f?.content === 'string' && coQuyTacVanBan(f.content)
    }
    return
  }
  if (agent === 'codex') {
    if (!dong.includes('AGENTS.md instructions')) return
    const o = docJson(dong)
    const p = o?.type === 'response_item' ? o.payload : null
    if (p?.type !== 'message' || p.role !== 'user' || !Array.isArray(p.content) || p.content.length !== 2) return
    const [a, b] = p.content
    if (a?.type !== 'input_text' || b?.type !== 'input_text' || typeof a.text !== 'string' || typeof b.text !== 'string') return
    if (!b.text.startsWith('<environment_context>')) return
    const m = TIN_CODEX.exec(a.text)
    if (m) tt['*'] = coQuyTacVanBan(m[1])
  }
}

/** Phiên đang có dòng quy tắc trong phần hướng dẫn đã nạp không. */
export function coNap(tt: TrangNap | undefined): boolean {
  return !!tt && Object.values(tt).some(Boolean)
}

/** Dựng trạng thái nạp từ một đoạn nhật ký (nhiều dòng JSONL) theo thứ tự. */
export function apDoanNap(agent: string, tt: TrangNap, text: string): void {
  for (const d of text.split('\n')) apDongNap(agent, tt, d)
}

function docJson(dong: string): any {
  try {
    return JSON.parse(dong)
  } catch {
    return null
  }
}
