import { test } from 'node:test'
import { thuMucTam } from './thu-muc-tam'
// Phép kiểm GĐ1: bộ đọc ba agent và lõi tính toán, trên mẫu nhật ký thật đã làm sạch
// (mau/*.jsonl, làm bằng cong-cu/lam-sach-mau.py) và đáp án tính độc lập bằng Python
// (mau/dap-an.json, làm bằng cong-cu/dap-an.py).
import { promises as fs, readFileSync } from 'node:fs'
import * as path from 'node:path'
import { fileURLToPath } from 'node:url'
import { assert } from 'orca/testing'
import { docAntigravity } from './adapters/antigravity'
import { docClaude } from './adapters/claude'
import { docCodex, type NhoCodex } from './adapters/codex'
import { cacheNow, ctxLevel, hitNow } from './core/insights'
import { tuPhien } from './core/tu-phien'
import { docTang } from './doc-tang'
import { kiemMau } from './kiem-rieng-tu'
import { gopBuoc, HAN_CACHE, tyLeTrung, type Buoc, type KetQuaDoc } from './model'

const MAU = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'mau')
const mau = (ten: string) => readFileSync(path.join(MAU, ten), 'utf8')
const DAP_AN = JSON.parse(mau('dap-an.json')) as Record<string, any>

function tom(kq: KetQuaDoc) {
  const b = kq.buoc
  if (b.length === 0) return { soBuoc: 0 }
  const cong = (f: (x: Buoc) => number) => b.reduce((a, x) => a + f(x), 0)
  const tl = tyLeTrung(b)
  return {
    soBuoc: b.length,
    moi: cong((x) => x.moi),
    doc: cong((x) => x.doc),
    ghi: cong((x) => x.ghi),
    ra: cong((x) => x.ra),
    nguCuoi: b.at(-1)!.ngu,
    tyLeTrung: tl === undefined ? null : Math.round(tl * 1e6) / 1e6
  }
}

const DOC: Record<string, (t: string) => KetQuaDoc> = {
  'claude.jsonl': docClaude,
  'claude-agent-con.jsonl': docClaude,
  'codex.jsonl': (t) => docCodex(t),
  'antigravity.jsonl': docAntigravity,
  'antigravity-khong-so.jsonl': docAntigravity
}

for (const [ten, doc] of Object.entries(DOC)) {
  test(`đúng số token, tỷ lệ cache, ngữ cảnh: ${ten}`, () => {
    assert.deepEqual(tom(doc(mau(ten))), DAP_AN[ten])
  })
}

test('Claude: khử trùng requestId (mẫu có 108 dòng usage nhưng 42 lượt gọi)', () => {
  const kq = docClaude(mau('claude.jsonl'))
  assert.equal(kq.buoc.length, 42)
  assert.equal(new Set(kq.buoc.map((b) => b.khoa)).size, 42)
})

test('Claude: dòng của agent con (isSidechain) không tính vào phiên chính', () => {
  assert.equal(docClaude(mau('claude-agent-con.jsonl')).buoc.length, 0)
})

test('dòng ghi dở ở cuối bị bỏ, không làm đổi số', () => {
  for (const [ten, doc] of Object.entries(DOC)) {
    const goc = tom(doc(mau(ten)))
    const doDang = doc(mau(ten) + '{"type":"assistant","requestId":"req_x","message":{"usage":{"input_tokens":99')
    assert.deepEqual(tom(doDang), goc, ten)
    assert.equal(doDang.dongHong, 0, ten)
  }
})

test('Antigravity: tệp không có số token thì báo "không có dữ liệu", không phải 0', () => {
  const kq = docAntigravity(mau('antigravity-khong-so.jsonl'))
  assert.equal(kq.khongCoSo, true)
  assert.equal(kq.buoc.length, 0)
  assert.equal(docAntigravity(mau('antigravity.jsonl')).khongCoSo, false)
})

test('Codex: dùng số từng lượt, không dùng số cộng dồn; đầu vào mới = input − cached', () => {
  const kq = docCodex(mau('codex.jsonl'))
  // Nếu cộng nhầm total_token_usage, tổng đọc cache sẽ lớn hơn nhiều so với đáp án.
  assert.equal(tom(kq).doc, DAP_AN['codex.jsonl'].doc)
  for (const b of kq.buoc) assert.ok(b.moi >= 0 && b.ngu === b.moi + b.doc + b.ghi)
  assert.ok(kq.buoc.every((b) => b.cuaSo && b.cuaSo > 0))
})

