// Phép thử bảng «Key API» (THIET-KE.md §5.2, §7, §8.2). Dữ liệu tự dựng qua `requests`, key giả.
import { read, set, storage } from 'orca'
import { afterEach, assert, mockHost, mount, test, type TestPanel } from 'orca/testing'
import { apBlocklist, trangThaiLocRong, type TrangThaiLoc } from './km-loc'
import * as panelModule from './panel'
import { lenhOpencode } from './huong-dan'
import { denBuocDan, keyGia, xacNhanNeuCan } from './thu-chung'
import { HUONG_DAN_NHA } from './them-key'
import { hostMau, NHA } from './nha-cung-cap'
import { xepNha } from './them-key'
import { coChuCam } from './chu-cam'
import { chuoiDs as CHUOI_MAU } from './du-lieu-chup'

let panel: TestPanel | undefined
afterEach(() => {
  panel?.unmount()
  panelModule.dongHoBang.now = () => Date.now()
})

/** Huy hiệu của các khung key (bỏ huy hiệu của trình hướng dẫn thêm key ở bước 1: «Nên chọn», thẻ ngân hàng). */
const BADGE_THEM = new Set(['Nên chọn', 'Không cần thẻ ngân hàng', 'Cần thẻ ngân hàng', 'Thẻ ngân hàng: chưa rõ', 'Tự nhập'])
const badgeKey = (p: TestPanel) => p.findAll({ type: 'Badge' }).map((b) => b.text).filter((t) => !BADGE_THEM.has(t))

/** Mở một mục thu gọn của thẻ «Nâng cao» (bước 2: Cổng, Chuỗi, Nhà khác, tải tin/gỡ chặn nay nằm ở đây). */
async function moNangCao(p: TestPanel, muc: keyof typeof panelModule.MUC_NANG_CAO) {
  await p.select({ type: 'Tabs' }, 'nang-cao')
  await p.toggle({ type: 'Collapsible', label: panelModule.MUC_NANG_CAO[muc] })
}
/** Mở khung «Tin khuyến mại mới từ mạng» ở thẻ «Miễn phí». */
async function moTin(p: TestPanel) {
  await p.select({ type: 'Tabs' }, 'km')
  await p.toggle({ type: 'Collapsible', label: 'Tin khuyến mại mới từ mạng' })
}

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
      'chuoi.ds': { models: [{ dich: 'openrouter/m:free', bat: true }], chuoi: { 'mac-dinh': { dich: ['openrouter/m:free'], nhomDuPhong: null } }, nha: [{ id: 'openrouter', ten: 'OpenRouter', trungGian: true, linkKey: 'https://openrouter.ai/keys', goc: 'https://api.openrouter.example' }] },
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
  await denBuocDan(panel, 'OpenRouter')
  await panel.type({ label: 'Key' }, k)
  await panel.toggle({ type: 'Collapsible', label: 'Tùy chọn thêm' })
  await panel.type({ label: 'Tên gợi nhớ (tùy chọn)' }, 'nhãn')
  await xacNhanNeuCan(panel)
  await panel.press({ type: 'Button', text: 'Kiểm và lưu' })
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
  await moTin(panel)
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
  await moTin(panel)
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
  await moTin(panel)
  await panel.press(panel.findAll({ text: 'Mở trang' })[1])
  assert.equal(h.callsOf('shell.openExternal').length, 0)
  await panel.press(panel.findAll({ text: 'Mở trang' })[0])
  assert.equal(h.callsOf('shell.openExternal').length, 1)
})

test('kho bị khóa: bảng hiện lý do, nút Thêm và Đổi token bị tắt', async () => {
  const h = () =>
    host({
      'cong.trangThai': { khoa: 'khong_bao_ve', dangNghe: false, diaChi: null, loi: null, coToken: false, congCaiDat: 3101, luotHomNay: 0, nganSach: { key: 500, nha: 1000, tong: 2000 }, conTong: 2000 },
      'key.ds': { khoa: 'khong_bao_ve', keys: [] }
    })
  panel = await mount(panelModule, { host: h() })
  // Thẻ Key (mở đầu): trình hướng dẫn nói lý do ngay từ bước 1 và vô hiệu nút chọn nhà.
  assert.ok(panel.find({ type: 'Callout', text: /^Tạm chưa thêm được key/ }), 'bước 1 không nói vì sao chưa thêm được key')
  assert.equal(panel.find({ type: 'Button', text: 'Chọn OpenRouter' })?.disabled, true, 'kho khóa mà nút chọn nhà ở bước 1 vẫn bật')
  await moNangCao(panel, 'cong')
  assert.ok(panel.summary().some((x) => x.includes('Đã khóa kho key và cổng')))
  assert.equal(panel.find({ text: 'Đổi token' })?.props.disabled, true)
  // Nếu bảng đã lưu ở bước 3 từ trước khi kho khóa: vẫn nói lý do và tắt nút «Kiểm và lưu».
  await panel.unmount()
  panel = await mount(panelModule, { host: h(), persisted: { plugin: { 'keyApi.themBuoc': 3, 'keyApi.themNha': 'openrouter' } } })
  // Key đúng tiền tố OpenRouter: chỉ còn kho khóa làm nút tắt (không lẫn với ô xác nhận tên máy).
  await panel.type({ label: 'Key' }, 'sk-or-v1-' + keyGia())
  assert.equal(panel.find({ type: 'Checkbox' }), null)
  assert.equal(panel.find({ type: 'Button', text: 'Kiểm và lưu' })?.props.disabled, true)
  assert.ok(panel.find({ type: 'Callout', text: /^Tạm chưa thêm được key/ }), 'bước 3 không nói vì sao nút tắt')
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
        { id: 'openrouter', ten: 'OpenRouter', trungGian: true, linkKey: 'https://openrouter.ai/keys', goc: 'https://api.openrouter.example' },
        { id: 'groq', ten: 'Groq', trungGian: false, linkKey: 'https://console.groq.com/keys', goc: 'https://api.groq.example' }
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
  await moNangCao(panel, 'chuoi')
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
      nha: [{ id: 'groq', ten: 'Groq', trungGian: false, linkKey: 'https://console.groq.com/keys', goc: 'https://api.groq.example' }]
    }),
    'chuoi.dat': (input: { dich: string[] }) => {
      nhan.push(input.dich)
      chuoi.dich = input.dich
      return { ok: true }
    }
  })
  panel = await mount(panelModule, { host: h })
  await moNangCao(panel, 'chuoi')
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
      nha: [{ id: 'groq', ten: 'Groq', trungGian: false, linkKey: 'https://console.groq.com/keys', goc: 'https://api.groq.example' }]
    }
  })
  panel = await mount(panelModule, { host: h })
  await moNangCao(panel, 'chuoi')
  await panel.toggle({ label: 'Cho groq nhận' })
  assert.deepEqual(nhan.at(-1), { ten: 'chuoi.dat', input: { ten: 'c', dich: ['openrouter/m:free', 'groq/llama'], nhomDuPhong: ['openrouter'] } })
})

test('điểm 13: lưu ngân sách, đặt giới hạn ngày cho key, gỡ chặn tên miền: đi qua đúng lệnh', async () => {
  const { h, nhan } = hostGhi()
  panel = await mount(panelModule, { host: h })
  await moNangCao(panel, 'cong')
  await panel.type({ label: 'Toàn cổng' }, '7', { replace: true })
  await panel.press({ type: 'Button', text: 'Lưu ngân sách' })
  assert.deepEqual(nhan.at(-1), { ten: 'cong.nganSach', input: { key: 500, nha: 1000, tong: 7 } })
  await panel.select({ type: 'Tabs' }, 'key')
  await panel.toggle({ type: 'Collapsible', label: 'Xem chi tiết — Groq 1 …wxyz' })
  await panel.type({ label: 'Giới hạn lượt/ngày Groq 1' }, '40')
  await panel.press({ type: 'Button', text: 'Đặt giới hạn' })
  assert.deepEqual(nhan.at(-1), { ten: 'key.gioiHan', input: { id: 'a', gioiHanNgay: 40 } })
  await moNangCao(panel, 'tin')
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
  await moNangCao(panel, 'cong')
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
  // Lệnh OpenCode truyền đúng cổng theo Cài đặt (kiểm mù PR #8, VỪA): không để goi_cong.py tự gọi 3101.
  assert.ok(s.includes('goi_cong.py\\" --cong 4567 opencode -- opencode'), 'lệnh OpenCode không mang cổng theo Cài đặt')
  assert.equal(s.includes('3101'), false)
  assert.ok(s.includes('Đường nội bộ cho OpenCode chưa chạy'), 'kiểm tra nhanh không nói đường nội bộ chưa chạy')
})

test('Sonnet 2: Bước 3 có mẫu cấu hình OpenCode đủ npm, options, models; chạy ở thư mục dự án của người dùng', async () => {
  panel = await mount(panelModule, { host: host() })
  const s = JSON.stringify(panel.tree())
  assert.ok(s.includes('@ai-sdk/openai-compatible') && s.includes('models') && s.includes('PHIEN_CACHE_BASE_URL'))
  assert.ok(s.includes('thư mục dự án bạn muốn làm'))
})

test('Duet 5: thẻ Cổng nói rõ lưu key kế tiếp sau «Thu hồi» sẽ tạo token mới', async () => {
  panel = await mount(panelModule, { host: host() })
  await moNangCao(panel, 'cong')
  // Kiểm mù PR #16: sau «Thu hồi» phải có token mới trước khi chạy lại lệnh.
  assert.ok(JSON.stringify(panel.tree()).includes('tới khi có token mới (bấm «Đổi token», hoặc lần «Kiểm và lưu» kế tiếp tự tạo) rồi chạy lại lệnh'))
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
  await moNangCao(panel, 'nhaKhac')
  await panel.press({ type: 'Button', text: 'Xác nhận gửi key tới api.vidu.com' })
  const s = JSON.stringify(panel.tree())
  assert.equal(s.includes('Đã xác nhận gửi key'), false)
  assert.ok(s.includes('chưa đọc lại được từ kho bí mật'))
})

test('lượt 3 (audit-confirm-readback): worker trả ok trơn mà bảng đọc lại CHƯA thấy đúng URL → vẫn báo chờ; đọc lại đúng URL → «Đã xác nhận»', async () => {
  panel = await mount(panelModule, { host: hostXacNhan({ ok: true }, false) })
  await moNangCao(panel, 'nhaKhac')
  await panel.press({ type: 'Button', text: 'Xác nhận gửi key tới api.vidu.com' })
  assert.equal(JSON.stringify(panel.tree()).includes('Đã xác nhận gửi key'), false)
  panel.unmount()
  panel = await mount(panelModule, { host: hostXacNhan({ ok: true }, true) })
  await moNangCao(panel, 'nhaKhac')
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
  assert.equal(panel.findAll({ type: 'CodeView' }).length, 0, 'thẻ đầu có khối mã: ô dán key phải nằm trong tầm mắt')
  await panel.select({ type: 'Tabs' }, 'opencode')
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
  await panel.select({ type: 'Tabs' }, 'opencode')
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
  assert.deepEqual(badgeKey(panel), ['Bị từ chối', 'Cần nạp tiền', 'Dùng được', 'Chờ thử lại'])
  for (const id of ['a', 'b', 'c', 'd']) await panel.toggle({ type: 'Collapsible', label: `Xem chi tiết — ${id} …wxyz` })
  const s = JSON.stringify(panel.tree())
  assert.ok(s.includes(`Cổng tạm không dùng key này tới ${gio}.`) && s.includes(`Tạm nghỉ, thử lại lúc ${gio}.`), 'mỗi key đang nghỉ phải nói giờ dùng lại')
  assert.ok(s.includes(panelModule.CAU_TU_CHOI) && s.includes('nạp tiền ở trang của họ'), 'phải nói người dùng làm gì: chờ không tự khỏi')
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
  await panel.select({ type: 'Tabs' }, 'opencode')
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
  await moNangCao(panel, 'chuoi')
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
  await moTin(panel)
  const chu = panel.findAll({ type: 'Text' }).map((t) => t.text)
  assert.equal(chu.some((x) => x.includes('python -I')), false)
  assert.equal(chu.some((x) => x.startsWith('https://')), false)
  assert.ok(chu.some((x) => x.startsWith('Nguồn ở: ')))
})

