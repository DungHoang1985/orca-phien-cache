// Phép thử cho các điểm Codex kiểm mù vòng 1 (PR #6 tại 1c43bc6e, 17/12/2026). Mỗi phép thử được viết
// và chạy TRƯỚC khi sửa (phải trượt), rồi mới sửa mã. Số điểm ghi trong tên phép thử.
import { readFileSync } from 'node:fs'
import * as http from 'node:http'
import * as path from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, assert, mockHost, mountWorker, test, type TestWorker } from 'orca/testing'
import { BoChe } from './che'
import { KhoKey, type GhiCred } from './kho-key'
import { KhuyenMai, KM_URL } from './khuyen-mai'
import { cho, choiceOk, dungCong, donDep, goiCong, keyCua, keyGia, maLoiCua, mayGia, traJson, khoKeyThu } from './thu-chung'
import { congHienTai, kichHoatKeyApi, tatKeyApi, type TuyChonKeyApi } from './worker-key'

afterEach(async () => {
  await tatKeyApi()
  await donDep()
})

const KEY_PANEL = { panel: 'key-api' }
const M = 'groq/m'
const chat = (model = M, them: Record<string, unknown> = {}) => ({ model, messages: [{ role: 'user', content: 'hỏi' }], ...them })

function credGia() {
  const ghi: { lenh: string; token?: string }[] = []
  const fn: GhiCred = async (lenh, token) => {
    ghi.push({ lenh, token })
    return true
  }
  return { fn, ghi }
}

async function dungWorker(o: { tc?: TuyChonKeyApi; host?: ReturnType<typeof mockHost>; storage?: Record<string, unknown> } = {}) {
  const host =
    o.host ??
    mockHost({
      capabilities: ['storage:own', 'settings:own', 'secrets:own'],
      results: { 'secrets.protection': { status: 'os-keyring' } },
      settings: { taiTinKhuyenMai: false, congKeyApi: 3101 },
      storage: o.storage as any
    })
  let p: Promise<void> = Promise.resolve()
  let orcaThu: any
  const w = await mountWorker(
    {
      default: (orca: any) => {
        orcaThu = orca
        p = kichHoatKeyApi(orca, { cong: 0, ghiCred: credGia().fn, ...o.tc })
      },
      deactivate: tatKeyApi
    } as any,
    { host }
  )
  await p
  return { w, host, orca: orcaThu }
}

// ---------- điểm 1: key lọt qua trường dự án / tên model ----------

test('điểm 1: dự án chứa key (hay phần ≥ 8 ký tự của key) bị từ chối; key.ds và storage không chứa key', async () => {
  const { w } = await dungWorker()
  const k = keyGia().slice(0, 30)
  for (const duAn of [k, 'x' + k.slice(3, 12)]) {
    const kq = await w.request('key.them', { nha: 'groq', noiNhan: 'https://api.groq.com', xacNhanKey: 'https://api.groq.com', nhan: 'nhan', khoa: k, duAn }, KEY_PANEL)
    // Đúng mã của lớp kiểm nhập (KhoGhi cũng chặn lúc ghi, nhưng mỗi lớp có phép kiểm riêng).
    assert.deepEqual(kq, { ok: false, ma: 'du_an_giong_key' }, duAn)
  }
  const toanBo = JSON.stringify(await w.request('key.ds', undefined, KEY_PANEL)) + JSON.stringify(w.host.data().storage)
  assert.equal(toanBo.includes(k), false)
})

test('điểm 1: tên model chứa key (mới hay đã lưu) bị từ chối và không hiện ở /v1/models, chuoi.ds', async () => {
  const k = keyGia()
  const A = await mayGia((_q, r) => traJson(r, 200, choiceOk()))
  const k2 = keyGia()
  const { w } = await dungWorker({ tc: { baseThu: { groq: A.url }, dichThem: [A.url] }, storage: { 'keyApi.models': { [`groq/${k2}`]: true, 'groq/m': true } } })
  // Tên model đã lưu chứa key k2: k2 không được nhận (lần 5; trước đây nhận rồi lọc bảng model).
  assert.deepEqual(await w.request('key.them', { nha: 'groq', noiNhan: 'https://api.groq.com', xacNhanKey: 'https://api.groq.com', nhan: 'a', khoa: k2 }, KEY_PANEL), { ok: false, ma: 'key_trung_du_lieu' })
  assert.equal((await w.request('key.them', { nha: 'groq', noiNhan: 'https://api.groq.com', xacNhanKey: 'https://api.groq.com', nhan: 'a', khoa: k }, KEY_PANEL)).ok, true)
  const kq = await w.request('model.dat', { dich: `groq/x${k.slice(4, 20)}`, bat: true }, KEY_PANEL)
  assert.equal(kq.ok, false)
  await w.request('cong.doiToken', undefined, KEY_PANEL)
  const token = w.host.data().secrets['cong.token'] as string
  const port = congHienTai()!.diaChi!.port
  const ds = await goiCong({ port, token: { gia: token } }, { path: '/v1/models' })
  assert.equal(ds.body.includes(k), false)
  assert.equal(JSON.stringify(await w.request('chuoi.ds', undefined, KEY_PANEL)).includes(k), false)
  assert.equal(JSON.stringify(w.host.data().storage).includes(k), false)
})

