// Phép thử cổng nội bộ (THIET-KE.md §6.2–6.6), chạy cổng thật trên 127.0.0.1 với máy chủ giả cục bộ.
// Key và token đều giả (40 ký tự ngẫu nhiên, không tiền tố quen). Ca cố ý sai nằm trong cong-cu/thu-ca-sai.sh.
import * as http from 'node:http'
import * as net from 'node:net'
import * as os from 'node:os'
import { afterEach, assert, test } from 'orca/testing'
import { Cong, CAU_HINH_MAC_DINH } from './cong'
import { BoChe } from './che'
import { taoGoiRa, LoiGoiRa } from './goi-ra'
import { docHanMuc, docThoiLuong } from './loi'
import { cho, choiceOk, dungCong, goiCong, guiTho, keyCua, kiemCloseDuThan, maLoiCua, mayGia, tokenGia, traJson, donDep } from './thu-chung'

afterEach(donDep)

test('req.close sau khi nhận đủ thân không được hủy lượt', kiemCloseDuThan)

const M = 'groq/llama-x'
const chat = (model = M, them: Record<string, unknown> = {}) => ({ model, messages: [{ role: 'user', content: 'hỏi' }], ...them })

// ---------------- §6.2 cửa vào ----------------

test('cổng chỉ nghe 127.0.0.1; nối tới IP LAN của máy bị từ chối', async () => {
  const may = await mayGia((_q, r) => traJson(r, 200, choiceOk()))
  const b = await dungCong({ baseUrl: { groq: may.url }, keys: [keyCua('groq', 'k1')], models: [M] })
  try {
    assert.equal(b.cong.diaChi!.address, '127.0.0.1')
    const lan = Object.values(os.networkInterfaces())
      .flat()
      .find((x) => x && x.family === 'IPv4' && !x.internal)
    if (lan) {
      const noi = await new Promise<boolean>((ok) => {
        const s = net.connect(b.port, lan.address, () => {
          s.destroy()
          ok(true)
        })
        s.on('error', () => ok(false))
      })
      assert.equal(noi, false, 'nối được qua IP LAN')
    }
  } finally {
    await b.dong()
    await may.dong()
  }
})

test('Host sai, token sai, token đã thu hồi, Host/Authorization lặp: đều từ chối, máy chủ giả nhận 0', async () => {
  const may = await mayGia((_q, r) => traJson(r, 200, choiceOk()))
  const b = await dungCong({ baseUrl: { groq: may.url }, keys: [keyCua('groq', 'k1')], models: [M] })
  try {
    assert.equal((await goiCong(b, { body: chat(), host: 'evil.test:' + b.port })).status, 400)
    assert.equal((await goiCong(b, { body: chat(), host: `127.0.0.1:${b.port + 1}` })).status, 400)
    assert.equal((await goiCong(b, { body: chat(), token: tokenGia() })).status, 401)
    const than = JSON.stringify(chat())
    const lapHost = await guiTho(
      b.port,
      `POST /v1/chat/completions HTTP/1.1\r\nHost: 127.0.0.1:${b.port}\r\nHost: 127.0.0.1:${b.port}\r\nAuthorization: Bearer ${b.token.gia}\r\nContent-Type: application/json\r\nContent-Length: ${Buffer.byteLength(than)}\r\n\r\n${than}`
    )
    assert.match(lapHost, /^HTTP\/1\.1 400/)
    const lapAuth = await guiTho(
      b.port,
      `POST /v1/chat/completions HTTP/1.1\r\nHost: 127.0.0.1:${b.port}\r\nAuthorization: Bearer ${b.token.gia}\r\nAuthorization: Bearer ${b.token.gia}\r\nContent-Type: application/json\r\nContent-Length: ${Buffer.byteLength(than)}\r\n\r\n${than}`
    )
    assert.match(lapAuth, /^HTTP\/1\.1 400/)
    // Thu hồi: cổng từ chối mọi yêu cầu tới khi có token mới.
    const cu = b.token.gia
    b.token.gia = null
    assert.equal((await goiCong(b, { body: chat(), token: cu })).status, 401)
    assert.equal(may.nhan.length, 0)
    // Đối chứng: Host và token đúng thì qua.
    b.token.gia = cu
    assert.equal((await goiCong(b, { body: chat() })).status, 200)
    assert.equal(may.nhan.length, 1)
  } finally {
    await b.dong()
    await may.dong()
  }
})

test('Origin null, Origin lạ, OPTIONS: 403, không có header CORS', async () => {
  const may = await mayGia((_q, r) => traJson(r, 200, choiceOk()))
  const b = await dungCong({ baseUrl: { groq: may.url }, keys: [keyCua('groq', 'k1')], models: [M] })
  try {
    for (const o of [{ headers: { Origin: 'null' } }, { headers: { Origin: 'http://evil.test' } }, { method: 'OPTIONS' }]) {
      const t = await goiCong(b, { body: chat(), ...o })
      assert.equal(t.status, 403, JSON.stringify(o))
      assert.equal(Object.keys(t.headers).filter((h) => h.startsWith('access-control')).length, 0)
    }
    assert.equal(may.nhan.length, 0)
  } finally {
    await b.dong()
    await may.dong()
  }
})