test('thẻ Khuyến mại: lý do chặn link ở dòng chữ riêng, không nhét vào huy hiệu cạnh nút (tràn ngang khung hẹp)', async () => {
  panel = await mount(panelModule, { host: host() })
  await moTin(panel)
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
  assert.deepEqual(badgeKey(panel), ['Đang xóa', 'Bị từ chối', 'Cần bạn xử lý'])
  assert.equal(panel.find({ type: 'Button', text: 'Bật lại' }), null, 'mời bật key đang chờ xóa')
  assert.ok(panel.find({ type: 'Button', text: 'Mở trang lấy key' }), 'key bị từ chối thiếu nút mở trang lấy key')
  // «Xóa» ngoài mặt chính: key chờ xóa và key bị từ chối, KHÔNG có key nhà chưa xác nhận.
  assert.equal(panel.findAll({ type: 'Button', text: 'Xóa key' }).length, 2)
  assert.ok(panel.find({ type: 'Callout', text: /^Bạn có 2 key/ }), 'câu tổng đếm cả key chờ xóa')
  // Ảnh thật 360 px: đoạn đỏ 7 dòng. Mặt chính chỉ «vì sao + làm gì»; câu phụ nằm trong «Xem chi tiết».
  assert.equal(panel.find({ type: 'Text', text: /Lỗi lặp lại thì chờ lâu hơn/ }), null, 'câu phụ hiện ở mặt chính')
  await panel.toggle({ type: 'Collapsible', label: 'Xem chi tiết — sai …wxyz' })
  assert.ok(panel.find({ type: 'Text', text: /Lỗi lặp lại thì chờ lâu hơn/ }))
})

test('thẻ Key có key: danh sách key đứng trước trình hướng dẫn thêm key (ảnh thật 360 px: khung key nằm ngoài màn đầu)', async () => {
  panel = await mount(panelModule, { host: host() })
  const s = JSON.stringify(panel.tree())
  const iKey = s.indexOf('Groq 1 …wxyz')
  const iForm = s.indexOf('Thêm key — bước 1/3')
  assert.ok(iKey >= 0 && iForm >= 0 && iKey < iForm, 'khung key đứng sau trình hướng dẫn thêm key')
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
  for (const the of panelModule.CAC_THE.map((t) => t.value)) {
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
  await panel.press(panel.findAll({ type: 'Button', text: 'Xóa key' })[1])
  await panel.press({ type: 'Button', text: 'Thôi' })
  assert.equal(panel.find({ type: 'Button', text: 'Xác nhận xóa' }), null)
  assert.deepEqual(xoa, [], '«Thôi» mà vẫn xóa')
  await panel.press(panel.findAll({ type: 'Button', text: 'Xóa key' })[1])
  await panel.press({ type: 'Button', text: 'Xác nhận xóa' })
  await panel.settled()
  assert.deepEqual(xoa, [{ id: 'a2' }], 'xóa nhầm key')
  assert.ok(panel.find({ type: 'Callout', text: 'Đã xóa key a2.' }), 'thiếu thông báo đã xóa')
  // Đầu bảng = trên thanh thẻ (trình hướng dẫn thêm key nằm trong thẻ Key, dưới danh sách key, có thể khuất ở 360 px).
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
        { id: 'openrouter', ten: 'OpenRouter', trungGian: true, linkKey: 'https://openrouter.ai/keys', goc: 'https://api.openrouter.example' },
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
  assert.deepEqual(badgeKey(panel), ['Đang xóa', 'Cần bạn xử lý', 'Dùng được', 'Chờ thử lại', 'Chờ thử lại'])
})

// ---------- Bước 2 (DE-XUAT.md §3, §4.3, §4.4, §6): bố cục 4 thẻ ----------

/** Nhãn các thẻ theo thứ tự trong cây. */
function nhanThe(p: TestPanel): string[] {
  const ra: string[] = []
  const di = (x: any) => {
    if (!x || typeof x !== 'object') return
    if (x.type === 'Tab') ra.push(x.props.label)
    for (const c of Array.isArray(x) ? x : (x.children ?? [])) di(c)
  }
  di(p.tree())
  return ra
}

test('bước 2: bốn thẻ đúng thứ tự, mở đầu ở «Key»; câu tổng nằm trên thanh thẻ', async () => {
  panel = await mount(panelModule, { host: host() })
  assert.deepEqual(nhanThe(panel), ['Key', 'Miễn phí', 'OpenCode', 'Nâng cao'])
  assert.ok(panel.find({ type: 'Button', text: 'Chọn OpenRouter' }), 'mở bảng không thấy ngay trình hướng dẫn thêm key')
  const s = JSON.stringify(panel.tree())
  const iTong = s.indexOf('Bạn có 1 key')
  assert.ok(iTong >= 0 && iTong < s.indexOf('"Tabs"'), 'câu tổng không ở trên thanh thẻ')
  // Thẻ khác vẫn thấy câu tổng (ở trên thanh thẻ, không nằm trong thẻ «Key»).
  await panel.select({ type: 'Tabs' }, 'nang-cao')
  assert.ok(panel.find({ type: 'Callout', text: /^Bạn có 1 key/ }), 'sang thẻ khác mất câu tổng')
})

test('bước 2: thẻ đã lưu là tên cũ («cong») thì mở «Key»; tên còn đúng thì mở thẻ đó', async () => {
  panel = await mount(panelModule, { host: host(), persisted: { plugin: { 'keyApi.theMoDau': 'cong' } } } as any)
  assert.ok(panel.find({ type: 'Button', text: 'Chọn OpenRouter' }), 'thẻ cũ «cong» làm bảng trống')
  // Không đưa tên thẻ không có cho Orca (bộ vẽ thử tự lùi về thẻ đầu, Orca bản khác chưa chắc).
  assert.equal(panel.find({ type: 'Tabs' })?.props.defaultValue, 'key', 'đưa tên thẻ cũ cho Tabs')
  panel.unmount()
  panel = await mount(panelModule, { host: host(), persisted: { plugin: { 'keyApi.theMoDau': 'opencode' } } } as any)
  assert.equal(panel.findAll({ type: 'CodeView' }).length, 2, 'không mở đúng thẻ OpenCode')
  assert.equal(panel.find({ type: 'Button', text: 'Chọn OpenRouter' }), null)
})

test('bước 2: Cổng, Chuỗi, Nhà khác, tải tin và gỡ chặn chỉ ở «Nâng cao», trong khung thu gọn', async () => {
  panel = await mount(panelModule, { host: hostGhi().h })
  const nut = ['Đổi token', 'Thu hồi', 'Lưu ngân sách', 'Thêm vào chuỗi', 'Nhà khác…', 'Kiểm ngay', 'Nhận bản mới', 'Gỡ chặn']
  for (const the of ['key', 'km', 'opencode']) {
    await panel.select({ type: 'Tabs' }, the)
    for (const n of nut) assert.equal(panel.find({ type: 'Button', text: n }), null, `thẻ ${the} còn nút «${n}»`)
  }
  await panel.select({ type: 'Tabs' }, 'nang-cao')
  assert.ok(panel.find({ type: 'Text', text: /^Bình thường bạn không cần mở thẻ này/ }))
  for (const n of nut) assert.equal(panel.find({ type: 'Button', text: n }), null, `«${n}» không nằm trong khung thu gọn`)
  for (const muc of Object.keys(panelModule.MUC_NANG_CAO) as (keyof typeof panelModule.MUC_NANG_CAO)[])
    await panel.toggle({ type: 'Collapsible', label: panelModule.MUC_NANG_CAO[muc] })
  for (const n of nut) assert.ok(panel.find({ type: 'Button', text: n }), `mở hết «Nâng cao» mà không thấy «${n}»`)
})

test('bước 2: «Miễn phí» hiện bảng dữ liệu đang có cả khi tắt tải tin; tin từ mạng trong khung thu gọn cuối thẻ', async () => {
  panel = await mount(panelModule, { host: host({ 'km.ds': { bat: false, tin: [], loc: locTot } }) })
  await panel.select({ type: 'Tabs' }, 'km')
  assert.ok(panel.findAll({ type: 'Button', text: 'Đăng ký' }).length > 0, 'tắt tải tin làm mất bảng dữ liệu đang có')
  assert.ok(panel.find({ type: 'Text', text: /^Nhà cho dùng AI miễn phí hoặc tặng tín dụng/ }))
  panel.unmount()
  panel = await mount(panelModule, { host: host() })
  await panel.select({ type: 'Tabs' }, 'km')
  assert.equal(panel.find({ type: 'Button', text: 'Mở trang' }), null, 'tin từ mạng không nằm trong khung thu gọn')
  await panel.toggle({ type: 'Collapsible', label: 'Tin khuyến mại mới từ mạng' })
  assert.equal(panel.findAll({ type: 'Button', text: 'Mở trang' }).length, 2)
  // Khung tin đứng sau bảng dữ liệu.
  const s = JSON.stringify(panel.tree())
  assert.ok(s.indexOf('Nhà cho dùng AI miễn phí') < s.indexOf('Tin khuyến mại mới từ mạng'))
})

test('bước 2: thẻ «OpenCode» có kiểm tra nhanh 3 dòng và hai khối chép; thẻ «Key» chỉ chỉ đường sang', async () => {
  panel = await mount(panelModule, { host: host() })
  assert.ok(panel.find({ type: 'Text', text: 'Có key dùng được rồi thì dùng với OpenCode: mở thẻ «OpenCode».' }))
  await panel.select({ type: 'Tabs' }, 'opencode')
  const dong = panel.findAll({ type: 'Text', text: /^[✓!?] / }).map((t) => t.text)
  assert.equal(dong.length, 3, `kiểm tra nhanh phải 3 dòng: ${dong.join(' | ')}`)
  assert.equal(panel.findAll({ type: 'CodeView' }).length, 2)
  assert.ok(panel.find({ type: 'Button', text: 'Chép nội dung tệp' }) && panel.find({ type: 'Button', text: 'Chép lệnh' }))
})

test('kiemNhanh: key, đường nội bộ, dự án — mỗi trạng thái một câu đúng', () => {
  const den = NOW + 5 * 60_000
  const k = (id: string, them: Record<string, unknown> = {}) =>
    ({ id, nha: 'groq', nhan: id, che: '…wxyz', bat: true, them: NOW, matKhoa: false, phanTram: null, so429: 0, luot: 1, maLoi: null, nghiDen: null, cham90: false, nghiVi: null, nghiModel: null, thuDuoc: true, ...them }) as any
  const cong = { khoa: null, dangNghe: true, diaChi: '127.0.0.1:3101', loi: null, coToken: true, congCaiDat: 3101, luotHomNay: 0, nganSach: { key: 1, nha: 1, tong: 1 }, conTong: 1 } as any
  const kn = (keys: any[] | null, c: any = cong, khoa: string | null = null) => panelModule.kiemNhanh(keys ? { khoa, keys } : null, c)
  const tot = kn([k('a'), k('b', { nghiDen: den })])
  assert.deepEqual(tot.map((d) => d.ok), [true, true, null])
  assert.ok(tot[0].chu.startsWith('Có 1 key dùng được') && tot[1].chu.includes('đang chạy'))
  assert.ok(tot[2].chu.includes('Bước 1'), 'dòng dự án không nói việc cần làm')
  assert.equal(kn([])[0].ok, false)
  assert.ok(kn([])[0].chu.includes('«Key»'))
  assert.equal(kn([k('n', { nghiDen: den })])[0].ok, false, 'key đang nghỉ bị tính là dùng được ngay')
  assert.equal(kn([k('a')], cong, 'kho_khoa')[0].ok, false)
  assert.equal(kn([k('a')], cong, 'kho_khoa')[0].nang, true, 'kho bị khóa phải đỏ như câu tổng')
  assert.equal(kn([k('a')], { ...cong, khoa: 'kho_khoa', dangNghe: false })[1].nang, true)
  assert.equal(kn([])[0].nang, undefined)
  assert.equal(kn(null)[0].ok, null)
  assert.equal(kn([k('a')], null)[1].ok, null)
  const chuaChay = kn([k('a')], { ...cong, dangNghe: false, diaChi: null })[1]
  assert.equal(chuaChay.ok, false)
  // Đã có key thì không đoán «do chưa có key» (Muse soát chữ bước 2); chưa có key thì nói thêm key.
  assert.ok(chuaChay.chu.includes('mục «Đường nội bộ cho OpenCode»') && !chuaChay.chu.includes('chưa có key'))
  assert.ok(kn([], { ...cong, dangNghe: false, diaChi: null })[1].chu.includes('chưa có key'))
  assert.ok(kn([k('a')], { ...cong, dangNghe: false, diaChi: null, loi: 'cong_dang_ban' })[1].chu.includes('chương trình khác đang nghe'))
  const tk = kn([k('a')], { ...cong, coToken: false })[1]
  assert.equal(tk.ok, false, 'đang chạy mà thiếu token bị báo ✓')
  assert.ok(tk.chu.includes('«Đổi token»'))
  assert.equal(kn([k('a')], { ...cong, khoa: 'kho_khoa', dangNghe: false })[1].ok, false)
})

/** Lỗi đã gặp: đổi tên/gộp thẻ mà câu chữ còn chỉ tới thẻ cũ (thẻ «Cổng», «Chuỗi», «Nhà khác»). Mọi «thẻ «X»» trong mã
 *  bảng, worker và goi_cong.py phải là nhãn thẻ đang có; mọi «mục «Y»» phải là mục của «Nâng cao». */
/** Chỗ «thẻ X» / «mục Y» (ngoặc «» hay chữ đậm Markdown, chữ đầu hoa hay thường) chỉ tới thẻ/mục không có. */
function loiDanDuong(s: string, the: Set<string>, muc: Set<string>): { dem: number; sai: string[] } {
  const sai: string[] = []
  let dem = 0
  for (const [mau, tap, ten] of [[/[tT]hẻ (?:«([^»]+)»|\*\*([^*]+)\*\*)/g, the, 'thẻ'], [/[mM]ục (?:«([^»]+)»|\*\*([^*]+)\*\*)/g, muc, 'mục']] as const)
    for (const m of s.matchAll(mau)) {
      const x = m[1] ?? m[2]
      dem++
      if (!tap.has(x)) sai.push(`${ten} «${x}»`)
    }
  return { dem, sai }
}

test('loiDanDuong (ca cố ý sai của phép dò): bắt «Mục «Cổng»», «thẻ **Chuỗi**»; không bắt tên đúng', () => {
  const the = new Set(['Key', 'Nâng cao'])
  const muc = new Set(['Đường nội bộ cho OpenCode'])
  assert.deepEqual(loiDanDuong('Mục «Cổng» ở đây. Mở thẻ **Chuỗi**. Thẻ «Cổng».', the, muc).sai.sort(), ['mục «Cổng»', 'thẻ «Chuỗi»', 'thẻ «Cổng»'].sort())
  assert.deepEqual(loiDanDuong('thẻ «Nâng cao», mục «Đường nội bộ cho OpenCode»; Thẻ **Key**', the, muc), { dem: 3, sai: [] })
})

test('chữ dẫn đường: «thẻ «…»» và «mục «…»» chỉ tới thẻ, mục đang có', async () => {
  const { readdirSync, readFileSync } = await import('node:fs')
  const { join, dirname } = await import('node:path')
  const { fileURLToPath } = await import('node:url')
  const dir = dirname(fileURLToPath(import.meta.url))
  const tep = [
    ...readdirSync(dir).filter((f) => /\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f)).map((f) => join(dir, f)),
    join(dir, '..', '..', '..', 'cong-cu', 'key-api', 'goi_cong.py'),
    // Tài liệu sống cho người dùng (kiểm mù PR #16: còn chỉ thẻ **Cổng**, **Chuỗi**). Tài liệu lịch sử khác trong docs/ không quét.
    join(dir, '..', '..', '..', 'docs', 'key-api', 'CACH-DUNG.md')
  ]
  const the = new Set<string>(panelModule.CAC_THE.map((t) => t.label))
  const muc = new Set<string>(Object.values(panelModule.MUC_NANG_CAO))
  const sai: string[] = []
  let dem = 0
  for (const f of tep) {
    const s = readFileSync(f, 'utf8')
    const kq = loiDanDuong(s, the, muc)
    dem += kq.dem
    sai.push(...kq.sai.map((x) => `${f}: ${x}`))
  }
  assert.deepEqual(sai, [])
  assert.ok(dem >= 10, `quét được quá ít chỗ (${dem}): mẫu dò hỏng?`)
})

