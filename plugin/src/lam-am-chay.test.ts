import { test } from 'node:test'
// Phép kiểm phần chạy làm ấm và CỔNG GỬI DUY NHẤT (docs/PHUONG-AN-CHON-DICH-LAM-AM.md). Mọi thứ là giả: không gửi tin thật.
import { readFileSync, readdirSync } from 'node:fs'
import * as path from 'node:path'
import { fileURLToPath } from 'node:url'
import { assert } from 'orca/testing'
import { docXemChat, thamSoGui, thamSoXem } from './gui-lam-am'
import { PHUT } from './lam-am'
import {
  KHOA_ID_ORCA, KHOA_LAM_AM, KHOA_PHIEN_CUA_ID, LamAm, LY_DO_CHUA_XAC_MINH, LY_DO_CHUYEN_PHIEN, LY_DO_LOI_GHI, LY_DO_THIEU_ID, SO_ID_TOI_DA,
  type DuLieuPhien, type MucDanhBa, type PhuThuoc, type TrangLamAm, type XemChat
} from './lam-am-chay'

const T0 = Date.parse('2026-12-15T07:00:00Z')
const C = '11111111-1111-1111-1111-111111111111'
const hasUndef = (v: unknown): boolean =>
  v === undefined || (Array.isArray(v) ? v.some(hasUndef) : !!v && typeof v === 'object' && Object.values(v).some(hasUndef))
const lon = { moi: 10, doc: 50_000, ghi: 100, model: 'm1' }
const ngu = (ms: number) => new Promise((r) => setTimeout(r, ms))
const chatRanh: XemChat = { kind: 'chat', places: [{ state: 'done' }] }

type TuyChon = Partial<PhuThuoc> & {
  /** Trạng thái agent ở lần hỏi danh bạ đầu (trước gửi) và các lần sau (sau gửi). */
  trangThaiTruocGui?: string
  trangThaiSauGui?: string
  dl?: Partial<DuLieuPhien>
  kho0?: Record<string, unknown>
  /** false: bảng id chỉ có trong storage (lần chạy trước), chưa có sự kiện xác minh trong lần chạy này. */
  xacMinh?: boolean
  /** Trễ mỗi lần đọc/ghi storage (để lộ chạy chồng). */
  treKho?: number
  /** Ném lỗi khi ghi các khóa này (một lần mỗi khóa). */
  loiGhi?: string[]
  /** Gọi mỗi lần ghi storage, sau khi ghi (để mô phỏng sự kiện chen vào lúc đang ghi). */
  khiGhi?: (k: string, v: unknown) => void
}

function dung(o: TuyChon = {}) {
  const du: Record<string, unknown> = {
    [KHOA_LAM_AM]: { s1: { bat: true, daGui: [] } as TrangLamAm },
    [KHOA_ID_ORCA]: { s1: C },
    [KHOA_PHIEN_CUA_ID]: { [C]: 's1' },
    ...(o.kho0 ?? {})
  }
  const daGui: string[] = []
  const hen: (() => void)[] = []
  const nhatKy: string[] = []
  const loiGhi = new Set(o.loiGhi ?? [])
  let luotHoi = 0
  const la = new LamAm({
    mo: true,
    now: () => T0 + 56 * PHUT,
    hanHoiMs: 200,
    kho: {
      // Như Orca: mỗi lần đọc trả bản sao (sửa bản đọc được không đổi storage).
      get: async (k) => {
        if (o.treKho) await ngu(o.treKho)
        return du[k] === undefined ? null : JSON.parse(JSON.stringify(du[k]))
      },
      // Như Orca: giá trị phải là JSON thuần; có `undefined` thì từ chối.
      set: async (k, v) => {
        if (o.treKho) await ngu(o.treKho)
        if (loiGhi.delete(k)) throw Object.assign(new Error('loi ghi'), { code: 'EIO' })
        if (JSON.stringify(v) !== JSON.stringify(JSON.parse(JSON.stringify(v))) || hasUndef(v)) throw Object.assign(new Error('invalid_params'), { code: 'invalid_params' })
        du[k] = JSON.parse(JSON.stringify(v))
        o.khiGhi?.(k, v)
      }
    },
    duLieu: () => ({
      agent: 'claude', trangThai: 'done', doiLuc: T0, workspaceId: 'w1', tenWs: 'du-an',
      buoc: [{ at: T0 - PHUT, ...lon }, { at: T0, ...lon }], cacheKind: 'low', ttl: '1h', ...(o.dl ?? {})
    }),
    danhBa: async () => [{ sessionId: 's1', terminalId: null, state: (luotHoi++ === 0 ? o.trangThaiTruocGui ?? 'done' : o.trangThaiSauGui ?? 'done') } as MucDanhBa],
    xemChat: async () => chatRanh,
    gui: async (id) => (daGui.push(id), { ok: true }),
    hen: (fn) => void hen.push(fn),
    log: (s) => void nhatKy.push(s),
    ...o
  })
  // Sự kiện của lần chạy này báo chat C mang s1 (xếp hàng trước mọi lần xét).
  if (o.xacMinh !== false) void la.nhoIdOrca('s1', C)
  return { la, du, daGui, hen, nhatKy }
}

