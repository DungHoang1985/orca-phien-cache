// Hợp đồng bảng <-> worker. Không có tiêu đề phiên ở đâu cả.
import type { DongMay } from './may'
import type { ChiTiet, DongTom } from './theo-doi'
export {}

/** Công tắc làm ấm của một phiên trên bảng tổng. */
export type CongTac = {
  bat: boolean
  /** Lý do không bật được lúc này (null: bật được). */
  khoaLyDo: string | null
  /** Lý do tự tắt lần gần nhất (chỉ khi đang tắt). */
  tatLyDo: string | null
  lanToi: number | null
  lyDoKhong: string | null
}

declare module 'orca' {
  interface PluginRequests {
    /** Danh sách phiên đang theo dõi, phiên cần chú ý lên đầu. */
    'phien.ds': { output: DongTom[] }
    /** Bật/tắt làm ấm một phiên; trả lý do nếu không bật được. */
    'lamAm.dat': { input: { sessionId: string; bat: boolean }; output: { ok: boolean; lyDo?: string } }
    /** Lối cho máy (Thủy Còi): mọi phiên kèm phút còn lại, làm ấm, khóa và lý do. Xem src/may.ts. */
    'phien.may': { output: DongMay[] }
    /** Công tắc làm ấm của mọi phiên làm ấm được, theo sessionId. */
    'lamAm.ds': { output: Record<string, CongTac> }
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