/** Phản biện bước 2 (VỪA): câu tổng nay hiện ở MỌI thẻ, nên không được chỉ «bên dưới» (bên dưới có thể là thẻ khác). */
test('câu tổng (bước 2): mọi ca không nói «bên dưới»; chỉ đường bằng tên thẻ', () => {
  const den = NOW + 5 * 60_000
  const k = (id: string, them: Record<string, unknown> = {}) =>
    ({ id, nha: 'groq', nhan: id, che: '…wxyz', bat: true, them: NOW, matKhoa: false, phanTram: null, so429: 0, luot: 1, maLoi: null, nghiDen: null, cham90: false, nghiVi: null, nghiModel: null, thuDuoc: true, ...them }) as any
  const cong = { khoa: null, dangNghe: true, diaChi: '127.0.0.1:3101', loi: null, coToken: true, congCaiDat: 3101, luotHomNay: 0, nganSach: { key: 1, nha: 1, tong: 1 }, conTong: 1 } as any
  const ca = [[], [k('t', { maLoi: 'key_hong', nghiVi: 'key_hong', nghiDen: den })], [k('o', { bat: false })], [k('x'), k('t', { maLoi: 'key_hong', nghiVi: 'key_hong', nghiDen: den })], [k('n', { nghiDen: den }), k('t', { maLoi: 'key_hong', nghiVi: 'key_hong', nghiDen: den })], [k('r', { maLoi: 'key_hong' }), k('t', { maLoi: 'key_hong', nghiVi: 'key_hong', nghiDen: den })]]
  for (const keys of ca)
    for (const c of [cong, { ...cong, dangNghe: false }, { ...cong, coToken: false }]) {
      const t = panelModule.cauTong({ khoa: null, keys }, c, NOW)
      assert.equal(/bên dưới/.test(`${t?.cau} ${t?.phu ?? ''}`), false, `câu tổng nói «bên dưới»: ${t?.cau} ${t?.phu}`)
    }
  assert.ok(panelModule.cauTong({ khoa: null, keys: [] }, cong, NOW)?.phu?.includes('thẻ «Key»'))
})

test('câu tổng (bước 2): mọi key đang nghỉ mà đường cho OpenCode chưa chạy → nói lỗi, không hứa «không cần làm gì»', () => {
  const den = NOW + 5 * 60_000
  const k = (id: string, them: Record<string, unknown> = {}) =>
    ({ id, nha: 'groq', nhan: id, che: '…wxyz', bat: true, them: NOW, matKhoa: false, phanTram: null, so429: 0, luot: 1, maLoi: null, nghiDen: null, cham90: false, nghiVi: null, nghiModel: null, thuDuoc: true, ...them }) as any
  const hong = { khoa: null, dangNghe: false, diaChi: null, loi: 'cong_dang_ban', coToken: true, congCaiDat: 3101, luotHomNay: 0, nganSach: { key: 1, nha: 1, tong: 1 }, conTong: 1 } as any
  const nghi = panelModule.cauTong({ khoa: null, keys: [k('n', { nghiDen: den })] }, hong, NOW)
  assert.ok(nghi?.phu?.includes('chương trình khác đang nghe'), `không nói lỗi cổng: ${nghi?.phu}`)
  assert.equal(nghi?.phu?.includes('không cần làm gì'), false)
  const thuLai = panelModule.cauTong({ khoa: null, keys: [k('r', { maLoi: 'key_hong' })] }, hong, NOW)
  assert.ok(thuLai?.phu?.includes('chương trình khác đang nghe'), `chờ thử lại: không nói lỗi cổng: ${thuLai?.phu}`)
  // Cổng chạy bình thường: vẫn hứa như cũ.
  assert.ok(panelModule.cauTong({ khoa: null, keys: [k('n', { nghiDen: den })] }, { ...hong, dangNghe: true, loi: null }, NOW)?.phu?.includes('không cần làm gì'))
})

test('Miễn phí (bước 2): chưa có danh sách trang xấu thì nói trước và khóa nút link sẽ bị từ chối; có danh sách thì mở được', async () => {
  panel = await mount(panelModule, { host: host({ 'km.ds': { bat: false, tin: [], loc: trangThaiLocRong() } }, { 'keyApi.km.loc': trangThaiLocRong() }) })
  await panel.select({ type: 'Tabs' }, 'km')
  assert.ok(panel.find({ type: 'Callout', text: /bật công tắc «Tải tin khuyến mại»/ }), 'không nói trước vì sao link chưa mở được')
  const nguon = panel.findAll({ type: 'Button', text: 'Nguồn' })
  assert.ok(nguon.some((b) => b.props.disabled === true), 'nút «Nguồn» sẽ bị từ chối mà vẫn bấm được')
  assert.ok(panel.find({ type: 'Text', text: /^Chưa mở được «Nguồn»: danh sách theo dõi chưa xác minh/ }))
  panel.unmount()
  panel = await mount(panelModule, { host: host() })
  await panel.select({ type: 'Tabs' }, 'km')
  assert.equal(panel.find({ type: 'Callout', text: /Một số link chưa mở được/ }), null)
  assert.ok(panel.findAll({ type: 'Button', text: 'Nguồn' }).every((b) => b.props.disabled !== true), 'đã có danh sách mà nút vẫn khóa')
})

test('nhãn thẻ đủ ngắn để thanh thẻ vừa 360 px (ảnh thật bước 2: thẻ cuối bị cắt)', () => {
  const tong = panelModule.CAC_THE.reduce((n, t) => n + [...t.label].length, 0)
  assert.ok(tong <= panelModule.TRAN_NHAN_THE, `nhãn thẻ dài ${tong} ký tự (trần ${panelModule.TRAN_NHAN_THE})`)
  // Trần không được nới quá mức đã đo: 4 nhãn «Key của tôi», «Key miễn phí», «OpenCode», «Nâng cao» (39 ký tự) tràn.
  assert.ok(panelModule.TRAN_NHAN_THE < 39)
})

