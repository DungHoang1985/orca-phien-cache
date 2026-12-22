// Phép kiểm bảng (GĐ3): dữ liệu tự dựng qua `requests`, không có tiêu đề phiên.
import { afterEach, assert, mockHost, mount, test, type TestPanel } from 'orca/testing'
import * as panelModule from './panel'
import type { ChiTiet, DongTom } from './theo-doi'

let panel: TestPanel | undefined
afterEach(() => panel?.unmount())

const now = Date.now()
const d = (o: Partial<DongTom>): DongTom => ({
  agent: 'claude',
  sessionId: 's1',
  workspace: 'du-an',
  trangThai: 'done',
  tinhTrang: 'theo-doi',
  soBuoc: 3,
  ...o
})
const ds: DongTom[] = [
  d({ sessionId: 's-sap', workspace: 'phap-ly', trangThai: 'waiting', cache: { kind: 'low', conLaiMs: 60_000, hetLuc: now + 60_000 }, nguCanh: 283_000, mucNguCanh: 1, tyLeTrung: 0.97 }),
  d({ sessionId: 's-am', workspace: 'orca', trangThai: 'working', cache: { kind: 'warm', conLaiMs: 3_000_000, hetLuc: now + 3_000_000 }, nguCanh: 1_000, mucNguCanh: 0 }),
  d({ agent: 'codex', sessionId: 'c1', workspace: 'orca', nguCanh: 5_000, cuaSo: 258_400 }),
  // Sắp nguội nhưng đang chạy: lượt tới tự làm mới cache, nên KHÔNG tính là cần chú ý.
  d({ sessionId: 's-chay', workspace: 'dang-chay', trangThai: 'working', cache: { kind: 'low', conLaiMs: 60_000, hetLuc: now + 60_000 } }),
  d({ sessionId: null, tinhTrang: 'chua-nhan-ra', soBuoc: 0 }),
  d({ sessionId: 'x', workspace: 'may-xa', tinhTrang: 'khong-theo-doi-duoc', soBuoc: 0 })
]
const chiTiet: ChiTiet = {
  dong: ds[0],
  nenLam: [{ tone: 'warning', title: 'Cache sắp nguội', detail: 'Còn 1 phút.' }],
  buoc: [
    { at: now - 120_000, moi: 100, doc: 0, ghi: 900, ra: 5, ngu: 1000, ttl: '1h' },
    { at: now - 60_000, moi: 10, doc: 1000, ghi: 50, ra: 5, ngu: 1060, ttl: '1h' }
  ]
}

test('trang tổng: phiên cần chú ý, nhãn cache, các tình trạng không theo dõi', async () => {
  panel = await mount(panelModule, { host: mockHost({ requests: { 'phien.ds': ds } }) })
  assert.deepEqual(panel.errors, [])
  assert.deepEqual(panel.warnings, [])
  assert.ok(panel.find({ type: 'Callout', text: /1 phiên cần chú ý/ }) || panel.summary().some((x) => x.includes('1 phiên cần chú ý')))
  assert.ok(panel.find({ text: 'sắp nguội' }))
  assert.ok(panel.find({ text: 'cache ấm' }))
  assert.ok(panel.find({ text: 'hạn cache không rõ' })) // Codex
  assert.ok(panel.find({ text: /Chưa nhận ra nhật ký/ }))
  assert.ok(panel.find({ text: /Không theo dõi được/ }))
  assert.deepEqual(panel.refusals, [])
})

