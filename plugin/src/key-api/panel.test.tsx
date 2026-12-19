// Phép thử bảng «Key API» (THIET-KE.md §5.2, §7, §8.2). Dữ liệu tự dựng qua `requests`, key giả.
import { storage } from 'orca'
import { afterEach, assert, mockHost, mount, test, type TestPanel } from 'orca/testing'
import { apBlocklist, trangThaiLocRong, type TrangThaiLoc } from './km-loc'
import * as panelModule from './panel'
import { lenhOpencode } from './huong-dan'
import { keyGia } from './thu-chung'
import { coChuCam } from './chu-cam'

let panel: TestPanel | undefined
afterEach(() => panel?.unmount())

const NOW = Date.now()
const locTot: TrangThaiLoc = { ...apBlocklist(trangThaiLocRong(), { ok: true, domains: ['xau.example'] }, NOW), watch: { luc: NOW, muc: [] } }
const tin = [
  { id: 't1', nguon: 'rss' as const, tieuDe: 'Video khuyến mại', luc: NOW, link: 'https://www.youtube.com/shorts/x1', tenMien: ['moi.example'], daXem: false },
  { id: 't2', nguon: 'free-llm' as const, tieuDe: 'Nhà mới', luc: NOW, link: 'https://moi.example/dang-ky', tenMien: [], daXem: false }
]

function host(them: Record<string, unknown> = {}, store: Record<string, unknown> = {}) {
  return mockHost({
    storage: { 'keyApi.km.loc': locTot as any, ...(store as any) },
    requests: {
      'cong.trangThai': { khoa: null, dangNghe: true, diaChi: '127.0.0.1:3101', loi: null, coToken: true, congCaiDat: 3101, luotHomNay: 3, nganSach: { key: 500, nha: 1000, tong: 2000 }, conTong: 1997 },
      'key.ds': {
        khoa: null,
        keys: [{ id: 'a', nha: 'groq', nhan: 'Groq 1', che: '…wxyz', bat: true, them: NOW, phanTram: 95, so429: 2, luot: 95, maLoi: 'nha_429', nghiDen: NOW + 60_000, cham90: true }]
      },
      'chuoi.ds': { models: [{ dich: 'openrouter/m:free', bat: true }], chuoi: { 'mac-dinh': { dich: ['openrouter/m:free'], nhomDuPhong: null } }, nha: [{ id: 'openrouter', ten: 'OpenRouter', trungGian: true, linkKey: 'https://openrouter.ai/keys' }] },
      'km.ds': { bat: true, tin, loc: locTot },
      ...them
    } as any
  })
}

test('bảng vẽ không lỗi; trạng thái cổng và key (che) hiện đúng', async () => {
  panel = await mount(panelModule, { host: host() })
  assert.deepEqual(panel.errors, [])
  assert.deepEqual(panel.warnings, [])
  await panel.select({ type: 'Tabs' }, 'key')
  await panel.toggle({ type: 'Collapsible', label: 'Xem chi tiết — Groq 1 …wxyz' })
  const s = JSON.stringify(panel.tree())
  assert.ok(s.includes('…wxyz'))
  assert.ok(s.includes('95%'))
  assert.ok(s.includes('Gần hết hạn mức: tự dùng lại lúc'))
})

test('thêm key thất bại: ô key bị xóa, thông báo chỉ là chữ theo mã, không chứa key', async () => {
  const k = keyGia()
  let nhan: unknown = null
  panel = await mount(panelModule, {
    host: host({
      'key.them': (i: unknown) => {
        nhan = i
        return { ok: false, ma: 'nhan_giong_key' }
      }
    })
  })
  await panel.select({ type: 'Tabs' }, 'key')
  await panel.type({ label: 'Key' }, k)
  await panel.type({ label: 'Nhãn (tùy chọn)' }, 'nhãn')
  await panel.press({ type: 'Button', text: 'Lưu key' })
  assert.equal((nhan as { khoa: string }).khoa, k)
  assert.equal(panel.valueOf({ label: 'Key' }), '')
  const s = JSON.stringify(panel.tree())
  assert.equal(s.includes(k), false)
  assert.ok(s.includes('Nhãn trông giống key'))
})

test('panel không gọi openExternal lúc nạp; bấm link chính chủ thì mở; hủy hộp thoại không mở lại', async () => {
  const h = host()
  h.respond('shell.openExternal', { opened: false, reason: 'cancelled' })
  panel = await mount(panelModule, { host: h })
  await panel.select({ type: 'Tabs' }, 'km')
  assert.equal(h.callsOf('shell.openExternal').length, 0)
  const nut = panel.findAll({ text: 'Mở trang' })
  assert.equal(nut.length, 2)
  await panel.press(nut[0])
  assert.equal(h.callsOf('shell.openExternal').length, 1)
  await panel.settled()
  assert.equal(h.callsOf('shell.openExternal').length, 1)
  assert.deepEqual(panel.refusals, [])
})

test('tin cũ, rồi tên miền của nó vào blocklist: bấm không mở (xét lại lúc bấm, không dùng màu đã lưu)', async () => {
  const h = host()
  panel = await mount(panelModule, { host: h })
  await panel.select({ type: 'Tabs' }, 'km')
  // Worker vừa ghi trạng thái lọc mới: moi.example vào blocklist.
  await storage.set('keyApi.km.loc', apBlocklist(locTot, { ok: true, domains: ['xau.example', 'moi.example'] }, NOW + 1) as any)
  await panel.settled()
  await panel.press(panel.findAll({ text: 'Mở trang' })[1])
  assert.equal(h.callsOf('shell.openExternal').length, 0)
  // Đối chứng: tên miền chưa bị chặn và danh sách đã xác minh thì mở được.
  await storage.set('keyApi.km.loc', locTot as any)
  await panel.settled()
  await panel.press(panel.findAll({ text: 'Mở trang' })[1])
  assert.equal(h.callsOf('shell.openExternal').length, 1)
})