const bat = (du: Record<string, unknown>, sid = 's1') => (du[KHOA_LAM_AM] as any)[sid]?.bat

test('khóa tổng đóng: không bao giờ gửi, chỉ ghi "đang khóa"; không hỏi Orca; không bật được từ bảng', async () => {
  let hoi = 0
  const { la, daGui, nhatKy } = dung({ mo: false, danhBa: async () => (hoi++, [{ sessionId: 's1', terminalId: null, state: 'done' }]) })
  await la.xet()
  assert.equal(daGui.length, 0)
  // Chặn ngay ở bước xét (lớp đầu), không đi tới cổng: không hỏi Orca, nhật ký đúng câu «đang khóa».
  assert.equal(hoi, 0)
  assert.ok(nhatKy.includes('[lamAm] đến lượt du-an nhưng đang khóa'))
  assert.equal((await la.dat('s1', true)).ok, false)
})

test('đủ điều kiện: gửi đúng một lần vào đúng chat, ghi lần gửi vào storage trước khi gửi', async () => {
  const { la, du, daGui } = dung()
  await la.xet()
  assert.deepEqual(daGui, [C])
  assert.equal(((du[KHOA_LAM_AM] as any).s1.daGui as number[]).length, 1)
  await la.xet() // ngay sau đó: chưa tới mốc 110 phút
  assert.equal(daGui.length, 1)
})

// ---------- pha B: danh bạ host (kiểm mù Neon NẶNG #1) ----------
test('danh bạ: agent không còn "done" thì không gửi', async () => {
  for (const tt of ['waiting', 'blocked', 'working']) {
    const { la, daGui } = dung({ trangThaiTruocGui: tt })
    await la.xet()
    assert.equal(daGui.length, 0, tt)
  }
})

test('danh bạ: cùng phiên mở hai chỗ (chat done + chỗ khác đang chờ duyệt) thì không gửi', async () => {
  const { la, daGui, nhatKy } = dung({ danhBa: async () => [{ sessionId: 's1', terminalId: null, state: 'done' }, { sessionId: 's1', terminalId: 't9', state: 'blocked' }] })
  await la.xet()
  assert.equal(daGui.length, 0)
  assert.ok(nhatKy.some((x) => x.includes('nhiều chỗ')))
})

test('danh bạ: phiên đang chạy trong terminal (terminalId khác null) thì không gửi', async () => {
  const { la, daGui } = dung({ danhBa: async () => [{ sessionId: 's1', terminalId: 't1', state: 'done' }] })
  await la.xet()
  assert.equal(daGui.length, 0)
})

/**
 * Có lời hỏi không bao giờ trả: khẳng định xét xong trong 3 giây (không dựa vào hạn của bộ thử: phép thử hết hạn
 * bị tính «cancelled», không phải «fail», nên bản thiếu hạn giờ không bị bắt đúng; CI 20/12/2026).
 */
const xongTrong = (p: Promise<unknown>, ms = 3_000) => Promise.race([p.then(() => 'xong'), ngu(ms).then(() => 'treo')])

test('danh bạ: hỏi lỗi, hết hạn, hay phiên không còn (đã đóng) thì không gửi', async () => {
  for (const danhBa of [async () => null, () => new Promise<MucDanhBa[] | null>(() => {}), async () => [] as MucDanhBa[], async () => { throw new Error('x') }]) {
    const { la, daGui } = dung({ danhBa })
    assert.equal(await xongTrong(la.xet()), 'xong')
    assert.equal(daGui.length, 0)
  }
})

// ---------- pha B: hỏi chính chat X ----------
test('chat X: hỏi lỗi / hết hạn / không phải chat / mở hai chỗ / đang chờ thì không gửi', async () => {
  const cac: (() => Promise<XemChat | null>)[] = [
    async () => null,
    () => new Promise(() => {}),
    async () => ({ kind: 'terminal', places: [{ state: 'done' }] }),
    async () => ({ kind: 'chat', places: [{ state: 'done' }, { state: 'done' }] }),
    async () => ({ kind: 'chat', places: [] }),
    async () => ({ kind: 'chat', places: [{ state: 'waiting' }] })
  ]
  for (const xemChat of cac) {
    const { la, daGui } = dung({ xemChat })
    assert.equal(await xongTrong(la.xet()), 'xong')
    assert.equal(daGui.length, 0)
  }
})