test('phiên đang chạy mà im lâu: bảng ghi rõ im từ lúc nào; phiên thường thì không', async () => {
  const im = d({ trangThai: 'working', imTu: now - 95 * 60_000, cache: { kind: 'cold', conLaiMs: 0, hetLuc: now - 65 * 60_000 } })
  panel = await mount(panelModule, { host: mockHost({ requests: { 'phien.ds': [im] } }) })
  const s = JSON.stringify(panel.tree())
  assert.ok(s.includes('Đang chạy nhưng không có bước mới, im từ') && s.includes(String(im.imTu)))
  panel.unmount()
  panel = await mount(panelModule, { host: mockHost({ requests: { 'phien.ds': [d({ trangThai: 'working', imTu: im.imTu, soBuoc: 0, tinhTrang: 'chua-co-buoc' })] } }) })
  assert.ok(JSON.stringify(panel.tree()).includes('còn chờ bước đầu tiên, im từ'))
  panel.unmount()
  panel = await mount(panelModule, { host: mockHost({ requests: { 'phien.ds': ds } }) })
  const thuong = JSON.stringify(panel.tree())
  assert.ok(thuong.includes('cache ấm') && !thuong.includes('im từ'))
})

test('bấm một phiên thì mở chi tiết, bấm "Trang tổng" thì quay về', async () => {
  panel = await mount(panelModule, { host: mockHost({ requests: { 'phien.ds': ds, 'phien.chiTiet': chiTiet } }) })
  assert.equal(panel.find({ type: 'Switch' }), null)
  await panel.press({ testId: 'ct-s-sap' })
  assert.equal(panel.find({ type: 'Switch' }), null)
  assert.ok(panel.find({ type: 'Heading', text: 'Claude · phap-ly' }))
  assert.ok(panel.summary().some((x) => x.includes('Cache sắp nguội')))
  assert.ok(panel.find({ type: 'Heading', text: '2 bước gần nhất' }))
  await panel.press({ type: 'Button', text: /Trang tổng/ })
  assert.ok(panel.find({ type: 'Heading', text: 'Phiên & cache' }))
})

test('phiên không đọc được nhật ký thì không mở chi tiết được', async () => {
  panel = await mount(panelModule, { host: mockHost({ requests: { 'phien.ds': ds } }) })
  assert.ok(panel.find({ text: /may-xa/ }))
  assert.equal(panel.find({ testId: 'ct-x' }), null) // phiên không đọc được: không có nút Chi tiết
  assert.ok(panel.find({ testId: 'ct-s-sap' }))
})

test('không có agent và worker lỗi', async () => {
  panel = await mount(panelModule, { host: mockHost({ requests: { 'phien.ds': [] } }) })
  assert.ok(panel.summary().some((x) => x.includes('Không có agent nào đang chạy')))
})

test('chia phần cột: tổng không vượt phần của cột, đoạn nhỏ vẫn thấy (≥ 2%)', () => {
  const p = panelModule.chiaPhan([97_000, 1_500, 300], 100_000)
  assert.ok(p.reduce((a, x) => a + x, 0) <= 99)
  assert.ok(p[1] >= 2 && p[2] >= 2)
  assert.deepEqual(panelModule.chiaPhan([0, 0, 0], 10), [0, 0, 0])
})

test('trang tổng có câu "nên làm gì" ngắn, và khung chú ý nêu tên phiên', async () => {
  panel = await mount(panelModule, { host: mockHost({ requests: { 'phien.ds': ds } }) })
  assert.ok(panel.find({ text: /Nhắn tiếp trước khi cache nguội/ }))
  assert.ok(panel.find({ text: /Claude · phap-ly/ }))
  assert.equal(panelModule.nenLamNgan(d({ mucNguCanh: 2 })), 'Nên mở phiên mới')
  assert.equal(panelModule.nenLamNgan(d({ trangThai: 'working', cache: { kind: 'low', conLaiMs: 1 } })), undefined)
})