test('thân chia đoạn (chunked, không Content-Length) vượt 4 MB: 413 (10 lần liền, không bị RST), máy chủ giả nhận 0', async () => {
  const may = await mayGia((_q, r) => traJson(r, 200, choiceOk()))
  const b = await dungCong({ baseUrl: { groq: may.url }, keys: [keyCua('groq', 'k1')], models: [M] })
  try {
   for (let lan = 0; lan < 10; lan++) {
    let maLoi = ''
    let daGuiXong = false
    const status = await new Promise<number>((ok) => {
      const req = http.request(
        { host: '127.0.0.1', port: b.port, method: 'POST', path: '/v1/chat/completions', headers: { Host: `127.0.0.1:${b.port}`, Authorization: `Bearer ${b.token.gia}`, 'Transfer-Encoding': 'chunked' }, agent: false },
        (res) => {
          res.resume()
          ok(daGuiXong ? (res.statusCode ?? 0) : -2)
        }
      )
      // Ghi MÃ lỗi phía khách vào thông báo trượt (đã giúp tìm gốc: ECONNRESET SAU KHI gửi đủ 20 mảnh, 19/12/2026).
      req.on('error', (e: Error & { code?: string }) => ((maLoi = `${e.code ?? e.message} sau ${n} mảnh`), ok(-1)))
      req.on('finish', () => (daGuiXong = true))
      const manh = Buffer.alloc(256 * 1024, 'a')
      let n = 0
      // Gửi CHẬM (nghỉ giữa các mảnh): cổng phải chờ khách gửi xong mới trả 413 — trả sớm khi khách còn gửi là đường dẫn tới
      // RST làm mất câu 413 dưới tải (gốc lỗi chập chờn, xem cong.ts docThanKhach). Trả sớm → status -2.
      const viet = () => {
        if (n >= 20) return void req.end()
        n++
        const tiep = () => setTimeout(viet, 2)
        if (!req.write(manh)) req.once('drain', tiep)
        else tiep()
      }
      viet()
    })
    assert.equal(status, 413, `lần ${lan} ${status === -2 ? 'cổng trả lời TRƯỚC khi khách gửi xong' : maLoi}`)
   }
    assert.equal(may.nhan.length, 0)
  } finally {
    await b.dong()
    await may.dong()
  }
})

test('cổng bận: báo lỗi, không tự nghe cổng khác', async () => {
  const chiem = net.createServer()
  await new Promise<void>((ok) => chiem.listen(0, '127.0.0.1', () => ok()))
  const port = (chiem.address() as net.AddressInfo).port
  const c = new Cong({ ...CAU_HINH_MAC_DINH, cong: port }, { token: () => null, keys: () => [], models: () => new Set(), chuoi: () => ({}), nganSach: () => ({ key: 1, nha: 1, tong: 1 }) }, taoGoiRa(() => []), new BoChe())
  try {
    await assert.rejects(c.nghe())
    assert.equal(c.loiNghe, 'cong_dang_ban')
    assert.equal(c.diaChi, null)
  } finally {
    await c.dong()
    chiem.close()
  }
})

test('đổi token: token cũ bị 401 ngay', async () => {
  const may = await mayGia((_q, r) => traJson(r, 200, choiceOk()))
  const b = await dungCong({ baseUrl: { groq: may.url }, keys: [keyCua('groq', 'k1')], models: [M] })
  try {
    const cu = b.token.gia
    b.token.gia = tokenGia()
    assert.equal((await goiCong(b, { body: chat(), token: cu })).status, 401)
    assert.equal((await goiCong(b, { body: chat() })).status, 200)
  } finally {
    await b.dong()
    await may.dong()
  }
})

test('mọi route (kể cả GET /v1/models và đường dẫn lạ) thiếu token: 401, máy chủ giả nhận 0', async () => {
  const may = await mayGia((_q, r) => traJson(r, 200, choiceOk()))
  const b = await dungCong({ baseUrl: { groq: may.url }, keys: [keyCua('groq', 'k1')], models: [M] })
  try {
    for (const [method, path] of [
      ['GET', '/v1/models'],
      ['POST', '/v1/chat/completions'],
      ['GET', '/v1/phien-cache/xac-thuc'],
      ['GET', '/la/../x']
    ]) {
      const t = await goiCong(b, { method, path, token: null, body: method === 'POST' ? chat() : undefined })
      assert.equal(t.status, 401, path)
    }
    assert.equal(may.nhan.length, 0)
    const ds = JSON.parse((await goiCong(b, { path: '/v1/models' })).body)
    assert.deepEqual(
      ds.data.map((x: { id: string }) => x.id),
      [M]
    )
  } finally {
    await b.dong()
    await may.dong()
  }
})

// ---------------- §6.3 ai nhận prompt ----------------

test('hai nhà cùng tên model, dự phòng tắt: A lỗi 500 hoặc quá giờ thì B nhận 0', async () => {
  const A = await mayGia((_q, r) => traJson(r, 500, { error: 'x' }))
  const B = await mayGia((_q, r) => traJson(r, 200, choiceOk()))
  const b = await dungCong({
    baseUrl: { groq: A.url, cerebras: B.url },
    keys: [keyCua('groq', 'a1'), keyCua('cerebras', 'b1')],
    models: ['groq/llama', 'cerebras/llama'],
    chuoi: { 'mac-dinh': { dich: ['groq/llama', 'cerebras/llama'], nhomDuPhong: null } }
  })
  try {
    const t = await goiCong(b, { body: chat('chuoi:mac-dinh') })
    assert.equal(maLoiCua(t), 'nha_5xx')
    assert.equal(B.nhan.length, 0)
  } finally {
    await b.dong()
    await A.dong()
  }
  // A quá giờ (treo): B vẫn nhận 0.
  const A2 = await mayGia(() => {})
  const b2 = await dungCong({
    baseUrl: { groq: A2.url, cerebras: B.url },
    keys: [keyCua('groq', 'a1'), keyCua('cerebras', 'b1')],
    models: ['groq/llama', 'cerebras/llama'],
    chuoi: { 'mac-dinh': { dich: ['groq/llama', 'cerebras/llama'], nhomDuPhong: null } },
    cfg: { hanGioMs: 200 }
  })
  try {
    assert.equal(maLoiCua(await goiCong(b2, { body: chat('chuoi:mac-dinh') })), 'khong_ro_ket_qua')
    assert.equal(B.nhan.length, 0)
  } finally {
    await b2.dong()
    await A2.dong()
    await B.dong()
  }
})

