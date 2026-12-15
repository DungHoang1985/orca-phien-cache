// Hợp đồng bảng <-> worker.
import type { DongTom } from './theo-doi'
export {}

declare module 'orca' {
  interface PluginRequests {
    /** Danh sách phiên đang theo dõi, phiên cần chú ý lên đầu. Không có tiêu đề phiên. */
    'phien.ds': { output: DongTom[] }
  }
}