// ---------- Kiểm mù PR #16 (Neon): 2 VỪA + NHẸ ----------

test('Miễn phí (kiểm mù PR #16): có danh sách theo dõi nhưng danh sách trang xấu quá 7 ngày hay lần tải bị bỏ → vẫn báo trước và khóa nút', async () => {
  const cu = { ...apBlocklist(trangThaiLocRong(), { ok: true, domains: ['xau.example'] }, NOW - 8 * 86_400_000), watch: { luc: NOW, muc: [] } }
  const bo = apBlocklist(locTot, { ok: false, lyDo: 'tai_loi' } as any, NOW)
  for (const [ten, loc] of [['quá 7 ngày', cu], ['lần tải bị bỏ', bo]] as const) {
    panel = await mount(panelModule, { host: host({}, { 'keyApi.km.loc': loc }) })
    await panel.select({ type: 'Tabs' }, 'km')
    assert.ok(panel.find({ type: 'Callout', text: /Một số link chưa mở được/ }), `${ten}: nút khóa mà không báo trước`)
    assert.ok(panel.findAll({ type: 'Button', text: 'Nguồn' }).some((b) => b.props.disabled === true), `${ten}: không khóa nút sẽ bị từ chối`)
    // Đang khóa link thì không mời «bấm «Nguồn»» (NHẸ).
    assert.equal(panel.find({ type: 'Text', text: /bấm «Nguồn» xem lại/ }), null, `${ten}: mời bấm «Nguồn» khi nút đang khóa`)
    if (ten === 'lần tải bị bỏ') assert.ok(panel.find({ type: 'Callout', text: /lần tải gần nhất bị bỏ/ }))
    panel.unmount()
    panel = undefined
  }
  // Đối chứng: danh sách đã xác minh thì mời bấm «Nguồn».
  panel = await mount(panelModule, { host: host() })
  await panel.select({ type: 'Tabs' }, 'km')
  assert.ok(panel.find({ type: 'Text', text: /bấm «Nguồn» xem lại/ }))
})

test('câu tổng (kiểm mù PR #16): mọi key đang nghỉ mà còn key đỏ hay thiếu token → không hứa «không cần làm gì»', () => {
  const den = NOW + 5 * 60_000
  const k = (id: string, them: Record<string, unknown> = {}) =>
    ({ id, nha: 'groq', nhan: id, che: '…wxyz', bat: true, them: NOW, matKhoa: false, phanTram: null, so429: 0, luot: 1, maLoi: null, nghiDen: null, cham90: false, nghiVi: null, nghiModel: null, thuDuoc: true, ...them }) as any
  const cong = { khoa: null, dangNghe: true, diaChi: '127.0.0.1:3101', loi: null, coToken: true, congCaiDat: 3101, luotHomNay: 0, nganSach: { key: 1, nha: 1, tong: 1 }, conTong: 1 } as any
  const nghi = k('n', { nghiDen: den })
  const voiDo = panelModule.cauTong({ khoa: null, keys: [nghi, k('t', { maLoi: 'key_hong', nghiVi: 'key_hong', nghiDen: den })] }, cong, NOW)
  assert.ok(voiDo?.phu?.includes('1 key cần bạn xử lý') && !voiDo.phu.includes('không cần làm gì'), `mâu thuẫn: ${voiDo?.phu}`)
  const thieuTk = panelModule.cauTong({ khoa: null, keys: [nghi] }, { ...cong, coToken: false }, NOW)
  assert.ok(thieuTk?.phu?.includes('Chưa có token nội bộ') && !thieuTk.phu.includes('không cần làm gì'), `mâu thuẫn: ${thieuTk?.phu}`)
  assert.ok(panelModule.cauTong({ khoa: null, keys: [nghi] }, cong, NOW)?.phu?.includes('không cần làm gì'), 'đối chứng: chỉ có key nghỉ thì vẫn hứa')
})

test('kiemNhanh (kiểm mù PR #16): cổng báo kho khóa mà danh sách key chưa thấy → dòng key cũng đỏ như câu tổng', () => {
  const k = { id: 'a', nha: 'groq', nhan: 'a', che: '…wxyz', bat: true, them: NOW, matKhoa: false, phanTram: null, so429: 0, luot: 1, maLoi: null, nghiDen: null, cham90: false, nghiVi: null, nghiModel: null, thuDuoc: true } as any
  const c = { khoa: 'kho_khoa', dangNghe: false, diaChi: null, loi: null, coToken: true, congCaiDat: 3101, luotHomNay: 0, nganSach: { key: 1, nha: 1, tong: 1 }, conTong: 1 } as any
  const d = panelModule.kiemNhanh({ khoa: null, keys: [k] }, c)[0]
  assert.equal(d.ok, false)
  assert.equal(d.nang, true)
  assert.equal(panelModule.cauTong({ khoa: null, keys: [k] }, c, NOW)?.tone, 'danger')
})

/** Xác nhận hẹp PR #16 (NHẸ): mọi chỗ bảng cần giờ đều qua dongHoBang (một đồng hồ, thay được trong phép thử). */
test('đồng hồ bảng: mở link và thẻ Miễn phí theo dongHoBang; mã bảng không gọi Date.now() ngoài dongHoBang', async () => {
  const h = host()
  panel = await mount(panelModule, { host: h })
  // Danh sách trang xấu dựng lúc NOW: 8 ngày sau theo đồng hồ bảng thì quá hạn 7 ngày → link không chính chủ bị từ chối.
  panelModule.dongHoBang.now = () => NOW + 8 * 86_400_000
  await panelModule.moLink('https://moi.example/dang-ky')
  assert.equal(h.callsOf('shell.openExternal').length, 0, 'moLink không theo đồng hồ bảng')
  await panel.select({ type: 'Tabs' }, 'km')
  assert.ok(panel.find({ type: 'Callout', text: /Một số link chưa mở được/ }), 'thẻ Miễn phí không theo đồng hồ bảng')
  panelModule.dongHoBang.now = () => Date.now()
  await panelModule.moLink('https://moi.example/dang-ky')
  assert.equal(h.callsOf('shell.openExternal').length, 1, 'đối chứng: đồng hồ thật thì mở được')
  const { readFileSync } = await import('node:fs')
  const nguon = readFileSync(new URL('./panel.tsx', import.meta.url), 'utf8')
  assert.equal(nguon.split('Date.now()').length - 1, 1, 'panel.tsx gọi Date.now() ngoài dongHoBang')
})

// ---------- Bước 3 (DE-XUAT.md §4.1, §6): trình hướng dẫn thêm key 3 bước ----------

const NHA_BANG = (id: string, ten: string, them: Record<string, unknown> = {}) =>
  ({ id, ten, trungGian: false, linkKey: `https://${id}.example/keys`, ghiChu: null, tuNhap: false, daXacNhan: true, host: `api.${id}.example`, goc: `https://api.${id}.example`, baseUrl: null, urlDaXacNhan: null, canTaiKhoan: false, ...them }) as any

test('bước 3: câu «Kiểm và lưu» theo từng kết quả kiểm (lời thường, mã gốc riêng)', () => {
  const c = panelModule.cauKiemVaLuu
  const ok = { ok: true, id: 'x' }
  assert.equal(c(ok, { ok: true }, 'Groq').tone, 'success')
  assert.ok(c(ok, { ok: true }, 'Groq').chu.startsWith('Dùng được. Đã lưu vào kho bí mật mã hóa của Orca'))
  const chua = c(ok, { ok: false, ma: 'thu_chua_kiem_duoc' }, 'NVIDIA')
  assert.ok(chua.chu.startsWith('Đã lưu. Nhà này không cho thử key trước') && chua.tone === 'warning' && !chua.dungDuoc)
  assert.equal(c(ok, { ok: true }, 'Groq').dungDuoc, true)
  assert.ok(!c(ok, { ok: false, ma: 'khong_ket_noi' }, 'Groq').dungDuoc && !c(ok, { ok: false, ma: 'nha_402' }, 'Groq').dungDuoc)
  // 401/403 (§10, cắt phạm vi lần 5): GIỮ key, cùng MỘT câu cho mọi lần, chỉ đường «Xóa key» để anh tự bấm.
  for (const ten of ['Groq', 'Google']) {
    const tuChoi = c(ok, { ok: false, ma: 'key_hong' }, ten)
    assert.ok(tuChoi.chu.startsWith(`Đã lưu, nhưng ${ten} từ chối key này. ${panelModule.CAU_TU_CHOI}`), tuChoi.chu)
    assert.ok(tuChoi.tone === 'danger' && tuChoi.ma === 'key_hong' && tuChoi.xong && !tuChoi.dungDuoc)
  }
  assert.ok(panelModule.CAU_TU_CHOI.includes('đợi 1–2 phút rồi bấm «Thử key»') && panelModule.CAU_TU_CHOI.includes('«Xóa key»'))
  assert.ok(c(ok, { ok: false, ma: 'nha_402' }, 'Mistral').chu.includes('cần nạp tiền'))
  const mang = c(ok, { ok: false, ma: 'khong_ket_noi' }, 'Groq')
  assert.ok(mang.chu.startsWith('Đã lưu, nhưng chưa kiểm được: Không kết nối được.') && mang.xong)
  const loi = c({ ok: false, ma: 'key_sai_dinh_dang' }, null, 'Groq')
  assert.ok(loi.chu.startsWith('Chưa lưu: Key không đúng định dạng') && loi.chu.includes('Ô «Key» đã được xóa'))
  const token = c({ ok: true, id: 'x', maToken: 'cred_loi' }, { ok: true }, 'Groq')
  assert.ok(token.tone === 'warning' && token.chu.includes('Chưa tạo được mã truy cập nội bộ') && token.chu.includes('Đổi token'))
})

test('bước 3: nhaLech chỉ hỏi lại khi phần đầu key là của nhà KHÁC có trong danh sách', () => {
  const ds = [NHA_BANG('groq', 'Groq'), NHA_BANG('openrouter', 'OpenRouter')]
  assert.equal(panelModule.nhaLech('sk-or-v1-abc', 'groq', ds)?.id, 'openrouter')
  assert.equal(panelModule.nhaLech('  sk-or-v1-abc\n', 'groq', ds)?.id, 'openrouter', 'không cắt khoảng trắng trước khi nhận nhà')
  assert.equal(panelModule.nhaLech('sk-or-v1-abc', 'openrouter', ds), null, 'đúng nhà mà vẫn hỏi')
  assert.equal(panelModule.nhaLech('abc123', 'groq', ds), null)
  assert.equal(panelModule.nhaLech('csk-abc', 'groq', ds), null, 'nhà không có trong danh sách: không hỏi (worker chặn)')
})

test('bước 3: xepNha đưa «Nên chọn» lên đầu, nhà tự nhập xuống cuối', () => {
  const ds = [NHA_BANG('khac-a', 'Nhà A', { tuNhap: true }), NHA_BANG('mistral', 'Mistral'), NHA_BANG('openrouter', 'OpenRouter'), NHA_BANG('zai', 'Z.ai'), NHA_BANG('google', 'Google')]
  assert.deepEqual(xepNha(ds).map((n) => n.id), ['google', 'openrouter', 'zai', 'mistral', 'khac-a'])
})