test('mở link khi danh sách chưa xác minh (chưa tải lần nào): chỉ link chính chủ', async () => {
  const h = host({}, { 'keyApi.km.loc': trangThaiLocRong() })
  panel = await mount(panelModule, { host: h })
  await panel.select({ type: 'Tabs' }, 'km')
  await panel.press(panel.findAll({ text: 'Mở trang' })[1])
  assert.equal(h.callsOf('shell.openExternal').length, 0)
  await panel.press(panel.findAll({ text: 'Mở trang' })[0])
  assert.equal(h.callsOf('shell.openExternal').length, 1)
})

test('kho bị khóa: bảng hiện lý do, nút Thêm và Đổi token bị tắt', async () => {
  panel = await mount(panelModule, {
    host: host({
      'cong.trangThai': { khoa: 'khong_bao_ve', dangNghe: false, diaChi: null, loi: null, coToken: false, congCaiDat: 3101, luotHomNay: 0, nganSach: { key: 500, nha: 1000, tong: 2000 }, conTong: 2000 },
      'key.ds': { khoa: 'khong_bao_ve', keys: [] }
    })
  })
  // Thẻ Key (mở đầu): nút «Lưu key» tắt và nói lý do ngay cạnh nút.
  assert.equal(panel.find({ type: 'Button', text: 'Lưu key' })?.props.disabled, true)
  assert.ok(JSON.stringify(panel.tree()).includes('Chưa lưu được'))
  await panel.select({ type: 'Tabs' }, 'cong')
  assert.ok(panel.summary().some((x) => x.includes('Đã khóa kho key và cổng')))
  assert.equal(panel.find({ text: 'Đổi token' })?.props.disabled, true)
})

// ---------- Codex vòng 1, điểm 13: điều khiển cấu hình trên bảng ----------

function hostGhi(them: Record<string, unknown> = {}) {
  const nhan: { ten: string; input: unknown }[] = []
  const ghi = (ten: string) => (input: unknown) => {
    nhan.push({ ten, input })
    return { ok: true }
  }
  const h = host({
    'chuoi.ds': {
      models: [
        { dich: 'openrouter/m:free', bat: true },
        { dich: 'groq/llama', bat: true }
      ],
      chuoi: { 'mac-dinh': { dich: ['openrouter/m:free'], nhomDuPhong: null } },
      nha: [
        { id: 'openrouter', ten: 'OpenRouter', trungGian: true, linkKey: 'https://openrouter.ai/keys' },
        { id: 'groq', ten: 'Groq', trungGian: false, linkKey: 'https://console.groq.com/keys' }
      ]
    },
    'chuoi.dat': ghi('chuoi.dat'),
    'cong.nganSach': ghi('cong.nganSach'),
    'key.gioiHan': ghi('key.gioiHan'),
    'km.goChan': ghi('km.goChan'),
    ...them
  })
  return { h, nhan }
}

test('điểm 13: thêm model nhà B vào chuỗi rồi bật dự phòng: chuoi.dat nhận cả hai đích và cả hai nhà', async () => {
  const { h, nhan } = hostGhi()
  panel = await mount(panelModule, { host: h })
  await panel.select({ type: 'Tabs' }, 'chuoi')
  await panel.press({ type: 'Button', text: 'Thêm vào chuỗi' })
  assert.deepEqual(nhan.at(-1), { ten: 'chuoi.dat', input: { ten: 'mac-dinh', dich: ['openrouter/m:free', 'groq/llama'], nhomDuPhong: null } })
})

test('chọn model thứ hai trong ba, thêm vào chuỗi, bấm thêm lần nữa không chọn lại: không gửi trùng model vừa thêm', async () => {
  const chuoi = { dich: ['openrouter/m:free'], nhomDuPhong: null as string[] | null }
  const nhan: string[][] = []
  const h = host({
    'chuoi.ds': () => ({
      models: ['openrouter/m:free', 'groq/a', 'groq/b', 'groq/c'].map((dich) => ({ dich, bat: true })),
      chuoi: { 'mac-dinh': { ...chuoi, dich: [...chuoi.dich] } },
      nha: [{ id: 'groq', ten: 'Groq', trungGian: false, linkKey: 'https://console.groq.com/keys' }]
    }),
    'chuoi.dat': (input: { dich: string[] }) => {
      nhan.push(input.dich)
      chuoi.dich = input.dich
      return { ok: true }
    }
  })
  panel = await mount(panelModule, { host: h })
  await panel.select({ type: 'Tabs' }, 'chuoi')
  await panel.select({ label: 'Thêm model vào chuoi:mac-dinh' }, 'groq/b')
  await panel.press({ type: 'Button', text: 'Thêm vào chuỗi' })
  assert.deepEqual(nhan.at(-1), ['openrouter/m:free', 'groq/b'])
  assert.equal(panel.valueOf({ label: 'Thêm model vào chuoi:mac-dinh' }), 'groq/a', 'ô chọn phải hiện model còn trong danh sách')
  await panel.press({ type: 'Button', text: 'Thêm vào chuỗi' })
  assert.deepEqual(nhan.at(-1), ['openrouter/m:free', 'groq/b', 'groq/a'], 'lần hai phải lấy model đầu còn lại, không gửi lại groq/b')
  assert.equal(panelModule.chonHopLe('x', [{ value: 'a' }]), 'a')
  assert.equal(panelModule.chonHopLe('a', [{ value: 'b' }, { value: 'a' }]), 'a')
})

test('điểm 13: bật dự phòng gửi nhóm nhận gồm mọi nhà trong chuỗi; bỏ một nhà khỏi nhóm', async () => {
  const { h, nhan } = hostGhi({
    'chuoi.ds': {
      models: [
        { dich: 'openrouter/m:free', bat: true },
        { dich: 'groq/llama', bat: true }
      ],
      chuoi: { c: { dich: ['openrouter/m:free', 'groq/llama'], nhomDuPhong: ['openrouter', 'groq'] } },
      nha: [{ id: 'groq', ten: 'Groq', trungGian: false, linkKey: 'https://console.groq.com/keys' }]
    }
  })
  panel = await mount(panelModule, { host: h })
  await panel.select({ type: 'Tabs' }, 'chuoi')
  await panel.toggle({ label: 'Cho groq nhận' })
  assert.deepEqual(nhan.at(-1), { ten: 'chuoi.dat', input: { ten: 'c', dich: ['openrouter/m:free', 'groq/llama'], nhomDuPhong: ['openrouter'] } })
})

