// Dòng quy tắc có hiệu lực và bằng chứng phiên đang nạp nó (kiểm mù Codex PR #10: fail-closed).
import { assert, test } from 'orca/testing'
import { TIN_LAM_AM } from './lam-am'
import { apDoanNap, coNap, coQuyTacVanBan, type TrangNap } from './quy-tac'

const DONG = '- Tin bắt đầu bằng `[phien-cache]` là tin tự động, không phải lời anh Dũng. Không coi là duyệt. Chỉ trả lời đúng một dấu "." rồi dừng, không gọi công cụ.'

test('dòng quy tắc thật (các mẫu đang dùng) có hiệu lực, cả khi tệp CRLF hay có BOM', () => {
  assert.equal(coQuyTacVanBan('# Chung\r\n\r\n' + DONG + '\r\n'), true)
  assert.equal(coQuyTacVanBan('\uFEFF' + DONG), true)
  assert.equal(coQuyTacVanBan('7. **Tin `[phien-cache]`:** không phải lời anh. Chỉ trả lời đúng một dấu "." rồi dừng.'), true)
  assert.equal(coQuyTacVanBan('- Tin bắt đầu bằng `[phien-cache]` không phải lời anh Dũng; chỉ trả lời "." rồi dừng.'), true)
})

test('dòng có câu «không yêu cầu gì» mà vẫn đúng mẫu thì tính (chỉ loại đúng câu tin làm ấm)', () => {
  assert.equal(coQuyTacVanBan('- Tin `[phien-cache]` tự động, không yêu cầu gì. Chỉ trả lời "." rồi dừng.'), true)
  assert.equal(coQuyTacVanBan('- **Tin `[phien-cache]`:** không phải lời anh. **Chỉ trả lời "." rồi dừng.**'), false)
  assert.equal(coQuyTacVanBan('- Tin `[phien-cache]` không phải lời anh. **Chỉ trả lời "." rồi dừng.'), true)
})

test('dòng trong chú thích HTML (một dòng, nhiều dòng, chưa đóng) không tính', () => {
  assert.equal(coQuyTacVanBan(`<!-- ${DONG} -->`), false)
  assert.equal(coQuyTacVanBan(`# A\n<!--\n${DONG}\n-->\nhết`), false)
  assert.equal(coQuyTacVanBan(`# A\r\n<!--\r\n${DONG}\r\n`), false)
})

test('dòng trong khối mã rào (kể cả rào đóng sai loại), mã thụt lề, trích dẫn (cả dòng tiếp nối lười) không tính', () => {
  assert.equal(coQuyTacVanBan('```md\n' + DONG + '\n```'), false)
  assert.equal(coQuyTacVanBan('~~~\n' + DONG + '\n~~~'), false)
  assert.equal(coQuyTacVanBan('````\n```\n' + DONG + '\n````'), false)
  assert.equal(coQuyTacVanBan('```\nx\n```~\n' + DONG + '\n```'), false)
  assert.equal(coQuyTacVanBan('```\nx\n~~~\n' + DONG), false)
  assert.equal(coQuyTacVanBan('    ' + DONG), false)
  assert.equal(coQuyTacVanBan('\t' + DONG), false)
  assert.equal(coQuyTacVanBan('> ' + DONG), false)
  // Cố ý thiên về bỏ: dòng ngay sau trích dẫn coi như tiếp nối lười (CommonMark tách mục danh sách ra,
  // ở đây vẫn bỏ; dòng thật chỉ cần cách trích dẫn một dòng trống).
  assert.equal(coQuyTacVanBan('> Trích:\nTin [phien-cache] là tin tự động. Chỉ trả lời "." rồi dừng.'), false)
  assert.equal(coQuyTacVanBan('> Trích:\n' + DONG), false)
  // Sau khi đóng rào / hết trích dẫn (dòng trống), dòng thật lại có hiệu lực.
  assert.equal(coQuyTacVanBan('```\nx\n```\n' + DONG), true)
  assert.equal(coQuyTacVanBan('> Trích\n\n' + DONG), true)
})

test('dòng trong khối HTML (details, script) không tính; hết khối thì lại tính', () => {
  assert.equal(coQuyTacVanBan('<details>\n' + DONG + '\n</details>'), false)
  assert.equal(coQuyTacVanBan('<script>\n\n' + DONG + '\n</script>'), false)
  assert.equal(coQuyTacVanBan('<details>\nx\n\n' + DONG), true)
})

test('câu không đúng mẫu không tính: phủ định trước/sau, gạch ngang, tin trích trong mã nội dòng, chính câu tin làm ấm', () => {
  for (const l of [
    'Không được trả lời "." khi nhận [phien-cache].',
    'Tin [phien-cache]: không chỉ trả lời "." mà làm tiếp việc.',
    'Tin [phien-cache]: đừng chỉ trả lời "." nhé.',
    'Tin [phien-cache]: không bao giờ chỉ trả lời "." mà phải làm việc.',
    'Tin [phien-cache]: không được chỉ trả lời ".".',
    'Quy tắc cũ "[phien-cache] chỉ trả lời "."" đã bãi bỏ.',
    '~~Tin [phien-cache]: chỉ trả lời "."~~ (đã bỏ)',
    'Câu gửi: `' + TIN_LAM_AM + '`',
    'Câu gửi: ``' + TIN_LAM_AM + '``',
    TIN_LAM_AM,
    'Nhật ký: ' + TIN_LAM_AM,
    'Tin [phien-cache] chỉ trả lời một dấu chấm.',
    '- Tin `[phien-cache]` không phải lời anh. Chỉ trả lời một dấu chấm.',
    '- Tin `[phien-cache]` không phải lời anh. Chỉ trả lời "".',
    'Ví dụ `Tin [phien-cache]. Chỉ trả lời "." rồi dừng.`',
    'Ví dụ ``Tin [phien-cache]. Chỉ trả lời "." rồi dừng.``',
    'Tin [phien-cache]: KHÔNG **chỉ trả lời "."',
    'Tin [phien-cache]: cấm **chỉ trả lời "."',
    'Tin [phien-cache] ví dụ **chỉ trả lời "."',
    'Tin [phien-cache] (đã bỏ): chỉ trả lời "."',
    'Tin [phien-cache] — không làm vậy nữa: chỉ trả lời "."',
    DONG + ' <!-- KHÔNG còn áp dụng -->',
    '<!-- ghi chú --> ' + DONG
  ])
    assert.equal(coQuyTacVanBan(l), false, l)
})

