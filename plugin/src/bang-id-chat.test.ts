import { assert, test } from 'orca/testing'
import {
  BangIdChat, KHOA_ID_ORCA, KHOA_PHIEN_CUA_ID, LY_DO_CHUA_XAC_MINH, LY_DO_LOI_GHI, SO_ID_TOI_DA
} from './bang-id-chat'

const C = '11111111-1111-1111-1111-111111111111'

function dung(o: { kho0?: Record<string, unknown> } = {}) {
  const du: Record<string, unknown> = {
    [KHOA_ID_ORCA]: { s1: C },
    [KHOA_PHIEN_CUA_ID]: { [C]: 's1' },
    ...o.kho0
  }
  const nhatKy: string[] = []
  const kho = {
    get: async (k: string) => structuredClone(du[k]),
    set: async (k: string, v: unknown) => { du[k] = structuredClone(v) }
  }
  const la = new BangIdChat({ kho, log: (s) => nhatKy.push(s) })
  return { la, du, nhatKy, kho }
}

test('id từ lần chạy trước chỉ để nhận diện lịch, cần sự kiện mới và khớp hai chiều', async () => {
  const { la, du } = dung()
  assert.equal(await la.chatDaNho('s1'), C)
  assert.equal((await la.idGuiDuoc('s1')).lyDo, LY_DO_CHUA_XAC_MINH)
  await la.nhoIdOrca('s1', C)
  assert.equal((await la.idGuiDuoc('s1')).id, C)
  du[KHOA_PHIEN_CUA_ID] = {}
  assert.equal((await la.idGuiDuoc('s1')).id, null)
  du[KHOA_PHIEN_CUA_ID] = { [C]: 's2' }
  assert.equal((await la.idGuiDuoc('s1')).id, null)
})

test('chat không kèm phiên xóa chủ cũ ở cả hai bảng', async () => {
  const { la, du } = dung()
  await la.nhoIdOrca('s1', C)
  await la.xoaChat(C)
  assert.deepEqual(du[KHOA_ID_ORCA], {})
  assert.deepEqual(du[KHOA_PHIEN_CUA_ID], {})
  assert.equal((await la.idGuiDuoc('s1')).id, null)
})

test('lỗi ghi khi chat chuyển phiên: chặn cặp cũ và chỉ ghi mã lỗi', async () => {
  const { la, kho, nhatKy } = dung()
  await la.nhoIdOrca('s1', C)
  kho.set = async () => { throw Object.assign(new Error('chi-tiet'), { code: 'EIO' }) }
  await la.nhoIdOrca('s2', C)
  assert.equal((await la.idGuiDuoc('s1')).id, null)
  assert.ok(nhatKy.some((x) => x.includes('loi ghi bang id EIO')))
  assert.ok(!nhatKy.join('').includes('chi-tiet'))
})

test('lỗi ĐỌC bảng id (storage): không tin cặp, và ghi nhật ký mã lỗi cho cả ba lệnh ghi bảng', async () => {
  const d = dung()
  await d.la.nhoIdOrca('s1', C)
  const get = d.kho.get
  d.kho.get = async (k: string) => {
    if (k === KHOA_ID_ORCA || k === KHOA_PHIEN_CUA_ID) throw Object.assign(new Error('x'), { code: 'EIO' })
    return get(k)
  }
  await d.la.nhoIdOrca('s1', C)
  await d.la.xoaChat('zz')
  await d.la.quenIdOrca('s1')
  assert.ok(d.nhatKy.filter((x) => x.includes('loi doc bang id EIO')).length >= 3)
  d.kho.get = get
  assert.equal((await d.la.idGuiDuoc('s1')).lyDo, LY_DO_LOI_GHI) // nhoIdOrca lỗi đọc đã đánh dấu không tin
})

test('lỗi ghi được gỡ đúng khóa: lần ghi thành công của chat khác không làm tin lại cặp lỗi', async () => {
  const d = dung()
  await d.la.nhoIdOrca('s1', C)
  const set = d.kho.set
  d.kho.set = async () => { throw Object.assign(new Error('x'), { code: 'EIO' }) }
  await d.la.nhoIdOrca('s1', C.replace('1111', '2222')) // s1 đổi chat, ghi lỗi
  d.kho.set = set
  await d.la.nhoIdOrca('s9', 'zz') // chat khác ghi thành công
  assert.equal((await d.la.idGuiDuoc('s1')).id, null)
  assert.equal((await d.la.idGuiDuoc('s1')).lyDo, LY_DO_LOI_GHI)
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

test('phiên đổi chat: bỏ chiều ngược cũ (không để rác)', async () => {
  const { la, du } = dung({ kho0: { [KHOA_ID_ORCA]: {}, [KHOA_PHIEN_CUA_ID]: {} } })
  await la.nhoIdOrca('s1', 'c1')
  await la.nhoIdOrca('s1', 'c2')
  assert.deepEqual(du[KHOA_PHIEN_CUA_ID], { c2: 's1' })
})

test('nhoIdOrca gọi chồng nhau (sự kiện đến cùng lúc): không ghi đè mất mục mới', async () => {
  const { la, du } = dung({ kho0: { [KHOA_ID_ORCA]: {}, [KHOA_PHIEN_CUA_ID]: {} } })
  // Không chờ từng lệnh: chat x chứa s1, chat y chứa s2, rồi chat x chuyển sang s3 (/clear).
  await Promise.all([la.nhoIdOrca('s1', 'x'), la.nhoIdOrca('s2', 'y'), la.nhoIdOrca('s3', 'x')])
  assert.deepEqual(du[KHOA_PHIEN_CUA_ID], { y: 's2', x: 's3' })
  assert.deepEqual(du[KHOA_ID_ORCA], { s1: 'x', s2: 'y', s3: 'x' })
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

test('phiên sang terminal bỏ cả hai chiều', async () => {
  const { la, du } = dung()
  await la.nhoIdOrca('s1', C)
  await la.quenIdOrca('s1')
  assert.equal((du[KHOA_ID_ORCA] as any).s1, undefined)
  assert.equal((du[KHOA_PHIEN_CUA_ID] as any)[C], undefined)
  assert.equal((await la.idGuiDuoc('s1')).id, null)
})

test('quenIdOrca không xóa chiều ngược khi chat đã chứa phiên khác', async () => {
  const { la, du } = dung({ kho0: { [KHOA_PHIEN_CUA_ID]: { [C]: 's2' } } })
  await la.quenIdOrca('s1')
  assert.equal((du[KHOA_PHIEN_CUA_ID] as any)[C], 's2')
})
