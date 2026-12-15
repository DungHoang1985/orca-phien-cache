// Phép kiểm các ca biên (GĐ1, sau phản biện và Codex review 15/12/2026). Dữ liệu tự dựng, không
// lấy từ nhật ký thật.
import { promises as fs } from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'
import { assert, test } from 'orca/testing'
import { docAntigravity } from './adapters/antigravity'
import { docClaude } from './adapters/claude'
import { docCodex } from './adapters/codex'
import { docTang } from './doc-tang'
import { kiemRiengTu } from './kiem-rieng-tu'
import { gopBuoc, TOI_DA_BUOC, type Buoc } from './model'

const j = (o: unknown) => JSON.stringify(o) + '\n'
const claudeDong = (o: { req?: string; t: string; model?: string; vao?: number; doc?: number; ghi?: number; g1h?: number; g5m?: number }) =>
  j({
    type: 'assistant',
    ...(o.req ? { requestId: o.req } : {}),
    timestamp: o.t,
    message: {
      model: o.model ?? 'claude-x',
      usage: {
        input_tokens: o.vao ?? 1,
        cache_read_input_tokens: o.doc ?? 0,
        cache_creation_input_tokens: o.ghi ?? 0,
        cache_creation: { ephemeral_1h_input_tokens: o.g1h ?? 0, ephemeral_5m_input_tokens: o.g5m ?? 0 },
        output_tokens: 1
      }
    }
  })
const codexDong = (t: string, tong: number, vao: number, cached: number) =>
  j({
    type: 'event_msg',
    timestamp: t,
    payload: {
      type: 'token_count',
      info: {
        total_token_usage: { total_tokens: tong },
        last_token_usage: { input_tokens: vao, cached_input_tokens: cached, output_tokens: 1 },
        model_context_window: 258400
      }
    }
  })

test('Claude: bỏ dòng <synthetic>; dòng thiếu requestId là bước riêng; loại cache 1h/5m', () => {
  const t =
    claudeDong({ req: 'r1', t: '2026-12-15T00:00:01Z', g1h: 5, ghi: 5 }) +
    claudeDong({ req: 'r2', t: '2026-12-15T00:00:02Z', model: '<synthetic>', vao: 0 }) +
    claudeDong({ t: '2026-12-15T00:00:03Z', vao: 7 }) +
    claudeDong({ t: '2026-12-15T00:00:04Z', vao: 9, g5m: 2, ghi: 2 })
  const kq = docClaude(t)
  assert.equal(kq.buoc.length, 3)
  assert.deepEqual(kq.buoc.map((b) => b.ttl), ['1h', undefined, '5m'])
  assert.deepEqual(kq.buoc.map((b) => b.moi), [1, 7, 9])
})

test('Claude: sắp xếp theo giờ dù dòng ghi không theo thứ tự', () => {
  const t = claudeDong({ req: 'b', t: '2026-12-15T00:00:05Z', vao: 2 }) + claudeDong({ req: 'a', t: '2026-12-15T00:00:01Z', vao: 1 })
  assert.deepEqual(docClaude(t).buoc.map((b) => b.moi), [1, 2])
})

test('Codex: bỏ bản lặp (cùng tổng, cùng số từng lượt); cùng tổng mà số khác thì vẫn là bước mới', () => {
  const t =
    codexDong('2026-12-15T00:00:01Z', 100, 50, 10) +
    codexDong('2026-12-15T00:00:02Z', 100, 50, 10) + // lặp
    codexDong('2026-12-15T00:00:03Z', 100, 60, 20) // cùng tổng, số khác
  const kq = docCodex(t)
  assert.equal(kq.buoc.length, 2)
  assert.equal(kq.buoc[0].cuaSo, 258400)
})

test('Codex: phần đọc cache không được lớn hơn đầu vào (đầu vào mới không âm)', () => {
  const b = docCodex(codexDong('2026-12-15T00:00:01Z', 5, 10, 30)).buoc[0]
  assert.equal(b.doc, 10)
  assert.equal(b.moi, 0)
})

test('gộp: cùng khóa thì bản sau thay bản trước; giữ tối đa 200 bước', () => {
  const b = (khoa: string, at: number, moi: number): Buoc => ({ at, moi, doc: 0, ghi: 0, ra: 0, ngu: moi, khoa })
  const gop = gopBuoc([b('r1', 1, 5), b('r2', 2, 6)], [b('r1', 1, 50)])
  assert.deepEqual(gop.map((x) => x.moi), [50, 6])
  const nhieu = Array.from({ length: 250 }, (_, i) => b(`k${i}`, i, i))
  const giu = gopBuoc([], nhieu)
  assert.equal(giu.length, TOI_DA_BUOC)
  assert.equal(giu[0].moi, 50)
})

test('Antigravity và Codex: đọc lại cùng đoạn rồi gộp không nhân đôi bước', () => {
  const agy = j({ step_index: 1, type: 'PLANNER_RESPONSE', created_at: '2026-12-15T00:00:01Z', input_tokens: 3, cache_read_tokens: 4 })
  const a = docAntigravity(agy).buoc
  assert.equal(gopBuoc(a, docAntigravity(agy).buoc).length, 1)
  const cx = codexDong('2026-12-15T00:00:01Z', 100, 50, 10)
  assert.equal(gopBuoc(docCodex(cx).buoc, docCodex(cx).buoc).length, 1)
})