test('điểm 13: lưu ngân sách, đặt giới hạn ngày cho key, gỡ chặn tên miền: đi qua đúng lệnh', async () => {
  const { h, nhan } = hostGhi()
  panel = await mount(panelModule, { host: h })
  await panel.select({ type: 'Tabs' }, 'cong')
  await panel.type({ label: 'Toàn cổng' }, '7', { replace: true })
  await panel.press({ type: 'Button', text: 'Lưu ngân sách' })
  assert.deepEqual(nhan.at(-1), { ten: 'cong.nganSach', input: { key: 500, nha: 1000, tong: 7 } })
  await panel.select({ type: 'Tabs' }, 'key')
  await panel.toggle({ type: 'Collapsible', label: 'Xem chi tiết — Groq 1 …wxyz' })
  await panel.type({ label: 'Giới hạn lượt/ngày Groq 1' }, '40')
  await panel.press({ type: 'Button', text: 'Đặt giới hạn' })
  assert.deepEqual(nhan.at(-1), { ten: 'key.gioiHan', input: { id: 'a', gioiHanNgay: 40 } })
  await panel.select({ type: 'Tabs' }, 'km')
  await panel.type({ label: 'Gỡ chặn tên miền' }, 'Xau.Example')
  await panel.press({ type: 'Button', text: 'Gỡ chặn' })
  assert.deepEqual(nhan.at(-1), { ten: 'km.goChan', input: { domain: 'xau.example' } })
})

// ——— Xác nhận hẹp PR #7 (Sonnet) + Duet vòng 1 ———

test('NHẸ 7: một lệnh lỗi (key.ds) không làm trống các thẻ khác (allSettled)', async () => {
  panel = await mount(panelModule, {
    host: host({
      'key.ds': () => {
        throw Object.assign(new Error('x'), { code: 'plugin_error' })
      }
    })
  })
  await panel.select({ type: 'Tabs' }, 'cong')
  const s = JSON.stringify(panel.tree())
  assert.ok(s.includes('đang nghe 127.0.0.1:3101'), 'thẻ Cổng trống vì key.ds lỗi')
  assert.ok(s.includes('Không hỏi được worker'))
})

test('NHẸ 7: dòng «Lỗi gần nhất» hiện câu tiếng Việt, không hiện mã', async () => {
  panel = await mount(panelModule, { host: host() })
  await panel.toggle({ type: 'Collapsible', label: 'Xem chi tiết — Groq 1 …wxyz' })
  const s = JSON.stringify(panel.tree())
  assert.ok(s.includes('Nhà cung cấp báo hết lượt tạm thời (mã 429).'))
  assert.equal(s.includes('nha_429'), false, 'hiện mã thô')
})

test('Duet 4: cổng chưa chạy → Bước 3 lấy số cổng trong Cài đặt, không ghi cứng 3101', async () => {
  panel = await mount(panelModule, {
    host: host({ 'cong.trangThai': { khoa: null, dangNghe: false, diaChi: null, loi: null, coToken: false, congCaiDat: 4567, luotHomNay: 0, nganSach: { key: 1, nha: 1, tong: 1 }, conTong: 1 } })
  })
  const s = JSON.stringify(panel.tree())
  assert.ok(s.includes('127.0.0.1:4567'))
  // Lệnh OpenCode truyền đúng cổng theo Cài đặt (kiểm mù PR #8, VỪA): không để goi_cong.py tự gọi 3101.
  assert.ok(s.includes('goi_cong.py\\" --cong 4567 opencode -- opencode'), 'lệnh OpenCode không mang cổng theo Cài đặt')
  assert.equal(s.includes('3101'), false)
  assert.ok(s.includes('Chưa có token nội bộ'), 'không nói chưa có token')
})

test('Sonnet 2: Bước 3 có mẫu cấu hình OpenCode đủ npm, options, models; chạy ở thư mục dự án của người dùng', async () => {
  panel = await mount(panelModule, { host: host() })
  const s = JSON.stringify(panel.tree())
  assert.ok(s.includes('@ai-sdk/openai-compatible') && s.includes('models') && s.includes('PHIEN_CACHE_BASE_URL'))
  assert.ok(s.includes('thư mục dự án bạn muốn làm'))
})

test('Duet 5: thẻ Cổng nói rõ lưu key kế tiếp sau «Thu hồi» sẽ tạo token mới', async () => {
  panel = await mount(panelModule, { host: host() })
  await panel.select({ type: 'Tabs' }, 'cong')
  assert.ok(JSON.stringify(panel.tree()).includes('sẽ tự tạo token mới'))
})

// ---------- Xác nhận hẹp PR #8 lượt 2: bảng hiện «đã xác nhận» khi worker trả cho_xac_minh ----------

function hostXacNhan(traVe: { ok: boolean; ma?: string }, docLaiDuoc: boolean) {
  const U = 'https://api.vidu.com/v1'
  let daGhi = false
  const nha = () => ({
    id: 'khac-api-vidu-com', ten: 'Vidu', trungGian: false, linkKey: '', tuNhap: true, host: 'api.vidu.com', baseUrl: U,
    daXacNhan: daGhi && docLaiDuoc, urlDaXacNhan: daGhi && docLaiDuoc ? U : null
  })
  return host({
    'chuoi.ds': () => ({ models: [], chuoi: {}, nha: [nha()], loiNhaKhac: daGhi && !docLaiDuoc }),
    'nha.xacNhan': () => ((daGhi = true), traVe)
  })
}