test('lệnh orca của cổng luôn nhắm Orca của máy này (--environment local), gửi đúng câu làm ấm', async () => {
  const { TIN_LAM_AM } = await import('./lam-am')
  assert.deepEqual(thamSoGui(C), ['agent', 'send', C, TIN_LAM_AM, '--environment', 'local', '--json'])
  assert.deepEqual(thamSoXem(C), ['agent', 'show', C, '--environment', 'local', '--json'])
})

test('đọc kết quả orca agent show: dạng thật thì đọc được; ok:false, thiếu result, hay chữ lạ thì null (không gửi)', () => {
  // Dạng đo trên Orca thật 20/12/2026 (rút gọn).
  const that = { id: 'r1', ok: true, result: { orcaSessionId: C, kind: 'chat', places: [{ orcaSessionId: C, kind: 'chat', agent: 'claude', state: 'done', worktreeId: 'w::C:/x', paneKey: `structured-agent-session-${C}:p` }] }, _meta: {} }
  assert.deepEqual(docXemChat(JSON.stringify(that)), { kind: 'chat', places: [{ state: 'done' }] })
  assert.equal(docXemChat(JSON.stringify({ ...that, ok: false })), null)
  assert.equal(docXemChat(JSON.stringify({ id: 'r1', ok: false, error: { code: 'not_found', message: 'x' } })), null)
  assert.equal(docXemChat(JSON.stringify({ ok: true, result: null })), null)
  assert.equal(docXemChat('không phải JSON'), null)
})

// ---------- pha A: bảng id (kiểm mù Neon NẶNG #1, #2, #3) ----------
test('bảng id từ lần chạy trước (chưa có sự kiện trong lần chạy này) không đủ để gửi; có sự kiện thì gửi', async () => {
  const { la, daGui, nhatKy } = dung({ xacMinh: false })
  await la.xet()
  assert.equal(daGui.length, 0)
  assert.ok(nhatKy.some((x) => x.includes(LY_DO_CHUA_XAC_MINH)))
  await la.nhoIdOrca('s1', C)
  await la.xet()
  assert.deepEqual(daGui, [C])
})

test('chat đã chuyển sang phiên khác (đã xác minh): không gửi và tự tắt làm ấm phiên cũ', async () => {
  const { la, du, daGui } = dung()
  await la.nhoIdOrca('s2', C)
  await la.xet()
  assert.equal(daGui.length, 0)
  assert.equal(bat(du), false)
  assert.equal((du[KHOA_LAM_AM] as any).s1.tatLyDo, LY_DO_CHUYEN_PHIEN)
})

test('chiều ngược trỏ phiên khác nhưng chỉ từ bảng cũ (chưa xác minh): không gửi, KHÔNG tự tắt', async () => {
  const { la, du, daGui } = dung({ xacMinh: false, kho0: { [KHOA_PHIEN_CUA_ID]: { [C]: 's2' } } })
  await la.xet()
  assert.equal(daGui.length, 0)
  assert.equal(bat(du), true)
})

test('chưa biết chiều ngược (dữ liệu cũ): không gửi, không tắt', async () => {
  const { la, du, daGui } = dung({ xacMinh: false, kho0: { [KHOA_PHIEN_CUA_ID]: {} } })
  await la.xet()
  assert.equal(daGui.length, 0)
  assert.equal(bat(du), true)
})

test('sự kiện chat KHÔNG kèm phiên (chat mới, /clear): bỏ chủ cũ của chat, không gửi', async () => {
  const { la, du, daGui } = dung()
  await la.xoaChat(C)
  assert.equal((du[KHOA_PHIEN_CUA_ID] as any)[C], undefined)
  assert.equal((du[KHOA_ID_ORCA] as any).s1, undefined)
  await la.xet()
  assert.equal(daGui.length, 0)
})

test('lỗi ghi storage khi chat chuyển phiên: không gửi theo bảng cũ, ghi nhật ký (không nuốt im)', async () => {
  const d = dung()
  await d.la.nhoIdOrca('s1', C)
  ;(d.la as any).p.kho.set = async () => { throw Object.assign(new Error('x'), { code: 'EIO' }) }
  await d.la.nhoIdOrca('s2', C) // chat C sang s2 nhưng storage không ghi được
  assert.equal((d.du[KHOA_PHIEN_CUA_ID] as any)[C], 's1') // bảng cũ vẫn trỏ s1
  await d.la.xet()
  assert.equal(d.daGui.length, 0)
  assert.ok(d.nhatKy.some((x) => x.includes('loi ghi bang id')))
  assert.equal((await d.la.idGuiDuoc('s1')).id, null)
})