test('model không có trong bảng: 400 model_khong_ro, mọi máy chủ giả nhận 0 (không lùi về chuỗi mặc định)', async () => {
  const A = await mayGia((_q, r) => traJson(r, 200, choiceOk()))
  const b = await dungCong({
    baseUrl: { groq: A.url },
    keys: [keyCua('groq', 'a1')],
    models: [M],
    chuoi: { 'mac-dinh': { dich: [M], nhomDuPhong: null } }
  })
  try {
    for (const m of ['groq/khac', 'auto', 'llama-x', 'chuoi:khong-co', 'openrouter/llama-x']) {
      const t = await goiCong(b, { body: chat(m) })
      assert.equal(t.status, 400, m)
      assert.equal(maLoiCua(t), 'model_khong_ro')
    }
    assert.equal(A.nhan.length, 0)
  } finally {
    await b.dong()
    await A.dong()
  }
})

test('dự phòng bật với nhóm {A, B}: C không bao giờ nhận', async () => {
  const A = await mayGia((_q, r) => traJson(r, 429, { error: 'rate limit' }))
  const C = await mayGia((_q, r) => traJson(r, 200, choiceOk()))
  const B = await mayGia((_q, r) => traJson(r, 200, choiceOk('từ B')))
  const b = await dungCong({
    baseUrl: { groq: A.url, cerebras: B.url, mistral: C.url },
    keys: [keyCua('groq', 'a1'), keyCua('mistral', 'c1'), keyCua('cerebras', 'b1')],
    models: ['groq/m', 'mistral/m', 'cerebras/m'],
    chuoi: { du: { dich: ['groq/m', 'mistral/m', 'cerebras/m'], nhomDuPhong: ['groq', 'cerebras'] } }
  })
  try {
    const t = await goiCong(b, { body: chat('chuoi:du') })
    assert.equal(t.status, 200)
    assert.equal(JSON.parse(t.body).choices[0].message.content, 'từ B')
    assert.equal(C.nhan.length, 0)
    assert.equal(t.headers['x-phien-cache-nha'], 'cerebras')
  } finally {
    await b.dong()
    await A.dong()
    await B.dong()
    await C.dong()
  }
})

// ---------------- §6.4 dữ liệu trả ra không lộ key ----------------

test('key/token nhét vào thân lỗi JSON, lỗi RPC, header x-debug: khách, log, trạng thái không thấy', async () => {
  let khoa = ''
  let tk = ''
  let lan = 0
  const A = await mayGia((_q, r) => {
    lan++
    const bm = `${khoa} ${tk}`
    if (lan === 1) traJson(r, 429, { error: { message: `bad key ${bm}`, details: [{ '@type': 'RetryInfo', retryDelay: '2s', x: bm }] } }, { 'x-debug': bm, 'x-ratelimit-limit': '100', 'x-ratelimit-remaining': `abc${khoa}` })
    else traJson(r, 401, { error: `invalid api key ${bm}` }, { 'x-debug': bm })
  })
  const k1 = keyCua('groq', 'k1')
  const k2 = keyCua('groq', 'k2')
  const b = await dungCong({ baseUrl: { groq: A.url }, keys: [k1, k2], models: [M] })
  khoa = k1.khoa
  tk = b.token.gia!
  try {
    const t = await goiCong(b, { body: chat() })
    const toanBo = JSON.stringify(t) + JSON.stringify(b.cong.xuat()) + b.logs.join('\n') + JSON.stringify(b.cong.tinhTrangKey(k1))
    for (const bm of [k1.khoa, k2.khoa, tk]) assert.equal(toanBo.includes(bm), false)
    // 429 tự hết được ưu tiên hơn 401 của key sau, nên có thêm giờ đặt lại.
    assert.deepEqual(Object.keys(JSON.parse(t.body).error).sort(), ['code', 'dat_lai_luc', 'nha', 'thu_lai_sau'])
    assert.equal(t.headers['x-debug'], undefined)
    assert.equal(A.nhan.length, 2)
    // Header hạn mức không phải số nguyên: không lưu.
    assert.deepEqual(b.cong.xuat().keys.k1.hanMuc, [])
  } finally {
    await b.dong()
    await A.dong()
  }
})

test('SSE: sự kiện lỗi chia ba đoạn chứa key, và trường lạ trong sự kiện thường: không lọt', async () => {
  const k1 = keyCua('groq', 'k1')
  const A = await mayGia(async (_q, r) => {
    r.writeHead(200, { 'Content-Type': 'text/event-stream', 'x-request-id': k1.khoa })
    r.write(`event: x\nid: ${k1.khoa}\ndata: ${JSON.stringify({ id: k1.khoa, choices: [{ index: 0, delta: { content: 'a', la: k1.khoa } }], la: k1.khoa })}\n\n`)
    const loi = `data: ${JSON.stringify({ error: { message: k1.khoa } })}\n\n`
    for (const p of [loi.slice(0, 10), loi.slice(10, 30), loi.slice(30)]) {
      r.write(p)
      await cho(20)
    }
    r.end()
  })
  const b = await dungCong({ baseUrl: { groq: A.url }, keys: [k1], models: [M] })
  try {
    const t = await goiCong(b, { body: chat(M, { stream: true }) })
    assert.equal(t.body.includes(k1.khoa), false)
    assert.equal(JSON.stringify(t.headers).includes(k1.khoa), false)
    assert.match(t.body, /"code":"nha_5xx"/)
    assert.equal(t.body.includes('event:'), false)
    assert.equal(t.body.includes('"la"'), false)
  } finally {
    await b.dong()
    await A.dong()
  }
})