test('điểm 1: metadata đã lưu từ trước chứa key (dữ liệu cũ): nạp lại thì dọn khỏi storage và key.ds', async () => {
  const k = keyGia()
  const { w } = await dungWorker({
    storage: { 'keyApi.keys': [{ id: 'a1', nha: 'groq', nhan: 'ok', duoi: k.slice(-4), bat: true, them: 1, duAn: k.slice(0, 30) }] }
  })
  await w.deactivate()
  const { w: w2 } = await dungWorker({
    host: mockHost({
      capabilities: ['storage:own', 'settings:own', 'secrets:own'],
      results: { 'secrets.protection': { status: 'os-keyring' } },
      settings: { taiTinKhuyenMai: false },
      storage: { 'keyApi.keys': [{ id: 'a1a1a1a1a1a1', nha: 'groq', nhan: 'ok', duoi: k.slice(-4), bat: true, them: 1, duAn: k.slice(0, 30) }] } as any,
      secrets: { 'key.a1a1a1a1a1a1': k }
    })
  })
  assert.equal(JSON.stringify(await w2.request('key.ds', undefined, KEY_PANEL)).includes(k.slice(0, 30)), false)
  assert.equal(JSON.stringify(w2.host.data().storage).includes(k.slice(0, 30)), false)
})

// ---------- bộ dò mọi lệnh bảng (chặn tĩnh lớp lỗi «key lọt qua trường tự nhập», gặp lần 2) ----------

/** Mẫu đầu vào của MỌI lệnh trong giao-thuc.ts. Thêm lệnh mới mà quên mẫu thì phép kiểm trượt. */
const MAU_DAU_VAO: Record<string, (k: string) => unknown> = {
  'key.ds': () => undefined,
  'key.them': (k) => ({ nha: 'cloudflare', nhan: k, khoa: k, duAn: k, taiKhoan: k, noiNhan: k, urlNhan: k, xacNhanKey: k }),
  'key.xoa': (k) => ({ id: k }),
  'key.bat': (k) => ({ id: k, bat: true }),
  'key.thu': (k) => ({ id: k }),
  'key.xacNhanNoiNhan': (k) => ({ nha: k, noiNhan: k, urlNhan: k, ids: [k] }),
  'key.gioiHan': (k) => ({ id: k, gioiHanNgay: 5 }),
  'chuoi.ds': () => undefined,
  'chuoi.dat': (k) => ({ ten: k.slice(0, 20).toLowerCase(), dich: [`groq/${k}`], nhomDuPhong: null }),
  'model.dat': (k) => ({ dich: `groq/${k}`, bat: true }),
  'cong.trangThai': () => undefined,
  'huongDan.chep': (k) => ({ muc: k }),
  'cong.doiToken': () => undefined,
  'cong.thuHoi': () => undefined,
  'cong.nganSach': () => ({ key: 1, nha: 1, tong: 1 }),
  'km.ds': () => undefined,
  'km.bat': (k) => ({ bat: k }),
  'km.kiem': () => ({}),
  'km.daXem': (k) => ({ id: k }),
  'km.goChan': (k) => ({ domain: `${k.slice(0, 20).toLowerCase()}.com` }),
  'nha.them': (k) => ({ ten: k.slice(0, 20), baseUrl: `https://api.${k.slice(0, 20).toLowerCase()}.com/${k}/v1`, linkKey: `https://x.com/${k}` }),
  'nha.xacNhan': (k) => ({ id: `khac-${k.slice(0, 20).toLowerCase()}` }),
  'nha.xoa': (k) => ({ id: k })
}

