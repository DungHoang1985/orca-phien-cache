// Hợp đồng bảng <-> worker. Không có tiêu đề phiên ở đâu cả.
import type { ChiTiet, DongTom } from './theo-doi'
export {}

declare module 'orca' {
  interface PluginRequests {
    /** Danh sách phiên đang theo dõi, phiên cần chú ý lên đầu. */
    'phien.ds': { output: DongTom[] }
    /** Chi tiết một phiên; null nếu không còn theo dõi. */
    'phien.chiTiet': { input: { sessionId: string }; output: ChiTiet | null }
  }
  interface PluginPanelEvents {
    /** Worker báo danh sách phiên đã đổi; bảng hỏi lại. */
    'phien.doi': { luc: number }
  }
}
