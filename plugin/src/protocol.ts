// Hợp đồng bảng <-> worker. Không có tiêu đề phiên ở đâu cả.
import type { DongMay } from './may'
import type { ChiTiet, DongTom } from './theo-doi'
export {}

declare module 'orca' {
  interface PluginRequests {
    /** Danh sách phiên đang theo dõi, phiên cần chú ý lên đầu. */
    'phien.ds': { output: DongTom[] }
    /** Lối cho máy (Thủy Còi): mọi phiên kèm phút còn lại, cờ tương thích của chức năng đã ngừng. Xem src/may.ts. */
    'phien.may': { output: DongMay[] }
    /** Chi tiết một phiên; null nếu không còn theo dõi. */
    'phien.chiTiet': { input: { sessionId: string }; output: ChiTiet | null }
  }
  interface PluginPanelEvents {
    /** Worker báo danh sách phiên đã đổi; bảng hỏi lại. */
    'phien.doi': { luc: number }
  }
}