test('mọi lệnh bảng: đưa key đã lưu vào mọi trường chữ → không lệnh nào trả, lưu hay ghi log key', async () => {
  const s = readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), 'giao-thuc.ts'), 'utf8')
  const ten = [...s.slice(s.indexOf('interface PluginRequests'), s.indexOf('interface PluginPanelEvents')).matchAll(/^\s{4}'([a-zA-Z.]+)':/gm)].map((m) => m[1])
  assert.deepEqual([...ten].sort(), Object.keys(MAU_DAU_VAO).sort(), 'lệnh mới phải có mẫu dò')
  const { w } = await dungWorker()
  const k = keyGia().slice(0, 32)
  await w.request('key.them', { nha: 'groq', noiNhan: 'https://api.groq.com', xacNhanKey: 'https://api.groq.com', nhan: 'a', khoa: k }, KEY_PANEL)
  const ra: unknown[] = []
  for (const t of ten) ra.push(await (w.request as any)(t, MAU_DAU_VAO[t](k), KEY_PANEL).catch((e: unknown) => ({ code: (e as { code?: string }).code })))
  for (const t of ten) ra.push(await (w.request as any)(t, undefined, KEY_PANEL).catch(() => null))
  const toanBo = JSON.stringify(ra) + JSON.stringify(w.host.data().storage) + JSON.stringify(w.logs) + JSON.stringify(w.posts)
  for (let i = 0; i + 8 <= k.length; i += 4) assert.equal(toanBo.includes(k.slice(i, i + 8)), false, `lọt phần ${i}`)
})

// ---------- điểm 2: ghép lại key từ SSE sau finish_reason ----------

test('điểm 2: delta sau finish_reason của cùng index bị từ chối; khách không ghép lại được key', async () => {
  const k1 = keyCua('groq', 'k1')
  const ev = (o: unknown) => `data: ${JSON.stringify(o)}\n\n`
  const A = await mayGia((_q, r) => {
    r.writeHead(200, { 'Content-Type': 'text/event-stream' })
    r.end(
      ev({ choices: [{ index: 0, delta: { content: k1.khoa.slice(0, 20) }, finish_reason: 'stop' }] }) +
        ev({ choices: [{ index: 0, delta: { content: k1.khoa.slice(20) } }] }) +
        ev({ choices: [{ index: 0, delta: { tool_calls: [{ index: 0, function: { arguments: k1.khoa.slice(20) } }] } }] }) +
        ev({ choices: [], usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 } }) +
        'data: [DONE]\n\n'
    )
  })
  const b = await dungCong({ baseUrl: { groq: A.url }, keys: [k1], models: [M] })
  const t = await goiCong(b, { body: chat(M, { stream: true }) })
  const ghep = t.body
    .split('\n\n')
    .filter((x) => x.startsWith('data: {'))
    .map((x) => JSON.stringify(JSON.parse(x.slice(6))))
    .join('')
    .replace(/[^A-Za-z0-9]/g, '')
  assert.equal(ghep.includes(k1.khoa), false)
  assert.equal(t.body.includes(k1.khoa.slice(20)), false)
  await b.dong()
  await A.dong()
})

test('điểm 2 (che mảnh, lần 5): key chia mảnh 7 ký tự, có finish_reason giữa chừng: khách không nhận mảnh 8 ký tự nào', async () => {
  const k1 = keyCua('groq', 'k1')
  const ev = (o: unknown) => `data: ${JSON.stringify(o)}\n\n`
  const A = await mayGia((_q, r) => {
    r.writeHead(200, { 'Content-Type': 'text/event-stream' })
    r.end(ev({ choices: [{ index: 0, delta: { content: k1.khoa.slice(0, 7) }, finish_reason: 'stop' }] }) + ev({ choices: [{ index: 0, delta: { content: k1.khoa.slice(7, 14) } }] }) + 'data: [DONE]\n\n')
  })
  const b = await dungCong({ baseUrl: { groq: A.url }, keys: [k1], models: [M] })
  try {
    const t = await goiCong(b, { body: chat(M, { stream: true }) })
    const chu = t.body
      .split('\n\n')
      .filter((x) => x.startsWith('data: {'))
      .map((x) => (JSON.parse(x.slice(6)).choices ?? []).map((c: { delta?: { content?: string } }) => c.delta?.content ?? '').join(''))
      .join('')
    for (let i = 0; i + 8 <= 14; i++) assert.equal(chu.toLowerCase().includes(k1.khoa.slice(i, i + 8).toLowerCase()), false, chu)
  } finally {
    await b.dong()
    await A.dong()
  }
})