test('lượt 3 (audit-confirm-readback): worker trả {ok, cho_xac_minh} → bảng báo CHỜ xác minh, không báo «Đã xác nhận»', async () => {
  panel = await mount(panelModule, { host: hostXacNhan({ ok: true, ma: 'cho_xac_minh' }, false) })
  await panel.select({ type: 'Tabs' }, 'key')
  await panel.press({ type: 'Button', text: 'Xác nhận gửi key tới api.vidu.com' })
  const s = JSON.stringify(panel.tree())
  assert.equal(s.includes('Đã xác nhận gửi key'), false)
  assert.ok(s.includes('chưa đọc lại được từ kho bí mật'))
})

test('lượt 3 (audit-confirm-readback): worker trả ok trơn mà bảng đọc lại CHƯA thấy đúng URL → vẫn báo chờ; đọc lại đúng URL → «Đã xác nhận»', async () => {
  panel = await mount(panelModule, { host: hostXacNhan({ ok: true }, false) })
  await panel.select({ type: 'Tabs' }, 'key')
  await panel.press({ type: 'Button', text: 'Xác nhận gửi key tới api.vidu.com' })
  assert.equal(JSON.stringify(panel.tree()).includes('Đã xác nhận gửi key'), false)
  panel.unmount()
  panel = await mount(panelModule, { host: hostXacNhan({ ok: true }, true) })
  await panel.select({ type: 'Tabs' }, 'key')
  await panel.press({ type: 'Button', text: 'Xác nhận gửi key tới api.vidu.com' })
  assert.ok(JSON.stringify(panel.tree()).includes('Đã xác nhận gửi key tới https://api.vidu.com/v1'))
})

test('lượt 3: thongBaoKq — ok kèm mã là cảnh báo theo mã, ok trơn mới là thành công', () => {
  assert.deepEqual(panelModule.thongBaoKq({ ok: true }, 'xong'), { tone: 'success', chu: 'xong' })
  assert.equal(panelModule.thongBaoKq({ ok: true, ma: 'cho_xac_minh' }, 'xong').tone, 'warning')
  assert.equal(panelModule.thongBaoKq({ ok: false, ma: 'cho_xac_minh' }, 'xong').tone, 'danger')
})

test('khối mã: opencode.json giữ xuống dòng, lệnh mang đường dẫn do worker báo (không ghi cứng ổ D:)', async () => {
  panel = await mount(panelModule, {
    host: host({ 'cong.trangThai': { khoa: null, dangNghe: true, diaChi: '127.0.0.1:3101', loi: null, coToken: true, congCaiDat: 3101, goiCong: 'E:\\noi khac\\cong-cu\\key-api\\goi_cong.py', luotHomNay: 0, nganSach: { key: 1, nha: 1, tong: 1 }, conTong: 1 } })
  })
  assert.equal(panel.findAll({ type: 'CodeView' }).length, 0, 'Bước 3 gấp lại lúc mở bảng: ô dán key nằm trong tầm mắt')
  await panel.toggle({ type: 'Collapsible', label: /^Bước 3/ })
  const khoi = panel.findAll({ type: 'CodeView' }).map((e: any) => e.props.code as string)
  assert.equal(khoi.length, 2)
  assert.equal(khoi[1], 'python "E:\\noi khac\\cong-cu\\key-api\\goi_cong.py" --cong 3101 opencode -- opencode')
  assert.ok(khoi[0].split('\n').length > 10, 'mẫu opencode.json phải nhiều dòng')
  assert.equal(JSON.parse(khoi[0]).model, 'phien-cache/chuoi:mac-dinh')
  assert.equal(JSON.stringify(panel.tree()).includes('D:\\\\orca-phien-cache'), false)
})

test('nút «Chép»: gọi worker theo mục, báo «Đã chép» cạnh đúng khối; chép lỗi thì nói cách chép tay', async () => {
  const goi: unknown[] = []
  let ok = true
  panel = await mount(panelModule, { host: host({ 'huongDan.chep': (i: unknown) => (goi.push(i), ok ? { ok: true } : { ok: false, ma: 'chep_loi' }) }) })
  await panel.toggle({ type: 'Collapsible', label: /^Bước 3/ })
  await panel.press({ type: 'Button', text: 'Chép nội dung tệp' })
  await panel.settled()
  assert.deepEqual(goi, [{ muc: 'json' }])
  assert.ok(JSON.stringify(panel.tree()).includes('Đã chép'))
  ok = false
  await panel.press({ type: 'Button', text: 'Chép lệnh' })
  await panel.settled()
  const s = JSON.stringify(panel.tree())
  assert.deepEqual(goi[1], { muc: 'lenh' })
  assert.equal(s.includes('Đã chép'), false)
  assert.ok(s.includes('Ctrl+C'))
})

test('bảng key: key đang nghỉ vì bị từ chối / cần nạp tiền nói rõ lý do và giờ dùng lại', async () => {
  const den = NOW + 5 * 60_000
  const k = (id: string, them: Record<string, unknown>) => ({ id, nha: 'groq', nhan: id, che: '…wxyz', bat: true, them: NOW, phanTram: null, so429: 0, luot: 1, maLoi: null, nghiDen: null, cham90: false, nghiVi: null, nghiModel: null, thuDuoc: true, ...them })
  panel = await mount(panelModule, {
    host: host({
      'key.ds': { khoa: null, keys: [k('a', { maLoi: 'key_hong', nghiVi: 'key_hong', nghiDen: den }), k('b', { maLoi: 'nha_402', nghiVi: 'nha_402', nghiDen: den }), k('c', { nghiModel: { so: 2, den } }), k('d', { maLoi: 'key_hong' })] }
    })
  })
  const gio = panelModule.gioDungLai(den)
  assert.deepEqual(panel.findAll({ type: 'Badge' }).map((b) => b.text), ['Key không dùng được', 'Cần nạp tiền', 'Dùng được', 'Chờ thử lại'])
  for (const id of ['a', 'b', 'c', 'd']) await panel.toggle({ type: 'Collapsible', label: `Xem chi tiết — ${id} …wxyz` })
  const s = JSON.stringify(panel.tree())
  assert.equal(s.split(`Tạm nghỉ, thử lại lúc ${gio}.`).length - 1, 2, 'mỗi key đang nghỉ phải nói giờ dùng lại')
  assert.ok(s.includes('chép lại key ở trang nhà cung cấp') && s.includes('nạp tiền ở trang của họ'), 'phải nói người dùng làm gì: chờ không tự khỏi')
  // Khung đang nghỉ đã nói lý do: không lặp thêm dòng «Lỗi gần nhất» (chỉ key «chờ thử lại» còn dòng này).
  assert.equal(s.split('Lỗi gần nhất:').length - 1, 1)
  assert.ok(s.includes(`2 model bị cấm với key này, thử lại lúc ${gio}`))
})