for (const stream of [false, true]) {
  test(`phản hồi thành công (${stream ? 'SSE' : 'không stream'}): key trong id, model, fingerprint, usage lồng, trường lạ, tool id, header: không lọt`, async () => {
    const k1 = keyCua('groq', 'k1')
    const K = () => k1.khoa
    const thanGoc = (chunk: boolean) => ({
      id: K(),
      object: 'x',
      created: 5,
      model: K(),
      system_fingerprint: K(),
      choices: [
        {
          index: 0,
          [chunk ? 'delta' : 'message']: { role: 'assistant', content: 'ok', extra: K(), tool_calls: [{ index: 0, id: K(), type: 'function', function: { name: 'tim', arguments: '{}' } }] },
          finish_reason: 'stop',
          logprobs: K()
        }
      ],
      usage: { prompt_tokens: 1, completion_tokens: 2, total_tokens: 3, prompt_tokens_details: { x: K() }, la: { sau: K() } }
    })
    const A = await mayGia((_q, r) => {
      if (stream) {
        r.writeHead(200, { 'Content-Type': 'text/event-stream', 'x-request-id': K() })
        r.end(`data: ${JSON.stringify(thanGoc(true))}\n\ndata: [DONE]\n\n`)
      } else traJson(r, 200, thanGoc(false), { 'x-request-id': K() })
    })
    const b = await dungCong({ baseUrl: { groq: A.url }, keys: [k1], models: [M] })
    try {
      const t = await goiCong(b, { body: chat(M, { stream }) })
      assert.equal(t.status, 200)
      assert.equal(JSON.stringify(t).includes(K()), false)
      const o = stream ? JSON.parse(t.body.split('\n\n')[0].slice(6)) : JSON.parse(t.body)
      assert.match(o.id, /^pc-[0-9a-f]{16}$/)
      assert.equal(o.model, M)
      assert.deepEqual(Object.keys(o).sort(), ['choices', 'created', 'id', 'model', 'object', 'usage'])
      assert.deepEqual(o.usage, { prompt_tokens: 1, completion_tokens: 2, total_tokens: 3 })
      const m = stream ? o.choices[0].delta : o.choices[0].message
      assert.deepEqual(Object.keys(m).sort(), ['content', 'role', 'tool_calls'])
      assert.match(m.tool_calls[0].id, /^call_pc[0-9a-f]{16}$/)
      assert.deepEqual(Object.keys(o.choices[0]).sort(), ['delta' in o.choices[0] ? 'delta' : 'message', 'finish_reason', 'index'].sort())
      assert.deepEqual(
        Object.keys(t.headers)
          .filter((h) => !['connection', 'keep-alive', 'transfer-encoding', 'content-length'].includes(h))
          .sort(),
        ['cache-control', 'content-type', 'x-content-type-options', 'x-phien-cache-nha']
      )
    } finally {
      await b.dong()
      await A.dong()
    }
  })
}

test('key trong content chia qua hai sự kiện SSE: khách nhận chuỗi đã thay; chuỗi giống sk-… không phải key thì giữ', async () => {
  const k1 = keyCua('groq', 'k1')
  const A = await mayGia((_q, r) => {
    const ev = (c: string) => `data: ${JSON.stringify({ choices: [{ index: 0, delta: { content: c } }] })}\n\n`
    r.writeHead(200, { 'Content-Type': 'text/event-stream' })
    r.end(ev('đầu ' + k1.khoa.slice(0, 17)) + ev(k1.khoa.slice(17) + ' giữa sk-abcdefghijklmnop1234 ') + ev('cuối') + 'data: [DONE]\n\n')
  })
  const b = await dungCong({ baseUrl: { groq: A.url }, keys: [k1], models: [M] })
  try {
    const t = await goiCong(b, { body: chat(M, { stream: true }) })
    const chu = t.body
      .split('\n\n')
      .filter((x) => x.startsWith('data: {'))
      .map((x) => JSON.parse(x.slice(6)).choices.map((c: { delta: { content?: string } }) => c.delta.content ?? '').join(''))
      .join('')
    assert.equal(chu, 'đầu [da-che] giữa sk-abcdefghijklmnop1234 cuối')
    assert.match(t.body, /data: \[DONE\]\n\n$/)
  } finally {
    await b.dong()
    await A.dong()
  }
})

test('usage.total_tokens là chuỗi hoặc số âm: bị bỏ, không chép', async () => {
  const A = await mayGia((_q, r) => traJson(r, 200, { ...choiceOk(), usage: { prompt_tokens: -1, completion_tokens: 2, total_tokens: '9' } }))
  const b = await dungCong({ baseUrl: { groq: A.url }, keys: [keyCua('groq', 'k1')], models: [M] })
  try {
    const o = JSON.parse((await goiCong(b, { body: chat() })).body)
    assert.deepEqual(o.usage, { completion_tokens: 2 })
  } finally {
    await b.dong()
    await A.dong()
  }
})

test('phản hồi sai kiểu ở trường bắt buộc: lỗi tự dựng nha_tra_sai_dinh_dang', async () => {
  const A = await mayGia((_q, r) => traJson(r, 200, { choices: [{ index: 0, message: { content: 5 } }] }))
  const b = await dungCong({ baseUrl: { groq: A.url }, keys: [keyCua('groq', 'k1')], models: [M] })
  try {
    assert.equal(maLoiCua(await goiCong(b, { body: chat() })), 'nha_tra_sai_dinh_dang')
  } finally {
    await b.dong()
    await A.dong()
  }
})

// ---------------- §6.5 gọi ra ----------------

test('chuyển hướng 307 rồi 308 về máy 2: máy 2 nhận 0, khách nhận chuyen_huong', async () => {
  const M2 = await mayGia((_q, r) => traJson(r, 200, choiceOk()))
  for (const ma of [307, 308]) {
    const M1 = await mayGia((_q, r) => {
      r.writeHead(ma, { Location: `${M2.url}/chat/completions` })
      r.end()
    })
    const b = await dungCong({ baseUrl: { groq: M1.url }, keys: [keyCua('groq', 'k1')], models: [M] })
    try {
      const t = await goiCong(b, { body: chat() })
      assert.equal(maLoiCua(t), 'chuyen_huong')
      assert.equal(M1.nhan.length, 1)
    } finally {
      await b.dong()
      await M1.dong()
    }
  }
  assert.equal(M2.nhan.length, 0)
  await M2.dong()
})

