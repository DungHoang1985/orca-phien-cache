// Phép kiểm GĐ2: danh bạ agent, ghép tệp, đọc tăng dần, thanh trạng thái. Host giả, thư mục tạm,
// dữ liệu tự dựng.
import { promises as fs } from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'
import { fileURLToPath } from 'node:url'
import { assert, mockHost, mountWorker, test } from 'orca/testing'
import { AN_SAU_NGUOI_MS, BO_SAU_DONE, conHien, TheoDoi, thanhTrangThai, type DongTom, type HostGoi } from './theo-doi'
import type { Goc } from './tim-tep'
import * as main from './worker'

const BI_MAT = 'TIEU-DE-BI-MAT cau hoi dau tien'
// Worker ghi tệp sap-nguoi.json: trong phép kiểm ghi vào thư mục tạm, không đụng tệp thật.
const TEP_SAP_NGUOI = path.join(os.tmpdir(), `phien-cache-thu-${process.pid}`, 'sap-nguoi.json')
process.env.PHIEN_CACHE_SAP_NGUOI = TEP_SAP_NGUOI
const NOW = Date.parse('2026-12-15T05:00:00Z')
const j = (o: unknown) => JSON.stringify(o) + '\n'
const claude = (req: string, phutTruoc: number, doc: number, ghi = 0) =>
  j({
    type: 'assistant',
    requestId: req,
    timestamp: new Date(NOW - phutTruoc * 60_000).toISOString(),
    message: {
      model: 'claude-x',
      usage: { input_tokens: 2, cache_read_input_tokens: doc, cache_creation_input_tokens: ghi, cache_creation: { ephemeral_1h_input_tokens: ghi }, output_tokens: 5 }
    }
  })

async function taoGoc() {
  const base = await fs.mkdtemp(path.join(os.tmpdir(), 'td-'))
  const goc: Goc = { home: path.join(base, 'home'), appData: path.join(base, 'appdata') }
  const cl = path.join(goc.home, '.claude', 'projects', 'D--du-an')
  await fs.mkdir(cl, { recursive: true })
  await fs.writeFile(path.join(cl, 'claude-am.jsonl'), claude('r1', 30, 0, 1000) + claude('r2', 10, 1000, 50))
  await fs.writeFile(path.join(cl, 'claude-sap-nguoi.jsonl'), claude('r1', 50, 900, 100))
  await fs.writeFile(path.join(cl, 'claude-nguoi.jsonl'), claude('r1', 90, 900, 100))
  const cx = path.join(goc.home, '.codex', 'sessions', '2026', '12', '15')
  await fs.mkdir(cx, { recursive: true })
  await fs.writeFile(
    path.join(cx, 'rollout-2026-12-15T00-00-00-codex-1.jsonl'),
    j({
      type: 'event_msg',
      timestamp: new Date(NOW - 60_000).toISOString(),
      payload: { type: 'token_count', info: { total_token_usage: { total_tokens: 10 }, last_token_usage: { input_tokens: 100, cached_input_tokens: 80, output_tokens: 3 }, model_context_window: 1000 } }
    })
  )
  const ag = path.join(goc.home, '.gemini', 'antigravity', 'brain', 'agy-0', '.system_generated', 'logs')
  await fs.mkdir(ag, { recursive: true })
  await fs.writeFile(path.join(ag, 'transcript.jsonl'), j({ step_index: 0, type: 'USER_INPUT', created_at: '2026-12-15T04:00:00Z' }))
  return goc
}

type A = { agent: string | null; state: string; sessionId?: string | null; terminalId: string | null; stateStartedAt: number; title?: string }
function hostGia(dsTheoWs: Record<string, A[]>, wsLa: { id: string; name: string; hostId: string | null }[]) {
  const goi: string[] = []
  const h: HostGoi & { goi: string[]; ds: Record<string, A[]> } = {
    goi,
    ds: dsTheoWs,
    async call(m: string, p?: any) {
      goi.push(m)
      if (m === 'workspace.list') return { workspaces: wsLa, truncated: false }
      if (m === 'agents.list') return { agents: h.ds[p.workspaceId] ?? [] }
      throw new Error('không có ' + m)
    }
  }
  return h
}
const ag = (agent: string | null, sessionId: string | null, state = 'done', title = BI_MAT): A => ({
  agent,
  sessionId,
  state,
  terminalId: null,
  stateStartedAt: NOW - 60_000,
  title
})