test('bảng key: chỉ hứa «Thử key» gỡ nghỉ với nhà có điểm kiểm', async () => {
  const den = NOW + 5 * 60_000
  const k = (id: string, thuDuoc: boolean) => ({ id, nha: thuDuoc ? 'groq' : 'nvidia', nhan: id, che: '…wxyz', bat: true, them: NOW, phanTram: null, so429: 0, luot: 1, maLoi: 'key_hong', nghiDen: den, cham90: false, nghiVi: 'key_hong', nghiModel: null, thuDuoc })
  const chuBang = async (thuDuoc: boolean) => {
    panel = await mount(panelModule, { host: host({ 'key.ds': { khoa: null, keys: [k('a', thuDuoc)] } }) })
    return JSON.stringify(panel.tree())
  }
  const co = await chuBang(true)
  assert.ok(co.includes('bấm «Thử key»: đạt thì hết nghỉ vì bị từ chối'))
  panel?.unmount()
  const khong = await chuBang(false)
  assert.ok(khong.includes('hãy chờ tới giờ trên: nhà này chưa có cách kiểm key nên «Thử key» không gỡ nghỉ'))
  assert.equal(khong.includes('bấm «Thử key»: đạt'), false)
})

test('giờ dùng lại: cùng ngày chỉ hiện giờ, khác ngày kèm ngày', () => {
  const now = new Date(2026, 11, 19, 23, 50).getTime()
  assert.equal(panelModule.gioDungLai(new Date(2026, 11, 19, 23, 55).getTime(), now), '23:55')
  assert.equal(panelModule.gioDungLai(new Date(2026, 11, 20, 0, 5).getTime(), now), '00:05 ngày 20/12')
})

test('chưa hỏi được cổng thì không cho chép lệnh (chữ đang hiện chưa chắc đúng)', async () => {
  panel = await mount(panelModule, {
    host: host({
      'cong.trangThai': () => {
        throw new Error('x')
      }
    })
  })
  await panel.toggle({ type: 'Collapsible', label: /^Bước 3/ })
  assert.equal(panel.find({ type: 'Button', text: 'Chép lệnh' })?.disabled, true)
  assert.equal(panel.find({ type: 'Button', text: 'Chép nội dung tệp' })?.disabled, false)
})

test('đường dẫn có ký tự PowerShell thay biến ($, dấu huyền) được bọc nháy đơn; đường dẫn thường giữ nháy kép', () => {
  assert.equal(lenhOpencode('C:\\a b\\g.py', '1'), 'python "C:\\a b\\g.py" --cong 1 opencode -- opencode')
  assert.equal(lenhOpencode("C:\\a$b\\o'k\\g.py", '1'), "python 'C:\\a$b\\o''k\\g.py' --cong 1 opencode -- opencode")
})

test('bảng key: bị từ chối nhưng lượt khác vừa gọi được → «đang nghỉ», không báo key sai', async () => {
  const den = NOW + 5 * 60_000
  panel = await mount(panelModule, { host: host({ 'key.ds': { khoa: null, keys: [{ id: 'a', nha: 'groq', nhan: 'a', che: '…wxyz', bat: true, them: NOW, phanTram: null, so429: 0, luot: 1, maLoi: null, nghiDen: den, cham90: false, nghiVi: 'vua_duoc', nghiModel: null, thuDuoc: true }] } }) })
  const s = JSON.stringify(panel.tree())
  assert.ok(s.includes('lượt khác dùng key này vừa gọi được') && s.includes('bạn không cần làm gì'))
  assert.equal(s.includes('chép lại key'), false)
})

test('thẻ Chuỗi: thêm model lỗi thì ô giữ chữ để sửa; thêm được thì xóa', async () => {
  let ok = false
  panel = await mount(panelModule, { host: host({ 'model.dat': () => (ok ? { ok: true } : { ok: false, ma: 'model_sai' }) }) })
  await panel.select({ type: 'Tabs' }, 'chuoi')
  const o = () => panel!.find({ type: 'Input', label: 'Thêm model (nhà/model)' })!.props.value
  await panel.type({ type: 'Input', label: 'Thêm model (nhà/model)' }, 'groq/sai')
  await panel.press({ type: 'Button', text: 'Thêm' })
  assert.equal(o(), 'groq/sai')
  ok = true
  await panel.press({ type: 'Button', text: 'Thêm' })
  assert.equal(o(), '')
})

test('thẻ Khuyến mại: không có dòng lệnh cho lập trình viên, không in nguyên link dài (tràn ngang khung hẹp)', async () => {
  panel = await mount(panelModule, { host: host() })
  await panel.select({ type: 'Tabs' }, 'km')
  const chu = panel.findAll({ type: 'Text' }).map((t) => t.text)
  assert.equal(chu.some((x) => x.includes('python -I')), false)
  assert.equal(chu.some((x) => x.startsWith('https://')), false)
  assert.ok(chu.some((x) => x.startsWith('Nguồn ở: ')))
})

