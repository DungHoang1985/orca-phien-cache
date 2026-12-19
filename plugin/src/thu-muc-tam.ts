// Chỉ dùng trong phép thử. Mỗi TestContext sở hữu đúng những thư mục nó tạo.
import { mkdtempSync, realpathSync, promises as fs } from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'
import type { TestContext } from 'node:test'

export function thuMucTam(t: Pick<TestContext, 'after'>, tienTo: string): string {
  if (!/^[a-z0-9-]+-$/.test(tienTo)) throw new Error('Tiền tố thư mục tạm không hợp lệ')
  // Đồng bộ: không có khoảng await giữa tạo thư mục và đăng ký dọn.
  const dir = mkdtempSync(path.join(realpathSync(os.tmpdir()), tienTo))
  const don = () => fs.rm(dir, { recursive: true, force: true, maxRetries: 3, retryDelay: 50 })
  // fs.rm xóa bản thân symlink/junction, không đi vào đích. Không resolve dir khi dọn.
  t.after(don)
  return dir
}