test('bước 3: bước 1 chỉ hiện nhà tự nhập ĐÃ xác nhận; bước 2 nhà tự nhập chỉ có link dạng chữ, không nút mở', async () => {
  const h = host({
    'chuoi.ds': {
      models: [],
      chuoi: {},
      nha: [NHA_BANG('openrouter', 'OpenRouter'), NHA_BANG('khac-a', 'Nhà A', { tuNhap: true }), NHA_BANG('khac-b', 'Nhà B', { tuNhap: true, daXacNhan: false })]
    }
  })
  panel = await mount(panelModule, { host: h })
  await panel.toggle({ type: 'Collapsible', label: /^Các nhà khác/ })
  assert.ok(panel.find({ type: 'Button', text: 'Chọn Nhà A' }))
  assert.equal(panel.find({ type: 'Button', text: 'Chọn Nhà B' }), null, 'nhà chưa xác nhận vẫn chọn được')
  await panel.press({ type: 'Button', text: 'Chọn Nhà A' })
  assert.equal(panel.find({ type: 'Button', text: 'Mở trang lấy key' }), null, 'nhà tự nhập có nút mở link')
  assert.ok(panel.find({ type: 'Text', text: 'Trang lấy key (anh tự nhập, tự mở): https://khac-a.example/keys' }))
  assert.ok(JSON.stringify(panel.tree()).includes('1. Đăng nhập trang của nhà cung cấp.'), 'nhà tự nhập không có các bước chung')
})

test('bước 3: «Mở trang lấy key» ở bước 2 mở link qua bộ lọc (moLink): chính chủ mở, tên miền bị chặn không mở', async () => {
  // «Nhà xấu»: nhà có sẵn giả mà link lấy key nằm trong danh sách chặn (xau.example, locTot).
  const h = host({ 'chuoi.ds': { models: [], chuoi: {}, nha: [NHA_BANG('openrouter', 'OpenRouter', { linkKey: 'https://openrouter.ai/keys' }), NHA_BANG('mistral', 'Nhà xấu', { linkKey: 'https://xau.example/keys' })] } })
  panel = await mount(panelModule, { host: h })
  await panel.press({ type: 'Button', text: 'Chọn OpenRouter' })
  await panel.press({ type: 'Button', text: 'Mở trang lấy key' })
  assert.equal(h.callsOf('shell.openExternal').length, 1)
  assert.ok(JSON.stringify(h.callsOf('shell.openExternal')).includes('https://openrouter.ai/keys'))
  await panel.press({ type: 'Button', text: 'Chọn nhà khác' })
  await panel.toggle({ type: 'Collapsible', label: /^Các nhà khác/ })
  await panel.press({ type: 'Button', text: 'Chọn Nhà xấu' })
  await panel.press({ type: 'Button', text: 'Mở trang lấy key' })
  assert.equal(h.callsOf('shell.openExternal').length, 1, 'mở link trong danh sách chặn')
})

test('bước 3: «Kiểm và lưu» gọi key.them rồi key.thu đúng id vừa lưu; key không nằm lại trên bảng', async () => {
  const k = keyGia()
  const goi: [string, unknown][] = []
  panel = await mount(panelModule, {
    host: host({
      'key.them': (i: unknown) => (goi.push(['key.them', i]), { ok: true, id: 'id-moi' }),
      'key.thu': (i: unknown) => (goi.push(['key.thu', i]), { ok: true })
    })
  })
  await denBuocDan(panel, 'OpenRouter')
  await panel.type({ label: 'Key' }, k)
  await xacNhanNeuCan(panel)
  await panel.press({ type: 'Button', text: 'Kiểm và lưu' })
  await panel.settled()
  assert.deepEqual(goi.map((g) => g[0]), ['key.them', 'key.thu'], 'thứ tự gọi sai')
  assert.deepEqual(goi[1][1], { id: 'id-moi' })
  const s = JSON.stringify(panel.tree())
  assert.equal(s.includes(k), false, 'key còn trên bảng')
  assert.ok(s.includes('Dùng được. Đã lưu'))
  assert.ok(panel.find({ type: 'Button', text: 'Thêm key khác' }), 'lưu xong không mời thêm key khác')
})

test('bước 3: Cloudflare thiếu Account ID (32 ký tự hex) thì nút «Kiểm và lưu» tắt và nói vì sao; đủ thì bật', async () => {
  panel = await mount(panelModule, { host: host({ 'chuoi.ds': { models: [], chuoi: {}, nha: [NHA_BANG('cloudflare', 'Cloudflare Workers AI', { canTaiKhoan: true })] } }) })
  await denBuocDan(panel, 'Cloudflare Workers AI')
  await panel.type({ label: 'Key' }, keyGia())
  // Xác nhận tên máy trước: chỉ còn Account ID làm nút tắt.
  await xacNhanNeuCan(panel)
  const nut = () => panel!.find({ type: 'Button', text: 'Kiểm và lưu' })
  assert.equal(nut()?.disabled, true, 'thiếu Account ID mà nút vẫn bật')
  assert.ok(panel.find({ type: 'Text', text: /đủ 32 ký tự/ }), 'nút tắt mà không nói vì sao')
  await panel.type({ label: 'Account ID (32 ký tự hex)' }, 'zz'.repeat(16))
  assert.equal(nut()?.disabled, true, 'Account ID không phải hex mà nút vẫn bật')
  await panel.type({ label: 'Account ID (32 ký tự hex)' }, 'ab12'.repeat(8), { replace: true })
  await xacNhanNeuCan(panel)
  assert.equal(nut()?.disabled, false)
})

test('bước 3: nhà đã lưu ở bước 3 mà là nhà tự nhập CHƯA xác nhận (vừa đổi địa chỉ) → bảng về bước 1', async () => {
  const h = host({ 'chuoi.ds': { models: [], chuoi: {}, nha: [NHA_BANG('openrouter', 'OpenRouter'), NHA_BANG('khac-b', 'Nhà B', { tuNhap: true, daXacNhan: false })] } })
  panel = await mount(panelModule, { host: h, persisted: { plugin: { 'keyApi.themBuoc': 3, 'keyApi.themNha': 'khac-b' } } } as any)
  assert.ok(JSON.stringify(panel.tree()).includes('bước 1/3: chọn nơi lấy key'), 'vẫn mở bước 3 của nhà chưa xác nhận')
  assert.equal(panel.find({ type: 'Button', text: 'Kiểm và lưu' }), null)
})

// ---------- Kiểm mù Codex PR #17 (20/12/2026) ----------

test('Codex PR #17: việc tiếp theo tách theo mã (key trùng không bảo dán lại; sai nhà chỉ «Quay lại bước 2»; 404 chỉ cách thử thật)', () => {
  assert.equal(panelModule.viecTiep('key_trung').includes('dán lại'), false, 'key trùng mà vẫn bảo dán lại')
  assert.ok(panelModule.viecTiep('key_khac_nha').includes('«Quay lại bước 2» rồi «Chọn nhà khác»'))
  assert.equal(panelModule.MA_CHU.key_khac_nha.includes('ô trên'), false, 'còn chỉ tới ô chọn nhà đã bỏ')
  assert.equal(panelModule.MA_CHU.key_sk_tron.includes('ô trên'), false)
  assert.ok(panelModule.viecTiep('key_sai_dinh_dang').includes('dán lại key'))
  const c404 = panelModule.cauKiemVaLuu({ ok: true, id: 'x' }, { ok: false, ma: 'thu_khong_ho_tro' }, 'Nhà A')
  assert.ok(c404.chu.includes('Dùng thử một lượt qua OpenCode') && !c404.chu.includes('Sau ít phút'))
})

test('Codex PR #17: câu Mistral nêu theo điều kiện, không khẳng định mọi tài khoản phải nạp tiền', () => {
  assert.equal(/Không còn miễn phí|phải nạp tiền mới dùng được\./.test(HUONG_DAN_NHA.mistral.loiIch), false)
  assert.ok(/tùy tài khoản/.test(HUONG_DAN_NHA.mistral.loiIch))
  assert.equal(HUONG_DAN_NHA.mistral.the, 'chua_ro')
})

test('Codex PR #17: tên máy trong dữ liệu ảnh mẫu khớp cấu hình thật của từng nhà', () => {
  for (const [id, n] of Object.entries(NHA)) assert.equal(hostMau(id), new URL(n.baseUrl.replace('{taiKhoan}', 'x')).hostname, id)
})

test('Codex PR #17: kết quả lưu của lượt cũ không đè biểu mẫu mới (anh rời bước trong lúc đang lưu)', async () => {
  panel = await mount(panelModule, {
    host: host({
      'key.them': () => {
        // Anh rời bước nhập (quay lại / chọn nhà khác) trong lúc worker đang lưu.
        panelModule.roiBuocNhap()
        return { ok: true, id: 'id-cu' }
      },
      'key.thu': () => ({ ok: true })
    })
  })
  await denBuocDan(panel, 'OpenRouter')
  await panel.type({ label: 'Key' }, 'sk-or-v1-' + keyGia())
  await panel.toggle({ type: 'Collapsible', label: 'Tùy chọn thêm' })
  await panel.type({ label: 'Tên gợi nhớ (tùy chọn)' }, 'nhan-moi')
  await panel.press({ type: 'Button', text: 'Kiểm và lưu' })
  await panel.settled()
  const cay = JSON.stringify(panel.tree())
  // Kết quả lượt cũ KHÔNG nằm dưới nút của biểu mẫu mới (không có nút «Thêm key khác»), nhưng vẫn tới tay anh ở thông báo
  // đầu bảng, ghi rõ là của key bấm trước đó (phản biện phương án nơi nhận, NHẸ).
  assert.equal(panel.find({ type: 'Button', text: 'Thêm key khác' }), null, 'kết quả lượt cũ ghi lên biểu mẫu mới')
  assert.equal(cay.split('Dùng được. Đã lưu').length - 1, 1, 'kết quả lượt cũ ghi lên biểu mẫu mới hoặc bị mất')
  assert.ok(cay.includes('Key bạn bấm «Kiểm và lưu» trước đó: Dùng được. Đã lưu'), 'kết quả lượt cũ bị mất')
  assert.equal(panel.valueOf({ label: 'Tên gợi nhớ (tùy chọn)' }), 'nhan-moi', 'lượt cũ xóa ô của biểu mẫu mới')
})

test('Codex PR #17: key chưa được nhà xác thực → «Chưa kiểm», không tính dùng được ở câu tổng và thẻ OpenCode', () => {
  const k = { id: 'a', nha: 'nvidia', nhan: 'n', che: '…abcd', bat: true, them: NOW, matKhoa: false, phanTram: null, so429: 0, luot: 0, maLoi: null, nghiDen: null, cham90: false, nghiVi: null, nghiModel: null, thuDuoc: false, khoaGui: null, daKiem: false } as any
  assert.equal(panelModule.mauKey(k).chu, 'Chưa kiểm')
  const c = { khoa: null, dangNghe: true, diaChi: '127.0.0.1:3101', loi: null, coToken: true } as any
  const t = panelModule.cauTong({ khoa: null, keys: [k] }, c)!
  assert.equal(t.tone === 'success', false)
  assert.equal(t.cau.includes('đang dùng được'), false)
  const dong = panelModule.kiemNhanh({ khoa: null, keys: [k] }, c)[0]
  assert.equal(dong.ok, null)
  // Đối chứng: đã xác thực thì dùng được.
  assert.equal(panelModule.mauKey({ ...k, daKiem: true }).chu, 'Dùng được')
})

// ——— Xác nhận hẹp Codex PR #17 tại 7be7e8c ———