test('khách gửi Cookie, X-Foo và token nội bộ: máy chủ giả không nhận header nào trong số đó', async () => {
  const A = await mayGia((_q, r) => traJson(r, 200, choiceOk()))
  const k1 = keyCua('groq', 'k1')
  const b = await dungCong({ baseUrl: { groq: A.url }, keys: [k1], models: [M] })
  try {
    await goiCong(b, { body: chat(), headers: { Cookie: 'phien=1', 'X-Foo': 'bar' } })
    const h = A.nhan[0].headers
    assert.equal(h.cookie, undefined)
    assert.equal(h['x-foo'], undefined)
    assert.equal(JSON.stringify(A.nhan[0]).includes(b.token.gia!), false)
    assert.equal(h.authorization, `Bearer ${k1.khoa}`)
    assert.equal(JSON.parse(A.nhan[0].body).model, 'llama-x')
  } finally {
    await b.dong()
    await A.dong()
  }
})

test('goiRa: URL ngoài danh sách cho phép bị từ chối, 0 kết nối', async () => {
  const A = await mayGia((_q, r) => traJson(r, 200, {}))
  const g = taoGoiRa(() => ['https://api.groq.com/openai/v1'])
  for (const u of [`${A.url}/x`, 'https://api.groq.com.evil.test/openai/v1/x', 'https://api.groq.com/openai/v10/x', 'https://u:p@api.groq.com/openai/v1/x', 'http://api.groq.com/openai/v1/x'])
    await assert.rejects(g(u, {}), (e: unknown) => e instanceof LoiGoiRa && e.ma === 'dich_cam')
  assert.equal(A.nhan.length, 0)
  await A.dong()
})

// ---------------- §6.6 ngân sách, hạn giờ, đồng thời ----------------

test('chuỗi ứng viên trùng dài 12: số lần gọi ≤ 8, không lặp cặp key+model', async () => {
  const A = await mayGia((_q, r) => traJson(r, 500, {}))
  const keys = Array.from({ length: 12 }, (_, i) => keyCua('groq', `k${i}`))
  const b = await dungCong({
    baseUrl: { groq: A.url },
    keys,
    models: ['groq/m'],
    chuoi: { lap: { dich: Array(12).fill('groq/m'), nhomDuPhong: null } }
  })
  try {
    await goiCong(b, { body: chat('chuoi:lap') })
    assert.ok(A.nhan.length <= 8, String(A.nhan.length))
    const cap = A.nhan.map((n) => `${n.headers.authorization}|${JSON.parse(n.body).model}`)
    assert.equal(new Set(cap).size, cap.length)
    // Cùng một key lặp 12 lần trong chuỗi, nhà trả 429 «Retry-After: 0» (nghỉ hết ngay, không che việc bỏ trùng): chỉ 1 lần gọi.
    const B = await mayGia((_q, r) => traJson(r, 429, { error: 'rate limit' }, { 'Retry-After': '0' }))
    const b2 = await dungCong({ baseUrl: { groq: B.url }, keys: [keyCua('groq', 'x')], models: ['groq/m'], chuoi: { lap: { dich: Array(12).fill('groq/m'), nhomDuPhong: null } } })
    await goiCong(b2, { body: chat('chuoi:lap') })
    assert.equal(B.nhan.length, 1)
    await b2.dong()
    await B.dong()
  } finally {
    await b.dong()
    await A.dong()
  }
})

test('403 model bị cấm: cặp đó không được gọi lại trong lượt; key khác vẫn thử', async () => {
  const A = await mayGia((_q, r) => traJson(r, 403, { error: { message: 'model not allowed for this tier' } }))
  const k1 = keyCua('groq', 'k1')
  const k2 = keyCua('groq', 'k2')
  const b = await dungCong({ baseUrl: { groq: A.url }, keys: [k1, k2], models: ['groq/m', 'groq/n'], chuoi: { c: { dich: ['groq/m', 'groq/m', 'groq/n'], nhomDuPhong: null } } })
  try {
    await goiCong(b, { body: chat('chuoi:c') })
    const cap = A.nhan.map((n) => `${n.headers.authorization}|${JSON.parse(n.body).model}`)
    assert.equal(cap.length, 4)
    assert.equal(new Set(cap).size, 4)
    // Lượt sau: cặp đã cấm nghỉ 24 giờ, không gọi lại.
    await goiCong(b, { body: chat('groq/m') })
    assert.equal(A.nhan.length, 4)
  } finally {
    await b.dong()
    await A.dong()
  }
})

test('mọi key đang nghỉ: 0 lần gọi, trả lỗi ngay', async () => {
  const A = await mayGia((_q, r) => traJson(r, 429, { error: 'rate limit' }, { 'Retry-After': '120' }))
  const b = await dungCong({ baseUrl: { groq: A.url }, keys: [keyCua('groq', 'k1'), keyCua('groq', 'k2')], models: [M] })
  try {
    const t1 = await goiCong(b, { body: chat() })
    assert.equal(A.nhan.length, 2)
    assert.equal(t1.headers['retry-after'], '120')
    const t2 = await goiCong(b, { body: chat() })
    assert.equal(A.nhan.length, 2)
    assert.equal(maLoiCua(t2), 'nha_429')
    assert.equal(t2.headers['retry-after'], undefined, 'giờ đặt lại ước tính không được thành Retry-After')
    assert.ok(JSON.parse(t2.body).error.dat_lai_luc > Date.now())
  } finally {
    await b.dong()
    await A.dong()
  }
})

