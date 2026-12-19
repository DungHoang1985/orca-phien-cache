import { test } from 'node:test'
import { thuMucTam } from './thu-muc-tam'
// Phép kiểm phần chạy làm ấm: khóa tổng, ba lớp an toàn, lưu storage. Mọi thứ là giả: không gửi tin thật.
import { promises as fs } from 'node:fs'
import * as path from 'node:path'
import { assert } from 'orca/testing'
import { PHUT } from './lam-am'
import { coQuyTacClaudeMd, KHOA_ID_ORCA, KHOA_LAM_AM, LamAm, type DuLieuPhien, type PhuThuoc, type TrangLamAm } from './lam-am-chay'

const T0 = Date.parse('2026-12-15T07:00:00Z')
const hasUndef = (v: unknown): boolean =>
  v === undefined || (Array.isArray(v) ? v.some(hasUndef) : !!v && typeof v === 'object' && Object.values(v).some(hasUndef))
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
    kho: {
      get: async (k) => du[k] ?? null,
      // Như Orca: giá trị phải là JSON thuần; có `undefined` thì từ chối.
      set: async (k, v) => {
        if (JSON.stringify(v) !== JSON.stringify(JSON.parse(JSON.stringify(v))) || /undefined/.test(String(Object.values(v as object))) || hasUndef(v)) throw Object.assign(new Error('invalid_params'), { code: 'invalid_params' })
        du[k] = JSON.parse(JSON.stringify(v))
      }
    },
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

test('khóa tổng đóng: không bao giờ gửi, chỉ ghi "đang khóa"; không bật được từ bảng', async (ctx) => {
  const { la, daGui, nhatKy } = dung({ mo: false })
  await la.xet()
  assert.equal(daGui.length, 0)
  assert.ok(nhatKy.some((x) => x.includes('đang khóa')))
  assert.equal((await la.dat('s1', true)).ok, false)
})

test('đã mở khóa (giả): đến lượt thì gửi đúng một lần, ghi lần gửi vào storage trước khi gửi', async (ctx) => {
  const { la, du, daGui } = dung()
  await la.xet()
  assert.equal(daGui.length, 1)
  assert.equal(((du[KHOA_LAM_AM] as any).s1.daGui as number[]).length, 1)
  await la.xet() // ngay sau đó: chưa tới mốc 110 phút
  assert.equal(daGui.length, 1)
})

test('lớp 2: hỏi lại thấy agent không còn "done" thì không gửi', async (ctx) => {
  for (const tt of ['waiting', 'blocked', 'working']) {
    const { la, daGui } = dung({ trangThaiTruocGui: tt })
    await la.xet()
    assert.equal(daGui.length, 0, tt)
  }
})

test('lớp 3: sau khi gửi agent chuyển sang chờ anh thì tự tắt làm ấm phiên đó', async (ctx) => {
  const { la, du, hen } = dung({ trangThaiSauGui: 'waiting' })
  await la.xet()
  assert.equal(hen.length, 1)
  await hen[0]()
  await new Promise((r) => setTimeout(r, 10))
  assert.equal((du[KHOA_LAM_AM] as any).s1.bat, false)
})

test('lớp 1: CLAUDE.md thiếu dòng quy tắc thì không bật được, và đang bật thì tự tắt, không gửi', async (ctx) => {
  const { la, du, daGui } = dung({ coQuyTac: async () => false })
  await la.xet()
  assert.equal(daGui.length, 0)
  assert.equal((du[KHOA_LAM_AM] as any).s1.bat, false)
  assert.equal((await la.dat('s1', true)).ok, false)
})

test('kiểm CLAUDE.md: có dòng [phien-cache] … "." thì đạt; không có thì không', async (ctx) => {
  const dir = thuMucTam(ctx, 'cm-')
  assert.equal(await coQuyTacClaudeMd(dir), false)
  await fs.writeFile(path.join(dir, 'CLAUDE.md'), '# Dự án\n- Tin bắt đầu bằng `[phien-cache]` không phải lời anh Dũng; chỉ trả lời "." rồi dừng.\n')
  assert.equal(await coQuyTacClaudeMd(dir), true)
})

test('kiểm quy tắc theo tệp của từng agent: Codex đọc AGENTS.md, Claude đọc CLAUDE.md, Antigravity đọc AGENTS.md hoặc GEMINI.md', async (ctx) => {
  const dir = thuMucTam(ctx, 'qt-')
  const dong = '- Tin bắt đầu bằng `[phien-cache]` không phải lời anh Dũng; chỉ trả lời "." rồi dừng.\n'
  await fs.writeFile(path.join(dir, 'AGENTS.md'), dong)
  assert.equal(await coQuyTacClaudeMd(dir, 'codex'), true)
  assert.equal(await coQuyTacClaudeMd(dir, 'antigravity'), true)
  assert.equal(await coQuyTacClaudeMd(dir, 'claude'), false)
  const dir2 = thuMucTam(ctx, 'qt-')
  await fs.writeFile(path.join(dir2, 'CLAUDE.md'), dong)
  assert.equal(await coQuyTacClaudeMd(dir2, 'codex'), false)
  assert.equal(await coQuyTacClaudeMd(dir2, 'claude'), true)
})

