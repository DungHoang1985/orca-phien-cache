import { test, type TestContext } from 'node:test'
import { thuMucTam } from './thu-muc-tam'
// Phép kiểm tự đặt tên phiên (3A). Kho giả trong bộ nhớ, lệnh đổi tên giả, tệp nhật ký tạm.
import { promises as fs } from 'node:fs'
import * as path from 'node:path'
import { assert } from 'orca/testing'
import { DatTen, idChat, KHOA_BAT_LUC, tenPhien, type Kho } from './dat-ten'

// Worker ghi tệp sap-nguoi.json: trong phép kiểm ghi vào thư mục tạm, không đụng tệp thật
// (lỗi gặp 16/12/2026: phép kiểm này đã ghi đè tệp thật mà lịch của Thủy Còi đọc).

const khoGia = (dau: Record<string, unknown> = {}): Kho & { du: Record<string, unknown> } => {
  const du: Record<string, unknown> = { ...dau }
  return { du, get: async (k) => du[k] ?? null, set: async (k, v) => void (du[k] = v) }
}
const GIO = Date.parse('2026-12-15T06:00:00Z')
/** Worker ghi tệp sap-nguoi.json: trỏ vào thư mục tạm của phép thử, trả lại biến cũ khi xong. */
function tepSapNguoiTam(ctx: TestContext, tienTo: string): void {
  const cu = process.env.PHIEN_CACHE_SAP_NGUOI
  ctx.after(() => {
    if (cu === undefined) delete process.env.PHIEN_CACHE_SAP_NGUOI
    else process.env.PHIEN_CACHE_SAP_NGUOI = cu
  })
  process.env.PHIEN_CACHE_SAP_NGUOI = path.join(thuMucTam(ctx, tienTo), 'sap-nguoi.json')
}

async function tep(ctx: TestContext, gio: number): Promise<string> {
  const dir = thuMucTam(ctx, 'dt-')
  const f = path.join(dir, 'a.jsonl')
  await fs.writeFile(f, JSON.stringify({ type: 'user', timestamp: new Date(gio).toISOString() }) + '\n')
  return f
}
const ID1 = '11111111-1111-1111-1111-111111111111'
const ID2 = '22222222-2222-2222-2222-222222222222'
const ID3 = '33333333-3333-3333-3333-333333333333'

test('nhận id chat từ paneKey; pane terminal thì không', () => {
  assert.equal(idChat(`structured-agent-session-${ID1}:18bd1c6b-3815-4c88-a79c-8ccc0ae99003`), ID1)
  assert.equal(idChat('tab-1:pane-1'), null)
  assert.equal(idChat(undefined), null)
})

test('tên: dự án, số thứ tự, ngày/tháng', () => {
  assert.equal(tenPhien('orca-phien-cache', 3, Date.parse('2026-12-15T06:00:00Z')), 'orca-phien-cache #3 · 15/12')
})

test('phiên mới sau mốc: đánh số theo dự án trong ngày; mỗi phiên một lần; sang ngày đếm lại', async (ctx) => {
  let bay = GIO
  const kho = khoGia({ [KHOA_BAT_LUC]: GIO - 60_000 })
  const da: string[] = []
  const dt = new DatTen(kho, async (_id, ten) => (da.push(ten), true), () => bay)
  assert.equal(await dt.xet(ID1, await tep(ctx, GIO), 'du-an'), 'du-an #1 · 15/12')
  assert.equal(await dt.xet(ID2, await tep(ctx, GIO), 'du-an'), 'du-an #2 · 15/12')
  assert.equal(await dt.xet(ID3, await tep(ctx, GIO), 'khac'), 'khac #1 · 15/12')
  assert.equal(await dt.xet(ID1, await tep(ctx, GIO), 'du-an'), null) // đã đặt rồi
  bay = GIO + 24 * 3_600_000
  assert.equal(await dt.xet('44444444-4444-4444-4444-444444444444', await tep(ctx, bay), 'du-an'), 'du-an #1 · 16/12')
  assert.equal(da.length, 4)
})

test('phiên có lượt đầu trước lúc bật tính năng thì không đổi tên', async (ctx) => {
  const kho = khoGia({ [KHOA_BAT_LUC]: GIO })
  let goi = 0
  const dt = new DatTen(kho, async () => (goi++, true), () => GIO + 1000)
  assert.equal(await dt.xet(ID1, await tep(ctx, GIO - 3_600_000), 'du-an'), null)
  assert.equal(goi, 0)
})