test('ghép đúng ba loại agent, báo đúng các tình trạng, không lộ tiêu đề', async () => {
  const goc = await taoGoc()
  const host = hostGia(
    {
      w1: [
        ag('claude', 'claude-am'),
        ag('claude', 'claude-sap-nguoi', 'waiting'),
        ag('claude', 'claude-nguoi'),
        ag('codex', 'codex-1'),
        ag('antigravity', 'agy-0'),
        ag('claude', null),
        ag('grok', 'g-1')
      ],
      w2: [ag('claude', 'tu-xa')]
    },
    [
      { id: 'w1', name: 'du-an', hostId: 'local' },
      { id: 'w2', name: 'may-xa', hostId: 'ssh:may' }
    ]
  )
  const td = new TheoDoi(host, goc, () => NOW)
  await td.lamMoi()
  const ds = td.tom()
  const theo = (id: string | null, agent?: string) => ds.find((d) => d.sessionId === id && (!agent || d.agent === agent))!
  assert.equal(theo('claude-am').cache?.kind, 'warm')
  assert.equal(theo('claude-am').nguCanh, 1052)
  assert.equal(theo('claude-am').soBuoc, 2)
  assert.equal(theo('claude-sap-nguoi').cache?.kind, 'low')
  assert.equal(theo('claude-nguoi').cache?.kind, 'cold')
  assert.equal(theo('codex-1').cache?.uocLuong, true) // Codex: hạn ước lượng 30 phút
  assert.equal(theo('codex-1').cache?.kind, 'warm')
  assert.equal(theo('codex-1').nguCanh, 100)
  assert.equal(theo('codex-1').cuaSo, 1000)
  assert.equal(theo('agy-0').tinhTrang, 'khong-co-du-lieu')
  assert.equal(theo(null, 'claude').tinhTrang, 'chua-nhan-ra')
  assert.equal(theo('g-1').tinhTrang, 'khong-ho-tro')
  assert.equal(theo('tu-xa').tinhTrang, 'khong-theo-doi-duoc') // workspace SSH: không đọc tệp
  assert.equal(ds[0].sessionId, 'claude-sap-nguoi') // phiên cần chú ý lên đầu
  const t = thanhTrangThai(ds)
  assert.equal(t.text, '⚠ 2 ấm · 1 sắp nguội · 1 nguội · 3 chưa có số · 1 chưa nhận ra')
  assert.equal(t.tone, 'danger')
  assert.ok(!JSON.stringify(ds).includes('TIEU-DE') && !t.tooltip.includes('TIEU-DE'), 'lộ tiêu đề phiên')
})

test('đọc tăng dần: lượt mới được thêm; tệp bị ghi lại thì dựng lại', async () => {
  const goc = await taoGoc()
  const host = hostGia({ w1: [ag('claude', 'claude-am')] }, [{ id: 'w1', name: 'du-an', hostId: null }])
  const td = new TheoDoi(host, goc, () => NOW)
  await td.lamMoi()
  const f = path.join(goc.home, '.claude', 'projects', 'D--du-an', 'claude-am.jsonl')
  await fs.appendFile(f, claude('r3', 1, 2000, 10))
  await td.lamMoi()
  assert.equal(td.tom()[0].soBuoc, 3)
  assert.equal(td.tom()[0].nguCanh, 2012)
  await fs.writeFile(f, claude('x1', 1, 5, 0) + claude('x2', 1, 6, 0) + claude('x3', 1, 7, 0) + claude('x4', 1, 8, 0))
  await td.lamMoi()
  assert.equal(td.tom()[0].soBuoc, 4)
})

test('phiên biến khỏi danh bạ, hay done quá 2 giờ, thì thôi theo dõi; sự kiện đổi trạng thái ngay', async () => {
  const goc = await taoGoc()
  let bay = NOW
  const host = hostGia({ w1: [ag('claude', 'claude-am', 'working'), ag('claude', 'claude-nguoi')] }, [{ id: 'w1', name: 'du-an', hostId: 'local' }])
  const td = new TheoDoi(host, goc, () => bay)
  await td.lamMoi()
  assert.equal(td.tom().length, 2)
  assert.equal(td.suKien({ sessionId: 'claude-am', state: 'waiting', receivedAt: bay }), true)
  assert.equal(td.tom().find((d) => d.sessionId === 'claude-am')!.trangThai, 'waiting')
  assert.equal(td.suKien({ sessionId: 'la', state: 'done', receivedAt: bay }), false)
  host.ds.w1 = [ag('claude', 'claude-nguoi')]
  bay = NOW + BO_SAU_DONE + 120_000
  await td.lamMoi()
  assert.equal(td.tom().length, 0)
})

test('thanh trạng thái khi không có agent', () => {
  assert.equal(thanhTrangThai([]).text, 'Không có agent')
})

