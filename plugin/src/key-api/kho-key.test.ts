// Phép thử kho key, lọc panel, token nội bộ, worker Key API (THIET-KE.md §5, §6.2, §7). Key/token giả.
import { execFileSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import * as net from 'node:net'
import { afterEach, assert, mockHost, mountWorker, test, type TestWorker } from 'orca/testing'
import { BoChe, maskKey } from './che'
import { taoGhiCred } from './cred'
import { kiemNhan, KhoKey, tokenMoi, type GhiCred } from './kho-key'
import { cho, choiceOk, goiCong, keyGia, mayGia, traJson, donDep, khoKeyThu } from './thu-chung'
import { congHienTai, kichHoatKeyApi, tatKeyApi, type TuyChonKeyApi } from './worker-key'

afterEach(async () => {
  await tatKeyApi()
  await donDep()
})

const CAP = ['storage:own', 'settings:own', 'secrets:own'].map((kind) => kind)

/** Cred giả: ghi lại lệnh (không đụng Credential Manager thật). */
function credGia() {
  const ghi: { lenh: string; token?: string }[] = []
  const fn: GhiCred = async (lenh, token) => {
    ghi.push({ lenh, token })
    return true
  }
  return { fn, ghi }
}

async function dungWorker(o: { protection?: unknown; tc?: TuyChonKeyApi; secrets?: Record<string, string> } = {}): Promise<{ w: TestWorker; cred: ReturnType<typeof credGia> }> {
  const cred = credGia()
  const host = mockHost({
    capabilities: CAP,
    results: { 'secrets.protection': o.protection ?? { status: 'os-keyring' } },
    settings: { taiTinKhuyenMai: false, congKeyApi: 3101 },
    secrets: o.secrets
  })
  let p: Promise<void> = Promise.resolve()
  const w = await mountWorker({ default: (orca: any) => void (p = kichHoatKeyApi(orca, { cong: 0, ghiCred: cred.fn, ...o.tc })), deactivate: tatKeyApi } as any, { host })
  await p
  return { w, cred }
}
const KEY_PANEL = { panel: 'key-api' }

test('maskKey: key 40 ký tự chỉ lộ 4 ký tự cuối; key 12 ký tự ra ****', () => {
  const k = keyGia()
  assert.equal(maskKey(k), '…' + k.slice(-4))
  assert.equal(maskKey(k).includes(k.slice(0, 4)), false)
  assert.equal(maskKey('abcdefghijkl'), '****')
})

test('protection: thiếu phương thức, ném lỗi, hay khác os-keyring: key.them từ chối, không ghi kho', async () => {
  for (const [ten, host] of [
    ['thieu_api', { has: () => false, call: async () => ({ status: 'os-keyring' }) }],
    ['loi_goi', { has: () => true, call: async () => Promise.reject(new Error('x')) }],
    ['khong_bao_ve', { has: () => true, call: async () => ({ status: 'unavailable' }) }]
  ] as const) {
    const ghi: string[] = []
    const kho = khoKeyThu(
      { host, secrets: { get: async () => null, set: async (k) => void ghi.push(k), delete: async () => {} }, storage: { get: async () => null, set: async () => {} } },
      new BoChe(),
      credGia().fn
    )
    const kq = await kho.them({ nha: 'groq', nhan: 'thu', khoa: keyGia() })
    assert.deepEqual(kq, { ok: false, ma: 'kho_khoa' }, ten)
    assert.equal((kho.baoVe as { lyDo: string }).lyDo, ten)
    assert.deepEqual(ghi, [])
    assert.deepEqual(await kho.doiToken(), { ok: false, ma: 'kho_khoa' })
    assert.equal(kho.token, null)
  }
})

test('worker: protection = unavailable thì cổng KHÔNG listen và bảng thấy lý do khóa', async () => {
  const { w } = await dungWorker({ protection: { status: 'unavailable' } })
  try {
    // So `=== null`, không đưa cả đối tượng cổng vào assert: trượt thì node in toàn bộ cổng (máy chủ, socket) làm thông
    // báo, tốn bộ nhớ tới mức runner CI hết bộ nhớ (ca cố ý sai «protection: bỏ nhánh status», CI 20/12/2026).
    assert.equal(congHienTai() === null, true, 'cổng đang chạy')
    const tt = await w.request('cong.trangThai', undefined, KEY_PANEL)
    assert.equal(tt.khoa, 'khong_bao_ve')
    assert.equal(tt.dangNghe, false)
    const kq = await w.request('key.them', { nha: 'groq', noiNhan: 'https://api.groq.com', xacNhanKey: 'https://api.groq.com', nhan: 'a', khoa: keyGia() }, KEY_PANEL)
    assert.equal(kq.ma, 'kho_khoa')
  } finally {
    await w.deactivate()
  }
})

test('panel phien-cache gọi key.ds, key.them, cong.doiToken: bị từ chối', async () => {
  const { w } = await dungWorker()
  try {
    for (const [ten, input] of [
      ['key.ds', undefined],
      ['key.them', { nha: 'groq', noiNhan: 'https://api.groq.com', xacNhanKey: 'https://api.groq.com', nhan: 'a', khoa: keyGia() }],
      ['cong.doiToken', undefined],
      ['km.kiem', {}]
    ] as const) {
      await assert.rejects((w.request as any)(ten, input, { panel: 'phien-cache' }), (e: unknown) => (e as { code?: string }).code === 'not_permitted')
      await assert.rejects((w.request as any)(ten, input), (e: unknown) => (e as { code?: string }).code === 'not_permitted')
    }
    const d = w.host.data()
    assert.deepEqual(Object.keys(d.secrets), [])
  } finally {
    await w.deactivate()
  }
})

test('thêm key: key.ds chỉ trả bản che; log, storage, bài đăng panel không chứa key', async () => {
  const { w } = await dungWorker()
  const k = keyGia()
  try {
    const kq = await w.request('key.them', { nha: 'groq', noiNhan: 'https://api.groq.com', xacNhanKey: 'https://api.groq.com', nhan: 'Groq chính', khoa: k }, KEY_PANEL)
    // `id`: mã dòng key vừa lưu (bảng «Kiểm và lưu» gọi key.thu trên đúng key này), không phải key.
    assert.deepEqual(Object.keys(kq).sort(), ['id', 'ok'])
    assert.equal(kq.ok, true)
    const ds = await w.request('key.ds', undefined, KEY_PANEL)
    assert.deepEqual(ds.keys.map((x: { id: string }) => x.id), [(kq as { id: string }).id], 'id trả về không phải id của dòng key vừa lưu')
    assert.equal(String((kq as { id: string }).id).includes(k.slice(0, 8)), false)
    assert.equal(ds.keys.length, 1)
    assert.equal(ds.keys[0].che, '…' + k.slice(-4))
    const toanBo = JSON.stringify(ds) + JSON.stringify(w.host.data().storage) + JSON.stringify(w.logs) + JSON.stringify(w.posts) + JSON.stringify(await w.request('cong.trangThai', undefined, KEY_PANEL))
    assert.equal(toanBo.includes(k), false)
    // Chỉ kho bí mật giữ key đầy đủ.
    assert.ok(Object.values(w.host.data().secrets).includes(k))
  } finally {
    await w.deactivate()
  }
})

test('nhãn: từ chối nhãn chứa phần ≥ 8 ký tự của key, chuỗi liền ≥ 16, ký tự lạ', () => {
  const k = keyGia()
  const che = new BoChe()
  assert.equal(kiemNhan('Groq chính', k, che), null)
  assert.equal(kiemNhan('nhan ' + k.slice(5, 13), k, che), 'nhan_giong_key')
  assert.equal(kiemNhan('abcdefgh12345678', k, che), 'nhan_giong_key')
  assert.equal(kiemNhan('a<b>', k, che), 'nhan_sai')
  assert.equal(kiemNhan('', k, che), 'nhan_sai')
})

test('key.them lỗi (nhãn giống key): thông điệp chỉ là mã, không chứa key; kho không ghi', async () => {
  const { w } = await dungWorker()
  const k = keyGia()
  try {
    const kq = await w.request('key.them', { nha: 'groq', noiNhan: 'https://api.groq.com', xacNhanKey: 'https://api.groq.com', nhan: k.slice(0, 20), khoa: k }, KEY_PANEL)
    assert.deepEqual(kq, { ok: false, ma: 'nhan_giong_key' })
    assert.equal(JSON.stringify(kq).includes(k.slice(0, 8)), false)
    assert.deepEqual(Object.keys(w.host.data().secrets), [])
  } finally {
    await w.deactivate()
  }
})

test('handler ném lỗi có token trong thông điệp: panel chỉ nhận mã', async () => {
  let token = ''
  const { w } = await dungWorker({
    tc: {
      ghiCred: async (_l, t) => {
        token = t ?? ''
        throw new Error(`hỏng ${t}`)
      }
    }
  })
  try {
    const kq = await w.request('cong.doiToken', undefined, KEY_PANEL)
    assert.deepEqual(kq, { ok: false, ma: 'loi_noi_bo' })
    assert.ok(token.length > 30)
    assert.equal(JSON.stringify(w.logs).includes(token), false)
  } finally {
    await w.deactivate()
  }
})

test('đổi token: ghi cả Credential Manager (qua hàm cred) và kho; token cũ 401 ngay; thu hồi: 401 mọi yêu cầu', async () => {
  const A = await mayGia((_q, r) => traJson(r, 200, choiceOk()))
  const { w, cred } = await dungWorker({ tc: { baseThu: { groq: A.url }, dichThem: [A.url] } })
  try {
    await w.request('key.them', { nha: 'groq', noiNhan: 'https://api.groq.com', xacNhanKey: 'https://api.groq.com', nhan: 'a', khoa: keyGia() }, KEY_PANEL)
    await w.request('model.dat', { dich: 'groq/m', bat: true }, KEY_PANEL)
    assert.deepEqual(await w.request('cong.doiToken', undefined, KEY_PANEL), { ok: true })
    const t1 = w.host.data().secrets['cong.token'] as string
    assert.equal(cred.ghi.at(-1)?.token, t1)
    const port = congHienTai()!.diaChi!.port
    const chat = { model: 'groq/m', messages: [{ role: 'user', content: 'x' }] }
    assert.equal((await goiCong({ port, token: { gia: t1 } }, { body: chat })).status, 200)
    await w.request('cong.doiToken', undefined, KEY_PANEL)
    const t2 = w.host.data().secrets['cong.token'] as string
    assert.notEqual(t1, t2)
    assert.equal((await goiCong({ port, token: { gia: t1 } }, { body: chat })).status, 401)
    assert.equal((await goiCong({ port, token: { gia: t2 } }, { body: chat })).status, 200)
    assert.deepEqual(await w.request('cong.thuHoi', undefined, KEY_PANEL), { ok: true })
    assert.equal(cred.ghi.at(-1)?.lenh, 'xoa')
    assert.equal(w.host.data().secrets['cong.token'], undefined)
    assert.equal((await goiCong({ port, token: { gia: t2 } }, { body: chat })).status, 401)
    assert.equal(A.nhan.length, 2)
  } finally {
    await w.deactivate()
    await A.dong()
  }
})

test('key.thu: chuyển hướng 307 sang máy 2 → chuyen_huong, máy 2 nhận 0', async () => {
  const M2 = await mayGia((_q, r) => traJson(r, 200, {}))
  const M1 = await mayGia((_q, r) => {
    r.writeHead(307, { Location: `${M2.url}/models` })
    r.end()
  })
  const { w } = await dungWorker({ tc: { baseThu: { groq: M1.url }, dichThem: [M1.url] } })
  try {
    await w.request('key.them', { nha: 'groq', noiNhan: 'https://api.groq.com', xacNhanKey: 'https://api.groq.com', nhan: 'a', khoa: keyGia() }, KEY_PANEL)
    const id = (await w.request('key.ds', undefined, KEY_PANEL)).keys[0].id
    assert.deepEqual(await w.request('key.thu', { id }, KEY_PANEL), { ok: false, ma: 'chuyen_huong' })
    assert.equal(M1.nhan.length, 1)
    assert.equal(M2.nhan.length, 0)
  } finally {
    await w.deactivate()
    await M1.dong()
    await M2.dong()
  }
})

test('chuỗi mặc định: một nhà duy nhất (OpenRouter), dự phòng tắt', async () => {
  const { w } = await dungWorker()
  try {
    const ch = await w.request('chuoi.ds', undefined, KEY_PANEL)
    assert.deepEqual(Object.keys(ch.chuoi).sort(), ['doc-dai', 'mac-dinh', 'tieng-viet', 'viet-ma'])
    for (const c of Object.values(ch.chuoi) as any[]) assert.equal(c.nhomDuPhong, null)
    assert.ok(ch.chuoi['mac-dinh'].dich.length >= 2, 'mac-dinh chỉ có một model: không xoay được')
    assert.equal(ch.chuoi['mac-dinh'].nhomDuPhong, null)
    assert.ok(ch.chuoi['mac-dinh'].dich.every((d) => d.startsWith('openrouter/')))
    assert.equal(ch.nha.find((n) => n.id === 'openrouter')?.trungGian, true)
    assert.deepEqual(await w.request('chuoi.dat', { ten: 'x', dich: ['la/khong-co'], nhomDuPhong: null }, KEY_PANEL), { ok: false, ma: 'dich_sai' })
  } finally {
    await w.deactivate()
  }
})

test('deactivate: cổng đóng, nối lại bị từ chối', async () => {
  const { w } = await dungWorker()
  const port = congHienTai()!.diaChi!.port
  await w.deactivate()
  await cho(20)
  assert.equal(congHienTai() === null, true, 'cổng đang chạy')
  const noi = await new Promise<boolean>((ok) => {
    const s = net.connect(port, '127.0.0.1', () => {
      s.destroy()
      ok(true)
    })
    s.on('error', () => ok(false))
  })
  assert.equal(noi, false)
})

test('token mới: 32 byte ngẫu nhiên, base64url 43 ký tự', () => {
  const a = tokenMoi()
  assert.match(a, /^[A-Za-z0-9_-]{43}$/)
  assert.notEqual(a, tokenMoi())
})

test('Credential Manager thật (target thử riêng, token giả): ghi qua stdin rồi xóa', async () => {
  if (process.platform !== 'win32') return
  const target = `phien-cache-cong-thu-${randomBytes(4).toString('hex')}`
  const cred = taoGhiCred(target)
  const co = () => {
    try {
      return new RegExp(`Target:.*${target}`).test(execFileSync('cmdkey', [`/list:${target}`], { encoding: 'utf8', windowsHide: true }))
    } catch {
      return false
    }
  }
  try {
    assert.equal(await cred('ghi', tokenMoi()), true)
    assert.equal(co(), true)
    assert.equal(await cred('ghi', 'ngan'), false, 'token sai mẫu phải bị từ chối')
  } finally {
    assert.equal(await cred('xoa'), true)
  }
  assert.equal(co(), false)
})