const DONG = (them: Record<string, unknown> = {}) =>
  ({ id: 'a', nha: 'groq', nhan: 'groq 1', che: '…abcd', bat: true, them: NOW, matKhoa: false, phanTram: null, so429: 0, luot: 0, maLoi: null, nghiDen: null, cham90: false, nghiVi: null, nghiModel: null, thuDuoc: true, khoaGui: null, daKiem: false, ...them }) as any

test('VỪA: key bật, CHƯA xác thực, bị cấm một model (hay gần hạn mức) → «Chưa kiểm», câu tổng không khuyên «Bật lại»', () => {
  const c = { khoa: null, dangNghe: true, diaChi: '127.0.0.1:3101', loi: null, coToken: true } as any
  for (const them of [{ nghiModel: { so: 1, den: NOW + 60_000 } }, { cham90: true }, { nghiModel: { so: 1, den: NOW + 60_000 }, cham90: true }]) {
    const k = DONG(them)
    assert.equal(panelModule.mauKey(k).chu, 'Chưa kiểm', JSON.stringify(them))
    const t = panelModule.cauTong({ khoa: null, keys: [k] }, c)!
    assert.equal(`${t.cau} ${t.phu ?? ''}`.includes('Bật lại'), false, 'khuyên «Bật lại» cho key đang bật')
    assert.equal(t.cau.includes('đang dùng được'), false)
  }
  // Đối chứng: key thật sự tắt thì vẫn khuyên bật lại; đã xác thực + cấm model thì «Dùng được».
  const tat = panelModule.cauTong({ khoa: null, keys: [DONG({ bat: false, daKiem: true })] }, c)!
  assert.ok(`${tat.cau} ${tat.phu ?? ''}`.includes('Bật lại'))
  assert.equal(panelModule.mauKey(DONG({ daKiem: true, nghiModel: { so: 1, den: NOW + 60_000 } })).chu, 'Dùng được')
})

test('NẶNG 2: key từ bản cũ chưa xác nhận nơi nhận → khung vàng đầu thẻ Key, mỗi nhà một nút; bấm gửi đúng origin bảng đang hiện', async () => {
  let nhan: unknown = null
  panel = await mount(panelModule, {
    host: host({
      // Hai key bị khóa vì thiếu dữ liệu (nhà không còn, thiếu Account ID) KHÔNG nằm trong khung xác nhận.
      'key.ds': { khoa: null, keys: [DONG({ khoaGui: 'chua_xac_nhan_noi_nhan', daKiem: true }), DONG({ id: 'c', nha: 'groq', khoaGui: 'tien_to_lech' }), DONG({ id: 'd', nha: 'khac-cu-com', khoaGui: 'nha_khong_co' })] },
      'chuoi.ds': { models: [], chuoi: {}, nha: [NHA_BANG('groq', 'Groq')] },
      'key.xacNhanNoiNhan': (i: unknown) => ((nhan = i), { ok: true, so: 1, boQua: 0 })
    })
  })
  await panel.select({ type: 'Tabs' }, 'key')
  assert.ok(JSON.stringify(panel.tree()).includes('1 key lưu từ bản cũ chưa xác nhận nơi nhận'))
  await panel.press({ type: 'Button', text: 'Xác nhận: gửi 1 key Groq tới api.groq.example' })
  // Đúng các key nút nêu: key cùng nhà nhưng bị chặn vì lý do khác (c) không nằm trong danh sách gửi đi.
  assert.deepEqual(nhan, { nha: 'groq', noiNhan: 'https://api.groq.example', ids: ['a'] })
})

test('NHẸ: ảnh Cloudflare — câu bước 3 vẽ từ CHÍNH dữ liệu kịch bản chụp nói «chỉ gửi khi dùng» (Cloudflare không có điểm kiểm)', async () => {
  panel = await mount(panelModule, { host: host({ 'chuoi.ds': CHUOI_MAU }) })
  await panel.select({ type: 'Tabs' }, 'key')
  await denBuocDan(panel, 'Cloudflare Workers AI')
  const s = JSON.stringify(panel.tree())
  assert.ok(s.includes('Nhà này không có cách kiểm key trước: key chỉ được gửi tới api.cloudflare.com khi dùng'), 'ảnh Cloudflare nói sẽ gửi đi kiểm')
  assert.equal(s.includes('rồi gửi tới api.cloudflare.com để kiểm'), false)
})

test('NHẸ (xác nhận hẹp lần 2): hàm lưu chỉ gửi xác nhận riêng của key (xacNhanKey) khi ô «Tôi chắc…» ĐÃ tích — kiểm thẳng dữ liệu gửi key.them', async () => {
  const goi: any[] = []
  panel = await mount(panelModule, {
    host: host({ 'chuoi.ds': { models: [], chuoi: {}, nha: [NHA_BANG('groq', 'Groq')] }, 'key.them': (i: unknown) => (goi.push(i), { ok: false, ma: 'nhan_sai' }) })
  })
  await panel.select({ type: 'Tabs' }, 'key')
  await denBuocDan(panel, 'Groq')
  await panel.type({ label: 'Key' }, keyGia())
  assert.ok(panel.find({ type: 'Checkbox', label: 'Tôi chắc: gửi key tới api.groq.example' }))
  // Gọi thẳng hàm lưu khi ô CHƯA tích (bỏ qua việc nút bị tắt): không được kèm xacNhanKey.
  await panelModule.kiemVaLuu()
  await panel.settled()
  assert.equal(goi.length, 1)
  assert.equal(goi[0].noiNhan, 'https://api.groq.example')
  assert.equal(goi[0].xacNhanKey, undefined, 'bảng gửi xác nhận riêng của key khi anh chưa tích ô')
  await panel.type({ label: 'Key' }, keyGia())
  await xacNhanNeuCan(panel)
  await panelModule.kiemVaLuu()
  await panel.settled()
  assert.equal(goi[1].xacNhanKey, 'https://api.groq.example')
})

test('VỪA (xác nhận hẹp lần 2): câu báo sau «Xác nhận: gửi … key» theo đúng số — không ghi được key nào thì mời bấm lại, không bảo xóa key', () => {
  const n = { ten: 'Groq', host: 'api.groq.com' }
  const loi = panelModule.cauXacNhan({ ok: false, ma: 'xac_nhan_ghi_loi', so: 0, boQua: 0, loiGhi: 1 }, n)
  assert.equal(loi.tone, 'danger')
  assert.ok(loi.chu.includes('1 key chưa ghi được') && loi.chu.includes('bấm lại'), loi.chu)
  assert.equal(loi.chu.includes('Đã xác nhận'), false)
  assert.equal(loi.chu.includes('xóa key đó'), false)
  const motPhan = panelModule.cauXacNhan({ ok: true, ma: 'xac_nhan_mot_phan', so: 1, boQua: 0, loiGhi: 1 }, n)
  assert.equal(motPhan.tone, 'warning')
  assert.ok(motPhan.chu.startsWith('Đã xác nhận 1 key Groq') && motPhan.chu.includes('1 key chưa ghi được'), motPhan.chu)
  const boQua = panelModule.cauXacNhan({ ok: true, ma: 'xac_nhan_bo_qua', so: 1, boQua: 1, loiGhi: 0 }, n)
  assert.ok(boQua.chu.includes('1 key không xác nhận được') && boQua.chu.includes('xóa key đó rồi lưu lại'), boQua.chu)
  assert.equal(panelModule.cauXacNhan({ ok: true, so: 2, boQua: 0, loiGhi: 0 }, n).tone, 'success')
})

test('VỪA (cắt phạm vi lần 5): «Kiểm và lưu» gặp 401 (kể cả key Google vừa tạo) hay kết quả bị bỏ vì key đổi trạng thái → GIỮ key, câu chỉ cách bấm «Thử key» / «Xóa key», không hứa tự kiểm lại', () => {
  const them = { ok: true, id: 'x' }
  const cho = panelModule.cauKiemVaLuu(them, { ok: false, ma: 'key_hong' }, 'Google')
  assert.ok(cho.chu.includes('đợi 1–2 phút rồi bấm «Thử key»') && cho.chu.includes('«Xóa key»') && cho.xong, cho.chu)
  assert.equal(cho.chu.includes('tự kiểm lại'), false)
  const het = panelModule.cauKiemVaLuu(them, { ok: false, ma: 'luot_het' }, 'Google')
  assert.ok(het.chu.startsWith('Đã lưu. Key hay cổng nội bộ vừa đổi trong lúc đang thử (tạm tắt, bật lại, xóa, đổi giới hạn, xác nhận nơi nhận, khởi động lại cổng)'), het.chu)
})

test('NHẸ (xác nhận hẹp lần 4): kết quả «Thử key» của lượt CŨ về sau lượt mới → không ghi đè nhãn của lượt mới', async () => {
  let thaCu!: (v: unknown) => void
  let lan = 0
  panel = await mount(panelModule, {
    host: host({
      'key.ds': { khoa: null, keys: [DONG({ daKiem: true })] },
      'chuoi.ds': { models: [], chuoi: {}, nha: [NHA_BANG('groq', 'Groq')] },
      'key.thu': () => (lan++ === 0 ? new Promise((r) => (thaCu = r)) : { ok: true })
    })
  })
  await panel.select({ type: 'Tabs' }, 'key')
  // Không gọi panel.settled() khi lượt cũ còn bị giữ (settled chờ cả yêu cầu đang treo): đọc nhãn thẳng từ atom.
  const cu = panelModule.thuKey('a')
  await new Promise((r) => setTimeout(r, 20))
  const moi = panelModule.thuKey('a')
  for (let i = 0; i < 100 && !read(panelModule.thuKq)['a']?.ok; i++) await new Promise((r) => setTimeout(r, 10))
  assert.equal(read(panelModule.thuKq)['a']?.ok, true, 'lượt mới không đạt')
  thaCu({ ok: false, ma: 'luot_het' })
  await moi
  await cu
  await panel.settled()
  assert.ok(JSON.stringify(panel.tree()).includes('ĐẠT: key dùng được'), 'kết quả lượt cũ ghi đè nhãn của lượt mới')
})

test('NHẸ (xác nhận hẹp lần 4): nút xác nhận có 501 key → gửi thành lô đúng giới hạn của worker (500 + 1), báo đúng tổng; lô đầu không mang id của lô sau', async () => {
  const goi: string[][] = []
  // Bảng 501 dòng key vượt giới hạn vẽ của Orca (5000 nút): gọi thẳng hàm của nút với danh sách 501 id nút đại diện.
  const ids = Array.from({ length: 501 }, (_, i) => `k${String(i).padStart(4, '0')}`)
  panel = await mount(panelModule, {
    host: host({
      'key.ds': { khoa: null, keys: [DONG({ khoaGui: 'chua_xac_nhan_noi_nhan', daKiem: true })] },
      'chuoi.ds': { models: [], chuoi: {}, nha: [NHA_BANG('groq', 'Groq')] },
      // Như worker: quá 500 id thì từ chối cả lệnh.
      'key.xacNhanNoiNhan': (i: any) => (goi.push(i.ids), i.ids.length > 500 ? { ok: false, ma: 'khong_co' } : { ok: true, so: i.ids.length, boQua: 0, loiGhi: 0 })
    })
  })
  await panelModule.xacNhanTheoNha(NHA_BANG('groq', 'Groq'), ids)
  await panel.settled()
  assert.deepEqual(goi.map((x) => x.length), [500, 1])
  assert.deepEqual(goi[1], ['k0500'])
  assert.ok(JSON.stringify(panel.tree()).includes('Đã xác nhận 501 key Groq'), 'câu báo không theo tổng các lô')
})