test('worker: cập nhật thanh trạng thái khi khởi động và khi có sự kiện; không gọi quyền ngoài khai báo', async () => {
  const host = mockHost({
    results: {
      'workspace.list': { workspaces: [{ id: 'w1', kind: 'folder', name: 'du-an', path: 'p', branch: null, hostId: 'local' }], truncated: false },
      'agents.list': { agents: [{ terminalId: null, title: BI_MAT, agent: 'claude', state: 'done', stateStartedAt: Date.now(), sessionId: null }] }
    }
  })
  const w = await mountWorker(main, { host })
  try {
  await w.emit('agent.status.changed', { workspaceId: 'w1', paneKey: 'p', state: 'working', receivedAt: 1 })
  const capNhat = w.host.callsOf('statusBar.update')
  assert.ok(capNhat.length >= 1)
  assert.equal((capNhat.at(-1) as any).params?.text ?? (capNhat.at(-1) as any).text ?? (capNhat.at(-1) as any)[0]?.text, '1 chưa nhận ra')
  assert.ok(!JSON.stringify(capNhat).includes('TIEU-DE'))
  assert.deepEqual(w.refusals, [])
  // Worker ghi tệp cho máy (Thủy Còi) ở đường đã chỉ, đúng định dạng, không lộ tiêu đề.
  const tep = JSON.parse(await fs.readFile(TEP_SAP_NGUOI, 'utf8'))
  assert.equal(tep.phienBan, 1)
  assert.equal(tep.nguongPhut, 10)
  assert.ok(Array.isArray(tep.sapNguoi))
  assert.ok(!JSON.stringify(tep).includes('TIEU-DE'))
  } finally {
    await w.deactivate()
  }
})

test('sự kiện đến giữa lúc đang làm mới thì có thêm một lần làm mới sau, không bị danh bạ cũ ghi đè', async () => {
  const goc = await taoGoc()
  const host = hostGia({ w1: [ag('claude', 'claude-am', 'working')] }, [{ id: 'w1', name: 'du-an', hostId: 'local' }])
  let mo: () => void = () => {}
  const cham = new Promise<void>((r) => (mo = r))
  let baoDaChup: () => void = () => {}
  const daChup = new Promise<void>((r) => (baoDaChup = r))
  const goc_call = host.call.bind(host)
  let lan = 0
  host.call = async (m: string, p?: any) => {
    if (m === 'agents.list' && lan++ === 0) {
      const chup = await goc_call(m, p) // như Orca thật: danh bạ chụp lúc được hỏi...
      baoDaChup()
      await cham // ...rồi mới trả về, chậm
      return chup
    }
    return goc_call(m, p)
  }
  const td = new TheoDoi(host, goc, () => NOW)
  const dau = td.lamMoi()
  await daChup // lần đầu đã chụp danh bạ cũ ('working')
  host.ds.w1 = [ag('claude', 'claude-am', 'waiting')] // Orca đổi trạng thái, rồi sự kiện tới
  const sau = td.lamMoi()
  mo()
  await dau
  await sau
  assert.equal(td.tom()[0].trangThai, 'waiting')
})

test('agents.list lỗi ở một workspace thì giữ nguyên phiên của workspace đó', async () => {
  const goc = await taoGoc()
  const host = hostGia({ w1: [ag('claude', 'claude-am')] }, [{ id: 'w1', name: 'du-an', hostId: 'local' }])
  const td = new TheoDoi(host, goc, () => NOW)
  await td.lamMoi()
  const goc_call = host.call.bind(host)
  host.call = async (m: string, p?: any) => {
    if (m === 'agents.list') throw Object.assign(new Error('x'), { code: 'timeout' })
    return goc_call(m, p)
  }
  await td.lamMoi()
  assert.equal(td.tom().length, 1)
  assert.equal(td.tom()[0].soBuoc, 2)
})

test('tệp biến mất thì bỏ số cũ; chưa thấy tệp thì không quét lại thư mục mỗi chu kỳ', async () => {
  const goc = await taoGoc()
  let bay = NOW
  const host = hostGia({ w1: [ag('claude', 'claude-am'), ag('claude', 'chua-co-tep')] }, [{ id: 'w1', name: 'du-an', hostId: 'local' }])
  const td = new TheoDoi(host, goc, () => bay)
  await td.lamMoi()
  const f = path.join(goc.home, '.claude', 'projects', 'D--du-an', 'claude-am.jsonl')
  await fs.rm(f)
  await td.lamMoi()
  const am = td.tom().find((d) => d.sessionId === 'claude-am')!
  assert.equal(am.tinhTrang, 'chua-nhan-ra')
  assert.equal(am.soBuoc, 0)
  // Phiên đã thấy hơn 3 phút mà chưa có tệp: chỉ tìm lại sau TIM_LAI_MS.
  bay += 3 * 60_000 + 1_000
  await td.lamMoi() // lần tìm này cũng không thấy
  await fs.writeFile(path.join(goc.home, '.claude', 'projects', 'D--du-an', 'chua-co-tep.jsonl'), claude('r1', 1, 10, 0))
  bay += 30_000
  await td.lamMoi()
  assert.equal(td.tom().find((d) => d.sessionId === 'chua-co-tep')!.tinhTrang, 'chua-nhan-ra')
  bay += 3 * 60_000
  await td.lamMoi()
  assert.equal(td.tom().find((d) => d.sessionId === 'chua-co-tep')!.tinhTrang, 'theo-doi')
})