test('điểm 2: chunk usage không có choice sau finish_reason vẫn được nhận', async () => {
  const A = await mayGia((_q, r) => {
    r.writeHead(200, { 'Content-Type': 'text/event-stream' })
    r.end(
      `data: ${JSON.stringify({ choices: [{ index: 0, delta: { content: 'xin chào' }, finish_reason: 'stop' }] })}\n\n` +
        `data: ${JSON.stringify({ choices: [], usage: { prompt_tokens: 1, completion_tokens: 2, total_tokens: 3 } })}\n\ndata: [DONE]\n\n`
    )
  })
  const b = await dungCong({ baseUrl: { groq: A.url }, keys: [keyCua('groq', 'k1')], models: [M] })
  const t = await goiCong(b, { body: chat(M, { stream: true }) })
  assert.match(t.body, /"total_tokens":3/)
  assert.match(t.body, /data: \[DONE\]\n\n$/)
})

// ---------- điểm 3: thu hồi bị lệnh đổi token đang chờ ghi đè ----------

test('điểm 3: đổi token đang chờ Credential Manager, thu hồi xen vào: token cuối cùng là null, kho và cred đều đã xóa', async () => {
  let tha: (v: boolean) => void = () => {}
  const lenh: string[] = []
  const ghiCred: GhiCred = (l) => {
    lenh.push(l)
    if (l === 'ghi') return new Promise<boolean>((ok) => (tha = ok))
    return Promise.resolve(true)
  }
  const bm = new Map<string, string>([['cong.token', 'token-cu-' + keyGia()]])
  const kho = khoKeyThu(
    {
      host: { has: () => true, call: async () => ({ status: 'os-keyring' }) },
      secrets: { get: async (k) => bm.get(k) ?? null, set: async (k, v) => void bm.set(k, v), delete: async (k) => void bm.delete(k) },
      storage: { get: async () => null, set: async () => {} }
    },
    new BoChe(),
    ghiCred
  )
  await kho.nap()
  assert.ok(kho.token, 'có token cũ trước khi thử')
  const doi = kho.doiToken()
  await cho(10)
  const thu = kho.thuHoi()
  assert.equal(kho.token, null, 'khóa xác thực ngay khi yêu cầu thu hồi đến')
  tha(true)
  await doi
  const kq = await thu
  assert.equal(kq.ok, true)
  assert.equal(kho.token, null)
  assert.equal(bm.has('cong.token'), false)
  assert.equal(lenh.at(-1), 'xoa')
})

// ---------- điểm 5: mất ngân sách đã tiêu khi tắt/bật lại ----------

test('điểm 5: ngân sách tổng 1, tắt rồi bật lại worker trước 10 giây: lần gọi sau vẫn het_ngan_sach, máy giả nhận 1', async () => {
  const A = await mayGia((_q, r) => traJson(r, 200, choiceOk()))
  const host = mockHost({
    capabilities: ['storage:own', 'settings:own', 'secrets:own'],
    results: { 'secrets.protection': { status: 'os-keyring' } },
    settings: { taiTinKhuyenMai: false }
  })
  const tc = { baseThu: { groq: A.url }, dichThem: [A.url] }
  const { w } = await dungWorker({ host, tc })
  await w.request('key.them', { nha: 'groq', noiNhan: 'https://api.groq.com', xacNhanKey: 'https://api.groq.com', nhan: 'a', khoa: keyGia() }, KEY_PANEL)
  await w.request('model.dat', { dich: M, bat: true }, KEY_PANEL)
  await w.request('cong.nganSach', { key: 10, nha: 10, tong: 1 }, KEY_PANEL)
  await w.request('cong.doiToken', undefined, KEY_PANEL)
  const token = { gia: host.data().secrets['cong.token'] as string }
  assert.equal((await goiCong({ port: congHienTai()!.diaChi!.port, token }, { body: chat() })).status, 200)
  await w.deactivate()
  const { w: w2 } = await dungWorker({ host, tc })
  const t = await goiCong({ port: congHienTai()!.diaChi!.port, token }, { body: chat() })
  assert.equal(maLoiCua(t), 'het_ngan_sach')
  assert.equal(A.nhan.length, 1)
  await w2.deactivate()
})