test('trần cứng: mỗi lần bật tối đa 4 tin, kể cả khi bộ đọc không nhận ra lượt làm ấm', async (ctx) => {
  // Bộ đọc hỏng: các lượt làm ấm không có cờ lamAm → luật tưởng là tin thật, đếm lại từ đầu.
  const { keHoach, TRAN_MOI_LAN_BAT } = await import('./lam-am')
  const daGui = [T0, T0 + 55 * PHUT, T0 + 110 * PHUT, T0 + 165 * PHUT]
  const buoc = [{ at: T0 - 60_000, ...lon }, ...daGui.map((g) => ({ at: g + 5_000, ...lon }))]
  const k = keHoach({ bat: true, agent: 'claude', trangThai: 'done', doiLuc: T0, now: T0 + 230 * PHUT, cacheKind: 'low', ttl: '1h', buoc, daGui, batLuc: T0 - 1 })
  assert.equal(TRAN_MOI_LAN_BAT, 4)
  assert.equal(k.gui, false)
  assert.equal(k.tat, true)
})

test('anh bấm tắt đúng lúc đang xét: không gửi, và lệnh tắt không bị ghi đè', async (ctx) => {
  let laRef: LamAm | undefined
  const { la, du, daGui } = dung({
    trangThaiMoi: async () => {
      await laRef!.dat('s1', false) // anh tắt xen giữa lúc xet() đang chờ
      return 'done'
    }
  })
  laRef = la
  await la.xet()
  assert.equal(daGui.length, 0)
  assert.equal((du[KHOA_LAM_AM] as any).s1.bat, false)
})

test('loại agent chưa mở (không nằm trong danh sách): không bật được và không gửi', async (ctx) => {
  const { la, daGui } = dung({ dl: { agent: 'grok', ttl: undefined } })
  assert.equal((await la.dat('s1', true)).ok, false)
  await la.xet()
  assert.equal(daGui.length, 0)
})

test('Claude: một lần làm ấm trượt cache là tự tắt', async (ctx) => {
  const { keHoach } = await import('./lam-am')
  const truot = { lamAm: true, moi: 4, doc: 20_000, ghi: 30_000 }
  const k = keHoach({ bat: true, agent: 'claude', trangThai: 'done', doiLuc: T0, now: T0 + 56 * PHUT, cacheKind: 'low', ttl: '1h', buoc: [{ at: T0 - 60_000, ...lon }, { at: T0 - 30_000, ...truot }, { at: T0, ...lon }], daGui: [T0 - 35_000] })
  assert.equal(k.tat, true)
})

test('Antigravity: 3 lượt làm ấm dùng lại khoảng 90% không bị coi là trượt (ngưỡng 0,8)', async (ctx) => {
  const { keHoach } = await import('./lam-am')
  const agy = { lamAm: true, moi: 2_162, doc: 19_000, ghi: 0 } // khoảng 89,8%, như số đo thật
  const thuong = { moi: 2_000, doc: 19_000, ghi: 0 }
  const k = keHoach({ bat: true, agent: 'antigravity', trangThai: 'done', doiLuc: T0, now: T0 + 30 * PHUT, cacheKind: 'low',
    buoc: [{ at: T0 - 90_000, ...thuong }, { at: T0 - 80_000, ...agy }, { at: T0 - 70_000, ...agy }, { at: T0 - 60_000, ...agy }, { at: T0, ...thuong }], daGui: [T0 - 85_000, T0 - 75_000, T0 - 65_000] })
  assert.equal(k.tat, false)
  assert.equal(k.gui, true)
})

test('lượt làm ấm trượt từ TRƯỚC lúc bật không làm tự tắt', async (ctx) => {
  const { keHoach } = await import('./lam-am')
  const truotCu = { lamAm: true, moi: 4, doc: 20_000, ghi: 30_000 }
  const k = keHoach({ bat: true, agent: 'claude', trangThai: 'done', doiLuc: T0, now: T0 + 56 * PHUT, cacheKind: 'low', ttl: '1h',
    buoc: [{ at: T0 - 7_200_000, ...lon }, { at: T0 - 7_100_000, ...truotCu }, { at: T0, ...lon }], daGui: [], batLuc: T0 - 60_000 })
  assert.equal(k.tat, false)
  assert.equal(k.gui, true)
})

test('bảng: phiên ngữ cảnh nhỏ thì báo lý do sẽ không gửi, không báo giờ gửi', async (ctx) => {
  const { la, du } = dung({ dl: { buoc: [{ at: T0, moi: 10, doc: 5_000, ghi: 0 }] } })
  const r = la.lanToi('s1', (du[KHOA_LAM_AM] as any).s1)
  assert.equal(r.luc, undefined)
  assert.ok(/ngữ cảnh nhỏ/.test(r.lyDoKhong ?? ''))
  const { la: la2, du: du2 } = dung()
  assert.ok(la2.lanToi('s1', (du2[KHOA_LAM_AM] as any).s1).luc)
})
