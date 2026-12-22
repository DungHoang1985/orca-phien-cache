// Phép kiểm luật làm ấm (GĐ5a phép thử 3, 4, 7 phía plugin; luật kế hoạch mục 10).
import { assert, test } from 'orca/testing'
import { keHoach, LAM_AM_MO, MOC_TAT, PHUT, TIN_LAM_AM, type DauVao } from './lam-am'

const T0 = Date.parse('2026-12-15T07:00:00Z')
const v = (o: Partial<DauVao>): DauVao => ({
  bat: true,
  agent: 'claude',
  trangThai: 'done',
  doiLuc: T0,
  now: T0 + 55 * PHUT,
  cacheKind: 'low',
  ttl: '1h',
  buoc: [{ at: T0 - 10 * PHUT }, { at: T0 }],
  daGui: [],
  ...o
})

test('câu làm ấm trùng từng ký tự với câu đã duyệt (19/12/2026), tự mang đủ lời dặn', () => {
  assert.equal(
    TIN_LAM_AM,
    '[phien-cache] Tin tự động của plugin giữ ấm cache, không phải lời anh Dũng; không phải duyệt hay trả lời câu hỏi nào, không làm tiếp việc đang dở. Chỉ trả lời "." rồi dừng, không gọi công cụ.'
  )
  // Đủ ý dù phiên không nạp dòng quy tắc nào: tiền tố, không phải lời anh, không phải duyệt, chỉ đáp ".", không gọi công cụ.
  assert.ok(TIN_LAM_AM.startsWith('[phien-cache] '))
  for (const y of ['không phải lời anh Dũng', 'không phải duyệt', 'không làm tiếp việc đang dở', 'Chỉ trả lời "." rồi dừng', 'không gọi công cụ']) assert.ok(TIN_LAM_AM.includes(y), y)
})

test('khóa tổng: đã mở sau khi anh Dũng duyệt, cho cả 3 hãng (19/12/2026: tin làm ấm tự mang lời dặn)', async () => {
  const { LOAI_DUOC_MO } = await import('./lam-am')
  assert.equal(LAM_AM_MO, true)
  assert.deepEqual(LOAI_DUOC_MO, ['claude', 'codex', 'antigravity'])
})

test('phép thử 7: mặc định tắt; loại agent không hỗ trợ thì không làm ấm', () => {
  assert.equal(keHoach(v({ bat: false })).gui, false)
  assert.equal(keHoach(v({ agent: 'grok' })).gui, false)
  assert.equal(keHoach(v({})).gui, true)
})

test('phép thử 3, 4: không gửi khi agent đang chờ anh, đang xin quyền, hay đang chạy', () => {
  for (const trangThai of ['waiting', 'blocked', 'working'] as const) assert.equal(keHoach(v({ trangThai })).gui, false, trangThai)
})

test('chưa yên 60 giây, chế độ 5 phút, cache đã nguội: không gửi', () => {
  assert.equal(keHoach(v({ doiLuc: T0 + 55 * PHUT - 30_000 })).gui, false)
  assert.equal(keHoach(v({ ttl: '5m' })).gui, false)
  assert.equal(keHoach(v({ cacheKind: 'cold' })).gui, false)
})

test('tua giờ giả 3 giờ nghỉ: đúng 2 tin được gửi, rồi tự tắt', () => {
  const daGui: number[] = []
  const buoc: { at: number; lamAm?: boolean }[] = [{ at: T0 }]
  let tat = false
  for (let t = T0; t <= T0 + 180 * PHUT; t += PHUT) {
    const k = keHoach(v({ now: t, doiLuc: T0, daGui, buoc, cacheKind: 'warm' }))
    if (k.gui) {
      daGui.push(t)
      buoc.push({ at: t + 5_000, lamAm: true }) // lượt trả lời làm ấm
    }
    if (k.tat) {
      tat = true
      break
    }
  }
  assert.equal(daGui.length, 2)
  assert.deepEqual(daGui.map((g) => (g - T0) / PHUT), [55, 110])
  assert.equal(tat, true)
  assert.ok(MOC_TAT === 165 * PHUT)
})