test('điểm 5: đổi cổng (khởi động lại cổng) không nạp lại bản trạng thái cũ', async () => {
  const A = await mayGia((_q, r) => traJson(r, 200, choiceOk()))
  const { w, orca, host } = await dungWorker({ tc: { baseThu: { groq: A.url }, dichThem: [A.url] } })
  await w.request('key.them', { nha: 'groq', noiNhan: 'https://api.groq.com', xacNhanKey: 'https://api.groq.com', nhan: 'a', khoa: keyGia() }, KEY_PANEL)
  await w.request('model.dat', { dich: M, bat: true }, KEY_PANEL)
  await w.request('cong.nganSach', { key: 10, nha: 10, tong: 1 }, KEY_PANEL)
  await w.request('cong.doiToken', undefined, KEY_PANEL)
  const token = { gia: host.data().secrets['cong.token'] as string }
  assert.equal((await goiCong({ port: congHienTai()!.diaChi!.port, token }, { body: chat() })).status, 200)
  const cu = congHienTai()
  await orca.settings.set('congKeyApi', 3200)
  for (let i = 0; i < 50 && (congHienTai() === cu || !congHienTai()?.diaChi); i++) await cho(20)
  const t = await goiCong({ port: congHienTai()!.diaChi!.port, token }, { body: chat() })
  assert.equal(maLoiCua(t), 'het_ngan_sach')
  assert.equal(A.nhan.length, 1)
})

// ---------- điểm 6: xóa báo thành công dù key còn trong kho ----------

test('điểm 6: secrets.delete lỗi: xóa trả mã lỗi, key bị tắt và chờ xóa, thử lại được', async () => {
  let loi = true
  const bm = new Map<string, string>()
  const kho = khoKeyThu(
    {
      host: { has: () => true, call: async () => ({ status: 'os-keyring' }) },
      secrets: {
        get: async (k) => bm.get(k) ?? null,
        set: async (k, v) => void bm.set(k, v),
        delete: async (k) => {
          if (loi) throw new Error('x')
          bm.delete(k)
        }
      },
      storage: { get: async () => null, set: async () => {} }
    },
    new BoChe(),
    credGia().fn
  )
  await kho.nap()
  const r = await kho.them({ nha: 'groq', nhan: 'a', khoa: keyGia(), noiNhan: 'https://api.groq.com', xacNhanKey: 'https://api.groq.com' }, undefined, () => 'https://api.groq.com')
  assert.ok(r.ok)
  const id = (r as { id: string }).id
  const kq1 = (await kho.xoa(id)) as unknown
  assert.notEqual(kq1, true)
  assert.equal((kq1 as { ok?: boolean }).ok, false)
  assert.equal(kho.keyCong().length, 0, 'key chờ xóa không được dùng')
  // Lớp kho: key chờ xóa không còn đưa ra cho «Thử key» (lớp thứ hai là `lyDoHet` ở worker; ca xh-6 bỏ lớp này).
  assert.equal(kho.khoaCua(id), null, 'kho vẫn đưa key chờ xóa cho «Thử key»')
  assert.equal(kho.ds().length, 1)
  loi = false
  assert.equal(((await kho.xoa(id)) as { ok?: boolean }).ok, true)
  assert.equal(kho.ds().length, 0)
  assert.equal(bm.size, 0)
})

// ---------- điểm 7–9: SSE ----------

test('điểm 7: máy chủ gửi header 200 rồi treo trước byte dữ liệu: hạn giờ vẫn áp dụng, khách nhận khong_ro_ket_qua', async () => {
  const A = await mayGia((_q, r) => {
    r.writeHead(200, { 'Content-Type': 'text/event-stream' })
    r.flushHeaders()
    setTimeout(() => r.end(`data: ${JSON.stringify({ choices: [{ index: 0, delta: { content: 'muộn' }, finish_reason: 'stop' }] })}\n\ndata: [DONE]\n\n`), 400)
  })
  const b = await dungCong({ baseUrl: { groq: A.url }, keys: [keyCua('groq', 'k1')], models: [M], cfg: { hanGioMs: 150 } })
  const bd = Date.now()
  const t = await goiCong(b, { body: chat(M, { stream: true }) })
  assert.ok(Date.now() - bd < 380, `${Date.now() - bd} ms`)
  assert.equal(maLoiCua(t), 'khong_ro_ket_qua')
})