test('đổi tên lỗi thì không tính số, lần sau thử lại', async (ctx) => {
  const kho = khoGia({ [KHOA_BAT_LUC]: GIO - 1 })
  let lan = 0
  const dt = new DatTen(kho, async () => ++lan > 1, () => GIO)
  const f = await tep(ctx, GIO)
  assert.equal(await dt.xet(ID1, f, 'du-an'), null)
  assert.equal(await dt.xet(ID1, f, 'du-an'), 'du-an #1 · 15/12')
})

test('lần đầu bật: ghi mốc là lúc bật, không phải 0', async (ctx) => {
  const kho = khoGia()
  const dt = new DatTen(kho, async () => true, () => GIO)
  assert.equal(await dt.damBaoMoc(), GIO)
  assert.equal(kho.du[KHOA_BAT_LUC], GIO)
})

test('worker: phiên chat mới mà tệp nhật ký có sau sự kiện vẫn được đặt tên ở chu kỳ sau; danh sách chờ lưu trong storage', async (ctx) => {
  const { mountWorker, mockHost } = await import('orca/testing')
  const main = await import('./worker')
  const host = mockHost({
    results: {
      'workspace.list': { workspaces: [{ id: 'w1', kind: 'folder', name: 'du-an', path: 'p', branch: null, hostId: 'local' }], truncated: false },
      'agents.list': { agents: [] }
    }
  })
  tepSapNguoiTam(ctx, 'pc-worker-')
  const w = await mountWorker(main, { host })
  try {
    await w.emit('agent.status.changed', {
      workspaceId: 'w1',
      paneKey: `structured-agent-session-${ID1}:x`,
      state: 'working',
      receivedAt: Date.now(),
      sessionId: 'khong-co-tep-nay'
    })
    const cho = (await w.host.data().storage) as Record<string, unknown>
    const muc = (cho['datTen.cho'] as Record<string, { id: string; luc: number }>)['khong-co-tep-nay']
    assert.equal(muc.id, ID1)
    assert.ok(Math.abs(Date.now() - muc.luc) < 60_000)
  } finally {
    await w.deactivate()
  }
})

test('worker: hàng chờ đặt tên tự dọn mục đã xét (kể cả phiên đã rời danh bạ) và mục quá 24 giờ', async (ctx) => {
  const { mountWorker, mockHost } = await import('orca/testing')
  const main = await import('./worker')
  tepSapNguoiTam(ctx, 'dt-worker-')
  const luc = Date.now()
  const host = mockHost({
    storage: {
      'datTen.daDat': [ID1],
      'datTen.cho': { 'da-xet': ID1, 'qua-han': { id: ID2, luc: luc - 25 * 3_600_000 }, 'con-han': { id: ID3, luc: luc - 23 * 3_600_000 }, 'ban-cu': ID2 }
    },
    results: { 'workspace.list': { workspaces: [], truncated: false } }
  })
  const w = await mountWorker(main, { host })
  try {
    await w.emit('agent.status.changed', { workspaceId: 'w1', paneKey: 'terminal-1', state: 'working', receivedAt: luc })
    const cho = ((await w.host.data().storage) as Record<string, any>)['datTen.cho']
    assert.deepEqual(Object.keys(cho).sort(), ['ban-cu', 'con-han'])
    assert.equal(cho['ban-cu'].id, ID2)
  } finally {
    await w.deactivate()
  }
})

test('worker: hàng chờ kiểu cũ (không có giờ) được ghi lại ngay khi nạp, hạn 24 giờ tính từ lần nạp đầu qua các lần mở Orca', async (ctx) => {
  const { mountWorker, mockHost } = await import('orca/testing')
  const main = await import('./worker')
  tepSapNguoiTam(ctx, 'dt-worker-')
  const t0 = Date.parse('2026-12-23T00:00:00Z')
  ctx.mock.timers.enable({ apis: ['Date'], now: t0 })
  let cho: Record<string, unknown> = { 'ban-cu': ID2 }
  for (const [gio, con] of [[0, true], [12, true], [25, false]] as const) {
    ctx.mock.timers.setTime(t0 + gio * 3_600_000)
    const w = await mountWorker(main, { host: mockHost({ storage: { 'datTen.cho': cho as any }, results: { 'workspace.list': { workspaces: [], truncated: false } } }) })
    try {
      await w.emit('agent.status.changed', { workspaceId: 'w1', paneKey: 'terminal-1', state: 'working', receivedAt: 1 })
      cho = ((await w.host.data().storage) as Record<string, any>)['datTen.cho']
      assert.deepEqual(cho, con ? { 'ban-cu': { id: ID2, luc: t0 } } : {}, `${gio} giờ`)
    } finally {
      await w.deactivate()
    }
  }
})

