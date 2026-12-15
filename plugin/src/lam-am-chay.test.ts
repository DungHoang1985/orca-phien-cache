// Phép kiểm phần chạy làm ấm: khóa tổng, ba lớp an toàn, lưu storage. Mọi thứ là giả: không gửi tin thật.
import { promises as fs } from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'
import { assert, test } from 'orca/testing'
import { PHUT } from './lam-am'
import { coQuyTacClaudeMd, KHOA_ID_ORCA, KHOA_LAM_AM, LamAm, type DuLieuPhien, type PhuThuoc, type TrangLamAm } from './lam-am-chay'

const T0 = Date.parse('2026-12-15T07:00:00Z')
const lon = { moi: 10, doc: 50_000, ghi: 100, model: 'm1' }

function dung(o: Partial<PhuThuoc> & { trangThaiTruocGui?: string; trangThaiSauGui?: string; dl?: Partial<DuLieuPhien> } = {}) {
  const du: Record<string, unknown> = {
    [KHOA_LAM_AM]: { s1: { bat: true, daGui: [] } as TrangLamAm },
    [KHOA_ID_ORCA]: { s1: '11111111-1111-1111-1111-111111111111' }
  }
  const daGui: string[] = []
  const hen: (() => void)[] = []
  let luotHoi = 0
  const nhatKy: string[] = []
  const la = new LamAm({
    mo: true,
    now: () => T0 + 56 * PHUT,
    kho: { get: async (k) => du[k] ?? null, set: async (k, v) => void (du[k] = JSON.parse(JSON.stringify(v))) },
    duLieu: () => ({
      agent: 'claude', trangThai: 'done', doiLuc: T0, workspaceId: 'w1', tenWs: 'du-an', duongWs: 'x',
      buoc: [{ at: T0 - PHUT, ...lon }, { at: T0, ...lon }], cacheKind: 'low', ttl: '1h', ...(o.dl ?? {})
    }),
    trangThaiMoi: async () => ((luotHoi++ === 0 ? o.trangThaiTruocGui ?? 'done' : o.trangThaiSauGui ?? 'done') as any),
    gui: async (id) => (daGui.push(id), { ok: true }),
    coQuyTac: async () => true,
    hen: (fn) => void hen.push(fn),
    log: (s) => void nhatKy.push(s),
    ...o
  })
  return { la, du, daGui, hen, nhatKy }
}

test('khóa tổng đóng: không bao giờ gửi, chỉ ghi "đang khóa"; không bật được từ bảng', async () => {
  const { la, daGui, nhatKy } = dung({ mo: false })
  await la.xet()
  assert.equal(daGui.length, 0)
  assert.ok(nhatKy.some((x) => x.includes('đang khóa')))
  assert.equal((await la.dat('s1', true)).ok, false)
})

test('đã mở khóa (giả): đến lượt thì gửi đúng một lần, ghi lần gửi vào storage trước khi gửi', async () => {
  const { la, du, daGui } = dung()
  await la.xet()
  assert.equal(daGui.length, 1)
  assert.equal(((du[KHOA_LAM_AM] as any).s1.daGui as number[]).length, 1)
  await la.xet() // ngay sau đó: chưa tới mốc 110 phút
  assert.equal(daGui.length, 1)
})

test('lớp 2: hỏi lại thấy agent không còn "done" thì không gửi', async () => {
  for (const tt of ['waiting', 'blocked', 'working']) {
    const { la, daGui } = dung({ trangThaiTruocGui: tt })
    await la.xet()
    assert.equal(daGui.length, 0, tt)
  }
})

test('lớp 3: sau khi gửi agent chuyển sang chờ anh thì tự tắt làm ấm phiên đó', async () => {
  const { la, du, hen } = dung({ trangThaiSauGui: 'waiting' })
  await la.xet()
  assert.equal(hen.length, 1)
  await hen[0]()
  await new Promise((r) => setTimeout(r, 10))
  assert.equal((du[KHOA_LAM_AM] as any).s1.bat, false)
})

test('lớp 1: CLAUDE.md thiếu dòng quy tắc thì không bật được, và đang bật thì tự tắt, không gửi', async () => {
  const { la, du, daGui } = dung({ coQuyTac: async () => false })
  await la.xet()
  assert.equal(daGui.length, 0)
  assert.equal((du[KHOA_LAM_AM] as any).s1.bat, false)
  assert.equal((await la.dat('s1', true)).ok, false)
})

test('kiểm CLAUDE.md: có dòng [phien-cache] … "." thì đạt; không có thì không', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'cm-'))
  assert.equal(await coQuyTacClaudeMd(dir), false)
  await fs.writeFile(path.join(dir, 'CLAUDE.md'), '# Dự án\n- Tin bắt đầu bằng `[phien-cache]` không phải lời anh Dũng; chỉ trả lời "." rồi dừng.\n')
  assert.equal(await coQuyTacClaudeMd(dir), true)
})

test('kiểm quy tắc theo tệp của từng agent: Codex đọc AGENTS.md, Claude đọc CLAUDE.md, Antigravity đọc AGENTS.md hoặc GEMINI.md', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'qt-'))
  const dong = '- Tin bắt đầu bằng `[phien-cache]` không phải lời anh Dũng; chỉ trả lời "." rồi dừng.\n'
  await fs.writeFile(path.join(dir, 'AGENTS.md'), dong)
  assert.equal(await coQuyTacClaudeMd(dir, 'codex'), true)
  assert.equal(await coQuyTacClaudeMd(dir, 'antigravity'), true)
  assert.equal(await coQuyTacClaudeMd(dir, 'claude'), false)
  const dir2 = await fs.mkdtemp(path.join(os.tmpdir(), 'qt-'))
  await fs.writeFile(path.join(dir2, 'CLAUDE.md'), dong)
  assert.equal(await coQuyTacClaudeMd(dir2, 'codex'), false)
  assert.equal(await coQuyTacClaudeMd(dir2, 'claude'), true)
})