test('điểm 8: một sự kiện SSE > 1 MiB tính theo byte UTF-8: sự kiện lỗi, không [DONE]', async () => {
  const A = await mayGia((_q, r) => {
    r.writeHead(200, { 'Content-Type': 'text/event-stream' })
    r.end(`data: ${JSON.stringify({ choices: [{ index: 0, delta: { content: 'ắ'.repeat(360_000) }, finish_reason: 'stop' }] })}\n\ndata: [DONE]\n\n`)
  })
  const b = await dungCong({ baseUrl: { groq: A.url }, keys: [keyCua('groq', 'k1')], models: [M] })
  const t = await goiCong(b, { body: chat(M, { stream: true }) })
  assert.equal(t.body.includes('[DONE]'), false)
  assert.match(t.body, /"code":"nha_tra_sai_dinh_dang"/)
})

test('điểm 9: luồng bị cắt (delta dở, không finish_reason, không [DONE]): sự kiện lỗi, không ghi ok, không thử lại', async () => {
  const A = await mayGia((_q, r) => {
    r.writeHead(200, { 'Content-Type': 'text/event-stream' })
    r.end(`data: ${JSON.stringify({ choices: [{ index: 0, delta: { content: 'dở dang' } }] })}\n\n`)
  })
  const b = await dungCong({ baseUrl: { groq: A.url }, keys: [keyCua('groq', 'k1'), keyCua('groq', 'k2')], models: [M] })
  const t = await goiCong(b, { body: chat(M, { stream: true }) })
  await cho(100)
  assert.equal(t.body.includes('[DONE]'), false)
  assert.match(t.body, /"code":"khong_ro_ket_qua"/)
  assert.equal(b.cong.nhatKy.some((x) => x.ma === 'ok'), false)
  assert.equal(A.nhan.length, 1)
})

// ---------- điểm 10: phạm vi nghỉ theo dự án ----------

test('điểm 10: hai key chung dự án, hạn mức chung chạm 90%: không dùng key thứ hai', async () => {
  const A = await mayGia((_q, r) => traJson(r, 200, choiceOk(), { 'x-ratelimit-limit-requests': '100', 'x-ratelimit-remaining-requests': '10' }))
  const b = await dungCong({ baseUrl: { groq: A.url }, keys: [keyCua('groq', 'k1', { duAn: 'p1' }), keyCua('groq', 'k2', { duAn: 'p1' })], models: [M] })
  await goiCong(b, { body: chat() })
  const t = await goiCong(b, { body: chat() })
  assert.equal(maLoiCua(t), 'nha_429')
  assert.equal(A.nhan.length, 1)
})

test('điểm 10: key đầu nhận 401: key thứ hai cùng dự án vẫn được dùng', async () => {
  const k1 = keyCua('groq', 'k1', { duAn: 'p1' })
  const A = await mayGia((q, r) => (q.headers.authorization === `Bearer ${k1.khoa}` ? traJson(r, 401, { error: 'invalid api key' }) : traJson(r, 200, choiceOk())))
  const b = await dungCong({ baseUrl: { groq: A.url }, keys: [k1, keyCua('groq', 'k2', { duAn: 'p1' })], models: [M] })
  await goiCong(b, { body: chat() })
  const t = await goiCong(b, { body: chat() })
  assert.equal(t.status, 200)
  assert.equal(A.nhan.length, 3)
})

test('điểm 10: 429 theo phút trên key có dự án: key cùng dự án không bị gọi tiếp (hạn mức chung)', async () => {
  const A = await mayGia((_q, r) => traJson(r, 429, { error: 'rate limit' }, { 'Retry-After': '60' }))
  const b = await dungCong({ baseUrl: { groq: A.url }, keys: [keyCua('groq', 'k1', { duAn: 'p1' }), keyCua('groq', 'k2', { duAn: 'p1' }), keyCua('groq', 'k3')], models: [M] })
  await goiCong(b, { body: chat() })
  const goi = A.nhan.map((n) => n.headers.authorization)
  assert.equal(goi.length, 2, 'k1 rồi k3 (k2 chung dự án với k1 thì không)')
  assert.equal(goi.includes(`Bearer ${b.keys[1].khoa}`), false)
})

// ---------- điểm 11: 400 không được gửi sang nhà dự phòng ----------