test('worker: phiên chuyển sang pane terminal (resume) thì quên id chat cũ, máy ngoài không nhận id đó', async (ctx) => {
  const { mountWorker, mockHost } = await import('orca/testing')
  const main = await import('./worker')
  tepSapNguoiTam(ctx, 'dt-worker-')
  const host = mockHost({
    results: {
      'workspace.list': { workspaces: [{ id: 'w1', kind: 'folder', name: 'du-an', path: 'p', branch: null, hostId: 'local' }], truncated: false },
      'agents.list': { agents: [] }
    }
  })
  const w = await mountWorker(main, { host })
  try {
    const sk = (paneKey: string) => ({ workspaceId: 'w1', paneKey, state: 'done' as const, receivedAt: Date.now(), sessionId: 's-resume' })
    await w.emit('agent.status.changed', sk(`structured-agent-session-${ID1}:x`))
    let kho = (await w.host.data().storage) as Record<string, any>
    assert.equal(kho['lamAm.idOrca']['s-resume'], ID1)
    assert.equal(kho['lamAm.phienCuaId'][ID1], 's-resume')
    await w.emit('agent.status.changed', sk('terminal-pane-1'))
    kho = (await w.host.data().storage) as Record<string, any>
    assert.equal(kho['lamAm.idOrca']['s-resume'], undefined)
    assert.equal(kho['lamAm.phienCuaId'][ID1], undefined)
  } finally {
    await w.deactivate()
  }
})

test('worker: sự kiện chat KHÔNG kèm phiên (chat mới, /clear) bỏ chủ cũ của chat trong cả hai bảng', async (ctx) => {
  const { mountWorker, mockHost } = await import('orca/testing')
  const main = await import('./worker')
  tepSapNguoiTam(ctx, 'dt-worker-')
  const host = mockHost({
    results: {
      'workspace.list': { workspaces: [{ id: 'w1', kind: 'folder', name: 'du-an', path: 'p', branch: null, hostId: 'local' }], truncated: false },
      'agents.list': { agents: [] }
    }
  })
  const w = await mountWorker(main, { host })
  try {
    // Id có chữ cái, gửi bằng chữ hoa: bảng phải dùng khóa chữ thường (một chat, một khóa).
    const idHoa = 'ABCDEF12-3456-7890-ABCD-EF1234567890'
    const pane = `structured-agent-session-${idHoa}:x`
    await w.emit('agent.status.changed', { workspaceId: 'w1', paneKey: pane, state: 'done', receivedAt: Date.now(), sessionId: 's-cu' })
    let kho = (await w.host.data().storage) as Record<string, any>
    assert.equal(kho['lamAm.phienCuaId'][idHoa.toLowerCase()], 's-cu')
    assert.equal(kho['lamAm.phienCuaId'][idHoa], undefined)
    await w.emit('agent.status.changed', { workspaceId: 'w1', paneKey: pane, state: 'waiting', receivedAt: Date.now() })
    kho = (await w.host.data().storage) as Record<string, any>
    assert.equal(kho['lamAm.phienCuaId'][idHoa.toLowerCase()], undefined)
    assert.equal(kho['lamAm.idOrca']['s-cu'], undefined)
  } finally {
    await w.deactivate()
  }
})