test('NHẸ (xác nhận hẹp lần 5): lô thứ hai bị từ chối vì địa chỉ nhận đổi (501 và 1001 key) → dừng, không gọi tiếp; báo đúng số đã xác nhận, số chưa chạy và nguyên nhân thật, không quy thành lỗi ghi kho', async () => {
  for (const tong of [501, 1001]) {
    const goi: string[][] = []
    const ids = Array.from({ length: tong }, (_, i) => `k${String(i).padStart(4, '0')}`)
    panel?.unmount()
    panel = await mount(panelModule, {
      host: host({
        'key.ds': { khoa: null, keys: [DONG({ khoaGui: 'chua_xac_nhan_noi_nhan', daKiem: true })] },
        'chuoi.ds': { models: [], chuoi: {}, nha: [NHA_BANG('groq', 'Groq')] },
        'key.xacNhanNoiNhan': (i: any) => (goi.push(i.ids), goi.length === 2 ? { ok: false, ma: 'noi_nhan_lech' } : { ok: true, so: i.ids.length, boQua: 0, loiGhi: 0 })
      })
    })
    await panelModule.xacNhanTheoNha(NHA_BANG('groq', 'Groq'), ids)
    await panel.settled()
    assert.equal(goi.length, 2, `${tong}: vẫn gọi tiếp sau lô bị từ chối`)
    const cau = read(panelModule.thongBao)?.chu ?? ''
    assert.ok(cau.startsWith('Đã xác nhận 500 key Groq'), `${tong}: ${cau}`)
    assert.ok(cau.includes(`${tong - 500} key chưa được xác nhận vì bảng dừng giữa chừng: ${panelModule.MA_CHU.noi_nhan_lech}`), `${tong}: không nói nguyên nhân thật / số chưa chạy: ${cau}`)
    assert.equal(cau.includes('chưa ghi được vào kho bí mật'), false, `${tong}: quy lô bị từ chối thành lỗi ghi kho: ${cau}`)
  }
})

test('VỪA: đang lưu và kiểm (yêu cầu kiểm còn treo) mà gõ key mới → câu chờ cũ mất ngay; xong lượt cũ thì không còn câu chờ, kết quả lượt cũ báo ở đầu bảng', async () => {
  // Giữ «Kiểm và lưu» ở lượt gọi key.thu; trong lúc đó gõ ô key (không chờ: bảng đang giữ yêu cầu).
  let trongLuc = ''
  let daGo = false
  panel = await mount(panelModule, {
    host: host({
      'chuoi.ds': { models: [], chuoi: {}, nha: [NHA_BANG('openrouter', 'OpenRouter')] },
      'key.them': () => ({ ok: true, id: 'id-cu' }),
      'key.thu': async () => {
        void panel!.type({ label: 'Key' }, 'x'.repeat(20))
        await new Promise((r) => setTimeout(r, 50))
        trongLuc = JSON.stringify(panel!.tree())
        daGo = true
        return { ok: true }
      }
    })
  })
  await denBuocDan(panel, 'OpenRouter')
  await panel.type({ label: 'Key' }, 'sk-or-v1-' + keyGia())
  await panel.press({ type: 'Button', text: 'Kiểm và lưu' })
  await panel.settled()
  assert.ok(daGo)
  assert.equal(trongLuc.includes('Đang lưu và kiểm…'), false, 'sửa ô khi đang lưu vẫn còn câu chờ của lượt cũ')
  assert.ok(trongLuc.includes('Đang lưu và kiểm key trước đó'), 'không có dòng «đang xử lý» riêng')
  const s = JSON.stringify(panel.tree())
  assert.equal(s.includes('Đang lưu và kiểm'), false, 'câu chờ của lượt cũ còn sau khi xong')
  assert.ok(s.includes('Key bạn bấm «Kiểm và lưu» trước đó:'), 'kết quả lượt cũ bị mất')
})

test('NHẸ (kiểm mù Duet): hai lượt tải chồng nhau, lượt gửi TRƯỚC về SAU → bảng giữ danh sách của lượt gửi sau (key vừa xóa không hiện lại)', async () => {
  let lan = 0
  let thaCu: (() => void) | null = null
  panel = await mount(panelModule, {
    host: host({
      'key.ds': () => {
        const n = lan++
        // Lượt 1 (gửi trước) còn thấy key cũ và về muộn; lượt 0 và lượt 2 thấy danh sách đã xóa key.
        if (n === 1) return new Promise((r) => (thaCu = () => r({ khoa: null, keys: [DONG({ daKiem: true })] })))
        return { khoa: null, keys: [] }
      },
      'chuoi.ds': { models: [], chuoi: {}, nha: [NHA_BANG('groq', 'Groq')] }
    })
  })
  await panel.settled()
  void panel.post('keyApi.doi', { luc: 1 })
  for (let i = 0; i < 100 && !thaCu; i++) await new Promise((r) => setTimeout(r, 5))
  assert.ok(thaCu, 'phép thử suông: lượt tải thứ hai không gọi key.ds')
  void panel.post('keyApi.doi', { luc: 2 })
  for (let i = 0; i < 100 && lan < 3; i++) await new Promise((r) => setTimeout(r, 5))
  await new Promise((r) => setTimeout(r, 20))
  assert.equal(read(panelModule.keysAtom)?.keys.length, 0, 'phép thử suông: lượt gửi sau chưa vẽ')
  thaCu!()
  await new Promise((r) => setTimeout(r, 30))
  assert.equal(read(panelModule.keysAtom)?.keys.length, 0, 'danh sách của lượt tải cũ (về muộn) đè danh sách mới: key vừa xóa hiện lại')
})

test('NHẸ (gợi ý Duet): đang thử key thì nút «Thử key» của key đó bị khóa (không gửi lặp); thử xong thì mở lại', async () => {
  let soGoi = 0
  panel = await mount(panelModule, {
    host: host({
      'key.ds': { khoa: null, keys: [DONG({ daKiem: true }), DONG({ id: 'b', nhan: 'groq 2', che: '…efgh', daKiem: true })] },
      'chuoi.ds': { models: [], chuoi: {}, nha: [NHA_BANG('groq', 'Groq')] },
      'key.thu': () => (soGoi++, { ok: true })
    })
  })
  await panel.select({ type: 'Tabs' }, 'key')
  const nut = () => panel!.findAll({ type: 'Button', text: 'Thử key' }).map((b) => b.props.disabled === true)
  assert.deepEqual(nut(), [false, false], 'phép thử suông: nút «Thử key» khóa sẵn')
  // Trạng thái «đang thử» của key a (đúng như thuKey đặt lúc gửi; settled() không dùng được khi key.thu còn treo).
  set(panelModule.thuKq, { a: { ok: false, chu: 'đang thử…', dang: true } })
  await panel.rerender()
  assert.deepEqual(nut(), [true, false], 'đang thử mà nút «Thử key» của key đó vẫn bấm được (hay khóa nhầm key khác)')
  await panelModule.thuKey('a')
  await panel.settled()
  assert.deepEqual(nut(), [false, false], 'thử xong mà nút vẫn khóa')
  assert.equal(soGoi, 1)
})

test('kho bị khóa (bước 1 & 2): mọi nút chọn nhà (cả «Nên chọn» lẫn «Các nhà khác») và nút sang bước dán đều tắt, không hiện kiểu solid nổi bật; đối chứng khi kho mở thì bật', async () => {
  const hKhoa = () =>
    host({
      'cong.trangThai': { khoa: 'khong_bao_ve', dangNghe: false, diaChi: null, loi: null, coToken: false, congCaiDat: 3101, luotHomNay: 0, nganSach: { key: 500, nha: 1000, tong: 2000 }, conTong: 2000 },
      'key.ds': { khoa: 'khong_bao_ve', keys: [] },
      'chuoi.ds': CHUOI_MAU
    })
  panel = await mount(panelModule, { host: hKhoa() })
  assert.ok(panel.find({ type: 'Callout', text: /^Tạm chưa thêm được key/ }), 'thiếu chữ giải thích khi kho khóa')
  const nen = panel.findAll({ type: 'Button', text: /^Chọn / })
  assert.equal(nen.length, 3, 'phép thử suông: bước 1 phải có 3 nút «Nên chọn»')
  for (const b of nen) {
    assert.equal(b.disabled, true, `kho khóa mà «${b.text}» vẫn bấm được`)
    assert.equal(b.props.variant, 'outline', `kho khóa mà «${b.text}» vẫn hiện kiểu solid nổi bật`)
  }
  await panel.toggle({ type: 'Collapsible', label: /^Các nhà khác/ })
  const tatCa = panel.findAll({ type: 'Button', text: /^Chọn / })
  assert.ok(tatCa.length > 3, 'phép thử suông: không thấy nút trong «Các nhà khác»')
  for (const b of tatCa) assert.equal(b.disabled, true, `kho khóa mà «${b.text}» trong «Các nhà khác» vẫn bấm được`)
  // Bước 2 (persisted trước khi kho khóa): nút dẫn tới bước dán key cũng tắt.
  await panel.unmount()
  panel = await mount(panelModule, { host: hKhoa(), persisted: { plugin: { 'keyApi.themBuoc': 2, 'keyApi.themNha': 'groq' } } })
  assert.equal(panel.find({ type: 'Button', text: 'Đã chép key, sang bước dán' })?.disabled, true, 'kho khóa mà nút sang bước dán ở bước 2 vẫn bật')
  // Đối chứng: kho mở thì các nút chọn nhà bật (nhóm «Nên chọn» giữ kiểu solid) và nút sang bước dán ở bước 2 bật.
  await panel.unmount()
  panel = await mount(panelModule, { host: host({ 'key.ds': { khoa: null, keys: [] }, 'chuoi.ds': CHUOI_MAU }) })
  const nenMo = panel.findAll({ type: 'Button', text: /^Chọn / })
  assert.equal(nenMo.length, 3)
  for (const b of nenMo) {
    assert.equal(b.disabled, false, `đối chứng: kho mở mà «${b.text}» bị tắt`)
    assert.equal(b.props.variant, 'solid', `đối chứng: kho mở mà «${b.text}» mất kiểu solid`)
  }
  await panel.press({ type: 'Button', text: 'Chọn Groq' })
  assert.equal(panel.find({ type: 'Button', text: 'Đã chép key, sang bước dán' })?.disabled, false, 'đối chứng: kho mở mà nút sang bước dán bị tắt')
})