test('máy chủ giả treo: hủy ở hạn giờ, đúng 1 lần gọi, khách nhận khong_ro_ket_qua, không gọi key thứ hai', async () => {
  const A = await mayGia(() => {}) // không bao giờ trả lời
  const b = await dungCong({ baseUrl: { groq: A.url }, keys: [keyCua('groq', 'k1'), keyCua('groq', 'k2')], models: [M], cfg: { hanGioMs: 300 } })
  try {
    const bd = Date.now()
    const t = await goiCong(b, { body: chat() })
    assert.equal(maLoiCua(t), 'khong_ro_ket_qua')
    assert.equal(A.nhan.length, 1)
    assert.ok(Date.now() - bd < 2000)
    await cho(50)
    assert.equal(A.nhan[0].huy, true)
  } finally {
    await b.dong()
    await A.dong()
  }
})

test('SSE im giữa luồng quá hạn: cắt, báo khong_ro_ket_qua, nhả chỗ; dòng giữ kết nối thì không bị cắt', async () => {
  const doan = 'data: ' + JSON.stringify({ id: 'x', object: 'chat.completion.chunk', created: 1, model: 'm', choices: [{ index: 0, delta: { content: 'a' }, finish_reason: null }] }) + '\n\n'
  let treo = true
  const A = await mayGia(async (_q, r) => {
    r.writeHead(200, { 'Content-Type': 'text/event-stream' })
    r.write(doan)
    if (treo) return
    for (let i = 0; i < 8; i++) {
      await cho(100)
      r.write(': giu ket noi\n\n')
    }
    r.end(doan.replace('"finish_reason":null', '"finish_reason":"stop"') + 'data: [DONE]\n\n')
  })
  const b = await dungCong({ baseUrl: { groq: A.url }, keys: [keyCua('groq', 'k1')], models: [M], cfg: { hanImLangMs: 500 } })
  const t = await Promise.race([goiCong(b, { body: chat(M, { stream: true }) }), cho(5000)]) as Awaited<ReturnType<typeof goiCong>> | undefined
  assert.ok(t, 'nhà im mà luồng không bị cắt')
  assert.ok(t.body.includes('khong_ro_ket_qua'))
  await cho(50)
  assert.equal(A.nhan[0].huy, true)
  assert.equal(b.cong.soDangGoi, 0)
  treo = false
  const t2 = await goiCong(b, { body: chat(M, { stream: true }) })
  assert.ok(t2.body.includes('[DONE]') && !t2.body.includes('khong_ro_ket_qua'), t2.body)
  assert.equal(b.cong.soHen, 0)
})

test('hai nhà, mỗi nhà chậm trước 429: hạn giờ chung không đặt lại khi sang nhà 2', async () => {
  const cham = (ms: number) => (_q: http.IncomingMessage, r: http.ServerResponse) => void cho(ms).then(() => traJson(r, 429, { error: 'rate limit' }))
  const A = await mayGia(cham(250))
  const B = await mayGia(cham(250))
  const b = await dungCong({
    baseUrl: { groq: A.url, cerebras: B.url },
    keys: [keyCua('groq', 'a'), keyCua('cerebras', 'b')],
    models: ['groq/m', 'cerebras/m'],
    chuoi: { c: { dich: ['groq/m', 'cerebras/m'], nhomDuPhong: ['groq', 'cerebras'] } },
    cfg: { hanGioMs: 400 }
  })
  try {
    const t = await goiCong(b, { body: chat('chuoi:c') })
    assert.equal(maLoiCua(t), 'khong_ro_ket_qua')
    await cho(50)
    assert.equal(B.nhan.length, 1)
    assert.equal(B.nhan[0].huy, true)
  } finally {
    await b.dong()
    await A.dong()
    await B.dong()
  }
})

test('hai khách cùng lúc với giới hạn đồng thời 1: khách thứ hai nhận cong_ban, máy chủ giả nhận 1', async () => {
  const A = await mayGia((_q, r) => void cho(200).then(() => traJson(r, 200, choiceOk())))
  const b = await dungCong({ baseUrl: { groq: A.url }, keys: [keyCua('groq', 'k1'), keyCua('groq', 'k2')], models: [M], cfg: { dongThoiTong: 1 } })
  try {
    const p1 = goiCong(b, { body: chat() })
    await cho(60)
    const t2 = await goiCong(b, { body: chat() })
    assert.equal(maLoiCua(t2), 'cong_ban')
    assert.equal((await p1).status, 200)
    assert.equal(A.nhan.length, 1)
  } finally {
    await b.dong()
    await A.dong()
  }
})

const suKienSSE = (i: number) => `data: ${JSON.stringify({ choices: [{ index: 0, delta: { content: `s${i} ` } }] })}\n\n`

test('không ngắt: POST đủ thân rồi chờ SSE chậm (10 sự kiện): khách nhận đủ và [DONE], lệnh gọi lên không bị hủy', async () => {
  const A = await mayGia(async (_q, r) => {
    r.writeHead(200, { 'Content-Type': 'text/event-stream' })
    for (let i = 0; i < 10; i++) {
      r.write(suKienSSE(i))
      await cho(60)
    }
    r.end('data: [DONE]\n\n')
  })
  const b = await dungCong({ baseUrl: { groq: A.url }, keys: [keyCua('groq', 'k1')], models: [M] })
  try {
    const t = await goiCong(b, { body: chat(M, { stream: true }) })
    // Nội dung có thể dồn khác ranh giới sự kiện (cổng giữ 7 ký tự cuối để che mảnh key): ghép lại rồi so.
    const chu = t.body
      .split('\n\n')
      .filter((x) => x.startsWith('data: {'))
      .map((x) => JSON.parse(x.slice(6)).choices.map((c: { delta: { content?: string } }) => c.delta?.content ?? '').join(''))
      .join('')
    for (let i = 0; i < 10; i++) assert.ok(chu.includes(`s${i} `), `thiếu s${i}`)
    assert.match(t.body, /data: \[DONE\]\n\n$/)
    assert.equal(A.nhan[0].huy, false)
    assert.equal(b.cong.nhatKy.some((x) => x.ma === 'khach_ngat'), false)
  } finally {
    await b.dong()
    await A.dong()
  }
})