test('đọc làm hai lần (tăng dần) rồi gộp cho cùng kết quả như đọc một lần', () => {
  for (const [ten, doc] of Object.entries(DOC)) {
    const t = mau(ten)
    const giua = t.indexOf('\n', Math.floor(t.length / 2)) + 1
    let a: KetQuaDoc
    let b: KetQuaDoc
    if (ten === 'codex.jsonl') {
      const nho: NhoCodex = {}
      a = docCodex(t.slice(0, giua), nho)
      b = docCodex(t.slice(giua), nho)
    } else {
      a = doc(t.slice(0, giua))
      b = doc(t.slice(giua))
    }
    const gop = gopBuoc(a.buoc, b.buoc)
    assert.deepEqual(tom({ ...a, buoc: gop }), tom(doc(t)), ten)
  }
})

test('mẫu kiểm không còn sót nội dung hội thoại', () => {
  for (const ten of Object.keys(DOC)) assert.deepEqual(kiemMau(mau(ten)), [], ten)
})

test('máy kiểm riêng tư bắt được mẫu còn sót nội dung (ca cố ý sai)', () => {
  const xau = '{"type":"assistant","message":{"content":[{"type":"text","text":"bí mật"}]}}\n{"type":"x","ghiChu":"lộ"}\n'
  const loi = kiemMau(xau)
  assert.ok(loi.some((e) => e.includes('content')))
  assert.ok(loi.some((e) => e.includes('ghiChu')))
})

test('đọc tăng dần: dòng ghi dở để lần sau, tệp bị cắt ngắn thì đọc lại', async (ctx) => {
  const dir = thuMucTam(ctx, 'pc-')
  const f = path.join(dir, 'a.jsonl')
  await fs.writeFile(f, '{"a":1}\n{"a":2}\n{"a":')
  const l1 = await docTang(f, undefined)
  assert.equal(l1.text, '{"a":1}\n{"a":2}\n')
  assert.equal(l1.docLai, true)
  await fs.appendFile(f, '3}\n')
  const l2 = await docTang(f, l1.viTri)
  assert.equal(l2.text, '{"a":3}\n')
  assert.equal(l2.docLai, false)
  const l3 = await docTang(f, l2.viTri)
  assert.equal(l3.text, '')
  await fs.writeFile(f, '{"b":1}\n') // tệp bị ghi lại, nhỏ hơn vị trí đã nhớ
  const l4 = await docTang(f, l3.viTri)
  assert.equal(l4.docLai, true)
  assert.equal(l4.text, '{"b":1}\n')
  // Lần đầu với đuôi nhỏ: bỏ dòng đầu bị cắt.
  await fs.writeFile(f, '{"x":"' + 'y'.repeat(50) + '"}\n{"a":9}\n')
  const l5 = await docTang(f, undefined, 12)
  assert.equal(l5.text, '{"a":9}\n')
})

test('lõi tính toán chạy trên dạng chung: Claude đếm ngược, Codex và Antigravity không', () => {
  const now = Date.parse('2026-12-15T12:00:00Z')
  const claude = tuPhien({ agent: 'claude', sessionId: 's1', hanCache: HAN_CACHE.claude, buoc: docClaude(mau('claude.jsonl')).buoc }, now)
  assert.ok(claude.cache, 'Claude phải có thông tin cache')
  assert.notEqual(cacheNow(claude).kind, 'none')
  assert.equal(ctxLevel(claude).level >= 1, true) // ngữ cảnh cuối 283K ≥ 250K: nên /compact
  assert.ok((hitNow(claude).rate ?? 0) > 0.9)
  for (const [agent, ten, doc] of [
    ['codex', 'codex.jsonl', (t: string) => docCodex(t)],
    ['antigravity', 'antigravity.jsonl', docAntigravity]
  ] as const) {
    const v = tuPhien({ agent, sessionId: 's', hanCache: HAN_CACHE[agent], buoc: doc(mau(ten)).buoc }, now)
    assert.equal(cacheNow(v).kind, 'none', agent)
    assert.ok(hitNow(v).rate !== undefined, agent)
  }
})