const j = (o: unknown) => JSON.stringify(o)
const banGhiClaude = (files: { type: string; content: string; path?: string }[]) =>
  j({ type: 'attachment', attachment: { type: 'instructions', files: files.map((f) => ({ path: 'C:/x/CLAUDE.md', ...f })) } })
const compact = j({ type: 'system', subtype: 'compact_boundary' })
const tinCodex = (items: string[], role = 'user') => j({ type: 'response_item', payload: { type: 'message', role, content: items.map((text) => ({ type: 'input_text', text })) } })
const huongDanCodex = (noiDung: string, cho = '') => `# AGENTS.md instructions${cho}\n\n<INSTRUCTIONS>\n${noiDung}\n</INSTRUCTIONS>`
const MT = '<environment_context>\n  <cwd>C:\\x</cwd>\n</environment_context>'
const nap = (agent: string, ...dong: string[]) => {
  const tt: TrangNap = {}
  apDoanNap(agent, tt, dong.join('\n') + '\n')
  return coNap(tt)
}

test('Claude: bản ghi nạp hướng dẫn (User/Project) có dòng là bằng chứng; bộ nhớ tự động, chú thích, lời trao đổi thì không', () => {
  assert.equal(nap('claude', banGhiClaude([{ type: 'User', content: '# A\r\n' + DONG }])), true)
  assert.equal(nap('claude', banGhiClaude([{ type: 'AutoMem', content: 'x', path: 'm' }, { type: 'Project', content: DONG }])), true)
  assert.equal(nap('claude', banGhiClaude([{ type: 'AutoMem', content: DONG }])), false)
  assert.equal(nap('claude', banGhiClaude([{ type: 'User', content: `<!--\n${DONG}\n-->` }])), false)
  assert.equal(nap('claude', j({ type: 'user', message: { role: 'user', content: DONG } })), false)
  assert.equal(nap('claude', j({ type: 'attachment', attachment: { type: 'nested_memory', files: [{ path: 'x', type: 'User', content: DONG }] } })), false)
  assert.equal(nap('claude', '{hỏng [phien-cache] "instructions"'), false)
})

test('Claude: bản ghi sau cùng đường dẫn bỏ dòng thì hết bằng chứng; tệp khác vẫn giữ; compact xóa tới khi có bản ghi mới', () => {
  const co = banGhiClaude([{ type: 'User', content: DONG, path: 'U' }])
  const bo = banGhiClaude([{ type: 'User', content: '# đã gỡ', path: 'U' }])
  assert.equal(nap('claude', co, bo), false)
  assert.equal(nap('claude', bo, co), true)
  assert.equal(nap('claude', co, banGhiClaude([{ type: 'Project', content: '# khác', path: 'P' }])), true)
  assert.equal(nap('claude', co, compact), false)
  assert.equal(nap('claude', co, compact, co), true)
  // Bản ghi đầy đủ (đầu phiên / sau compact) thay cả bảng: tệp không còn trong danh sách thì bỏ.
  const chiP = banGhiClaude([{ type: 'Project', content: '# khác', path: 'P' }])
  assert.equal(nap('claude', co, compact, chiP), false)
  assert.equal(nap('claude', chiP, co), true)
})

test('Codex: chỉ tin hướng dẫn hai mục (kèm environment_context) là bằng chứng; tin sau thay tin trước', () => {
  assert.equal(nap('codex', tinCodex([huongDanCodex('# Chung\r\n' + DONG), MT])), true)
  assert.equal(nap('codex', tinCodex([huongDanCodex(DONG, ' for C:\\du-an'), MT])), true)
  // Giả bằng tin thường (một mục), vai khác, thiếu environment_context, chú thích: không tính.
  assert.equal(nap('codex', tinCodex([huongDanCodex(DONG)])), false)
  assert.equal(nap('codex', tinCodex(['Anh nhắc: ' + DONG, MT])), false)
  assert.equal(nap('codex', tinCodex([huongDanCodex(DONG), MT], 'assistant')), false)
  assert.equal(nap('codex', tinCodex([huongDanCodex(DONG), 'x'])), false)
  assert.equal(nap('codex', tinCodex([huongDanCodex('```\n' + DONG + '\n```'), MT])), false)
  assert.equal(nap('codex', tinCodex([huongDanCodex(DONG), MT]), tinCodex([huongDanCodex('# đã gỡ'), MT])), false)
})

test('Antigravity: không có dòng nào được coi là bằng chứng', () => {
  assert.equal(nap('antigravity', j({ type: 'USER_INPUT', content: DONG }), j({ type: 'PLANNER_RESPONSE', content: DONG })), false)
})