test('worker: lối cho máy (phien.may) chỉ đưa id chat còn chứa đúng phiên; chat chuyển phiên hay phiên sang terminal thì null', async (ctx) => {
  const { mountWorker, mockHost } = await import('orca/testing')
  const main = await import('./worker')
  tepSapNguoiTam(ctx, 'dt-may-')
  // Home giả: worker tìm tệp nhật ký Claude của phiên ở đây (os.homedir đọc USERPROFILE/HOME).
  const home = thuMucTam(ctx, 'dt-home-')
  const cu = { u: process.env.USERPROFILE, h: process.env.HOME }
  ctx.after(() => {
    for (const [k, v] of [['USERPROFILE', cu.u], ['HOME', cu.h]] as const) if (v === undefined) delete process.env[k]; else process.env[k] = v
  })
  process.env.USERPROFILE = home
  process.env.HOME = home
  const thuMuc = path.join(home, '.claude', 'projects', 'D--du-an')
  await fs.mkdir(thuMuc, { recursive: true })
  const dong = JSON.stringify({ type: 'assistant', requestId: 'r1', timestamp: new Date(Date.now() - 60_000).toISOString(), message: { model: 'claude-x', usage: { input_tokens: 2, cache_read_input_tokens: 900, cache_creation_input_tokens: 100, cache_creation: { ephemeral_1h_input_tokens: 100 }, output_tokens: 5 } } }) + '\n'
  await fs.writeFile(path.join(thuMuc, 's-may.jsonl'), dong)
  const host = mockHost({
    storage: {
      'lamAm.phien': { s1: { bat: true, daGui: [] } },
      'lamAm.idOrca': { 's-may': ID1 },
      'lamAm.phienCuaId': { [ID1]: 's-may' }
    },
    results: {
      'workspace.list': { workspaces: [{ id: 'w1', kind: 'folder', name: 'du-an', path: 'p', branch: null, hostId: 'local' }], truncated: false },
      'agents.list': { agents: [{ terminalId: null, title: 't', agent: 'claude', state: 'done', stateStartedAt: Date.now(), sessionId: 's-may' }] }
    }
  })
  const w = await mountWorker(main, { host })
  try {
    const may = async () => ((await w.request('phien.may', {} as any)) as any[]).find((d) => d.sessionId === 's-may')
    const truoc = await may()
    assert.equal(truoc.idOrca, null)
    assert.equal(truoc.lamAm, false)
    assert.equal(truoc.khoa, true)
    assert.equal(truoc.khoaLyDo, 'Đã thôi tự làm ấm từ 22/12/2026.')
    const kho = (await w.host.data().storage) as Record<string, unknown>
    assert.deepEqual(kho['lamAm.idOrca'], { 's-may': ID1 })
    assert.deepEqual(kho['lamAm.phienCuaId'], { [ID1]: 's-may' })
    const pane = `structured-agent-session-${ID1}:x`
    await w.emit('agent.status.changed', { workspaceId: 'w1', paneKey: pane, state: 'done', receivedAt: Date.now(), sessionId: 's-may' })
    assert.equal((await may())?.idOrca, ID1)
    await w.emit('agent.status.changed', { workspaceId: 'w1', paneKey: pane, state: 'done', receivedAt: Date.now(), sessionId: 's-khac' })
    assert.equal((await may())?.idOrca, null)
    await w.emit('agent.status.changed', { workspaceId: 'w1', paneKey: pane, state: 'done', receivedAt: Date.now(), sessionId: 's-may' })
    assert.equal((await may())?.idOrca, ID1)
    await w.emit('agent.status.changed', { workspaceId: 'w1', paneKey: 'terminal-pane-1', state: 'done', receivedAt: Date.now(), sessionId: 's-may' })
    assert.equal((await may())?.idOrca, null)
  } finally {
    await w.deactivate()
  }
})

test('hai phiên mới cùng lúc không lấy trùng số thứ tự', async (ctx) => {
  const kho = khoGia({ [KHOA_BAT_LUC]: GIO - 1 })
  const dt = new DatTen(kho, async () => (await new Promise((r) => setTimeout(r, 5)), true), () => GIO)
  // Tạo cả hai tệp TRƯỚC rồi mới gọi cùng lúc: tạo tệp giữa hai lệnh gọi thì máy chậm làm lệnh đầu
  // xong trước khi lệnh sau bắt đầu, phép thử không còn đo chạy chồng (ca cố ý sai lọt 19/12/2026).
  const [t1, t2] = [await tep(ctx, GIO), await tep(ctx, GIO)]
  const [a, b] = await Promise.all([dt.xet(ID1, t1, 'du-an'), dt.xet(ID2, t2, 'du-an')])
  assert.deepEqual([a, b].sort(), ['du-an #1 · 15/12', 'du-an #2 · 15/12'])
})

test('đường orca.exe: biến môi trường lạ thì không dùng', async (ctx) => {
  const { duongOrca } = await import('./dat-ten')
  const cu = process.env.ORCA_CLI_COMMAND
  try {
    process.env.ORCA_CLI_COMMAND = 'C:\\tam\\khac.exe'
    assert.ok(duongOrca().toLowerCase().endsWith('orca.exe'))
    assert.ok(!duongOrca().includes('khac.exe'))
  } finally {
    if (cu === undefined) delete process.env.ORCA_CLI_COMMAND
    else process.env.ORCA_CLI_COMMAND = cu
  }
})