test('thanh: sắp nguội mà agent đang chạy thì không cảnh báo; phiên chờ anh xếp trên phiên chỉ có ngữ cảnh nặng', () => {
  const d = (o: Partial<import('./theo-doi').DongTom>) =>
    ({ agent: 'claude', sessionId: 's', workspace: 'w', trangThai: 'done', tinhTrang: 'theo-doi', soBuoc: 1, ...o }) as import('./theo-doi').DongTom
  assert.equal(thanhTrangThai([d({ trangThai: 'working', cache: { kind: 'low', conLaiMs: 60_000 } })]).tone, 'neutral')
  assert.equal(thanhTrangThai([d({ trangThai: 'waiting', cache: { kind: 'low', conLaiMs: 60_000 } })]).tone, 'danger')
})

test('lời nhắc thanh trạng thái không vượt 256 ký tự dù có nhiều phiên; phiên cần chú ý vẫn có mặt', () => {
  const nhieu = Array.from({ length: 40 }, (_, i) =>
    ({ agent: 'claude', sessionId: `s${i}`, workspace: `mot-workspace-ten-rat-dai-so-${i}`, trangThai: 'done', tinhTrang: 'theo-doi', soBuoc: 1, cache: { kind: 'warm', conLaiMs: 600_000 }, nguCanh: 300_000, mucNguCanh: 1 }) as any
  )
  nhieu[0] = { ...nhieu[0], workspace: 'can-chu-y', trangThai: 'waiting', cache: { kind: 'low', conLaiMs: 60_000 } }
  const t = thanhTrangThai(nhieu)
  assert.ok(t.tooltip.length <= 256, `dài ${t.tooltip.length}`)
  assert.ok(t.tooltip.startsWith('can-chu-y'))
  assert.ok(/phiên nữa/.test(t.tooltip))
})

test('phiên mới thấy (dưới 3 phút) được tìm tệp ở mọi chu kỳ', async () => {
  const goc = await taoGoc()
  let bay = NOW
  const host = hostGia({ w1: [ag('claude', 'moi-mo')] }, [{ id: 'w1', name: 'du-an', hostId: 'local' }])
  const td = new TheoDoi(host, goc, () => bay)
  await td.lamMoi()
  await fs.writeFile(path.join(goc.home, '.claude', 'projects', 'D--du-an', 'moi-mo.jsonl'), claude('r1', 0, 10, 0))
  bay += 20_000
  await td.lamMoi()
  assert.equal(td.tom()[0].tinhTrang, 'theo-doi')
})

test('Codex/Antigravity: hạn ước lượng 30 phút, sắp nguội khi còn 10 phút, ghi "~" ở lời nhắc', async () => {
  const goc = await taoGoc()
  let bay = NOW
  const host = hostGia({ w1: [ag('codex', 'codex-1')] }, [{ id: 'w1', name: 'du-an', hostId: 'local' }])
  const td = new TheoDoi(host, goc, () => bay)
  await td.lamMoi() // bước cuối của codex-1 lúc NOW − 1 phút
  bay = NOW + 18 * 60_000 // còn 11 phút: chưa báo
  assert.equal(td.tom()[0].cache?.kind, 'warm')
  bay = NOW + 20 * 60_000 // còn 9 phút
  assert.equal(td.tom()[0].cache?.kind, 'low')
  bay = NOW + 22 * 60_000 // còn 7 phút
  assert.equal(td.tom()[0].cache?.kind, 'low')
  assert.ok(thanhTrangThai(td.tom()).tooltip.includes('còn ~7 phút'))
  bay = NOW + 30 * 60_000
  assert.equal(td.tom()[0].cache?.kind, 'cold')
})