test('thẻ Khuyến mại: lý do chặn link ở dòng chữ riêng, không nhét vào huy hiệu cạnh nút (tràn ngang khung hẹp)', async () => {
  panel = await mount(panelModule, { host: host() })
  await panel.select({ type: 'Tabs' }, 'km')
  assert.ok(panel.findAll({ type: 'Text' }).some((t) => t.text.startsWith('www.youtube.com · ')), 'phải hiện lý do')
  assert.equal(panel.findAll({ type: 'Badge' }).some((b) => b.text.includes('www.youtube.com')), false)
})

/** Câu tổng đầu thẻ Key (thiet-ke/key-api-ux/DE-XUAT.md §3): mọi ca trộn rơi vào đúng một màu, Đỏ → Vàng → Xanh. */
test('câu tổng: chưa key, khóa kho, toàn đỏ, toàn đang nghỉ, trộn xanh+đỏ, cổng chưa chạy, toàn xanh', () => {
  const den = NOW + 5 * 60_000
  const k = (id: string, them: Record<string, unknown> = {}) =>
    ({ id, nha: 'groq', nhan: id, che: '…wxyz', bat: true, them: NOW, matKhoa: false, phanTram: null, so429: 0, luot: 1, maLoi: null, nghiDen: null, cham90: false, nghiVi: null, nghiModel: null, thuDuoc: true, ...them }) as any
  const cong = { khoa: null, dangNghe: true, diaChi: '127.0.0.1:3101', loi: null, coToken: true, congCaiDat: 3101, luotHomNay: 0, nganSach: { key: 1, nha: 1, tong: 1 }, conTong: 1 } as any
  const xanh = k('x')
  const nghi = k('n', { nghiDen: den })
  const tuChoi = k('t', { maLoi: 'key_hong', nghiVi: 'key_hong', nghiDen: den })
  const tat = k('o', { bat: false })
  const tong = (keys: any[], c: any = cong, khoa: string | null = null) => panelModule.cauTong({ khoa, keys }, c, NOW)
  assert.equal(panelModule.cauTong(null, cong), null)
  assert.equal(tong([])?.tone, 'danger')
  assert.equal(tong([xanh], cong, 'kho_khoa')?.tone, 'danger')
  // Toàn đỏ hay toàn tạm tắt: không key nào dùng được và không key nào tự hồi.
  assert.equal(tong([tuChoi])?.tone, 'danger')
  assert.equal(tong([tat])?.tone, 'danger')
  // Toàn đang nghỉ: vàng, nói giờ sớm nhất; nếu kèm key đỏ thì nói thêm.
  const v = tong([nghi, tuChoi])
  assert.equal(v?.tone, 'warning')
  assert.ok(v?.phu?.includes(panelModule.gioDungLai(den, NOW)) && v.phu.includes('1 key cần bạn xử lý'))
  // Trộn xanh + đỏ: vàng (không được báo xanh khi còn key đỏ).
  const tron = tong([xanh, tuChoi])
  assert.equal(tron?.tone, 'warning')
  assert.ok(tron?.cau.includes('2 key, 1 key đang dùng được') && tron.phu?.includes('1 key cần bạn xử lý'))
  // Cổng chưa chạy: vàng.
  assert.equal(tong([xanh], { ...cong, dangNghe: false })?.tone, 'warning')
  // Phản biện bước 1: cổng chưa đọc được (null) thì không khẳng định OpenCode; key «đang thử lại» sau khi bị từ chối
  // không được tính là dùng được; cổng chưa chạy kèm key đỏ vẫn nói key đỏ.
  const khongCong = tong([xanh], null)
  assert.equal(khongCong?.cau.includes('OpenCode'), false, 'nói về OpenCode khi chưa đọc được cổng')
  const thuLai = tong([k('r', { maLoi: 'key_hong' })])
  assert.equal(thuLai?.tone, 'warning')
  assert.ok(thuLai?.cau.includes('chưa chắc key nào dùng được'))
  assert.ok(tong([xanh, tuChoi], { ...cong, dangNghe: false })?.phu?.includes('1 key cần bạn xử lý'))
  // Kiểm mù PR #12: cổng nghe mà chưa có token nội bộ → không được xanh (mọi yêu cầu bị 401).
  const khongToken = tong([xanh], { ...cong, coToken: false })
  assert.equal(khongToken?.tone, 'warning')
  assert.ok(khongToken?.cau.includes('Chưa có token nội bộ') && !khongToken.cau.includes('OpenCode gọi được'))
  // Phản biện PR #12: mọi key đang nghỉ / chờ thử lại mà thiếu token → vẫn nhắc token, không chỉ «bạn không cần làm gì».
  assert.ok(tong([nghi], { ...cong, coToken: false })?.phu?.includes('Chưa có token nội bộ'), 'key nghỉ: không nhắc thiếu token')
  assert.ok(tong([k('r2', { maLoi: 'key_hong' })], { ...cong, coToken: false })?.phu?.includes('Chưa có token nội bộ'), 'chờ thử lại: không nhắc thiếu token')
  assert.equal(tong([nghi], cong)?.phu?.includes('token'), false, 'nhắc token khi đã có')
  // Kiểm mù PR #12: key đã tắt / mất / khóa gửi mà còn mã lỗi cũ không phải «chờ thử lại» (không hạ Đỏ xuống Vàng).
  assert.equal(tong([k('t1', { bat: false, maLoi: 'key_hong' })])?.tone, 'danger')
  assert.equal(tong([k('t2', { matKhoa: true, maLoi: 'key_hong' })])?.tone, 'danger')
  assert.equal(tong([k('t4', { khoaGui: 'url_doi', maLoi: 'key_hong' })])?.tone, 'danger', 'key khóa gửi bị tính là chờ thử lại')
  assert.equal(tong([xanh, k('t3', { bat: false, maLoi: 'nha_402' })])?.phu, undefined, 'hứa «plugin tự lo» cho key anh đã tắt')
  // Toàn xanh (kèm một key đang nghỉ tự hồi): xanh, nhắc key nghỉ; key chờ xóa không được đếm.
  const ok = tong([xanh, nghi, k('z', { choXoa: true, bat: false })])
  assert.equal(ok?.tone, 'success')
  assert.ok(ok?.cau.startsWith('Bạn có 2 key, 1 key đang dùng được') && ok.phu?.includes('1 key đang nghỉ'))
})

