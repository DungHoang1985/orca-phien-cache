import { test, type TestContext } from 'node:test'
// Phép kiểm GĐ0 trên dữ liệu giả (không dùng nhật ký thật).
import { mkdtempSync, realpathSync, promises as fs } from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'
import { assert, mockHost, mountWorker } from 'orca/testing'
import { demBuoc, docDuoi, timTepNhatKy, type Roots } from './tham-do'
import * as main from './worker'

const BI_MAT = 'NOI-DUNG-BI-MAT-KHONG-DUOC-LO'

async function taoGoc(ctx: TestContext): Promise<Roots> {
  // Đồng bộ: không có khoảng await giữa tạo thư mục và đăng ký dọn (kiểm mù Duet PR #15).
  const base = mkdtempSync(path.join(realpathSync(os.tmpdir()), 'gd0-'))
  ctx.after(() => fs.rm(base, { recursive: true, force: true, maxRetries: 3, retryDelay: 50 }))
  const home = path.join(base, 'home')
  const appData = path.join(base, 'appdata')
  const claudeDir = path.join(home, '.claude', 'projects', 'D--du-an')
  await fs.mkdir(claudeDir, { recursive: true })
  const line = (rid: string) =>
    JSON.stringify({
      type: 'assistant',
      requestId: rid,
      message: { model: 'claude-x', usage: { input_tokens: 5, output_tokens: 1 }, content: [{ type: 'text', text: BI_MAT }] }
    })
  // 3 dòng nhưng 2 requestId: phải đếm requestIdKhac = 2. Dòng cuối ghi dở, không có \n.
  await fs.writeFile(path.join(claudeDir, 'native-1.jsonl'), [line('r1'), line('r1'), line('r2')].join('\n') + '\n{"type":"assi')
  const agy = path.join(appData, 'orca', 'agy-sessions', 'o1', 'brain', 'native-3', '.system_generated', 'logs')
  await fs.mkdir(agy, { recursive: true })
  await fs.writeFile(path.join(agy, 'transcript.jsonl'), JSON.stringify({ step: { model: 'g', input_tokens: 3 } }) + '\n')
  const codex = path.join(home, '.codex', 'sessions', '2026', '12', '15')
  await fs.mkdir(codex, { recursive: true })
  await fs.writeFile(
    path.join(codex, 'rollout-2026-12-15T00-00-00-native-2.jsonl'),
    JSON.stringify({ type: 'event_msg', payload: { type: 'token_count', info: { last_token_usage: { input_tokens: 1 } } } }) + '\n'
  )
  return { home, appData }
}

test('đọc đuôi bỏ dòng ghi dở, đếm khử trùng requestId', async (ctx) => {
  const r = await taoGoc(ctx)
  const loc = await timTepNhatKy('claude', 'native-1', r)
  assert.ok(loc)
  const text = await docDuoi(loc!.file, 1 << 20)
  const d = demBuoc('claude', text)
  assert.equal(d.dong, 3)
  assert.equal(d.buocCoToken, 3)
  assert.equal(d.requestIdKhac, 2)
})

test('tìm được tệp codex và antigravity theo id gốc; id lạ thì không đoán', async (ctx) => {
  const r = await taoGoc(ctx)
  assert.equal((await timTepNhatKy('codex', 'native-2', r))?.noi, 'codexSessions')
  assert.equal((await timTepNhatKy('antigravity', 'native-3', r))?.noi, 'agySessions')
  assert.equal(await timTepNhatKy('claude', 'khong-co', r), null)
})