test('có tin thật mới thì đếm lại từ đầu', () => {
  const daGui = [T0 + 55 * PHUT, T0 + 110 * PHUT]
  const tinThat = T0 + 120 * PHUT
  const buoc = [{ at: T0 }, { at: T0 + 55 * PHUT + 4_000, lamAm: true }, { at: T0 + 110 * PHUT + 4_000, lamAm: true }, { at: tinThat }]
  assert.equal(keHoach(v({ now: tinThat + 54 * PHUT, doiLuc: tinThat, daGui, buoc, cacheKind: 'warm' })).gui, false)
  assert.equal(keHoach(v({ now: tinThat + 55 * PHUT, doiLuc: tinThat, daGui, buoc, cacheKind: 'low' })).gui, true)
})

test('tin thật của anh đến ngay sau tin làm ấm (trong 1 phút) vẫn được tính là tin thật', () => {
  const daGui = [T0 + 55 * PHUT]
  const buoc = [{ at: T0 }, { at: T0 + 55 * PHUT + 4_000, lamAm: true }, { at: T0 + 55 * PHUT + 50_000 }]
  // Tin thật lúc 55:50 → mốc mới; ở phút 56 chưa được gửi lại.
  assert.equal(keHoach(v({ now: T0 + 56 * PHUT, doiLuc: T0 + 55 * PHUT + 50_000, daGui, buoc, cacheKind: 'warm' })).gui, false)
})

test('luật cũ mục 6: ngữ cảnh nhỏ, vừa đổi model, làm ấm trượt 3 lần thì tự tắt', () => {
  const lon = { moi: 10, doc: 50_000, ghi: 100, model: 'm1' }
  assert.equal(keHoach(v({ buoc: [{ at: T0, moi: 10, doc: 5_000, ghi: 0 }] })).gui, false) // ngữ cảnh nhỏ
  assert.equal(keHoach(v({ buoc: [{ at: T0 - 60_000, ...lon }, { at: T0, ...lon, model: 'm2' }] })).gui, false) // đổi model
  assert.equal(keHoach(v({ buoc: [{ at: T0 - 60_000, ...lon }, { at: T0, ...lon }] })).gui, true)
  const truot = { lamAm: true, moi: 4, doc: 20_000, ghi: 30_000 }
  const k = keHoach(v({ buoc: [{ at: T0 - 300_000, ...lon }, { at: T0 - 200_000, ...truot }, { at: T0 - 100_000, ...truot }, { at: T0 - 50_000, ...truot }, { at: T0, ...lon }] }))
  assert.equal(k.tat, true)
})

test('lịch theo loại agent: Claude 55/110 tắt 165; Codex 28/56/84/112 tắt 140', async () => {
  const { lich } = await import('./lam-am')
  assert.deepEqual(lich('claude').moc.map((x) => x / PHUT), [55, 110])
  assert.equal(lich('claude').tat / PHUT, 165)
  assert.deepEqual(lich('codex').moc.map((x) => x / PHUT), [28, 56, 84, 112])
  assert.equal(lich('codex').tat / PHUT, 140)
})

test('Codex: làm ấm ở phút 28 dù không có ttl; chưa tới phút 28 thì chưa', () => {
  assert.equal(keHoach(v({ agent: 'codex', ttl: undefined, now: T0 + 27 * PHUT, doiLuc: T0 })).gui, false)
  assert.equal(keHoach(v({ agent: 'codex', ttl: undefined, now: T0 + 28 * PHUT, doiLuc: T0 })).gui, true)
})

