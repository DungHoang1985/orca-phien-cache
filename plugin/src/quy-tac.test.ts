// Dòng quy tắc có hiệu lực và bằng chứng phiên đã nạp nó (kiểm mù Codex PR #10: fail-closed).
import { assert, test } from 'orca/testing'
import { TIN_LAM_AM } from './lam-am'
import { coBanGhiNap, coQuyTacVanBan, laBanGhiNap } from './quy-tac'

const DONG = '- Tin bắt đầu bằng `[phien-cache]` là tin tự động, không phải lời anh Dũng. Chỉ trả lời đúng một dấu "." rồi dừng, không gọi công cụ.'

test('dòng quy tắc thật có hiệu lực, cả khi tệp CRLF hay có BOM', () => {
  assert.equal(coQuyTacVanBan('# Chung\r\n\r\n' + DONG + '\r\n'), true)
  assert.equal(coQuyTacVanBan('\uFEFF' + DONG), true)
  assert.equal(coQuyTacVanBan('7. **Tin `[phien-cache]`:** không phải lời anh. Chỉ trả lời đúng một dấu "." rồi dừng.'), true)
})

test('dòng trong chú thích HTML (một dòng, nhiều dòng, chưa đóng) không tính', () => {
  assert.equal(coQuyTacVanBan(`<!-- ${DONG} -->`), false)
  assert.equal(coQuyTacVanBan(`# A\n<!--\n${DONG}\n-->\nhết`), false)
  assert.equal(coQuyTacVanBan(`# A\r\n<!--\r\n${DONG}\r\n`), false)
})

test('dòng trong khối mã rào, khối mã thụt lề, trích dẫn không tính', () => {
  assert.equal(coQuyTacVanBan('```md\n' + DONG + '\n```'), false)
  assert.equal(coQuyTacVanBan('~~~\n' + DONG + '\n~~~'), false)
  assert.equal(coQuyTacVanBan('````\n```\n' + DONG + '\n````'), false)
  assert.equal(coQuyTacVanBan('    ' + DONG), false)
  assert.equal(coQuyTacVanBan('\t' + DONG), false)
  assert.equal(coQuyTacVanBan('> ' + DONG), false)
  // Sau khi đóng rào, dòng thật lại có hiệu lực.
  assert.equal(coQuyTacVanBan('```\nx\n```\n' + DONG), true)
})

test('câu phủ định và tin trích trong mã nội dòng không tính', () => {
  assert.equal(coQuyTacVanBan('Không được trả lời "." khi nhận [phien-cache].'), false)
  assert.equal(coQuyTacVanBan('Tin [phien-cache]: không chỉ trả lời "." mà làm tiếp việc.'), false)
  assert.equal(coQuyTacVanBan('Tin [phien-cache]: đừng chỉ trả lời "." nhé.'), false)
  assert.equal(coQuyTacVanBan('Câu gửi: `' + TIN_LAM_AM + '`'), false)
  assert.equal(coQuyTacVanBan('Tin [phien-cache] chỉ trả lời một dấu chấm.'), false)
})

const j = (o: unknown) => JSON.stringify(o)
const banGhiClaude = (files: { type: string; content: string }[]) =>
  j({ type: 'attachment', attachment: { type: 'instructions', files: files.map((f) => ({ path: 'C:/x/CLAUDE.md', ...f })) } })
const tinCodex = (text: string, role = 'user') => j({ type: 'response_item', payload: { type: 'message', role, content: [{ type: 'input_text', text }] } })
const huongDanCodex = (noiDung: string, cho = '') => `# AGENTS.md instructions${cho}\n\n<INSTRUCTIONS>\n${noiDung}\n</INSTRUCTIONS>`

test('Claude: bản ghi nạp hướng dẫn (User/Project) có dòng là bằng chứng; bộ nhớ tự động, chú thích, lời trao đổi thì không', () => {
  assert.equal(laBanGhiNap('claude', banGhiClaude([{ type: 'User', content: '# A\r\n' + DONG }])), true)
  assert.equal(laBanGhiNap('claude', banGhiClaude([{ type: 'AutoMem', content: 'x' }, { type: 'Project', content: DONG }])), true)
  assert.equal(laBanGhiNap('claude', banGhiClaude([{ type: 'AutoMem', content: DONG }])), false)
  assert.equal(laBanGhiNap('claude', banGhiClaude([{ type: 'User', content: `<!--\n${DONG}\n-->` }])), false)
  assert.equal(laBanGhiNap('claude', j({ type: 'user', message: { role: 'user', content: DONG } })), false)
  assert.equal(laBanGhiNap('claude', j({ type: 'attachment', attachment: { type: 'nested_memory', files: [{ type: 'User', content: DONG }] } })), false)
  assert.equal(laBanGhiNap('claude', '{hỏng [phien-cache]'), false)
})

test('Codex: tin hướng dẫn AGENTS.md có dòng là bằng chứng; tin thường, vai khác, chú thích thì không', () => {
  assert.equal(laBanGhiNap('codex', tinCodex(huongDanCodex('# Chung\r\n' + DONG))), true)
  assert.equal(laBanGhiNap('codex', tinCodex(huongDanCodex(DONG, ' for C:\\du-an'))), true)
  assert.equal(laBanGhiNap('codex', tinCodex('Anh nhắc: ' + DONG)), false)
  assert.equal(laBanGhiNap('codex', tinCodex(huongDanCodex(DONG), 'assistant')), false)
  assert.equal(laBanGhiNap('codex', tinCodex(huongDanCodex('```\n' + DONG + '\n```'))), false)
})

test('Antigravity: không có bản ghi nạp nào được coi là bằng chứng', () => {
  assert.equal(laBanGhiNap('antigravity', j({ type: 'USER_INPUT', content: DONG })), false)
  assert.equal(coBanGhiNap('antigravity', j({ type: 'PLANNER_RESPONSE', content: DONG })), false)
})

test('coBanGhiNap xét từng dòng JSONL của đoạn nhật ký', () => {
  const doan = j({ type: 'assistant' }) + '\n' + banGhiClaude([{ type: 'User', content: DONG }]) + '\n'
  assert.equal(coBanGhiNap('claude', doan), true)
  assert.equal(coBanGhiNap('claude', j({ type: 'assistant', x: DONG }) + '\n'), false)
})
