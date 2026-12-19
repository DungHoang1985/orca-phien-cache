import { test } from 'node:test'
// Phép kiểm phần chạy làm ấm: khóa tổng, ba lớp an toàn, lưu storage. Mọi thứ là giả: không gửi tin thật.
import { assert } from 'orca/testing'
import { PHUT } from './lam-am'
import { KHOA_ID_ORCA, KHOA_LAM_AM, KHOA_PHIEN_CUA_ID, LamAm, LY_DO_CHUYEN_PHIEN, LY_DO_THIEU_ID, SO_ID_TOI_DA, type DuLieuPhien, type PhuThuoc, type TrangLamAm } from './lam-am-chay'

const T0 = Date.parse('2026-12-15T07:00:00Z')
const hasUndef = (v: unknown): boolean =>
  v === undefined || (Array.isArray(v) ? v.some(hasUndef) : !!v && typeof v === 'object' && Object.values(v).some(hasUndef))
const lon = { moi: 10, doc: 50_000, ghi: 100, model: 'm1' }

function dung(o: Partial<PhuThuoc> & { trangThaiTruocGui?: string; trangThaiSauGui?: string; dl?: Partial<DuLieuPhien>; kho0?: Record<string, unknown> } = {}) {
  const du: Record<string, unknown> = {
    [KHOA_LAM_AM]: { s1: { bat: true, daGui: [] } as TrangLamAm },
    [KHOA_ID_ORCA]: { s1: '11111111-1111-1111-1111-111111111111' },
    [KHOA_PHIEN_CUA_ID]: { '11111111-1111-1111-1111-111111111111': 's1' },
    ...(o.kho0 ?? {})
  }
  const daGui: string[] = []
  const hen: (() => void)[] = []
  let luotHoi = 0
  const nhatKy: string[] = []
  const la = new LamAm({
    mo: true,
    now: () => T0 + 56 * PHUT,
    kho: {
      // Như Orca: mỗi lần đọc trả bản sao (sửa bản đọc được không đổi storage).
      get: async (k) => (du[k] === undefined ? null : JSON.parse(JSON.stringify(du[k]))),
      // Như Orca: giá trị phải là JSON thuần; có `undefined` thì từ chối.
      set: async (k, v) => {
        if (JSON.stringify(v) !== JSON.stringify(JSON.parse(JSON.stringify(v))) || /undefined/.test(String(Object.values(v as object))) || hasUndef(v)) throw Object.assign(new Error('invalid_params'), { code: 'invalid_params' })
        du[k] = JSON.parse(JSON.stringify(v))
      }
    },
    duLieu: () => ({
      agent: 'claude', trangThai: 'done', doiLuc: T0, workspaceId: 'w1', tenWs: 'du-an',
      buoc: [{ at: T0 - PHUT, ...lon }, { at: T0, ...lon }], cacheKind: 'low', ttl: '1h', ...(o.dl ?? {})
    }),
    trangThaiMoi: async () => ((luotHoi++ === 0 ? o.trangThaiTruocGui ?? 'done' : o.trangThaiSauGui ?? 'done') as any),
    gui: async (id) => (daGui.push(id), { ok: true }),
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

test('chat đã chuyển sang phiên khác: không gửi và tự tắt làm ấm phiên cũ', async () => {
  const { la, du, daGui } = dung({ kho0: { [KHOA_PHIEN_CUA_ID]: { '11111111-1111-1111-1111-111111111111': 's2' } } })
  await la.xet()
  assert.equal(daGui.length, 0)
  assert.equal((du[KHOA_LAM_AM] as any).s1.bat, false)
  assert.ok(/phiên khác/.test((du[KHOA_LAM_AM] as any).s1.tatLyDo))
})

test('chưa biết chiều ngược (dữ liệu cũ): không gửi, không tắt, chờ sự kiện kế tiếp', async () => {
  const { la, du, daGui } = dung({ kho0: { [KHOA_PHIEN_CUA_ID]: {} } })
  await la.xet()
  assert.equal(daGui.length, 0)
  assert.equal((du[KHOA_LAM_AM] as any).s1.bat, true)
})

test('phiên đã đóng (không còn trong danh bạ agent): không gửi dù hai bảng id vẫn khớp', async () => {
  // worker.ts trangThaiMoi trả null khi agents.list không còn phiên; id chat và chiều ngược vẫn còn.
  const { la, du, daGui } = dung({ trangThaiMoi: async () => null })
  assert.equal((du[KHOA_PHIEN_CUA_ID] as any)[(du[KHOA_ID_ORCA] as any).s1], 's1')
  await la.xet()
  assert.equal(daGui.length, 0)
})

test('nhoIdOrca ghi cả hai chiều; chat chuyển sang phiên mới thì chiều ngược trỏ phiên mới', async () => {
  const { la, du } = dung({ kho0: { [KHOA_ID_ORCA]: {}, [KHOA_PHIEN_CUA_ID]: {} } })
  await la.nhoIdOrca('s1', 'c1')
  assert.deepEqual(du[KHOA_ID_ORCA], { s1: 'c1' })
  assert.deepEqual(du[KHOA_PHIEN_CUA_ID], { c1: 's1' })
  await la.nhoIdOrca('s2', 'c1')
  assert.deepEqual(du[KHOA_ID_ORCA], { s1: 'c1', s2: 'c1' })
  assert.deepEqual(du[KHOA_PHIEN_CUA_ID], { c1: 's2' })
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

const C = '11111111-1111-1111-1111-111111111111'

test('nhoIdOrca gọi chồng nhau (sự kiện đến cùng lúc): không ghi đè mất mục mới', async () => {
  const { la, du } = dung({ kho0: { [KHOA_ID_ORCA]: {}, [KHOA_PHIEN_CUA_ID]: {} } })
  // Không chờ từng lệnh: chat X chứa s1, chat Y chứa s2, rồi chat X chuyển sang s3 (/clear).
  await Promise.all([la.nhoIdOrca('s1', 'X'), la.nhoIdOrca('s2', 'Y'), la.nhoIdOrca('s3', 'X')])
  assert.deepEqual(du[KHOA_PHIEN_CUA_ID], { Y: 's2', X: 's3' })
  assert.deepEqual(du[KHOA_ID_ORCA], { s1: 'X', s2: 'Y', s3: 'X' })
})

test('cắt bớt bảng id: mục vừa thấy lại được đưa lên cuối, không bị cắt', async () => {
  const xuoi: Record<string, string> = {}
  const nguoc: Record<string, string> = {}
  for (let i = 0; i < SO_ID_TOI_DA; i++) (xuoi[`s${i}`] = `c${i}`), (nguoc[`c${i}`] = `s${i}`)
  const { la, du } = dung({ kho0: { [KHOA_ID_ORCA]: xuoi, [KHOA_PHIEN_CUA_ID]: nguoc } })
  await la.nhoIdOrca('s0', 'c0') // mục cũ nhất vừa có sự kiện mới
  await la.nhoIdOrca('s-moi', 'c-moi') // thêm một mục: phải cắt mục cũ nhất KHÁC c0/s0
  assert.equal((du[KHOA_PHIEN_CUA_ID] as any).c0, 's0')
  assert.equal((du[KHOA_ID_ORCA] as any).s0, 'c0')
  assert.equal((du[KHOA_PHIEN_CUA_ID] as any).c1, undefined)
  assert.equal(Object.keys(du[KHOA_PHIEN_CUA_ID] as object).length, SO_ID_TOI_DA)
})

test('quenIdOrca (phiên sang pane terminal): bỏ id chat và chiều ngược, không gửi, không tự tắt', async () => {
  const { la, du, daGui, nhatKy } = dung()
  await la.quenIdOrca('s1')
  assert.equal((du[KHOA_ID_ORCA] as any).s1, undefined)
  assert.equal((du[KHOA_PHIEN_CUA_ID] as any)[C], undefined)
  await la.xet()
  await la.xet()
  assert.equal(daGui.length, 0)
  assert.equal((du[KHOA_LAM_AM] as any).s1.bat, true)
  assert.equal(nhatKy.filter((x) => x.includes('chưa biết id chat')).length, 1) // báo đúng một lần
})

test('mất id lần hai (sau khi đã có lại id) vẫn ghi nhật ký lần nữa', async () => {
  let bay = T0 + 56 * PHUT
  const { la, daGui, nhatKy } = dung({ now: () => bay })
  const thieu = () => nhatKy.filter((x) => x.includes('chưa biết id chat')).length
  await la.quenIdOrca('s1')
  await la.xet()
  assert.equal(thieu(), 1)
  await la.nhoIdOrca('s1', C) // có lại id: gửi được
  await la.xet()
  assert.equal(daGui.length, 1)
  await la.quenIdOrca('s1') // mất lần hai, tới mốc gửi kế tiếp
  bay = T0 + 111 * PHUT
  await la.xet()
  assert.equal(daGui.length, 1)
  assert.equal(thieu(), 2)
})

test('quenIdOrca không xóa chiều ngược khi chat đã chứa phiên khác', async () => {
  const { la, du } = dung({ kho0: { [KHOA_PHIEN_CUA_ID]: { [C]: 's2' } } })
  await la.quenIdOrca('s1')
  assert.equal((du[KHOA_PHIEN_CUA_ID] as any)[C], 's2')
})

test('bảng (lanToiDu): thiếu id chat hoặc chat đã chuyển phiên thì không hứa giờ gửi', async () => {
  const ok = dung()
  assert.ok((await ok.la.lanToiDu('s1', (ok.du[KHOA_LAM_AM] as any).s1)).luc)
  const thieu = dung({ kho0: { [KHOA_ID_ORCA]: {} } })
  const r1 = await thieu.la.lanToiDu('s1', (thieu.du[KHOA_LAM_AM] as any).s1)
  assert.equal(r1.luc, undefined)
  assert.equal(r1.lyDoKhong, LY_DO_THIEU_ID)
  const khac = dung({ kho0: { [KHOA_PHIEN_CUA_ID]: { [C]: 's2' } } })
  const r2 = await khac.la.lanToiDu('s1', (khac.du[KHOA_LAM_AM] as any).s1)
  assert.equal(r2.luc, undefined)
  assert.equal(r2.lyDoKhong, LY_DO_CHUYEN_PHIEN)
  // Công tắc trên bảng tổng dùng cùng điều kiện.
  const ct = await thieu.la.congTac('s1', (thieu.du[KHOA_LAM_AM] as any).s1)
  assert.equal(ct.lanToi, null)
  assert.equal(ct.lyDoKhong, LY_DO_THIEU_ID)
  assert.equal((await ok.la.congTac('s1', (ok.du[KHOA_LAM_AM] as any).s1)).lyDoKhong, null)
})