test('ngắt thật giữa luồng sau sự kiện thứ 3: máy giả thấy hủy trong 200 ms, không gọi tiếp, ghi khach_ngat', async () => {
  const A = await mayGia(async (_q, r) => {
    r.writeHead(200, { 'Content-Type': 'text/event-stream' })
    for (let i = 0; i < 30 && !r.destroyed; i++) {
      r.write(suKienSSE(i))
      await cho(50)
    }
    r.end()
  })
  const b = await dungCong({ baseUrl: { groq: A.url }, keys: [keyCua('groq', 'k1'), keyCua('groq', 'k2')], models: [M] })
  try {
    const huyLuc = await new Promise<number>((ok) => {
      const than = JSON.stringify(chat(M, { stream: true }))
      const req = http.request(
        { host: '127.0.0.1', port: b.port, method: 'POST', path: '/v1/chat/completions', headers: { Host: `127.0.0.1:${b.port}`, Authorization: `Bearer ${b.token.gia}`, 'Content-Type': 'application/json' }, agent: false },
        (res) => {
          let n = 0
          res.on('data', (d: Buffer) => {
            n += (d.toString().match(/data: /g) ?? []).length
            if (n >= 3) {
              const t = Date.now()
              req.destroy()
              ok(t)
            }
          })
        }
      )
      req.on('error', () => {})
      setTimeout(() => {
        req.destroy()
        ok(-1)
      }, 10_000)
      req.end(than)
    })
    assert.ok(huyLuc > 0, 'không nhận được 3 sự kiện')
    await cho(300)
    assert.equal(A.nhan.length, 1)
    assert.equal(A.nhan[0].huy, true)
    assert.ok(A.nhan[0].huyLuc! - huyLuc < 200, `${A.nhan[0].huyLuc! - huyLuc} ms`)
    assert.ok(b.cong.nhatKy.some((x) => x.ma === 'khach_ngat'))
  } finally {
    await b.dong()
    await A.dong()
  }
})

test('ngắt khi đang gửi thân: nhà cung cấp nhận 0', async () => {
  const A = await mayGia((_q, r) => traJson(r, 200, choiceOk()))
  const b = await dungCong({ baseUrl: { groq: A.url }, keys: [keyCua('groq', 'k1')], models: [M] })
  try {
    const than = JSON.stringify(chat())
    await new Promise<void>((ok) => {
      const s = net.connect(b.port, '127.0.0.1', () => {
        s.write(`POST /v1/chat/completions HTTP/1.1\r\nHost: 127.0.0.1:${b.port}\r\nAuthorization: Bearer ${b.token.gia}\r\nContent-Type: application/json\r\nContent-Length: ${Buffer.byteLength(than) + 100}\r\n\r\n${than}`)
        setTimeout(() => {
          s.destroy()
          ok()
        }, 50)
      })
    })
    await cho(150)
    assert.equal(A.nhan.length, 0)
    assert.ok(b.cong.nhatKy.some((x) => x.ma === 'khach_ngat'))
  } finally {
    await b.dong()
    await A.dong()
  }
})

test('phản hồi không stream ghi xong rồi res mới close: không ghi khach_ngat', async () => {
  const A = await mayGia((_q, r) => traJson(r, 200, choiceOk()))
  const b = await dungCong({ baseUrl: { groq: A.url }, keys: [keyCua('groq', 'k1')], models: [M] })
  try {
    assert.equal((await goiCong(b, { body: chat() })).status, 200)
    await cho(50)
    assert.equal(b.cong.nhatKy.some((x) => x.ma === 'khach_ngat'), false)
    assert.equal(A.nhan[0].huy, false)
  } finally {
    await b.dong()
    await A.dong()
  }
})

test('lỗi sau khi đã gửi byte đầu: 0 lần gọi thêm, luồng đóng bằng sự kiện lỗi tự dựng', async () => {
  const A = await mayGia((_q, r) => {
    r.writeHead(200, { 'Content-Type': 'text/event-stream' })
    r.write(suKienSSE(0))
    setTimeout(() => r.destroy(), 30)
  })
  const b = await dungCong({ baseUrl: { groq: A.url }, keys: [keyCua('groq', 'k1'), keyCua('groq', 'k2')], models: [M] })
  try {
    const t = await goiCong(b, { body: chat(M, { stream: true }) })
    await cho(200) // lần gọi thừa (nếu có) chạy sau khi khách đã nhận xong
    assert.equal(A.nhan.length, 1)
    assert.match(t.body, /"code":"khong_ro_ket_qua"/)
  } finally {
    await b.dong()
    await A.dong()
  }
})

test('ngân sách key bằng 0: 0 lần gọi, het_ngan_sach', async () => {
  const A = await mayGia((_q, r) => traJson(r, 200, choiceOk()))
  const b = await dungCong({ baseUrl: { groq: A.url }, keys: [keyCua('groq', 'k1')], models: [M] })
  b.nganSach.key = 0
  try {
    assert.equal(maLoiCua(await goiCong(b, { body: chat() })), 'het_ngan_sach')
    b.nganSach.key = 5
    b.nganSach.tong = 0
    assert.equal(maLoiCua(await goiCong(b, { body: chat() })), 'het_ngan_sach')
    assert.equal(A.nhan.length, 0)
  } finally {
    await b.dong()
    await A.dong()
  }
})