test('trả lời chi tiết về muộn của phiên cũ không ghi đè phiên đang chọn', async () => {
  let moCham: () => void = () => {}
  const cham = new Promise<void>((r) => (moCham = r))
  const host = mockHost({
    requests: {
      'phien.ds': ds,
      'phien.chiTiet': async (input: any) => {
        if (input.sessionId === 's-sap') await cham // phiên cũ trả lời chậm
        return { ...chiTiet, dong: ds.find((x) => x.sessionId === input.sessionId)! }
      }
    } as any
  })
  panel = await mount(panelModule, { host })
  // Gọi thẳng, không qua press: press chờ mọi yêu cầu xong, sẽ chờ mãi yêu cầu chậm cố ý.
  panelModule.moChiTiet('s-sap') // phiên cũ, trả lời chậm
  panelModule.moChiTiet('s-am') // anh chọn phiên khác ngay
  await new Promise((r) => setTimeout(r, 20))
  moCham() // giờ trả lời của phiên cũ mới về
  await panel.settled()
  assert.ok(panel.find({ type: 'Heading', text: 'Claude · orca' }))
})

test('báo động sắp nguội: dòng sắp nguội mà agent chờ anh thì nền đỏ; đang chạy, đã xong (done) hoặc lịch tự động thì không; hết hạn ghi "đã nguội"', async () => {
  const them = [
    ...ds,
    d({ sessionId: 's-nguoi', workspace: 'nguoi', cache: { kind: 'cold', conLaiMs: 0, hetLuc: now - 60_000 } }),
    d({ sessionId: 's-done', workspace: 'da-xong', trangThai: 'done', cache: { kind: 'low', conLaiMs: 60_000, hetLuc: now + 60_000 } }),
    d({ sessionId: 's-lich', workspace: 'lich-dem', trangThai: 'waiting', lichTuDong: true, cache: { kind: 'low', conLaiMs: 60_000, hetLuc: now + 60_000 } })
  ]
  panel = await mount(panelModule, { host: mockHost({ requests: { 'phien.ds': them } }) })
  const sap = panel.find({ testId: 's-sap' }) as any
  const chay = panel.find({ testId: 's-chay' }) as any
  const xong = panel.find({ testId: 's-done' }) as any
  const lich = panel.find({ testId: 's-lich' }) as any
  assert.equal(sap.props.background, 'danger')
  assert.equal(sap.props.border, 'danger')
  assert.notEqual(chay.props.background, 'danger')
  assert.notEqual(xong.props.background, 'danger')
  assert.notEqual(lich.props.background, 'danger')
  // Phiên done và phiên lịch tự động không hiện nhãn đỏ «sắp nguội» hay câu «Nhắn tiếp trước khi cache nguội».
  assert.equal(JSON.stringify(xong).includes('sắp nguội'), false, 'phiên done vẫn hiện nhãn sắp nguội')
  assert.equal(JSON.stringify(xong).includes('Nhắn tiếp trước khi cache nguội'), false, 'phiên done vẫn nhắc nhắn tiếp')
  assert.equal(JSON.stringify(lich).includes('sắp nguội'), false, 'phiên lịch tự động vẫn hiện nhãn sắp nguội')
  assert.equal(JSON.stringify(lich).includes('Nhắn tiếp trước khi cache nguội'), false, 'phiên lịch tự động vẫn nhắc nhắn tiếp')
  assert.ok(JSON.stringify(lich).includes('lịch tự động'), 'phiên lịch tự động không hiện nhãn lịch tự động')
  assert.ok(panel.find({ text: /Cache sắp nguội, hết hạn/ }))
  assert.ok(panel.find({ text: 'đã nguội' }))
  // Phiên s-sap và lịch đang chờ đều cần chú ý.
  assert.ok(panel.find({ type: 'Callout', text: /2 phiên cần chú ý/ }) || panel.summary().some((x) => x.includes('2 phiên cần chú ý')))
  assert.equal(panelModule.baoDong(d({ trangThai: 'waiting', cache: { kind: 'low', conLaiMs: 1 } })), true)
  assert.equal(panelModule.baoDong(d({ trangThai: 'blocked', cache: { kind: 'low', conLaiMs: 1 } })), true)
  assert.equal(panelModule.baoDong(d({ trangThai: 'working', cache: { kind: 'low', conLaiMs: 1 } })), false)
  assert.equal(panelModule.baoDong(d({ trangThai: 'done', cache: { kind: 'low', conLaiMs: 1 } })), false)
  assert.equal(panelModule.baoDong(d({ trangThai: 'waiting', lichTuDong: true, cache: { kind: 'low', conLaiMs: 1 } })), false)
  assert.equal(panelModule.canChuY(d({ trangThai: 'done', cache: { kind: 'low', conLaiMs: 1 } })), false)
  assert.equal(panelModule.canChuY(d({ trangThai: 'waiting', lichTuDong: true, cache: { kind: 'low', conLaiMs: 1 } })), true)
  assert.equal(panelModule.nenLamNgan(d({ trangThai: 'done', cache: { kind: 'low', conLaiMs: 1 } })), undefined)
  assert.equal(panelModule.nenLamNgan(d({ trangThai: 'waiting', lichTuDong: true, cache: { kind: 'low', conLaiMs: 1 } })), undefined)
})