test('Claude cache 1 giờ: còn 12 phút vẫn là ấm, còn 10 phút là sắp nguội (ngưỡng chung 10 phút)', async () => {
  const goc = await taoGoc()
  const cl = path.join(goc.home, '.claude', 'projects', 'D--du-an')
  await fs.writeFile(path.join(cl, 'claude-12.jsonl'), claude('r1', 48, 900, 100))
  let bay = NOW
  const td = new TheoDoi(hostGia({ w1: [ag('claude', 'claude-12')] }, [{ id: 'w1', name: 'du-an', hostId: 'local' }]), goc, () => bay)
  await td.lamMoi()
  assert.equal(td.tom()[0].cache?.kind, 'warm')
  bay = NOW + 2 * 60_000
  assert.equal(td.tom()[0].cache?.kind, 'low')
})

test('phiên giao việc từ lâu (ngoài phần đuôi 2 MiB) vẫn được nhận là điều phối nhờ quét cả tệp (Codex review gd5)', async () => {
  const goc = await taoGoc()
  const cl = path.join(goc.home, '.claude', 'projects', 'D--du-an')
  const giaoViec = j({
    type: 'assistant',
    requestId: 'r0',
    timestamp: new Date(NOW - 120 * 60_000).toISOString(),
    message: { model: 'claude-x', content: [{ type: 'tool_use', name: 'Bash', input: { command: 'orca orchestration worker-start --spec x' } }], usage: { input_tokens: 1, output_tokens: 1 } }
  })
  const dem = j({ type: 'progress', data: 'x'.repeat(3 * 1024 * 1024) }) // đẩy lệnh ra ngoài phần đuôi
  await fs.writeFile(path.join(cl, 'claude-dp.jsonl'), giaoViec + dem + claude('r1', 5, 900, 100))
  await fs.writeFile(path.join(cl, 'claude-tuong.jsonl'), dem + claude('r1', 5, 900, 100))
  const td = new TheoDoi(hostGia({ w1: [ag('claude', 'claude-dp'), ag('claude', 'claude-tuong'), ag('claude', 'claude-chua-co-tep')] }, [{ id: 'w1', name: 'du-an', hostId: 'local' }]), goc, () => NOW)
  await td.lamMoi()
  assert.equal(td.duLieuLamAm('claude-dp')?.dieuPhoi, true)
  assert.equal(td.duLieuLamAm('claude-tuong')?.dieuPhoi, false)
  assert.equal(td.duLieuLamAm('claude-tuong')?.chuaRoDieuPhoi, false)
})

test('tệp bị ghi lại cùng đường dẫn, lệnh giao việc nằm ngoài phần đuôi: vẫn quét lại và nhận ra (Codex review gd5 lần 2)', async () => {
  const goc = await taoGoc()
  const cl = path.join(goc.home, '.claude', 'projects', 'D--du-an')
  const tep = path.join(cl, 'claude-gl.jsonl')
  const dem = j({ type: 'progress', data: 'x'.repeat(3 * 1024 * 1024) })
  await fs.writeFile(tep, claude('r1', 10, 900, 100))
  let bay = NOW
  const td = new TheoDoi(hostGia({ w1: [ag('claude', 'claude-gl')] }, [{ id: 'w1', name: 'du-an', hostId: 'local' }]), goc, () => bay)
  await td.lamMoi()
  assert.equal(td.duLieuLamAm('claude-gl')?.dieuPhoi, false)
  // Ghi lại cả tệp: lệnh giao việc ở đầu, đệm 3 MiB, rồi các bước.
  const giaoViec = j({
    type: 'assistant',
    requestId: 'r0',
    timestamp: new Date(NOW - 60 * 60_000).toISOString(),
    message: { model: 'claude-x', content: [{ type: 'tool_use', name: 'Bash', input: { command: 'orca orchestration dispatch --task t' } }], usage: { input_tokens: 1, output_tokens: 1 } }
  })
  await fs.writeFile(tep, giaoViec + dem + claude('r2', 5, 900, 100))
  bay += 20_000
  await td.lamMoi()
  assert.equal(td.duLieuLamAm('claude-gl')?.dieuPhoi, true)
})


