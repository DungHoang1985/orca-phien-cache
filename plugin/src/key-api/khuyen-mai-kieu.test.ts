// Tin khuyến mại cũ hơn 14 ngày (hoặc ngày kiểm hỏng) phải ghi «cần cập nhật».
import { assert, test } from 'orca/testing'
import { canCapNhat, KM_CU_SAU_NGAY, tuoiNgay } from './khuyen-mai-kieu'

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