test('đọc tăng dần: cắt giữa ký tự UTF-8 nhiều byte không làm lệch vị trí', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'pc-'))
  const f = path.join(dir, 'u.jsonl')
  const dong1 = j({ ghi: 'ữữữữữữữữữữ' }) // mỗi "ữ" 3 byte
  const dong2 = j({ a: 1 })
  await fs.writeFile(f, dong1 + dong2)
  // Đuôi bắt đầu giữa một ký tự "ữ".
  for (let duoi = Buffer.byteLength(dong2) + 1; duoi < Buffer.byteLength(dong1 + dong2); duoi++) {
    const r = await docTang(f, undefined, duoi)
    assert.equal(r.text, dong2, `duoi=${duoi}`)
    await fs.appendFile(f, j({ b: duoi }))
    const r2 = await docTang(f, r.viTri)
    assert.equal(r2.text, j({ b: duoi }), `duoi=${duoi} lần 2`)
    await fs.writeFile(f, dong1 + dong2)
  }
})

test('đọc tăng dần: tệp bị ghi lại cùng cỡ hoặc lớn hơn thì đọc lại', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'pc-'))
  const f = path.join(dir, 'w.jsonl')
  await fs.writeFile(f, j({ a: 1 }) + j({ a: 2 }))
  const r1 = await docTang(f, undefined)
  await fs.writeFile(f, j({ x: 1 }) + j({ x: 2 }) + j({ x: 3 })) // ghi lại, lớn hơn
  const r2 = await docTang(f, r1.viTri)
  assert.equal(r2.docLai, true)
  assert.equal(r2.text, j({ x: 1 }) + j({ x: 2 }) + j({ x: 3 }))
})

test('máy kiểm riêng tư: chuỗi ở gốc, và chữ có khoảng trắng trong trường kỹ thuật đều bị bắt', () => {
  assert.ok(kiemRiengTu('một câu hội thoại').length > 0)
  assert.ok(kiemRiengTu({ model: 'đây là câu hỏi của anh' }).length > 0)
  assert.deepEqual(kiemRiengTu({ model: 'claude-opus-5-5', timestamp: '2026-12-15T00:00:01Z', n: 3 }), [])
})

test('Claude: lượt trả lời tin [phien-cache] được gắn cờ làm ấm; tin thật thì không', () => {
  const u = (text: string, t: string) => j({ type: 'user', timestamp: t, message: { role: 'user', content: text } })
  const t =
    u('[phien-cache] Tin tự động', '2026-12-15T00:00:00Z') +
    claudeDong({ req: 'r1', t: '2026-12-15T00:00:01Z' }) +
    j({ type: 'user', timestamp: '2026-12-15T00:00:02Z', message: { content: [{ type: 'tool_result', content: 'x' }] } }) +
    claudeDong({ req: 'r2', t: '2026-12-15T00:00:03Z' }) +
    u('câu hỏi thật', '2026-12-15T00:00:30Z') +
    claudeDong({ req: 'r3', t: '2026-12-15T00:00:31Z' })
  assert.deepEqual(docClaude(t).buoc.map((b) => !!b.lamAm), [true, true, false])
})

test('Codex và Antigravity: lượt trả lời tin [phien-cache] được gắn cờ làm ấm; khối hướng dẫn tự chèn và tin thật thì không', () => {
  const cu = (text: string, t: string) => j({ type: 'response_item', timestamp: t, payload: { type: 'message', role: 'user', content: [{ type: 'input_text', text }] } })
  const cx =
    cu('# AGENTS.md có nhắc [phien-cache] ở giữa', '2026-12-15T00:00:00Z') +
    cu('[phien-cache] Tin tự động', '2026-12-15T00:00:01Z') +
    codexDong('2026-12-15T00:00:02Z', 100, 50, 10) +
    cu('câu hỏi thật', '2026-12-15T00:00:03Z') +
    codexDong('2026-12-15T00:00:04Z', 200, 60, 10)
  assert.deepEqual(docCodex(cx).buoc.map((b) => !!b.lamAm), [true, false])
  const ui = (content: string, i: number) => j({ step_index: i, type: 'USER_INPUT', created_at: `2026-12-15T00:00:0${i}Z`, content })
  const pr = (i: number) => j({ step_index: i, type: 'PLANNER_RESPONSE', created_at: `2026-12-15T00:00:0${i}Z`, input_tokens: 3, cache_read_tokens: 4 })
  const ag = ui('<USER_REQUEST>\n[phien-cache] Tin tự động\n</USER_REQUEST>', 1) + pr(2) + ui('<USER_REQUEST>\ncâu hỏi thật\n</USER_REQUEST>', 3) + pr(4)
  assert.deepEqual(docAntigravity(ag).buoc.map((b) => !!b.lamAm), [true, false])
})