test('điểm 11: A trả 400 «api key not valid», dự phòng bật: B nhận 0', async () => {
  const A = await mayGia((_q, r) => traJson(r, 400, { error: { message: 'API key not valid. Please pass a valid API key.' } }))
  const B = await mayGia((_q, r) => traJson(r, 200, choiceOk()))
  const b = await dungCong({
    baseUrl: { groq: A.url, cerebras: B.url },
    keys: [keyCua('groq', 'a'), keyCua('cerebras', 'b')],
    models: ['groq/m', 'cerebras/m'],
    chuoi: { c: { dich: ['groq/m', 'cerebras/m'], nhomDuPhong: ['groq', 'cerebras'] } }
  })
  const t = await goiCong(b, { body: chat('chuoi:c') })
  assert.notEqual(t.status, 200)
  assert.equal(B.nhan.length, 0)
})

// ---------- điểm 14: tắt plugin bỏ sót tác vụ mạng ----------

test('điểm 14: key.thu đang chờ máy giả, tắt plugin: lệnh gọi bị hủy ngay', async () => {
  const A = await mayGia(() => {})
  const { w } = await dungWorker({ tc: { baseThu: { groq: A.url }, dichThem: [A.url] } })
  await w.request('key.them', { nha: 'groq', noiNhan: 'https://api.groq.com', xacNhanKey: 'https://api.groq.com', nhan: 'a', khoa: keyGia() }, KEY_PANEL)
  const id = (await w.request('key.ds', undefined, KEY_PANEL)).keys[0].id
  const p = w.request('key.thu', { id }, KEY_PANEL).catch(() => null)
  await cho(80)
  assert.equal(A.nhan.length, 1)
  await tatKeyApi()
  await cho(100)
  assert.equal(A.nhan[0].huy, true)
  await p
})

test('điểm 14: tải tin đang chờ nguồn đầu, tắt: nguồn đó bị hủy và không gọi nguồn kế', async () => {
  const goi: string[] = []
  const song = new AbortController()
  const km = new KhuyenMai(
    (url, yc) => {
      goi.push(url)
      return new Promise((_ok, loi) => yc.signal?.addEventListener('abort', () => loi(new Error('huy'))))
    },
    { get: async () => null, set: async () => {} },
    async () => true,
    Date.now,
    () => {},
    song.signal
  )
  const p = km.kiem()
  await cho(30)
  assert.deepEqual(goi, [KM_URL.blocklist])
  song.abort()
  await p
  assert.deepEqual(goi, [KM_URL.blocklist])
})

void http

// ---------- chặn lớp lỗi lặp lại: lộ key qua SSE (vòng thiết kế NẶNG 2, rồi vòng 1 điểm 2) ----------

/** Bộ sinh số giả ngẫu nhiên có hạt cố định (lặp lại được). */
function ngauNhien(hat: number) {
  let x = hat >>> 0
  return (n: number) => {
    x = (x * 1664525 + 1013904223) >>> 0
    return x % n
  }
}

test('dò SSE ngẫu nhiên (40 luồng): key chia qua nhiều sự kiện, finish_reason ở vị trí bất kỳ, content và arguments: khách không ghép lại được key', async () => {
  const k1 = keyCua('groq', 'k1')
  const K = k1.khoa
  let luong = ''
  const A = await mayGia((_q, r) => {
    r.writeHead(200, { 'Content-Type': 'text/event-stream' })
    r.end(luong)
  })
  const b = await dungCong({ baseUrl: { groq: A.url }, keys: [k1], models: [M] })
  const rd = ngauNhien(20261217)
  for (let lan = 0; lan < 40; lan++) {
    const soManh = 2 + rd(4)
    const cat = [...new Set(Array.from({ length: soManh - 1 }, () => 1 + rd(K.length - 1)))].sort((a, c) => a - c)
    const moc = [0, ...cat, K.length]
    const manh = moc.slice(1).map((e, i) => K.slice(moc[i], e))
    const viTriKet = rd(manh.length + 1)
    const truong = rd(2) === 0 ? 'content' : 'arguments'
    luong = manh
      .map((m, i) => {
        const delta = truong === 'content' ? { content: m } : { tool_calls: [{ index: 0, function: { arguments: m } }] }
        return `data: ${JSON.stringify({ choices: [{ index: 0, delta, finish_reason: i === viTriKet ? 'stop' : null }] })}\n\n`
      })
      .join('')
    if (rd(2)) luong += 'data: [DONE]\n\n'
    const t = await goiCong(b, { body: chat(M, { stream: true }) })
    const chu = t.body
      .split('\n\n')
      .filter((x) => x.startsWith('data: {'))
      .map((x) => {
        const o = JSON.parse(x.slice(6))
        return (o.choices ?? []).map((c: any) => (c.delta?.content ?? '') + (c.delta?.tool_calls ?? []).map((tc: any) => tc.function?.arguments ?? '').join('')).join('')
      })
      .join('')
    assert.equal(chu.includes(K), false, `lần ${lan}: ${JSON.stringify(manh.map((m) => m.length))} kết ở ${viTriKet}`)
    assert.equal(t.body.includes(K), false)
  }
})