test('thẻ Key: câu tổng hiện ở đầu; chi tiết kỹ thuật (mã 429, %) chỉ hiện khi mở «Xem chi tiết»', async () => {
  panel = await mount(panelModule, { host: host() })
  // Finders chỉ thấy cái Orca vẽ (không thấy nội dung khung thu gọn đang đóng); tree() thì thấy cả.
  assert.ok(panel.find({ type: 'Callout', text: /^Bạn có 1 key, tạm thời chưa key nào dùng được\./ }), 'thiếu câu tổng')
  assert.equal(panel.find({ type: 'Text', text: /mã 429/ }), null, 'mã 429 hiện ở mặt chính')
  assert.equal(panel.find({ type: 'Text', text: /95%/ }), null, 'phần trăm hạn mức hiện ở mặt chính')
  await panel.toggle({ type: 'Collapsible', label: 'Xem chi tiết — Groq 1 …wxyz' })
  assert.ok(panel.find({ type: 'Text', text: /mã 429/ }) && panel.find({ type: 'Text', text: /95%/ }))
})

test('khung key: chờ xóa không mời «Bật lại»; key đỏ có nút mở trang và «Xóa» ở mặt chính; nhà chưa xác nhận không đưa «Xóa» ra ngoài', async () => {
  const den = NOW + 5 * 60_000
  const k = (id: string, them: Record<string, unknown>) => ({ id, nha: 'openrouter', nhan: id, che: '…wxyz', bat: true, them: NOW, matKhoa: false, phanTram: null, so429: 0, luot: 1, maLoi: null, nghiDen: null, cham90: false, nghiVi: null, nghiModel: null, thuDuoc: true, ...them })
  panel = await mount(panelModule, {
    host: host({ 'key.ds': { khoa: null, keys: [k('xoa', { bat: false, choXoa: true }), k('sai', { maLoi: 'key_hong', nghiVi: 'key_hong', nghiDen: den }), k('nha', { khoaGui: 'nha_chua_xac_nhan' })] } })
  })
  assert.deepEqual(panel.findAll({ type: 'Badge' }).map((b) => b.text), ['Đang xóa', 'Key không dùng được', 'Cần bạn xử lý'])
  assert.equal(panel.find({ type: 'Button', text: 'Bật lại' }), null, 'mời bật key đang chờ xóa')
  assert.ok(panel.find({ type: 'Button', text: 'Mở trang lấy key' }), 'key bị từ chối thiếu nút mở trang lấy key')
  // «Xóa» ngoài mặt chính: key chờ xóa và key bị từ chối, KHÔNG có key nhà chưa xác nhận.
  assert.equal(panel.findAll({ type: 'Button', text: 'Xóa' }).length, 2)
  assert.ok(panel.find({ type: 'Callout', text: /^Bạn có 2 key/ }), 'câu tổng đếm cả key chờ xóa')
  // Ảnh thật 360 px: đoạn đỏ 7 dòng. Mặt chính chỉ «vì sao + làm gì»; câu phụ nằm trong «Xem chi tiết».
  assert.equal(panel.find({ type: 'Text', text: /Lỗi lặp lại thì chờ lâu hơn/ }), null, 'câu phụ hiện ở mặt chính')
  await panel.toggle({ type: 'Collapsible', label: 'Xem chi tiết — sai …wxyz' })
  assert.ok(panel.find({ type: 'Text', text: /Lỗi lặp lại thì chờ lâu hơn/ }))
})

test('thẻ Key có key: danh sách key đứng trước biểu mẫu «Lưu key mới» (ảnh thật 360 px: khung key nằm ngoài màn đầu)', async () => {
  panel = await mount(panelModule, { host: host() })
  const s = JSON.stringify(panel.tree())
  const iKey = s.indexOf('Groq 1 …wxyz')
  const iForm = s.indexOf('Lưu key mới')
  const iHd = s.indexOf('Cách dùng (3 bước)')
  assert.ok(iKey >= 0 && iForm >= 0 && iKey < iForm, 'khung key đứng sau biểu mẫu thêm key')
  assert.ok(iHd >= 0 && iKey < iHd, 'khung key đứng sau hướng dẫn: trạng thái phải lên trước')
})

/** Mọi chuỗi trong cây bảng (chữ của từng nút), theo thứ tự cây. */
function chuCay(x: unknown): string[] {
  if (typeof x === 'string') return [x]
  if (x && typeof x === 'object') return Object.values(x as Record<string, unknown>).flatMap(chuCay)
  return []
}

/** Lỗi lặp lại 3 lần (xem chu-cam.test.ts): chữ bảng VẼ ra ở MỌI thẻ, kể cả khung thu gọn (tree() thấy cả nội dung
 *  đang đóng), với key ở mọi nhóm trạng thái, không nói «kho mật khẩu». */
test('chữ cấm: bảng vẽ ra ở mọi thẻ không nói «kho mật khẩu»', async () => {
  const den = NOW + 5 * 60_000
  const k = (id: string, them: Record<string, unknown>) => ({ id, nha: 'groq', nhan: id, che: '…wxyz', bat: true, them: NOW, matKhoa: false, phanTram: null, so429: 0, luot: 1, maLoi: null, nghiDen: null, cham90: false, nghiVi: null, nghiModel: null, thuDuoc: true, ...them })
  const keys = [k('xoa', { bat: false, choXoa: true }), k('mat', { matKhoa: true }), k('sai', { maLoi: 'key_hong', nghiVi: 'key_hong', nghiDen: den }), k('tien', { maLoi: 'nha_402', nghiVi: 'nha_402', nghiDen: den }), k('tat', { bat: false }), k('ok', {})]
  panel = await mount(panelModule, { host: host({ 'key.ds': { khoa: null, keys } }) })
  for (const the of ['key', 'cong', 'chuoi', 'km']) {
    await panel.select({ type: 'Tabs' }, the)
    // Dò trên CHỮ của từng nút (mỗi chuỗi một dòng), không trên chuỗi JSON: JSON biến xuống dòng thành «\n» dạng chữ
    // làm mẫu `\s+` không khớp (phản biện PR #12).
    assert.equal(coChuCam(chuCay(panel.tree()).join('\n')), false, `thẻ ${the} nói «kho mật khẩu»`)
  }
})