// Duet vòng 1 VỪA 1: Groq gửi `x-ratelimit-reset-requests: 2m59.56s`; `soNguyen` bỏ nó nên giờ đặt lại thành 60 giây.
test('docThoiLuong: h/m/s/ms, số lẻ, dạng Groq/OpenAI; dạng sai trả null', () => {
  const ca: [string, number | null][] = [
    ['2m59.56s', 179_560],
    ['7.66s', 7660],
    ['1h2m3s', 3_723_000],
    ['1h', 3_600_000],
    ['6m0s', 360_000],
    ['250ms', 250],
    ['20ms', 20],
    ['1s250ms', 1250],
    ['1m30ms', 60_030],
    ['1d2h', 93_600_000],
    ['1.5h', 5_400_000],
    ['59.9999s', 60_000],
    ['1.0005s', 1001],
    ['60', 60_000],
    ['1.5', 1500],
    [' 2M5S ', 125_000],
    ['', null],
    ['abc', null],
    ['5x', null],
    ['-3s', null],
    ['1s2m', null],
    ['2m2m', null],
    ['m5s', null],
    ['5 s', null],
    ['1e3s', null],
    ['10000000000000s', null]
  ]
  for (const [vao, mong] of ca) assert.equal(docThoiLuong(vao), mong, `docThoiLuong(${JSON.stringify(vao)})`)
  assert.equal(docThoiLuong(null), null)
  assert.equal(docThoiLuong(undefined), null)
})

test('docHanMuc: giờ đặt lại dạng thời lượng của Groq (2m59.56s) = 179,56 giây, không rơi về 60 giây', () => {
  const now = 1_700_000_000_000
  const loc = (reset: string | null, ten = 'requests') => (k: string) =>
    ({ [`x-ratelimit-limit-${ten}`]: '1000', [`x-ratelimit-remaining-${ten}`]: '50', [`x-ratelimit-reset-${ten}`]: reset as string })[k] ?? null
  const dat = (reset: string | null, ten?: string) => docHanMuc(loc(reset, ten), now)[0].datLaiLuc - now
  assert.equal(dat('2m59.56s'), 179_560)
  assert.equal(dat('7.66s'), 7660)
  assert.equal(dat('1h2m3s'), 3_723_000)
  assert.equal(dat('250ms'), 250)
  assert.equal(dat('60'), 60_000)
  assert.equal(dat('120'), 120_000)
  assert.equal(dat('2m59.56s', 'tokens'), 179_560)
  // không đọc được: mặc định 60 giây (cửa sổ ngày: tới nửa đêm UTC), không ném lỗi
  assert.equal(dat('rác'), 60_000)
  assert.equal(dat('2m59.56s', 'requests-day') > 0, true)
  assert.equal(dat('rác', 'requests-day') > 60_000, true)
  // mốc epoch giây vẫn đọc như cũ (mốc mili giây 13 chữ số: `soNguyen` chỉ nhận ≤ 12 chữ số nên rơi về mặc định, có từ trước, ngoài phạm vi)
  assert.equal(docHanMuc(loc(String(Math.floor(now / 1000) + 90)), now)[0].datLaiLuc, (Math.floor(now / 1000) + 90) * 1000)
})

test('90%: limit=100 remaining=9 → key 2; remaining=11 → vẫn key 1; remaining=10 (ranh giới) → key 2; mọi key ≥ 90% → 0 lần gọi', async () => {
  let con = '9'
  const A = await mayGia((_q, r) => traJson(r, 200, choiceOk(), { 'x-ratelimit-limit-requests': '100', 'x-ratelimit-remaining-requests': con, 'x-ratelimit-reset-requests': '60' }))
  const k1 = keyCua('groq', 'k1')
  const k2 = keyCua('groq', 'k2')
  const keyDung = () => (A.nhan.at(-1)!.headers.authorization === `Bearer ${k1.khoa}` ? 'k1' : 'k2')
  for (const [c, mong] of [
    ['9', 'k2'],
    ['11', 'k1'],
    ['10', 'k2']
  ] as const) {
    const b = await dungCong({ baseUrl: { groq: A.url }, keys: [k1, k2], models: [M] })
    con = c
    await goiCong(b, { body: chat() })
    assert.equal(keyDung(), 'k1')
    con = '50'
    await goiCong(b, { body: chat() })
    assert.equal(keyDung(), mong, `remaining=${c}`)
    await b.dong()
  }
  const b = await dungCong({ baseUrl: { groq: A.url }, keys: [k1, k2], models: [M] })
  con = '5'
  await goiCong(b, { body: chat() })
  await goiCong(b, { body: chat() })
  const n = A.nhan.length
  const t = await goiCong(b, { body: chat() })
  assert.equal(A.nhan.length, n)
  assert.equal(maLoiCua(t), 'nha_429')
  assert.equal(t.headers['retry-after'], undefined)
  assert.equal(b.cong.tinhTrangKey(k1).phanTram, 95)
  await b.dong()
  await A.dong()
})

test('deactivate (dong): cổng đóng, không còn lịch hẹn, luồng đang chạy bị hủy, nối lại bị từ chối', async () => {
  const A = await mayGia(() => {}) // treo
  const b = await dungCong({ baseUrl: { groq: A.url }, keys: [keyCua('groq', 'k1')], models: [M] })
  const p = goiCong(b, { body: chat() }).catch(() => null)
  await cho(80)
  assert.equal(b.cong.soDangGoi, 1)
  assert.equal(b.cong.soHen, 1)
  await b.cong.dong()
  await p
  await cho(50)
  assert.equal(b.cong.soHen, 0)
  assert.equal(b.cong.soDangGoi, 0)
  assert.equal(A.nhan[0].huy, true)
  const noi = await new Promise<boolean>((ok) => {
    const s = net.connect(b.port, '127.0.0.1', () => {
      s.destroy()
      ok(true)
    })
    s.on('error', () => ok(false))
  })
  assert.equal(noi, false)
  await A.dong()
})
