// Tin khuyến mại cũ hơn 14 ngày (hoặc ngày kiểm hỏng) phải ghi «cần cập nhật».
import { assert, test } from 'orca/testing'
import { loaiHienThi, canCapNhat, hanTuyetDoi, KM_CU_SAU_NGAY, tuoiNgay } from './khuyen-mai-kieu'

const NGAY_MS = 86_400_000
const NOW = Date.parse('2026-12-19T12:00:00Z')

test('tuổi ngày tính từ ngày kiểm; quá 14 ngày thì cần cập nhật, chưa quá thì không', () => {
  assert.equal(tuoiNgay('2026-12-18', NOW), 1)
  assert.equal(canCapNhat('2026-12-18', NOW), false)
  assert.equal(canCapNhat(new Date(NOW - KM_CU_SAU_NGAY * NGAY_MS).toISOString().slice(0, 10), NOW), false)
  assert.equal(canCapNhat(new Date(NOW - (KM_CU_SAU_NGAY + 2) * NGAY_MS).toISOString().slice(0, 10), NOW), true)
})

test('ngày kiểm hỏng (sai dạng) coi như cần cập nhật, không coi là mới', () => {
  assert.equal(tuoiNgay('19/12/2026', NOW), null)
  assert.equal(canCapNhat('19/12/2026', NOW), true)
  assert.equal(canCapNhat('', NOW), true)
})

test('NHẸ PR #8: ngày kiểm ở tương lai hay không có thật (2026-02-30) → cần cập nhật, không coi là mới', () => {
  const now = Date.parse('2026-12-19T08:00:00Z')
  assert.equal(canCapNhat('2028-01-01', now), true)
  assert.equal(canCapNhat('2026-02-30', now), true)
  assert.equal(canCapNhat('2026-12-20', now), false) // lệch múi giờ một ngày: chấp nhận
  assert.equal(canCapNhat('2026-12-18', now), false)
})

test('NHẸ PR #8: khuyến mại có hạn đã qua ngày hết hạn → hiện «đã hết» dù ngày kiểm còn mới; mô tả không có ngày thì giữ loại', () => {
  const now = Date.parse('2026-12-19T08:00:00Z')
  assert.equal(loaiHienThi({ kind: 'limited_promotion', expires: 'đến 2026-12-10' }, now), 'expired_promotion')
  assert.equal(loaiHienThi({ kind: 'limited_promotion', expires: 'đến 2027-01-31' }, now), 'limited_promotion')
  assert.equal(loaiHienThi({ kind: 'limited_promotion', expires: '30 ngày sau cấp' }, now), 'limited_promotion')
  assert.equal(loaiHienThi({ kind: 'one_time_credit', expires: '2026-01-01' }, now), 'one_time_credit')
})

test('A7 (xác nhận hẹp PR #8): chỉ hạn TUYỆT ĐỐI làm hết hạn; ngày bắt đầu kèm thời lượng không phải hạn', () => {
  const now = Date.parse('2026-12-19T12:00:00Z')
  // Ngày giữa lời mô tả là MỐC BẮT ĐẦU: còn hạn tới 09/01/2027.
  assert.equal(loaiHienThi({ kind: 'limited_promotion', expires: '30 days from 2026-12-10' }, now), 'limited_promotion')
  assert.equal(loaiHienThi({ kind: 'limited_promotion', expires: '30 ngày kể từ 2026-12-10, rồi gia hạn tới 2026-12-12' }, now), 'limited_promotion')
  // Hạn tuyệt đối: đầu chuỗi, hay sau «đến / until / hết hạn».
  assert.equal(loaiHienThi({ kind: 'limited_promotion', expires: '2026-12-15 23:59 giờ Pacific (đã hết)' }, now), 'expired_promotion')
  assert.equal(loaiHienThi({ kind: 'limited_promotion', expires: 'until 2026-12-01' }, now), 'expired_promotion')
  assert.equal(loaiHienThi({ kind: 'limited_promotion', expires: 'Hết hạn: 2026-12-18' }, now), 'expired_promotion')
  assert.equal(loaiHienThi({ kind: 'limited_promotion', expires: '2027-01-31' }, now), 'limited_promotion')
  // Lượt 3: khoảng ngày lấy ngày KẾT THÚC; ngày bắt đầu kèm thời lượng là mô tả mơ hồ → giữ loại gốc.
  assert.equal(loaiHienThi({ kind: 'limited_promotion', expires: '2026-12-10 to 2027-01-01' }, now), 'limited_promotion')
  assert.equal(loaiHienThi({ kind: 'limited_promotion', expires: '2026-12-10 (start date), valid for 30 days' }, now), 'limited_promotion')
  assert.equal(loaiHienThi({ kind: 'limited_promotion', expires: '2026-11-01 to 2026-12-01' }, now), 'expired_promotion')
  // Ngày nằm GIỮA lời mô tả (không phải đầu chuỗi, không sau «đến / until / hết hạn»): mơ hồ → giữ loại gốc.
  assert.equal(loaiHienThi({ kind: 'limited_promotion', expires: 'Công bố ngày 2026-12-01, chưa có hạn cụ thể' }, now), 'limited_promotion')
  // Ngày không có thật: không phải hạn.
  assert.equal(loaiHienThi({ kind: 'limited_promotion', expires: '2026-02-30' }, now), 'limited_promotion')
})