// ---------- chặn lớp lỗi lặp lại: tác vụ mạng sống quá vòng đời (khởi động sớm, rồi vòng 1 điểm 14) ----------

test('tĩnh: mọi lệnh gọi goiRa trong worker-key.ts và khuyen-mai.ts truyền tín hiệu hủy nối với vòng đời worker', () => {
  const thu = path.dirname(fileURLToPath(import.meta.url))
  for (const [tep, song] of [
    ['worker-key.ts', 'st.song.signal'],
    ['khuyen-mai.ts', 'this.song']
  ]) {
    const s = readFileSync(path.join(thu, tep), 'utf8')
    const goi = [...s.matchAll(/\bgoiRa\(([^)]*)\)/g)].filter((m) => !m[0].startsWith('goiRa()'))
    assert.ok(goi.length > 0, tep)
    for (const m of goi) assert.match(m[1], /signal:/, `${tep}: ${m[0].slice(0, 60)}`)
    assert.ok(s.includes(song), `${tep} không nối với vòng đời`)
  }
})

test('phản biện Opus 2, PR #17: lượt gửi bị 503 không tính là đã xác thực; lượt gọi được thì có', async () => {
  const A = await mayGia((_q, r) => traJson(r, 503, { error: 'x' }))
  const k1 = keyCua('groq', 'k1')
  const b = await dungCong({ baseUrl: { groq: A.url }, keys: [k1], models: [M] })
  await goiCong(b, { body: chat() })
  const t1 = b.cong.tinhTrangKey(k1)
  assert.ok(t1.luot >= 1, 'chưa gửi lượt nào')
  assert.equal(t1.daDuoc, false, 'lượt bị 503 mà đã tính là xác thực')
  // Đối chứng: lượt gọi được thì tính là đã xác thực.
  const B = await mayGia((_q, r) => traJson(r, 200, choiceOk()))
  const k2 = keyCua('groq', 'k2')
  const b2 = await dungCong({ baseUrl: { groq: B.url }, keys: [k2], models: [M] })
  assert.equal((await goiCong(b2, { body: chat() })).status, 200)
  assert.equal(b2.cong.tinhTrangKey(k2).daDuoc, true, 'gọi được mà chưa tính là xác thực')
})

test('PR #17 lần 7 (phản biện): đổi token mà kho bí mật ghi lỗi (kể cả đã ghi rồi mới báo lỗi / quá hạn) → không còn token nào lệch: kho bí mật và tệp cred đều không có token', async () => {
  const bm = new Map<string, string>([['cong.token', 'token-cu-' + keyGia()]])
  const lenh: string[] = []
  const kho = khoKeyThu(
    {
      host: { has: () => true, call: async () => ({ status: 'os-keyring' }) },
      secrets: {
        get: async (k) => bm.get(k) ?? null,
        // Ghi được rồi mới báo lỗi (như quá hạn mà kho vẫn ghi muộn).
        set: async (k, v) => {
          bm.set(k, v)
          if (k === 'cong.token') throw new Error('qua_gio')
        },
        delete: async (k) => void bm.delete(k)
      },
      storage: { get: async () => null, set: async () => {} }
    },
    new BoChe(),
    async (viec: string) => (lenh.push(viec), true)
  )
  await kho.nap()
  assert.deepEqual(await kho.doiToken(), { ok: false, ma: 'luu_loi' })
  assert.equal(bm.has('cong.token'), false, 'kho bí mật còn token mà tệp cred đã xóa: OpenCode sẽ bị 401')
  assert.equal(lenh.at(-1), 'xoa')
  assert.equal(kho.token, null)
})