test('D2 lời nhắc ghi rõ số token và mức chắc chắn', () => {
  const sap = { ...ds[0], nguCanh: 231_000 }
  const nguoi = { ...sap, cache: { kind: 'cold' as const, conLaiMs: 0 } }
  assert.equal(panelModule.nenLamNgan(sap), 'Nhắn tiếp trước khi cache nguội: để nguội phải ghi lại khoảng 231K token')
  assert.equal(panelModule.nenLamNgan(nguoi), 'Cache đã nguội: lần nhắn tới phải ghi lại khoảng 231K token')
  for (const nguCanh of [undefined, 0]) {
    assert.equal(panelModule.nenLamNgan({ ...sap, nguCanh }), 'Nhắn tiếp trước khi cache nguội')
    assert.equal(panelModule.nenLamNgan({ ...nguoi, nguCanh }), 'Cache đã nguội: lần nhắn tới phải ghi lại')
  }
  for (const agent of ['codex', 'antigravity'] as const) {
    assert.equal(panelModule.nenLamNgan({ ...sap, agent, cache: { ...sap.cache!, uocLuong: true } }), 'Nhắn tiếp trước khi cache nguội: để nguội có thể phải nạp lại khoảng 231K token')
    assert.equal(panelModule.nenLamNgan({ ...nguoi, agent, cache: { ...nguoi.cache, uocLuong: true } }), 'Cache đã nguội: lần nhắn tới có thể phải nạp lại khoảng 231K token')
  }
  for (const trangThai of ['done', 'waiting', 'blocked'] as const) {
    const row = { ...sap, trangThai, lichTuDong: trangThai !== 'done', cache: { kind: 'low' as const, conLaiMs: 300_000 } }
    assert.deepEqual(panelModule.nhanCache(row), { chu: 'còn ấm ít phút', tone: 'neutral' })
    assert.equal(panelModule.canChuY(row), trangThai !== 'done')
  }
})

for (const trang of ['tổng', 'chi tiết'] as const)
  test(`trang ${trang}: một cửa sổ Codex đã đặt lại, cửa sổ kia còn hạn thì vẫn có dòng «đã đặt lại, chờ số mới»`, async () => {
    const dong = d({ agent: 'codex', sessionId: 'c-hm', workspace: 'orca-hm', hanMucCodex: { chinh: { daDung: 97, phut: 300, datLaiLuc: now - 1000 }, phu: { daDung: 46, phut: 10080, datLaiLuc: now + 86_400_000 }, luc: now } })
    panel = await mount(panelModule, { host: mockHost({ requests: { 'phien.ds': [dong], 'phien.chiTiet': { ...chiTiet, dong } } }) })
    if (trang === 'chi tiết') {
      await panel.press({ testId: 'ct-c-hm' })
      assert.ok(panel.find({ type: 'Heading', text: '2 bước gần nhất' }), 'chưa mở được trang chi tiết')
    }
    assert.ok(JSON.stringify(panel.tree()).includes('5h đã đặt lại, chờ số mới'))
  })