// Thay MỌI hàm mở tiến trình trong suốt phép thử, kể cả khi worker nhập theo tên. Chỉ cho qua `orca automations runs`
// bằng execFile; lệnh khác bị ghi lại dưới tên hàm để phép khẳng định trượt, và không bao giờ chạy thật.
const HAM_MO_TIEN_TRINH = ['execFile', 'execFileSync', 'exec', 'execSync', 'spawn', 'spawnSync', 'fork'] as const
async function orcaGia(ctx: TestContext) {
  const { createRequire, syncBuiltinESMExports } = await import('node:module')
  const cp = createRequire(import.meta.url)('node:child_process')
  const cu = Object.fromEntries(HAM_MO_TIEN_TRINH.map((h) => [h, cp[h]]))
  const goi: string[][] = []
  for (const h of HAM_MO_TIEN_TRINH)
    cp[h] = (_tep: string, args: string[], _opts: unknown, cb: Function) => {
      if (h === 'execFile' && args?.[0] === 'automations' && args[1] === 'runs') {
        goi.push(args)
        cb(null, JSON.stringify({ ok: true, result: { runs: [] } }))
        return
      }
      goi.push([h, String(_tep)])
      throw new Error('tiến trình ngoài danh sách cho phép')
    }
  process.env.PHIEN_CACHE_ORCA_GIA = '1'
  syncBuiltinESMExports()
  ctx.after(() => {
    delete process.env.PHIEN_CACHE_ORCA_GIA
    Object.assign(cp, cu)
    syncBuiltinESMExports()
  })
  return goi
}

test('Claude nghỉ 55,5 phút, công tắc cũ bật: chỉ đọc lịch Orca', async (ctx) => {
  const goi = await orcaGia(ctx)
  const { mountWorker, mockHost } = await import('orca/testing')
  const main = await import('./worker')
  tepSapNguoiTam(ctx, 'dt-may-')
  // Home giả: worker tìm tệp nhật ký Claude của phiên ở đây (os.homedir đọc USERPROFILE/HOME).
  const home = thuMucTam(ctx, 'dt-home-')
  const cu = { u: process.env.USERPROFILE, h: process.env.HOME }
  ctx.after(() => {
    for (const [k, v] of [['USERPROFILE', cu.u], ['HOME', cu.h]] as const) if (v === undefined) delete process.env[k]; else process.env[k] = v
  })
  process.env.USERPROFILE = home
  process.env.HOME = home
  const thuMuc = path.join(home, '.claude', 'projects', 'D--du-an')
  await fs.mkdir(thuMuc, { recursive: true })
  const dong = JSON.stringify({ type: 'assistant', requestId: 'r1', timestamp: new Date(Date.now() - 55.5 * 60_000).toISOString(), message: { model: 'claude-x', usage: { input_tokens: 2, cache_read_input_tokens: 230000, cache_creation_input_tokens: 100, cache_creation: { ephemeral_1h_input_tokens: 100 }, output_tokens: 5 } } }) + '\n'
  await fs.writeFile(path.join(thuMuc, 's-may.jsonl'), dong)
  const host = mockHost({
    storage: {
      'lamAm.phien': { 's-may': { bat: true, daGui: [] } },
      'lamAm.idOrca': { 's-may': ID1 },
      'lamAm.phienCuaId': { [ID1]: 's-may' }
    },
    results: {
      'workspace.list': { workspaces: [{ id: 'w1', kind: 'folder', name: 'du-an', path: 'p', branch: null, hostId: 'local' }], truncated: false },
      'agents.list': { agents: [{ terminalId: 'gia', title: 't', agent: 'claude', state: 'waiting', stateStartedAt: Date.now(), sessionId: 's-may' }] }
    }
  })
  // Bộ hẹn giờ giả: đường gửi từ chu kỳ định kỳ cũng phải lọt vào rào.
  const { CHU_KY_MS } = main
  ctx.mock.timers.enable({ apis: ['setInterval'] })
  const w = await mountWorker(main, { host })
  try {
    await w.emit('agent.status.changed', { workspaceId: 'w1', paneKey: `structured-agent-session-${ID1}:x`, state: 'waiting', receivedAt: Date.now(), sessionId: 's-may' })
    for (let i = 0; i < 3; i++) {
      ctx.mock.timers.tick(CHU_KY_MS)
      await new Promise((r) => setTimeout(r, 100))
    }
    const ds = await w.request('phien.may', {} as any) as any[]
    assert.equal(ds[0]?.phutCon, 4)
    assert.ok(goi.length > 0)
    for (const args of goi) assert.deepEqual(args.slice(0, 2), ['automations', 'runs'])
    // Host API: chỉ các lệnh đọc và cập nhật thanh trạng thái.
    const duocPhep = /^(workspace\.list|agents\.list|statusBar\.update|panels\.post|log|(storage|settings|secrets)\.[A-Za-z]+|(events|panels|commands)\.(on|handle|register|subscribe))$/
    assert.deepEqual([...new Set(w.host.calls.map((c) => c.method))].filter((m) => !duocPhep.test(m)), [])
  } finally {
    await w.deactivate()
  }
})