test('kho bị khóa (nhánh dự phòng congAtom): key.ds lỗi khi tải lại, cong.trangThai báo kho khóa thì nút chọn nhà vẫn tắt; đối chứng khi cả hai không khóa thì bật', async () => {
  let loiDs = false
  let khoaCong: string | null = null
  panel = await mount(panelModule, {
    host: host({
      'cong.trangThai': () => ({ khoa: khoaCong, dangNghe: !khoaCong, diaChi: khoaCong ? null : '127.0.0.1:3101', loi: null, coToken: !khoaCong, congCaiDat: 3101, luotHomNay: 0, nganSach: { key: 500, nha: 1000, tong: 2000 }, conTong: 2000 }),
      'key.ds': () => {
        if (loiDs) throw Object.assign(new Error('x'), { code: 'plugin_error' })
        return { khoa: null, keys: [] }
      },
      'chuoi.ds': CHUOI_MAU
    })
  })
  // Đối chứng: khi kho mở (cả key.ds và cong.trangThai đều không khóa), các nút chọn nhà bật và nhóm «Nên chọn» giữ solid.
  const nenMo = panel.findAll({ type: 'Button', text: /^Chọn / })
  assert.equal(nenMo.length, 3, 'phép thử suông: bước 1 phải có 3 nút «Nên chọn»')
  for (const b of nenMo) {
    assert.equal(b.disabled, false, `đối chứng: kho mở mà «${b.text}» bị tắt`)
    assert.equal(b.props.variant, 'solid', `đối chứng: kho mở mà «${b.text}» mất kiểu solid`)
  }
  // Lần tải lại sau: key.ds lỗi (keysAtom giữ bản cũ khoa: null), còn cong.trangThai báo kho khóa → nút chọn nhà phải tắt.
  loiDs = true
  khoaCong = 'khong_bao_ve'
  await panel.post('keyApi.doi', { luc: Date.now() })
  await panel.settled()
  assert.ok(panel.find({ type: 'Callout', text: /^Tạm chưa thêm được key/ }), 'key.ds lỗi mà cong.trangThai khóa: thiếu Callout giải thích')
  for (const b of panel.findAll({ type: 'Button', text: /^Chọn / })) {
    assert.equal(b.disabled, true, `key.ds lỗi, cong.trangThai báo kho khóa mà «${b.text}» vẫn bật`)
    assert.equal(b.props.variant, 'outline', `key.ds lỗi, cong.trangThai báo kho khóa mà «${b.text}» vẫn hiện solid`)
  }
})

test('bật quét khuyến mại ngay trong thẻ «Miễn phí»: nói trước đích mạng, bật gọi km.bat(true) và hiện kết quả/giờ kiểm; tắt gọi km.bat(false)', async () => {
  const moc = Date.UTC(2026, 11, 21, 7, 5, 0)
  panelModule.dongHoBang.now = () => moc
  const gio = panelModule.gioDungLai(moc, moc)
  let bat = false
  let locHien: TrangThaiLoc = trangThaiLocRong()
  const goi: unknown[] = []
  let kqTra: Record<string, unknown> = { ok: true, bat: true, soTinMoi: 2, luc: moc, locOk: true, locLyDo: null }
  panel = await mount(panelModule, {
    host: host(
      {
        'km.ds': () => ({ bat, tin: bat ? tin : [], loc: locHien }),
        'km.bat': (i: { bat: boolean }) => {
          goi.push(i)
          if (kqTra.ok === false) return kqTra
          bat = i.bat
          if (i.bat) locHien = { ...apBlocklist(trangThaiLocRong(), { ok: true, domains: ['xau.example'] }, moc), watch: { luc: moc, muc: [] } }
          return i.bat ? kqTra : { ok: true, bat: false }
        }
      },
      { 'keyApi.km.loc': trangThaiLocRong() }
    )
  })
  await panel.select({ type: 'Tabs' }, 'km')
  const ct = panel.find({ type: 'Switch', label: 'Tải tin khuyến mại' })
  assert.ok(ct, 'không thấy công tắc «Tải tin khuyến mại» ngay trong thẻ «Miễn phí»')
  assert.equal(panel.valueOf(ct), false)
  // Nói trước rõ sẽ gọi mạng tới đâu NGAY TRONG THẺ ĐANG MỞ (dùng find, không dùng JSON.stringify(tree) vốn chứa cả thẻ khác).
  const moTa = panel.find({ type: 'Text', text: /www\.youtube\.com.*RSS.*raw\.githubusercontent\.com.*3 kho danh sách/ })
  assert.ok(moTa, 'chưa nói trước đích mạng (www.youtube.com RSS, raw.githubusercontent.com 3 kho danh sách) ngay trong thẻ «Miễn phí»')
  // Bật công tắc → gọi km.bat(true) và hiện kết quả + giờ kiểm ngay.
  await panel.toggle(ct)
  assert.deepEqual(goi, [{ bat: true }])
  assert.equal(panel.valueOf({ type: 'Switch', label: 'Tải tin khuyến mại' }), true)
  const sauBat = JSON.stringify(panel.tree())
  assert.ok(sauBat.includes(gio) && sauBat.includes('2 tin mới') && sauBat.includes('đã xác minh'), `thiếu kết quả/giờ kiểm sau khi bật: ${sauBat}`)
  // Tắt công tắc → gọi km.bat(false) và báo đã tắt.
  await panel.toggle({ type: 'Switch', label: 'Tải tin khuyến mại' })
  assert.deepEqual(goi, [{ bat: true }, { bat: false }])
  assert.equal(panel.valueOf({ type: 'Switch', label: 'Tải tin khuyến mại' }), false)
  assert.ok(JSON.stringify(panel.tree()).includes('Đã tắt tải tin khuyến mại'))
  // Nhánh quét xong nhưng tải blocklist lỗi → báo cảnh báo rõ giờ kiểm và lý do.
  kqTra = { ok: true, bat: true, soTinMoi: 0, luc: moc, locOk: false, locLyDo: 'tai_loi' }
  await panel.toggle({ type: 'Switch', label: 'Tải tin khuyến mại' })
  const canhBao = JSON.stringify(panel.tree())
  assert.ok(canhBao.includes(gio) && canhBao.includes('chưa xác minh được danh sách trang xấu') && canhBao.includes('tải lỗi'))
  // Nhánh lỗi lưu cài đặt → báo lỗi tiếng Việt.
  kqTra = { ok: false, ma: 'cai_dat_loi' }
  await panel.toggle({ type: 'Switch', label: 'Tải tin khuyến mại' })
  assert.ok(JSON.stringify(panel.tree()).includes('Không lưu được cài đặt vào Orca'))
})

test('bật quét khuyến mại ở thẻ «Nâng cao», mục «Tin khuyến mại và chặn tên miền» cũng bật được và hiện giờ kiểm gần nhất', async () => {
  const moc = Date.UTC(2026, 11, 21, 8, 15, 0)
  panelModule.dongHoBang.now = () => moc
  const gio = panelModule.gioDungLai(moc, moc)
  const locCoGio: TrangThaiLoc = { ...apBlocklist(trangThaiLocRong(), { ok: true, domains: ['xau.example'] }, moc), watch: { luc: moc, muc: [] } }
  let bat = false
  const goi: unknown[] = []
  panel = await mount(panelModule, {
    host: host(
      {
        'km.ds': () => ({ bat, tin: [], loc: locCoGio }),
        'km.bat': (i: { bat: boolean }) => {
          goi.push(i)
          bat = i.bat
          return { ok: true, bat, soTinMoi: 1, luc: moc, locOk: true, locLyDo: null }
        }
      },
      { 'keyApi.km.loc': locCoGio }
    )
  })
  await moNangCao(panel, 'tin')
  const ct = panel.find({ type: 'Switch', label: 'Tải tin khuyến mại' })
  assert.ok(ct, 'thiếu công tắc «Tải tin khuyến mại» ở mục Tin khuyến mại')
  assert.equal(panel.valueOf(ct), false)
  const s = JSON.stringify(panel.tree())
  assert.ok(s.includes('www.youtube.com') && s.includes('raw.githubusercontent.com'))
  assert.ok(s.includes(`Lần kiểm gần nhất lúc ${gio}`), 'không hiện giờ kiểm gần nhất')
  await panel.toggle(ct)
  assert.deepEqual(goi, [{ bat: true }])
  assert.equal(panel.valueOf({ type: 'Switch', label: 'Tải tin khuyến mại' }), true)
})

test('D3 thẻ vàng giải thích 402 riêng với 403 cả khi chưa kiểm', async () => {
  const den = NOW + 300_000
  const k = { id: 'a', nha: 'groq', nhan: 'a', che: '…wxyz', bat: true, them: NOW, luot: 1, maLoi: 'model_402', nghiModel402: { so: 2, den }, thuDuoc: true } as any
  const cau = `2 model đòi nạp tiền với key này, thử lại lúc ${panelModule.gioDungLai(den)}. Nếu model nào cũng vậy thì key đã hết tiền.`
  const mau = panelModule.mauKey(k)
  assert.deepEqual([mau.nhom, mau.chu, mau.them], ['vang', 'Dùng được', cau])
  for (const daKiem of [true, false]) {
    const m = panelModule.mauKey({ ...k, daKiem, nghiModel: { so: 1, den } })
    assert.equal(m.chu, daKiem ? 'Dùng được' : 'Chưa kiểm')
    assert.ok(m.them?.includes(cau) && m.them.includes('1 model bị cấm'))
  }
  panel = await mount(panelModule, { host: host({ 'key.ds': { khoa: null, keys: [{ ...k, maLoi: 'yeu_cau_sai' }] } }) })
  await panel.toggle({ type: 'Collapsible', label: 'Xem chi tiết — a …wxyz' })
  const s = JSON.stringify(panel.tree())
  assert.ok(s.includes('Lỗi gần nhất: Nhà cung cấp không nhận yêu cầu này (model đã ngừng, nội dung quá dài hoặc sai định dạng).'))
})

test('D3 mọi model 402 báo đỏ, hết nghỉ chờ thử lại, còn model thì dùng được', async () => {
  const k = { ...keyDo('a'), nghiVi: null, nghiDen: null, maLoi: 'model_402', daKiem: true, nghiModel402: { so: 2, den: NOW + 300_000 }, hetMoiModel402: true } as any
  const c = { khoa: null, dangNghe: true, coToken: true } as any
  const ds = { khoa: null, keys: [k] }
  const mau = () => panelModule.mauKey(k)
  const tong = () => panelModule.cauTong(ds, c)!.tone
  const ngay = () => panelModule.kiemNhanh(ds, c)[0].ok
  assert.deepEqual([mau().nhom, mau().chu, tong(), ngay()], ['do', 'Cần nạp tiền', 'danger', false])
  panel = await mount(panelModule, { host: host({ 'key.ds': ds }) })
  assert.ok(JSON.stringify(panel.tree()).includes('Mở trang của nhà cung cấp'))
  k.hetMoiModel402 = false
  assert.deepEqual([mau().chu, tong(), ngay()], ['Dùng được', 'success', true])
  k.choModel402 = true
  k.den402 = NOW + 420_000
  assert.deepEqual([mau().nhom, mau().chu, tong(), ngay()], ['vang', 'Chờ thử lại', 'warning', false])
  const cau = () => panelModule.cauTong(ds, c)!.phu!
  assert.ok(cau().includes('hết giờ nghỉ thì lượt sau sẽ thử lại'))
  assert.ok(cau().includes('Sớm nhất lúc '))
  assert.ok(mau().them!.includes(`sớm nhất lúc ${panelModule.gioDungLai(k.den402)}`))
  // Một model đã hết nghỉ (nghiModel402 vẫn còn model khác): thử được ngay, không hẹn giờ.
  k.den402 = null
  assert.ok(!cau().includes('Sớm nhất lúc '))
  assert.ok(mau().them!.includes('thử lại được ngay') && !mau().them!.includes('sớm nhất'))
  // Đã đỏ thì cờ «chờ thử lại» lọt vào cũng không hạ câu tổng xuống vàng.
  k.hetMoiModel402 = true
  assert.deepEqual([mau().nhom, tong()], ['do', 'danger'])
  k.hetMoiModel402 = false
  k.choModel402 = false
  k.cham90 = true
  assert.equal(mau().chu, 'Gần hết lượt')
  assert.ok(mau().them?.includes('2 model đòi nạp tiền'))
  k.nghiModel402 = null
  assert.deepEqual([mau().chu, tong(), ngay()], ['Chờ thử lại', 'warning', false])
})