test('lỗi ĐỌC bảng id (storage): không gửi, không tin cặp, và ghi nhật ký mã lỗi cho cả ba lệnh ghi bảng', async () => {
  const d = dung()
  await d.la.nhoIdOrca('s1', C)
  const get = (d.la as any).p.kho.get
  ;(d.la as any).p.kho.get = async (k: string) => {
    if (k === KHOA_ID_ORCA || k === KHOA_PHIEN_CUA_ID) throw Object.assign(new Error('x'), { code: 'EIO' })
    return get(k)
  }
  await d.la.nhoIdOrca('s1', C)
  await d.la.xoaChat('zz')
  await d.la.quenIdOrca('s1')
  assert.ok(d.nhatKy.filter((x) => x.includes('loi doc bang id EIO')).length >= 3)
  await d.la.xet()
  assert.equal(d.daGui.length, 0)
  ;(d.la as any).p.kho.get = get
  assert.equal((await d.la.idGuiDuoc('s1')).lyDo, LY_DO_LOI_GHI) // nhoIdOrca lỗi đọc đã đánh dấu không tin
})

test('lỗi ghi được gỡ đúng khóa: lần ghi thành công của chat khác không làm tin lại cặp lỗi', async () => {
  const d = dung()
  await d.la.nhoIdOrca('s1', C)
  const set = (d.la as any).p.kho.set
  ;(d.la as any).p.kho.set = async () => { throw Object.assign(new Error('x'), { code: 'EIO' }) }
  await d.la.nhoIdOrca('s1', C.replace('1111', '2222')) // s1 đổi chat, ghi lỗi
  ;(d.la as any).p.kho.set = set
  await d.la.nhoIdOrca('s9', 'zz') // chat khác ghi thành công
  assert.equal((await d.la.idGuiDuoc('s1')).id, null)
  assert.equal((await d.la.idGuiDuoc('s1')).lyDo, LY_DO_LOI_GHI)
})

test('sự kiện đổi đúng chat/phiên chen vào giữa lúc hỏi Orca: không gửi (đọc dở dang)', async () => {
  let laRef: LamAm | undefined
  const { la, daGui } = dung({
    danhBa: async () => {
      await laRef!.nhoIdOrca('s2', C) // chat C sang s2 đúng lúc cổng đang hỏi
      return [{ sessionId: 's1', terminalId: null, state: 'done' }]
    }
  })
  laRef = la
  await la.xet()
  assert.equal(daGui.length, 0)
})

test('chat/phiên đổi rồi đổi lại (A→B→A) trong lúc hỏi Orca: không gửi lượt này (số đời đã đổi)', async () => {
  let laRef: LamAm | undefined
  const { la, daGui } = dung({
    danhBa: async () => {
      await laRef!.quenIdOrca('s1') // phiên sang terminal…
      await laRef!.nhoIdOrca('s1', C) // …rồi quay lại chat: bảng y như cũ nhưng đã qua một lần đổi
      return [{ sessionId: 's1', terminalId: null, state: 'done' }]
    }
  })
  laRef = la
  await la.xet()
  assert.equal(daGui.length, 0)
})

test('chiều ngược của cặp đã xác minh bị mất khỏi storage: không gửi', async () => {
  const { la, du, daGui } = dung()
  await la.idGuiDuoc('s1') // chờ lần xác minh trong dung() xong
  du[KHOA_PHIEN_CUA_ID] = {}
  await la.xet()
  assert.equal(daGui.length, 0)
})

// ---------- pha C: luật kiểm LẠI trên số liệu mới nhất ngay trước khi gửi (xác nhận hẹp Neon 20/12/2026) ----------
const doiTrongLucKiem: [string, Partial<DuLieuPhien>][] = [
  ['agent sang blocked (hộp xin quyền)', { trangThai: 'blocked' }],
  ['agent sang waiting (câu hỏi)', { trangThai: 'waiting' }],
  ['agent sang working', { trangThai: 'working' }],
  ['thành phiên điều phối', { dieuPhoi: true }],
  ['chưa rõ điều phối', { chuaRoDieuPhoi: true }],
  ['dừng giữa việc', { dungGiua: true }]
]