for (const coGioPhu of [true, false])
test(`qua giờ đặt lại hạn mức Codex, cửa sổ phụ ${coGioPhu ? 'có' : 'thiếu'} giờ đặt lại: bảng vẽ lại đúng một lần mỗi mốc (đồng hồ giả)`, async (ctx) => {
  await orcaGia(ctx)
  const { mountWorker, mockHost } = await import('orca/testing')
  const main = await import('./worker')
  tepSapNguoiTam(ctx, 'dt-may-')
  const home = thuMucTam(ctx, 'dt-home-')
  const cu = { u: process.env.USERPROFILE, h: process.env.HOME }
  ctx.after(() => {
    for (const [k, v] of [['USERPROFILE', cu.u], ['HOME', cu.h]] as const) if (v === undefined) delete process.env[k]; else process.env[k] = v
  })
  process.env.USERPROFILE = home
  process.env.HOME = home
  const t0 = Date.now()
  const thuMuc = path.join(home, '.codex', 'sessions', '2026', '12', '22')
  await fs.mkdir(thuMuc, { recursive: true })
  const dong = JSON.stringify({ type: 'event_msg', timestamp: new Date(t0 - 60_000).toISOString(), payload: { type: 'token_count',
    info: { total_token_usage: { total_tokens: 1000 }, last_token_usage: { input_tokens: 800, cached_input_tokens: 600, output_tokens: 200 }, model_context_window: 258_400 },
    rate_limits: { limit_id: 'codex', primary: { used_percent: 97, window_minutes: 300, resets_at: Math.floor(t0 / 1000) + 60 }, secondary: { used_percent: 46, window_minutes: 10080, ...(coGioPhu ? { resets_at: Math.floor(t0 / 1000) + 120 } : {}) } } } }) + '\n'
  await fs.writeFile(path.join(thuMuc, 'rollout-2026-12-22-s-cx.jsonl'), dong)
  const host = mockHost({
    results: {
      'workspace.list': { workspaces: [{ id: 'w1', kind: 'folder', name: 'du-an', path: 'p', branch: null, hostId: 'local' }], truncated: false },
      'agents.list': { agents: [{ terminalId: 'gia', title: 't', agent: 'codex', state: 'waiting', stateStartedAt: t0, sessionId: 's-cx' }] }
    }
  })
  ctx.mock.timers.enable({ apis: ['Date'], now: t0 })
  let bao = 0
  const w = await mountWorker({ ...main, default: (api: any) => main.default({ ...api, panels: { ...api.panels, handle: api.panels.handle.bind(api.panels), post: (ten: string) => void (ten === 'phien.doi' && bao++) } }) }, { host })
  try {
    const luot = () => w.emit('agent.status.changed', { workspaceId: 'w1', paneKey: 'terminal-1', state: 'waiting', receivedAt: Date.now(), sessionId: 's-cx' })
    await luot()
    await luot()
    const ds = (await w.request('phien.ds', {} as any)) as any[]
    assert.equal(ds[0]?.hanMucCodex?.chinh?.daDung, 97, 'phép thử suông: không đọc được hạn mức')
    // Đồng hồ trôi từng chu kỳ: chỉ lượt đầu tiên sau mỗi mốc đặt lại mới báo.
    const sau = async (ms: number) => {
      const truoc = bao
      ctx.mock.timers.setTime(t0 + ms)
      await luot()
      return bao - truoc
    }
    const { CHU_KY_MS } = main
    assert.equal(await sau(CHU_KY_MS), 0)
    assert.equal(await sau(61_000), 1, 'qua mốc cửa sổ chính')
    assert.equal(await sau(61_000 + CHU_KY_MS), 0, 'qua rồi thì không báo lặp')
    assert.equal(await sau(121_000), coGioPhu ? 1 : 0, 'qua mốc cửa sổ phụ')
    assert.equal(await sau(121_000 + CHU_KY_MS), 0)
  } finally {
    await w.deactivate()
  }
})
