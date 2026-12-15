// Hợp đồng bảng <-> worker. Không có tiêu đề phiên ở đâu cả.
import type { ChiTiet, DongTom } from './theo-doi'
export {}

declare module 'orca' {
  interface PluginRequests {
    /** Danh sách phiên đang theo dõi, phiên cần chú ý lên đầu. */
    'phien.ds': { output: DongTom[] }
    /** Bật/tắt làm ấm một phiên; trả lý do nếu không bật được. */
    'lamAm.dat': { input: { sessionId: string; bat: boolean }; output: { ok: boolean; lyDo?: string } }
    /** Trạng thái làm ấm của một phiên cho bảng. */
    'lamAm.xem': {
      input: { sessionId: string }
      output: {
        khoa: boolean
        bat: boolean
        soLanGui: number
        tatLyDo: string | null
        lanToi: number | null
        lyDoKhong: string | null
        cuoi: { luc: number; ok: boolean; ma?: string } | null
        cau: string
      }
    }
    /** Chi tiết một phiên; null nếu không còn theo dõi. */
    'phien.chiTiet': { input: { sessionId: string }; output: ChiTiet | null }
  }
  interface PluginPanelEvents {
    /** Worker báo danh sách phiên đã đổi; bảng hỏi lại. */
    'phien.doi': { luc: number }
  }
}