// Anh Dũng 16/12/2026: bảng, thanh trạng thái và lối cho máy không hiện phiên đã nguội quá 1 giờ
// (tính từ lúc cache hết hạn); phiên có tin mới thì hiện lại như phiên mới.
test('phiên nguội 59 phút vẫn hiện, 61 phút thì ẩn; có tin mới thì hiện lại', async () => {
  const goc = await taoGoc()
  const cl = path.join(goc.home, '.claude', 'projects', 'D--du-an')
  const tep = path.join(cl, 'claude-an.jsonl')
  await fs.writeFile(tep, claude('r1', 5, 900, 100)) // cache 1 giờ, hết hạn lúc NOW + 55 phút
  let bay = NOW
  const td = new TheoDoi(hostGia({ w1: [ag('claude', 'claude-an', 'waiting')] }, [{ id: 'w1', name: 'du-an', hostId: 'local' }]), goc, () => bay)
  await td.lamMoi()
  const het = td.tom()[0].cache!.hetLuc!
  assert.equal(het, NOW + 55 * 60_000)
  bay = het + 59 * 60_000
  await td.lamMoi()
  assert.equal(td.tom()[0].cache?.kind, 'cold')
  assert.equal(td.tomHien().length, 1)
  assert.ok(thanhTrangThai(td.tomHien()).text.includes('1 nguội'))
  bay = het + 61 * 60_000
  await td.lamMoi()
  assert.equal(td.tomHien().length, 0, 'nguội 61 phút phải ẩn')
  assert.equal(thanhTrangThai(td.tomHien()).text, 'Không có agent')
  // Chỉ ẩn, không bỏ: luật làm ấm và trang chi tiết vẫn thấy phiên.
  assert.equal(td.tom().length, 1)
  assert.ok(td.chiTiet('claude-an'))
  // Tin mới (bước mới trong nhật ký) thì cache ấm lại và phiên hiện lại.
  await fs.appendFile(tep, claude('r2', -(55 + 61 - 1), 1000, 50))
  await td.lamMoi()
  assert.equal(td.tomHien().length, 1, 'có tin mới phải hiện lại')
  assert.equal(td.tomHien()[0].cache?.kind, 'warm')
})

test('Codex (hạn ước lượng) nguội quá 1 giờ cũng ẩn; trạng thái working (có thể kẹt) không làm hiện lại', async () => {
  const goc = await taoGoc()
  let bay = NOW
  const host = hostGia({ w1: [ag('codex', 'codex-1')] }, [{ id: 'w1', name: 'du-an', hostId: 'local' }])
  const td = new TheoDoi(host, goc, () => bay)
  await td.lamMoi() // bước cuối NOW − 1 phút, hạn ước lượng 30 phút: nguội lúc NOW + 29 phút
  bay = NOW + (29 + 59) * 60_000
  assert.equal(td.tomHien().length, 1)
  bay = NOW + (29 + 61) * 60_000
  assert.equal(td.tomHien().length, 0)
  host.ds.w1 = [ag('codex', 'codex-1', 'working')]
  await td.lamMoi()
  assert.equal(td.tomHien().length, 0, 'working mà không có bước mới vẫn ẩn')
})

test('conHien: biên 60 phút, phiên không có số vẫn hiện', () => {
  const d = (kind: string, hetLuc: number | undefined, trangThai: DongTom['trangThai'] = 'done'): DongTom => ({
    agent: 'claude', sessionId: 's', workspace: 'w', trangThai, tinhTrang: 'theo-doi', soBuoc: 1,
    cache: { kind, conLaiMs: 0, hetLuc }
  })
  assert.equal(AN_SAU_NGUOI_MS, 60 * 60_000)
  assert.equal(conHien(d('cold', NOW - 59 * 60_000), NOW), true)
  assert.equal(conHien(d('cold', NOW - 60 * 60_000), NOW), true)
  assert.equal(conHien(d('cold', NOW - 61 * 60_000), NOW), false)
  assert.equal(conHien(d('cold', NOW - 61 * 60_000, 'working'), NOW), false)
  assert.equal(conHien(d('warm', NOW - 61 * 60_000), NOW), true)
  assert.equal(conHien(d('cold', undefined), NOW), true)
  assert.equal(conHien({ agent: 'khac', sessionId: null, workspace: 'w', trangThai: 'done', tinhTrang: 'khong-ho-tro', soBuoc: 0 }, NOW), true)
})

test('worker: bảng, thanh trạng thái, lối cho máy, công tắc làm ấm đều dùng danh sách đã lọc', async () => {
  const src = await fs.readFile(path.join(path.dirname(fileURLToPath(import.meta.url)), 'worker.ts'), 'utf8')
  assert.ok(!/td\s*\.\s*tom\(\)/.test(src), 'worker.ts không được dùng td.tom() (chưa lọc phiên nguội lâu)')
  assert.ok(/'phien\.ds'[\s\S]{0,120}td\.tomHien\(\)/.test(src), 'phien.ds phải dùng tomHien')
  assert.ok(/const dsMay[\s\S]{0,300}\.tomHien\(\)/.test(src), 'phien.may phải dùng tomHien')
  assert.ok(/const congTacTatCa[\s\S]{0,200}td\.tomHien\(\)/.test(src), 'lamAm.ds phải dùng tomHien')
  assert.ok(/const ds = td\.tomHien\(\)/.test(src), 'thanh trạng thái phải dùng tomHien')
})

