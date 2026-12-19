// Phép kiểm tìm tệp nhật ký: một tệp khớp thì nhận, nhiều tệp khớp thì không đoán (trả null).
import { test, type TestContext } from 'node:test'
import { thuMucTam } from './thu-muc-tam'
import { promises as fs } from 'node:fs'
import * as path from 'node:path'
import { assert } from 'orca/testing'
import { timTep, type Goc } from './tim-tep'

const ID = 'abcd1234-0000-4000-8000-000000000001'

async function ghi(p: string) {
  await fs.mkdir(path.dirname(p), { recursive: true })
  await fs.writeFile(p, '{}\n')
}

function goc(ctx: TestContext): Goc {
  const base = thuMucTam(ctx, 'tt-')
  return { home: path.join(base, 'home'), appData: path.join(base, 'appdata') }
}

test('Claude: một thư mục dự án có tệp thì nhận; hai thư mục cùng có thì nhập nhằng, trả null', async (ctx) => {
  const g = goc(ctx)
  {
    const a = path.join(g.home, '.claude', 'projects', 'D--a', `${ID}.jsonl`)
    await ghi(a)
    assert.equal(await timTep('claude', ID, g), a)
    await ghi(path.join(g.home, '.claude', 'projects', 'D--b', `${ID}.jsonl`))
    assert.equal(await timTep('claude', ID, g), null)
  }
})

test('Antigravity: một chỗ có tệp thì nhận; hai chỗ cùng có thì nhập nhằng, trả null', async (ctx) => {
  const g = goc(ctx)
  {
    const duoi = path.join(ID, '.system_generated', 'logs', 'transcript.jsonl')
    const a = path.join(g.home, '.gemini', 'antigravity-cli', 'brain', duoi)
    await ghi(a)
    assert.equal(await timTep('antigravity', ID, g), a)
    await ghi(path.join(g.appData, 'orca', 'agy-sessions', 'c1', 'brain', duoi))
    assert.equal(await timTep('antigravity', ID, g), null)
  }
})

test('Codex: cùng id ở cả hai gốc (~/.codex và codex-runtime-home của Orca) thì nhập nhằng, trả null', async (ctx) => {
  const g = goc(ctx)
  const a = path.join(g.home, '.codex', 'sessions', '2026', '12', '20', `rollout-2026-12-20T00-00-00-${ID}.jsonl`)
  await ghi(a)
  assert.equal(await timTep('codex', ID, g), a)
  await ghi(path.join(g.appData, 'orca', 'codex-runtime-home', 'w1', 'sessions', '2026', '12', '20', `rollout-2026-12-20T01-00-00-${ID}.jsonl`))
  assert.equal(await timTep('codex', ID, g), null)
})
