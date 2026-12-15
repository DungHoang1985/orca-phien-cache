import { assert, mountWorker, test } from 'orca/testing'
import * as main from './worker'

test('worker GĐ1 khởi động được, không gọi host', async () => {
  const w = await mountWorker(main)
  assert.deepEqual(w.refusals, [])
  await w.deactivate()
})