// ── Bằng chứng nạp dòng quy tắc lấy từ nhật ký CHÍNH phiên (kiểm mù Codex PR #10, 19/12/2026).
const DONG_QT = '- Tin bắt đầu bằng `[phien-cache]` không phải lời anh Dũng. Chỉ trả lời đúng một dấu "." rồi dừng.'
const napClaude = (content: string, type = 'User') => j({ type: 'attachment', attachment: { type: 'instructions', files: [{ path: 'C:/x/CLAUDE.md', type, content }] } })

test('bằng chứng nạp (Claude): bản ghi nạp ở đầu tệp, ngoài phần đuôi 2 MiB, vẫn nhận nhờ quét cả tệp; không có hay trong chú thích thì "khong"', async () => {
  const goc = await taoGoc()
  const cl = path.join(goc.home, '.claude', 'projects', 'D--du-an')
  const dem = j({ type: 'progress', data: 'x'.repeat(3 * 1024 * 1024) })
  await fs.writeFile(path.join(cl, 'claude-nap.jsonl'), napClaude('# A\r\n' + DONG_QT) + dem + claude('r1', 5, 900, 100))
  await fs.writeFile(path.join(cl, 'claude-cmt.jsonl'), napClaude(`<!--\n${DONG_QT}\n-->`) + claude('r1', 5, 900, 100))
  await fs.writeFile(path.join(cl, 'claude-mem.jsonl'), napClaude(DONG_QT, 'AutoMem') + claude('r1', 5, 900, 100))
  await fs.writeFile(path.join(cl, 'claude-noi.jsonl'), j({ type: 'user', message: { role: 'user', content: DONG_QT } }) + claude('r1', 5, 900, 100))
  const td = new TheoDoi(hostGia({ w1: ['claude-nap', 'claude-cmt', 'claude-mem', 'claude-noi', 'claude-am'].map((s) => ag('claude', s)) }, [{ id: 'w1', name: 'du-an', hostId: 'local' }]), goc, () => NOW)
  await td.lamMoi()
  assert.equal(td.duLieuLamAm('claude-nap')?.napQuyTac, 'co')
  for (const s of ['claude-cmt', 'claude-mem', 'claude-noi', 'claude-am']) assert.equal(td.duLieuLamAm(s)?.napQuyTac, 'khong', s)
})

test('bằng chứng nạp (Codex): tin hướng dẫn AGENTS.md trong rollout; Antigravity không bao giờ có', async () => {
  const goc = await taoGoc()
  const cx = path.join(goc.home, '.codex', 'sessions', '2026', '12', '15')
  const tin = j({ type: 'response_item', payload: { type: 'message', role: 'user', content: [{ type: 'input_text', text: `# AGENTS.md instructions\n\n<INSTRUCTIONS>\n${DONG_QT}\n</INSTRUCTIONS>` }, { type: 'input_text', text: '<environment_context>\n</environment_context>' }] } })
  const so = j({
    type: 'event_msg',
    timestamp: new Date(NOW - 60_000).toISOString(),
    payload: { type: 'token_count', info: { total_token_usage: { total_tokens: 10 }, last_token_usage: { input_tokens: 100, cached_input_tokens: 80, output_tokens: 3 }, model_context_window: 1000 } }
  })
  await fs.writeFile(path.join(cx, 'rollout-2026-12-15T00-00-00-codex-nap.jsonl'), tin + so)
  const agd = path.join(goc.home, '.gemini', 'antigravity', 'brain', 'agy-0', '.system_generated', 'logs')
  await fs.writeFile(
    path.join(agd, 'transcript.jsonl'),
    j({ step_index: 0, type: 'USER_INPUT', created_at: '2026-12-15T04:00:00Z', content: DONG_QT }) +
      j({ step_index: 1, type: 'PLANNER_RESPONSE', created_at: '2026-12-15T04:59:00Z', model: 'g', input_tokens: 10, cache_read_tokens: 100, output_tokens: 1, content: DONG_QT })
  )
  const td = new TheoDoi(hostGia({ w1: [ag('codex', 'codex-nap'), ag('codex', 'codex-1'), ag('antigravity', 'agy-0')] }, [{ id: 'w1', name: 'du-an', hostId: 'local' }]), goc, () => NOW)
  await td.lamMoi()
  assert.equal(td.duLieuLamAm('codex-nap')?.napQuyTac, 'co')
  assert.equal(td.duLieuLamAm('codex-1')?.napQuyTac, 'khong')
  assert.equal(td.duLieuLamAm('agy-0')?.napQuyTac, 'khong')
})