test('sự kiện đổi trạng thái/cờ của CHÍNH phiên chen vào lúc hỏi Orca (cặp chat–phiên giữ nguyên): không gửi', async () => {
  for (const [ten, doi] of doiTrongLucKiem) {
    const dl: Partial<DuLieuPhien> = {}
    let laRef: LamAm | undefined
    const { la, du, daGui } = dung({
      dl,
      xemChat: async () => {
        Object.assign(dl, doi) // worker.ts: td.suKien cập nhật số liệu trong bộ nhớ…
        await laRef!.nhoIdOrca('s1', C) // …rồi nhoIdOrca với cùng cặp (số đời không đổi)
        return chatRanh
      }
    })
    laRef = la
    await la.xet()
    assert.equal(daGui.length, 0, ten)
    assert.deepEqual((du[KHOA_LAM_AM] as any).s1.daGui, [], `${ten}: không để lại lần ghi gửi`)
  }
})

test('sự kiện đổi trạng thái chen vào đúng lúc ghi lần gửi vào storage: không gửi, bỏ lần ghi', async () => {
  const dl: Partial<DuLieuPhien> = {}
  const { la, du, daGui } = dung({
    dl,
    khiGhi: (k, v) => {
      if (k === KHOA_LAM_AM && (v as any).s1?.daGui?.length === 1) dl.trangThai = 'waiting'
    }
  })
  await la.xet()
  assert.equal(daGui.length, 0)
  assert.deepEqual((du[KHOA_LAM_AM] as any).s1.daGui, [])
})

test('sự kiện của chat KHÁC chen vào giữa lúc hỏi Orca: vẫn gửi (số đời theo từng chat/phiên)', async () => {
  let laRef: LamAm | undefined
  const { la, daGui } = dung({
    danhBa: async () => {
      await laRef!.nhoIdOrca('s9', 'chat-khac')
      return [{ sessionId: 's1', terminalId: null, state: 'done' }]
    }
  })
  laRef = la
  await la.xet()
  assert.deepEqual(daGui, [C])
})

test('cổng không tự khóa: xét trọn với lời gửi chậm vẫn xong, sự kiện chờ tới khi gửi xong', async () => {
  const { la, daGui } = dung({ gui: async (id) => (await ngu(30), daGui.push(id), { ok: true }) })
  const xong = await Promise.race([la.xet().then(() => 'xong'), ngu(3000).then(() => 'treo')])
  assert.equal(xong, 'xong')
  assert.equal(daGui.length, 1)
  assert.equal((await Promise.race([la.idGuiDuoc('s1').then(() => 'xong'), ngu(3000).then(() => 'treo')])), 'xong')
})

// ---------- công tắc (kiểm mù Neon VỪA #6) ----------
test('anh bấm tắt đúng lúc cổng đang hỏi Orca: không gửi, lệnh tắt không bị ghi đè', async () => {
  let laRef: LamAm | undefined
  const { la, du, daGui } = dung({
    xemChat: async () => {
      await laRef!.dat('s1', false)
      return chatRanh
    }
  })
  laRef = la
  await la.xet()
  assert.equal(daGui.length, 0)
  assert.equal(bat(du), false)
})

test('sửa công tắc chạy chồng (tự tắt phiên s2 và anh tắt s1 cùng lúc): không mất lệnh nào', async () => {
  const { la, du } = dung({
    treKho: 2,
    kho0: { [KHOA_LAM_AM]: { s1: { bat: true, daGui: [] }, s2: { bat: true, daGui: [] } } },
    danhBa: async () => [{ sessionId: 's2', terminalId: null, state: 'waiting' }]
  })
  await Promise.all([la.kiemSauGui('s2', 'w1', 'x'), la.dat('s1', false)])
  assert.equal(bat(du, 's1'), false)
  assert.equal(bat(du, 's2'), false)
})

// ---------- sau khi gửi ----------
test('sau khi gửi: chờ anh, mở nhiều chỗ, hay hỏi lỗi thì tự tắt; một chỗ done thì giữ', async () => {
  const cac: [(() => Promise<MucDanhBa[] | null>), boolean][] = [
    [async () => [{ sessionId: 's1', terminalId: null, state: 'waiting' }], false],
    [async () => [{ sessionId: 's1', terminalId: null, state: 'done' }, { sessionId: 's1', terminalId: 't', state: 'done' }], false],
    [async () => null, false],
    [async () => [{ sessionId: 's1', terminalId: null, state: 'done' }], true]
  ]
  for (const [danhBa, conBat] of cac) {
    const { la, du } = dung({ danhBa })
    await la.kiemSauGui('s1', 'w1', 'x')
    assert.equal(bat(du), conBat)
  }
})