test('nợ PR #8: khoảng ngày «~», «..», mũi tên, «/», «đến hết», ngày kèm giờ → lấy ngày KẾT THÚC', () => {
  const t = (s: string) => hanTuyetDoi(s)
  const cuoi = Date.parse('2027-01-01T00:00:00Z')
  for (const s of [
    '2026-12-10 ~ 2027-01-01',
    '2026-12-10～2027-01-01',
    '2026-12-10..2027-01-01',
    '2026-12-10 ... 2027-01-01',
    '2026-12-10 → 2027-01-01',
    '2026-12-10 -> 2027-01-01',
    '2026-12-10/2027-01-01',
    '2026-12-10 đến hết 2027-01-01',
    '2026-12-10 đến ngày 2027-01-01',
    '2026-12-10 đến hết ngày 2027-01-01',
    '2026-12-10T00:00:00Z/2027-01-01T23:59:00Z',
    '2026-12-10 00:00 - 2027-01-01T23:59'
  ])
    assert.equal(t(s), cuoi, s)
})

test('nợ PR #8: «until …» có nhãn rõ thì hạn là ngày đó, dù sau đó nói «30 days from …»', () => {
  const han = Date.parse('2026-12-10T00:00:00Z')
  for (const s of ['until 2026-12-10 (30 days from signup)', 'until 2026-12-10 (30 days from 2026-11-10)', 'đến hết 2026-12-10, tính từ ngày đăng ký', 'Expires on 2026-12-10 after signup'])
    assert.equal(hanTuyetDoi(s), han, s)
})

test('khoảng LẠ thì để chưa xác định (không báo hết hạn)', () => {
  for (const s of [
    '2026-12-10 ~',
    '2026-12-10 - TBD',
    '2026-12-10 – nay',
    '2026-12-10 — present',
    '2026-12-10 / ongoing',
    '2026-12-10.. còn mở',
    '2026-12-10 đến khi hết tín dụng',
    '2026-12-10 until further notice',
    '2026-12-10 | 2027-01-01',
    '2026-12-10 và 2027-01-01',
    'until 2026-12-10, extended to 2027-01-01',
    '2027-01-01 ~ 2026-12-10',
    '2026-12-10 ~ 2027-02-30',
    '30 days (until 2026-12-10)',
    '2026-12-01..2026-12-15..TBD',
    '2026-12-01 ~ 2026-12-15 ~ ongoing',
    '2026-12-01 to 2026-12-15 / TBD'
  ])
    assert.equal(hanTuyetDoi(s), null, s)
  // Đối chứng: khoảng đủ hai ngày, phần sau chỉ là lời ghi thêm.
  for (const s of ['2026-12-01..2026-12-15', '2026-12-01 ~ 2026-12-15 (new users)', '2026-12-01 to 2026-12-15 - new users only', '2026-12-01 ~ 2026-12-15 tokens x2', '2026-12-01 ~ 2026-12-15 total 100 credits'])
    assert.equal(hanTuyetDoi(s), Date.parse('2026-12-15'), s)
})
