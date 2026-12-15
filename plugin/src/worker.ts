// Worker của plugin (GĐ2): làm mới định kỳ + theo sự kiện, cập nhật thanh trạng thái, trả danh
// sách phiên cho bảng (GĐ3) qua `phien.ds`.
// Có `statusBarItems` nên Orca giữ worker chạy suốt khi plugin bật (host API, statusBar.update).
import type { OrcaWorkerApi } from 'orca/worker'
import './protocol'
import { TheoDoi, thanhTrangThai } from './theo-doi'
import { gocMacDinh } from './tim-tep'

export const ID_THANH = 'phien-cache'
export const CHU_KY_MS = 20_000

let hen: ReturnType<typeof setInterval> | undefined

export default function activate(orca: OrcaWorkerApi): void {
  const td = new TheoDoi(orca.host as any, gocMacDinh(), Date.now, (s) => orca.log(s))
  let chuCu = ''
  let dsCu = ''

  const capNhat = async () => {
    try {
      await td.lamMoi()
      const ds = td.tom()
      // Báo các bảng đang mở khi danh sách đổi (bảng không tự hỏi lại theo giờ).
      const dsChu = JSON.stringify(ds.map(({ cache, ...d }) => ({ ...d, cache: cache && { kind: cache.kind, hetLuc: cache.hetLuc } })))
      if (dsChu !== dsCu) {
        dsCu = dsChu
        orca.panels.post('phien.doi', { luc: Date.now() })
      }
      const t = thanhTrangThai(ds)
      const chu = JSON.stringify(t)
      if (chu !== chuCu) {
        const doiChu = !chuCu || JSON.parse(chuCu).text !== t.text
        chuCu = chu
        await orca.host.call('statusBar.update', { id: ID_THANH, text: t.text, tone: t.tone, tooltip: t.tooltip })
        if (doiChu) orca.log(`[thanh] ${t.text}`) // chỉ ghi khi chữ đổi, không ghi mỗi lần lời nhắc đếm phút
      }
    } catch (e) {
      orca.log(`[loi] ${String((e as { code?: string }).code ?? 'loi')}`) // chỉ mã lỗi, không ghi thông điệp
    }
  }

  orca.events.on('agent.status.changed', (p) => {
    td.suKien(p) // phiên đã biết: đổi trạng thái ngay; phiên lạ: lần làm mới dưới sẽ thêm vào
    return capNhat()
  })
  orca.panels.handle('phien.ds', async () => {
    await td.lamMoi()
    return JSON.parse(JSON.stringify(td.tom()))
  })
  orca.panels.handle('phien.chiTiet', async ({ sessionId }) => {
    await td.lamMoi()
    return JSON.parse(JSON.stringify(td.chiTiet(sessionId)))
  })
  void capNhat()
  hen = setInterval(() => void capNhat(), CHU_KY_MS)
  // Không giữ tiến trình sống chỉ vì bộ hẹn giờ (Orca tự giữ worker khi có statusBarItems).
  ;(hen as { unref?: () => void }).unref?.()
}

export function deactivate(): void {
  if (hen) clearInterval(hen)
  hen = undefined
}