test('lần gửi hẹn kiểm lại sau khi gửi; agent chuyển sang chờ anh thì tự tắt', async () => {
  const { la, du, hen } = dung({ trangThaiSauGui: 'waiting' })
  await la.xet()
  assert.equal(hen.length, 1)
  await hen[0]()
  await ngu(10)
  assert.equal(bat(du), false)
})

// ---------- bảng id: ghi, cắt bớt, quên ----------
test('nhoIdOrca ghi cả hai chiều; chat chuyển sang phiên mới thì chiều ngược trỏ phiên mới', async () => {
  const { la, du } = dung({ xacMinh: false, kho0: { [KHOA_ID_ORCA]: {}, [KHOA_PHIEN_CUA_ID]: {} } })
  await la.nhoIdOrca('s1', 'c1')
  assert.deepEqual(du[KHOA_ID_ORCA], { s1: 'c1' })
  assert.deepEqual(du[KHOA_PHIEN_CUA_ID], { c1: 's1' })
  await la.nhoIdOrca('s2', 'c1')
  assert.deepEqual(du[KHOA_ID_ORCA], { s1: 'c1', s2: 'c1' })
  assert.deepEqual(du[KHOA_PHIEN_CUA_ID], { c1: 's2' })
})

test('phiên đổi chat: bỏ chiều ngược cũ (không để rác)', async () => {
  const { la, du } = dung({ xacMinh: false, kho0: { [KHOA_ID_ORCA]: {}, [KHOA_PHIEN_CUA_ID]: {} } })
  await la.nhoIdOrca('s1', 'c1')
  await la.nhoIdOrca('s1', 'c2')
  assert.deepEqual(du[KHOA_PHIEN_CUA_ID], { c2: 's1' })
})

test('nhoIdOrca gọi chồng nhau (sự kiện đến cùng lúc): không ghi đè mất mục mới', async () => {
  const { la, du } = dung({ xacMinh: false, treKho: 1, kho0: { [KHOA_ID_ORCA]: {}, [KHOA_PHIEN_CUA_ID]: {} } })
  // Không chờ từng lệnh: chat x chứa s1, chat y chứa s2, rồi chat x chuyển sang s3 (/clear).
  await Promise.all([la.nhoIdOrca('s1', 'x'), la.nhoIdOrca('s2', 'y'), la.nhoIdOrca('s3', 'x')])
  assert.deepEqual(du[KHOA_PHIEN_CUA_ID], { y: 's2', x: 's3' })
  assert.deepEqual(du[KHOA_ID_ORCA], { s1: 'x', s2: 'y', s3: 'x' })
})

test('cắt bớt bảng id: mục vừa thấy lại được đưa lên cuối, không bị cắt', async () => {
  const xuoi: Record<string, string> = {}
  const nguoc: Record<string, string> = {}
  for (let i = 0; i < SO_ID_TOI_DA; i++) (xuoi[`s${i}`] = `c${i}`), (nguoc[`c${i}`] = `s${i}`)
  const { la, du } = dung({ xacMinh: false, kho0: { [KHOA_ID_ORCA]: xuoi, [KHOA_PHIEN_CUA_ID]: nguoc } })
  await la.nhoIdOrca('s0', 'c0') // mục cũ nhất vừa có sự kiện mới
  await la.nhoIdOrca('s-moi', 'c-moi') // thêm một mục: phải cắt mục cũ nhất KHÁC c0/s0
  assert.equal((du[KHOA_PHIEN_CUA_ID] as any).c0, 's0')
  assert.equal((du[KHOA_ID_ORCA] as any).s0, 'c0')
  assert.equal((du[KHOA_PHIEN_CUA_ID] as any).c1, undefined)
  assert.equal(Object.keys(du[KHOA_PHIEN_CUA_ID] as object).length, SO_ID_TOI_DA)
})

test('quenIdOrca (phiên sang pane terminal): bỏ id chat và chiều ngược, không gửi, không tự tắt; báo một lần', async () => {
  const { la, du, daGui, nhatKy } = dung()
  await la.quenIdOrca('s1')
  assert.equal((du[KHOA_ID_ORCA] as any).s1, undefined)
  assert.equal((du[KHOA_PHIEN_CUA_ID] as any)[C], undefined)
  await la.xet()
  await la.xet()
  assert.equal(daGui.length, 0)
  assert.equal(bat(du), true)
  assert.equal(nhatKy.filter((x) => x.includes(LY_DO_THIEU_ID)).length, 1)
})