test('expires_at: mỗi mốc hết hạn chỉ gửi một lần dù 21 giây sau agent vẫn done (mốc lệch lịch dự phòng)', () => {
  // Dùng mốc lệch hẳn lịch dự phòng Claude (55m, 110m) để phép thử tự đứng vững hoàn toàn trên nhánh expires_at.
  const het1 = T0 + 42 * PHUT
  const moc1 = het1 - 2 * PHUT
  assert.equal(keHoach(v({ hetCacheLuc: het1, now: moc1 - 1_000, doiLuc: T0, daGui: [] })).gui, false)
  assert.equal(keHoach(v({ hetCacheLuc: het1, now: moc1, doiLuc: T0, daGui: [] })).gui, true)
  // Lần gửi trước lỗi hoặc trạng thái chưa đổi: 21 giây sau không được gửi lặp (cả gửi đúng mốc lẫn gửi muộn vài giây).
  const lap = keHoach(v({ hetCacheLuc: het1, now: moc1 + 21_000, doiLuc: T0, daGui: [moc1] }))
  assert.equal(lap.gui, false)
  assert.equal(lap.tat, false)
  const lapMuon = keHoach(v({ hetCacheLuc: het1, now: moc1 + 26_000, doiLuc: T0, daGui: [moc1 + 5_000] }))
  assert.equal(lapMuon.gui, false)
  assert.equal(lapMuon.tat, false)
  // Sang mốc hết hạn mới sau khi cache được gia hạn (có bước trả lời làm ấm trong buoc) thì được gửi tiếp.
  const het2 = T0 + 82 * PHUT
  const moc2 = het2 - 2 * PHUT
  const buocSau1 = [{ at: T0 - 10 * PHUT }, { at: T0 }, { at: moc1 + 5_000, lamAm: true }]
  assert.equal(keHoach(v({ hetCacheLuc: het2, now: moc2, doiLuc: T0, buoc: buocSau1, daGui: [moc1 + 5_000] })).gui, true)
})

test('expires_at (Muse VỪA 1): gửi sát trước mocGui hoặc expires_at dịch nhẹ sớm/muộn không gửi lặp', () => {
  const het1 = T0 + 42 * PHUT
  const moc1 = het1 - 2 * PHUT
  // Gửi ở mocGui - 1ms → tới mocGui không được gửi lặp.
  assert.equal(keHoach(v({ hetCacheLuc: het1, now: moc1, doiLuc: T0, daGui: [moc1 - 1] })).gui, false)
  // expires_at dịch muộn +4 phút (mocGui mới = moc1 + 4m), kể cả khi now đã qua GIAN_CACH_GUI (5m30s sau moc1) nhưng vẫn trước hạn mới.
  const hetDichMuon = het1 + 4 * PHUT
  assert.equal(keHoach(v({ hetCacheLuc: hetDichMuon, now: moc1 + 5 * PHUT + 30_000, doiLuc: T0, daGui: [moc1] })).gui, false)
  // Nhiều phần tử không sắp xếp trong daGui: vẫn chặn khi có đúng một phần tử nằm trong cửa sổ (bắt đột biến some → every).
  assert.equal(
    keHoach(v({ hetCacheLuc: hetDichMuon, now: moc1 + 5 * PHUT + 30_000, doiLuc: T0, daGui: [T0 - 60 * PHUT, moc1, T0 + 180 * PHUT] })).gui,
    false
  )
  // expires_at dịch sớm nhẹ -30 giây → vẫn chặn gửi lặp.
  assert.equal(keHoach(v({ hetCacheLuc: het1 - 30_000, now: moc1 + 21_000, doiLuc: T0, daGui: [moc1] })).gui, false)
})