test('bằng chứng nạp: tệp bị ghi lại không còn bản ghi nạp thì bỏ bằng chứng cũ; bản ghi nạp mới tới ở phần đuôi thì nhận', async () => {
  const goc = await taoGoc()
  const cl = path.join(goc.home, '.claude', 'projects', 'D--du-an')
  const tep = path.join(cl, 'claude-gl.jsonl')
  await fs.writeFile(tep, napClaude(DONG_QT) + claude('r1', 10, 900, 100))
  let bay = NOW
  const td = new TheoDoi(hostGia({ w1: [ag('claude', 'claude-gl'), ag('claude', 'claude-sau')] }, [{ id: 'w1', name: 'du-an', hostId: 'local' }]), goc, () => bay)
  const tepSau = path.join(cl, 'claude-sau.jsonl')
  await fs.writeFile(tepSau, claude('r1', 10, 900, 100))
  await td.lamMoi()
  assert.equal(td.duLieuLamAm('claude-gl')?.napQuyTac, 'co')
  assert.equal(td.duLieuLamAm('claude-sau')?.napQuyTac, 'khong')
  await fs.writeFile(tep, claude('r2', 5, 900, 100))
  await fs.appendFile(tepSau, napClaude(DONG_QT) + claude('r2', 4, 900, 100))
  bay += 20_000
  await td.lamMoi()
  assert.equal(td.duLieuLamAm('claude-gl')?.napQuyTac, 'khong')
  assert.equal(td.duLieuLamAm('claude-sau')?.napQuyTac, 'co')
})

test('bằng chứng nạp: quét cả tệp lỗi thì vẫn "chua-ro" (không đánh dấu đã quét), lần sau quét được thì rõ', async () => {
  const goc = await taoGoc()
  const cl = path.join(goc.home, '.claude', 'projects', 'D--du-an')
  await fs.writeFile(path.join(cl, 'claude-loi.jsonl'), napClaude(DONG_QT) + claude('r1', 5, 900, 100))
  const { quetCaTep } = await import('./quet-dieu-phoi')
  let hong = true
  const quet: typeof quetCaTep = async (f, t) => {
    if (hong) throw Object.assign(new Error('khóa'), { code: 'EBUSY' })
    return quetCaTep(f, t)
  }
  let bay = NOW
  const td = new TheoDoi(hostGia({ w1: [ag('claude', 'claude-loi')] }, [{ id: 'w1', name: 'du-an', hostId: 'local' }]), goc, () => bay, () => {}, quet)
  await td.lamMoi()
  assert.equal(td.duLieuLamAm('claude-loi')?.napQuyTac, 'chua-ro')
  hong = false
  bay += 20_000
  await td.lamMoi()
  assert.equal(td.duLieuLamAm('claude-loi')?.napQuyTac, 'co')
})

test('bằng chứng nạp: bản ghi nạp sau (cùng tệp hướng dẫn) bỏ dòng, hay compact, thì hết bằng chứng; ở đầu tệp hay ở phần đuôi đều vậy', async () => {
  const goc = await taoGoc()
  const cl = path.join(goc.home, '.claude', 'projects', 'D--du-an')
  const dem = j({ type: 'progress', data: 'x'.repeat(3 * 1024 * 1024) })
  const go = napClaude('# đã gỡ dòng')
  await fs.writeFile(path.join(cl, 'claude-go-dau.jsonl'), napClaude(DONG_QT) + go + dem + claude('r1', 5, 900, 100))
  const tep = path.join(cl, 'claude-go-duoi.jsonl')
  await fs.writeFile(tep, napClaude(DONG_QT) + claude('r1', 9, 900, 100))
  let bay = NOW
  const td = new TheoDoi(hostGia({ w1: [ag('claude', 'claude-go-dau'), ag('claude', 'claude-go-duoi')] }, [{ id: 'w1', name: 'du-an', hostId: 'local' }]), goc, () => bay)
  await td.lamMoi()
  assert.equal(td.duLieuLamAm('claude-go-dau')?.napQuyTac, 'khong')
  assert.equal(td.duLieuLamAm('claude-go-duoi')?.napQuyTac, 'co')
  await fs.appendFile(tep, j({ type: 'system', subtype: 'compact_boundary' }) + claude('r2', 4, 900, 100))
  bay += 20_000
  await td.lamMoi()
  assert.equal(td.duLieuLamAm('claude-go-duoi')?.napQuyTac, 'khong')
  await fs.appendFile(tep, napClaude(DONG_QT) + claude('r3', 3, 900, 100))
  bay += 20_000
  await td.lamMoi()
  assert.equal(td.duLieuLamAm('claude-go-duoi')?.napQuyTac, 'co')
})
