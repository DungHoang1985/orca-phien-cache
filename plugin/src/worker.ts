// Worker của plugin. GĐ1 chỉ có bộ đọc và lõi tính toán (src/adapters, src/core); worker chạy
// thật (danh bạ agent, bộ ghép, đọc tăng dần, thanh trạng thái) làm ở GĐ2.
import type { OrcaWorkerApi } from 'orca/worker'

export default function activate(_orca: OrcaWorkerApi): void {
  // GĐ2
}
