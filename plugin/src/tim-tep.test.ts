// Phép kiểm tìm tệp nhật ký: một tệp khớp thì nhận, nhiều tệp khớp thì không đoán (trả null).
import { promises as fs } from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'
import { assert, test } from 'orca/testing'
import { timTep, type Goc } from './tim-tep'

const ID = 'abcd1234-0000-4000-8000-000000000001'

async function ghi(p: string) {
  await fs.mkdir(path.dirname(p), { recursive: true })
  await fs.writeFile(p, '{}\n')
}

async function goc(): Promise<Goc> {
  const base = await fs.mkdtemp(path.join(os.tmpdir(), 'tt-'))
  return { home: path.join(base, 'home'), appData: path.join(base, 'appdata') }
}

test('Claude: một thư mục dự án có tệp thì nhận; hai thư mục cùng có thì nhập nhằng, trả null', async () => {
  const g = await goc()
  try {
    const a = path.join(g.home, '.claude', 'projects', 'D--a', `${ID}.jsonl`)
    await ghi(a)
    assert.equal(await timTep('claude', ID, g), a)
    await ghi(path.join(g.home, '.claude', 'projects', 'D--b', `${ID}.jsonl`))
    assert.equal(await timTep('claude', ID, g), null)
  } finally {
    await fs.rm(path.dirname(g.home), { recursive: true, force: true })
  }
})

test('Antigravity: một chỗ có tệp thì nhận; hai chỗ cùng có thì nhập nhằng, trả null', async () => {
  const g = await goc()
  try {
    const duoi = path.join(ID, '.system_generated', 'logs', 'transcript.jsonl')
    const a = path.join(g.home, '.gemini', 'antigravity-cli', 'brain', duoi)
    await ghi(a)
    assert.equal(await timTep('antigravity', ID, g), a)
    await ghi(path.join(g.appData, 'orca', 'agy-sessions', 'c1', 'brain', duoi))
    assert.equal(await timTep('antigravity', ID, g), null)
  } finally {
    await fs.rm(path.dirname(g.home), { recursive: true, force: true })
  }
})