test('worker không trả tiêu đề phiên ra ngoài', async (ctx) => {
  const host = mockHost({
    results: {
      'workspace.list': { workspaces: [{ id: 'w1', kind: 'folder', name: 'n', path: 'p', branch: null, hostId: 'local' }], truncated: false },
      'agents.list': {
        agents: [{ terminalId: 't1', title: BI_MAT, agent: 'claude', state: 'done', stateStartedAt: 0, sessionId: 'orca-1' }]
      },
      'agent.listSessions': {
        sessions: [
          { sessionId: 'native-x', agent: 'claude', title: BI_MAT, workspaceId: 'w1', hostId: 'local', branch: null, createdAt: 0, updatedAt: 0, messageCount: 1, totalTokens: 1, running: true }
        ],
        truncated: false
      }
    }
  })
  const w = await mountWorker(main, { host })
  const out = JSON.stringify(await w.request('gd0.b'))
  assert.ok(!out.includes(BI_MAT), 'lộ tiêu đề phiên')
  assert.ok(!w.logs.join('\n').includes(BI_MAT), 'lộ vào nhật ký plugin')
  assert.deepEqual(w.refusals, [])
  await w.deactivate()
})

test('id gốc lạ (có ..) bị từ chối, không ghép theo hậu tố trần', async (ctx) => {
  const r = await taoGoc(ctx)
  assert.equal(await timTepNhatKy('claude', '../D--du-an/native-1', r), null)
  // "ve-2" là hậu tố của "native-2" nhưng không phải id: không được khớp.
  assert.equal(await timTepNhatKy('codex', 've-2', r), null)
})

test('agent không có sessionId lẫn terminal thì không bị gộp làm một', async (ctx) => {
  const host = mockHost({
    results: {
      'workspace.list': { workspaces: [{ id: 'w1', kind: 'folder', name: 'n', path: 'p', branch: null, hostId: 'local' }], truncated: false },
      'agents.list': {
        agents: [
          { terminalId: null, title: 'x', agent: 'claude', state: 'done', stateStartedAt: 0, sessionId: null },
          { terminalId: null, title: 'y', agent: 'antigravity', state: 'done', stateStartedAt: 0, sessionId: null }
        ]
      },
      'agent.listSessions': { sessions: [], truncated: false }
    }
  })
  const w = await mountWorker(main, { host })
  const out = (await w.request('gd0.b')) as { soAgentKhongTrung: number }
  assert.equal(out.soAgentKhongTrung, 2)
  await w.deactivate()
})

test('phiên done không có sessionId không bị gán vào tệp của phiên khác cùng workspace', async (ctx) => {
  const host = mockHost({
    results: {
      'workspace.list': { workspaces: [{ id: 'w1', kind: 'folder', name: 'n', path: 'p', branch: null, hostId: 'local' }], truncated: false },
      'agents.list': {
        agents: [{ terminalId: null, title: 'x', agent: 'claude', state: 'done', stateStartedAt: 0, sessionId: null }]
      },
      'agent.listSessions': {
        sessions: [
          { sessionId: 'phien-khac-dang-chay', agent: 'claude', title: 't', workspaceId: 'w1', hostId: 'local', branch: null, createdAt: 0, updatedAt: 0, messageCount: 1, totalTokens: 1, running: true }
        ],
        truncated: false
      }
    }
  })
  const w = await mountWorker(main, { host })
  const out = (await w.request('gd0.b')) as { rows: { duong: string | null; tep: unknown }[] }
  assert.equal(out.rows[0].duong, null)
  assert.equal(out.rows[0].tep, null)
  await w.deactivate()
})

test('đuôi tệp chỉ có một dòng dài bị cắt thì trả rỗng; id Codex trùng ở hai tệp thì không đoán', async (ctx) => {
  const r = await taoGoc(ctx)
  const dai = path.join(r.home, 'dai.jsonl')
  await fs.writeFile(dai, 'x'.repeat(5000) + '\n')
  assert.equal(await docDuoi(dai, 100), '')
  const khac = path.join(r.home, '.codex', 'sessions', '2026', '12', '14')
  await fs.mkdir(khac, { recursive: true })
  await fs.writeFile(path.join(khac, 'rollout-x-native-2.jsonl'), '{}\n')
  assert.equal(await timTepNhatKy('codex', 'native-2', r), null)
})