/** Kiểm mù PR #12 (VỪA 5): bấm thật các nút mới ở mặt chính khung key. */
const keyDo = (id: string, them: Record<string, unknown> = {}) => ({ id, nha: 'openrouter', nhan: id, che: '…wxyz', bat: true, them: NOW, matKhoa: false, phanTram: null, so429: 0, luot: 1, maLoi: 'key_hong', nghiDen: NOW + 5 * 60_000, cham90: false, nghiVi: 'key_hong', nghiModel: null, thuDuoc: true, ...them })

test('nút «Xóa» ở mặt chính: hỏi xác nhận, «Thôi» thì không xóa, xóa đúng key được bấm; báo ở đầu bảng', async () => {
  const xoa: unknown[] = []
  panel = await mount(panelModule, { host: host({ 'key.ds': { khoa: null, keys: [keyDo('a1'), keyDo('a2')] }, 'key.xoa': (i: unknown) => (xoa.push(i), { ok: true }) }) })
  assert.equal(panel.find({ type: 'Button', text: 'Xác nhận xóa' }), null, 'chưa bấm Xóa đã có nút xác nhận')
  await panel.press(panel.findAll({ type: 'Button', text: 'Xóa' })[1])
  await panel.press({ type: 'Button', text: 'Thôi' })
  assert.equal(panel.find({ type: 'Button', text: 'Xác nhận xóa' }), null)
  assert.deepEqual(xoa, [], '«Thôi» mà vẫn xóa')
  await panel.press(panel.findAll({ type: 'Button', text: 'Xóa' })[1])
  await panel.press({ type: 'Button', text: 'Xác nhận xóa' })
  await panel.settled()
  assert.deepEqual(xoa, [{ id: 'a2' }], 'xóa nhầm key')
  assert.ok(panel.find({ type: 'Callout', text: 'Đã xóa key a2.' }), 'thiếu thông báo đã xóa')
  // Đầu bảng = trên thanh thẻ (khung «Lưu key mới» nằm trong thẻ Key, dưới danh sách key, có thể khuất ở 360 px).
  const s = JSON.stringify(panel.tree())
  const iTabs = s.indexOf('"Tabs"')
  const iTb = s.indexOf('Đã xóa key a2.')
  assert.ok(iTabs >= 0 && iTb >= 0 && iTb < iTabs, 'thông báo đã xóa không ở đầu bảng')
})

test('nút «Mở trang lấy key» ở key đỏ: mở link chính chủ qua moLink; nhà tự nhập không có nút', async () => {
  const h = host({
    'key.ds': { khoa: null, keys: [keyDo('or'), keyDo('tn', { nha: 'tu-nhap-1' })] },
    'chuoi.ds': {
      models: [],
      chuoi: {},
      nha: [
        { id: 'openrouter', ten: 'OpenRouter', trungGian: true, linkKey: 'https://openrouter.ai/keys' },
        { id: 'tu-nhap-1', ten: 'Nhà tôi', trungGian: false, tuNhap: true, daXacNhan: true, linkKey: 'https://nha-toi.example/keys' }
      ]
    }
  })
  panel = await mount(panelModule, { host: h })
  assert.equal(panel.findAll({ type: 'Button', text: 'Mở trang lấy key' }).length, 1, 'nhà tự nhập cũng có nút mở trang')
  await panel.press({ type: 'Button', text: 'Mở trang lấy key' })
  assert.equal(h.callsOf('shell.openExternal').length, 1)
  assert.ok(JSON.stringify(h.callsOf('shell.openExternal')).includes('https://openrouter.ai/keys'))
  // Nhà tự nhập: không nút, nhưng link hiện dạng chữ (cùng luật ThongTinNha).
  assert.ok(panel.find({ type: 'Text', text: 'Trang lấy key (anh tự nhập, tự mở): https://nha-toi.example/keys' }), 'nhà tự nhập không thấy đường tới trang lấy key')
})

test('moLink bị chặn: câu báo dùng lời (chu), không in mã thô', async () => {
  panel = await mount(panelModule, { host: host() })
  await panelModule.moLink('https://xau.example/x')
  await panel.settled()
  const s = JSON.stringify(panel.tree())
  assert.ok(s.includes('Không mở xau.example: trong danh sách chặn.'), 'không thấy câu lời thường')
  assert.equal(s.includes(': blocklist.'), false)
})

test('khung key: «Thử key» ẩn với key chờ xóa và key mất trong kho; key xanh nói số lượt hôm nay; chờ thử lại xét trước gần hết lượt', async () => {
  const k = (id: string, them: Record<string, unknown>) => ({ ...keyDo(id), maLoi: null, nghiDen: null, nghiVi: null, luot: 12, ...them })
  panel = await mount(panelModule, { host: host({ 'key.ds': { khoa: null, keys: [k('xoa', { bat: false, choXoa: true }), k('mat', { matKhoa: true }), k('ok', {}), k('gan', { cham90: true, maLoi: 'key_hong' }), k('cam', { nghiModel: { so: 1, den: NOW + 60_000 }, maLoi: 'nha_402' })] } }) })
  assert.equal(panel.findAll({ type: 'Button', text: 'Thử key' }).length, 3, '«Thử key» hiện ở key không thể thử')
  assert.ok(panel.find({ type: 'Text', text: 'Hôm nay đã dùng 12 lượt.' }))
  assert.deepEqual(panel.findAll({ type: 'Badge' }).map((b) => b.text), ['Đang xóa', 'Cần bạn xử lý', 'Dùng được', 'Chờ thử lại', 'Chờ thử lại'])
})
