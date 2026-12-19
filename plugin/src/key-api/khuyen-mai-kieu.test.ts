// Tin khuyến mại cũ hơn 14 ngày (hoặc ngày kiểm hỏng) phải ghi «cần cập nhật».
import { assert, test } from 'orca/testing'
import { loaiHienThi, canCapNhat, KM_CU_SAU_NGAY, tuoiNgay } from './khuyen-mai-kieu'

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