test('mất id lần hai (sau khi đã gửi được) vẫn ghi nhật ký lần nữa', async () => {
  let bay = T0 + 56 * PHUT
  const { la, daGui, nhatKy } = dung({ now: () => bay })
  const thieu = () => nhatKy.filter((x) => x.includes(LY_DO_THIEU_ID)).length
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

test('bị tự tắt vì chat chuyển phiên, bật lại khi chưa có id: vẫn báo «chưa biết id» (kiểm mù Neon NHẸ)', async () => {
  const { la, du, nhatKy } = dung()
  await la.nhoIdOrca('s2', C)
  await la.xet()
  assert.equal(bat(du), false)
  await la.dat('s1', true)
  await la.quenIdOrca('s1')
  await la.xet()
  assert.ok(nhatKy.some((x) => x.includes(LY_DO_THIEU_ID)))
})

test('quenIdOrca không xóa chiều ngược khi chat đã chứa phiên khác', async () => {
  const { la, du } = dung({ xacMinh: false, kho0: { [KHOA_PHIEN_CUA_ID]: { [C]: 's2' } } })
  await la.quenIdOrca('s1')
  assert.equal((du[KHOA_PHIEN_CUA_ID] as any)[C], 's2')
})

// ---------- bảng tổng ----------
test('bảng (lanToiDu/congTac): chỉ hứa giờ gửi khi phần tĩnh của cổng đạt; không thì nêu lý do', async () => {
  const ok = dung()
  assert.ok((await ok.la.lanToiDu('s1', (ok.du[KHOA_LAM_AM] as any).s1)).luc)
  assert.equal((await ok.la.congTac('s1', (ok.du[KHOA_LAM_AM] as any).s1)).lyDoKhong, null)
  const thieu = dung({ xacMinh: false, kho0: { [KHOA_ID_ORCA]: {} } })
  const r1 = await thieu.la.lanToiDu('s1', (thieu.du[KHOA_LAM_AM] as any).s1)
  assert.equal(r1.luc, undefined)
  assert.equal(r1.lyDoKhong, LY_DO_THIEU_ID)
  const cu = dung({ xacMinh: false })
  assert.equal((await cu.la.lanToiDu('s1', (cu.du[KHOA_LAM_AM] as any).s1)).lyDoKhong, LY_DO_CHUA_XAC_MINH)
  const khac = dung()
  await khac.la.nhoIdOrca('s2', C)
  const r2 = await khac.la.lanToiDu('s1', (khac.du[KHOA_LAM_AM] as any).s1)
  assert.equal(r2.luc, undefined)
  assert.equal(r2.lyDoKhong, LY_DO_CHUYEN_PHIEN)
  const ct = await thieu.la.congTac('s1', (thieu.du[KHOA_LAM_AM] as any).s1)
  assert.equal(ct.lanToi, null)
  assert.equal(ct.lyDoKhong, LY_DO_THIEU_ID)
})

// ---------- một chỗ gửi duy nhất (phép kiểm đọc mã) ----------
test('chỉ cổng guiNeuDuoc được gọi p.gui; chỉ worker nhập guiLamAm; lệnh agent send chỉ ở gui-lam-am.ts', () => {
  const src = path.dirname(fileURLToPath(import.meta.url))
  const doc = (f: string) => readFileSync(path.join(src, f), 'utf8')
  const lac = doc('lam-am-chay.ts')
  const goi = [...lac.matchAll(/this\.p\.gui\(/g)]
  assert.equal(goi.length, 1, 'p.gui chỉ được gọi một chỗ')
  const congBatDau = lac.indexOf('private async guiNeuDuoc(')
  const congHet = lac.indexOf('\n  /** Xét mọi phiên', congBatDau)
  assert.ok(congBatDau > 0 && goi[0].index! > congBatDau && goi[0].index! < congHet, 'p.gui phải nằm trong guiNeuDuoc')
  const nhap: string[] = []
  const gui: string[] = []
  const quet = (dir: string, tien: string) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const ten = tien + e.name
      if (e.isDirectory()) quet(path.join(dir, e.name), ten + '/')
      else if (/\.tsx?$/.test(e.name) && !/\.(test|check)\.tsx?$/.test(e.name)) {
        const s = readFileSync(path.join(dir, e.name), 'utf8')
        if (/\bguiLamAm\b/.test(s) && ten !== 'gui-lam-am.ts') nhap.push(ten)
        if (/['"]agent['"]\s*,\s*['"]send['"]/.test(s)) gui.push(ten)
      }
    }
  }
  quet(src, '')
  assert.deepEqual(nhap, ['worker.ts'])
  assert.deepEqual(gui, ['gui-lam-am.ts'])
})

// ---------- luật thuần (keHoach) và bảng ----------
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

test('expires_at tích hợp (Muse VỪA 3): gửi lỗi vẫn giữ daGui để không gửi lặp 21s sau; qua khởi động lại và tách biệt nhiều phiên', async () => {
  const het1 = T0 + 42 * PHUT
  const moc1 = het1 - 2 * PHUT
  let bay = moc1
  const { la, du, daGui } = dung({
    now: () => bay,
    dl: { hetCacheLuc: het1 },
    gui: async (id) => (daGui.push(id), { ok: false, ma: 'gui_loi' })
  })
  await la.xet()
  assert.deepEqual(daGui, [C])
  assert.deepEqual((du[KHOA_LAM_AM] as any).s1.daGui, [moc1])
  assert.deepEqual((du[KHOA_LAM_AM] as any).s1.cuoi, { luc: moc1, ok: false, ma: 'gui_loi' })
  // 21 giây sau: dù lần trước trả lỗi và trạng thái vẫn done, KHÔNG gửi lặp.
  bay = moc1 + 21_000
  await la.xet()
  assert.equal(daGui.length, 1)
  // lanToi cũng báo lý do không gửi (kể cả khi lần gửi trước muộn 5 giây so với moc1).
  const ltMuon = la.lanToi('s1', { bat: true, daGui: [moc1 + 5_000] })
  assert.equal(ltMuon.luc, undefined)
  assert.ok(/đã gửi cho mốc hết hạn này/.test(ltMuon.lyDoKhong ?? ''))

  // Duet NHẸ 1: lanToi bỏ qua bản ghi daGui ở tương lai khi đếm n (không coi là đã gửi đủ 2 lần).
  const het2 = T0 + 82 * PHUT
  const moc2 = het2 - 2 * PHUT
  const ltTuongLai = dung({
    now: () => T0 + 70 * PHUT,
    dl: { hetCacheLuc: het2, buoc: [{ at: T0 - PHUT, ...lon }, { at: T0, ...lon }, { at: moc1 + 5_000, ...lon, lamAm: true }] }
  })
  assert.equal(ltTuongLai.la.lanToi('s1', { bat: true, daGui: [moc1, T0 + 180 * PHUT] }).luc, moc2)

  // Duet NHẸ 2: lanToi ở nhánh dự phòng tính mốc kế tiếp theo chu kỳ từ lần gửi gần nhất (không tính mốc cố định cũ).
  const ltDuPhong = dung({ now: () => T0 + 113 * PHUT })
  assert.equal(ltDuPhong.la.lanToi('s1', { bat: true, daGui: [T0 + 112 * PHUT] }).luc, T0 + 167 * PHUT)

  // Khởi động lại worker với cùng storage (chỉ re-verify id chat): vẫn nhớ daGui, không gửi lại trong cùng mốc.
  const daGuiSau = dung({ now: () => moc1 + 40_000, dl: { hetCacheLuc: het1 }, kho0: du })
  await daGuiSau.la.xet()
  assert.equal(daGuiSau.daGui.length, 0)

  // Hai phiên riêng biệt (s1 đã gửi, s2 chưa gửi): daGui của s1 không chặn s2.
  const C2 = '22222222-2222-2222-2222-222222222222'
  const hai = dung({
    now: () => moc1 + 21_000,
    kho0: {
      [KHOA_LAM_AM]: { s1: { bat: true, daGui: [moc1] }, s2: { bat: true, daGui: [] } },
      [KHOA_ID_ORCA]: { s1: C, s2: C2 },
      [KHOA_PHIEN_CUA_ID]: { [C]: 's1', [C2]: 's2' }
    },
    duLieu: (sid) => ({
      agent: 'claude', trangThai: 'done', doiLuc: T0, workspaceId: 'w1', tenWs: sid,
      buoc: [{ at: T0 - PHUT, ...lon }, { at: T0, ...lon }], cacheKind: 'low', ttl: '1h', hetCacheLuc: het1
    }),
    danhBa: async () => [
      { sessionId: 's1', terminalId: null, state: 'done' },
      { sessionId: 's2', terminalId: null, state: 'done' }
    ]
  })
  await hai.la.nhoIdOrca('s2', C2)
  await hai.la.xet()
  assert.deepEqual(hai.daGui, [C2])
})

test('lanToi khi đồng hồ lùi 3 phút: hẹn từ bản ghi tương lai nếu thiếu expires_at', () => {
  for (const [agent, phut] of [['codex', 28], ['claude', 55]] as const) {
    const guiLuc = T0 + (phut + 3) * PHUT
    const { la } = dung({ now: () => guiLuc - 3 * PHUT, dl: { agent } })
    assert.equal(la.lanToi('s1', { bat: true, daGui: [guiLuc] }).luc, guiLuc + phut * PHUT, agent)
  }
})