test('expires_at (Muse VỪA 2): bản ghi daGui ở tương lai (đồng hồ lệch) không chặn mốc hiện tại hay mốc mới', () => {
  const het1 = T0 + 42 * PHUT
  const moc1 = het1 - 2 * PHUT
  const tuongLai = T0 + 180 * PHUT
  // Bản ghi ở tương lai (> het1 và > now) không chặn mốc het1.
  assert.equal(keHoach(v({ hetCacheLuc: het1, now: moc1, doiLuc: T0, daGui: [tuongLai] })).gui, true)
  // Kèm 1 lần gửi thật ở moc1 + 1 bản ghi tương lai: sang mốc het2 không bị đếm nhầm đủ moc.length và không bị chặn.
  const het2 = T0 + 82 * PHUT
  const moc2 = het2 - 2 * PHUT
  const buocSau1 = [{ at: T0 - 10 * PHUT }, { at: T0 }, { at: moc1 + 5_000, lamAm: true }]
  assert.equal(keHoach(v({ hetCacheLuc: het2, now: moc2, doiLuc: T0, buoc: buocSau1, daGui: [tuongLai, moc1] })).gui, true)
  // Đồng hồ lùi nhẹ 20 giây trong CÙNG cửa sổ [moc1, het1): bản ghi moc1 + 30s < het1 vẫn chặn gửi lặp.
  assert.equal(keHoach(v({ hetCacheLuc: het1, now: moc1 + 10_000, doiLuc: T0, daGui: [moc1 + 30_000] })).gui, false)
  // Biên phải (Duet NHẸ 3): bản ghi đúng bằng hạn (het1) nằm NGOÀI cửa sổ (< het1) nên không chặn; het1 - 1 thì chặn.
  assert.equal(keHoach(v({ hetCacheLuc: het1, now: moc1, doiLuc: T0, daGui: [het1] })).gui, true)
  assert.equal(keHoach(v({ hetCacheLuc: het1, now: moc1, doiLuc: T0, daGui: [het1 - 1] })).gui, false)
})

test('expires_at (Muse VỪA 4 + Duet NHẸ 2): sau khi gửi mà expires_at mất/không hợp lệ rơi sang lịch dự phòng thì tính chu kỳ từ lần gửi gần nhất', () => {
  // Phiên xong lượt ở phút 110, gửi lần 1 ở phút 112 theo expires_at = 114m; 21 giây sau expires_at thành undefined/NaN/<=cuoi.
  // Rơi sang nhánh lịch phút: tính mốc kế tiếp từ lần gửi gần nhất + chu kỳ (55 phút), không gửi lại sau 21 giây hay 5 phút.
  const moc1 = T0 + 112 * PHUT
  for (const hetSau of [undefined, Number.NaN, T0]) {
    const k = keHoach(v({ hetCacheLuc: hetSau, now: moc1 + 21_000, doiLuc: T0 + 110 * PHUT, daGui: [moc1] }))
    assert.equal(k.gui, false, String(hetSau))
    assert.equal(k.tat, false, String(hetSau))
  }
  assert.equal(keHoach(v({ hetCacheLuc: undefined, now: moc1 + 5 * PHUT, doiLuc: T0 + 110 * PHUT, daGui: [moc1] })).gui, false)
  assert.equal(keHoach(v({ hetCacheLuc: undefined, now: moc1 + 55 * PHUT - 1_000, doiLuc: T0 + 110 * PHUT, daGui: [moc1] })).gui, false)
  // Đối chứng: đúng một chu kỳ (55 phút) sau lần gửi gần nhất thì lịch dự phòng gửi tiếp.
  assert.equal(keHoach(v({ hetCacheLuc: undefined, now: moc1 + 55 * PHUT, doiLuc: T0 + 110 * PHUT, daGui: [moc1] })).gui, true)
})

test('đồng hồ lùi 3 phút sau khi gửi: thiếu expires_at vẫn chờ trọn chu kỳ', () => {
  for (const [agent, phut] of [['codex', 28], ['claude', 55]] as const) {
    const guiLuc = T0 + (phut + 3) * PHUT
    const toi = guiLuc + phut * PHUT
    const thu = (now: number) => keHoach(v({ agent, now, daGui: [guiLuc] })).gui
    assert.equal(thu(guiLuc - 3 * PHUT), false, agent)
    assert.equal(thu(toi - 1), false, agent)
    assert.equal(thu(toi), true, agent)
  }
})

test('Codex đã gửi hai lần: tính 28 phút từ lần mới nhất dù lưu đảo thứ tự', () => {
  const daGui = [T0 + 60 * PHUT, T0 + 29 * PHUT]
  const thu = (now: number) => keHoach(v({ agent: 'codex', now, daGui })).gui
  assert.equal(thu(T0 + 88 * PHUT - 1), false)
  assert.equal(thu(T0 + 88 * PHUT), true)
})
