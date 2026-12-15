// Worker của plugin (GĐ2): làm mới định kỳ + theo sự kiện, cập nhật thanh trạng thái, trả danh
// sách phiên cho bảng (GĐ3) qua `phien.ds`.
// Có `statusBarItems` nên Orca giữ worker chạy suốt khi plugin bật (host API, statusBar.update).
import type { OrcaWorkerApi } from 'orca/worker'
import './protocol'
import { TheoDoi, thanhTrangThai } from './theo-doi'
import { gocMacDinh } from './tim-tep'
import { DatTen, doiTenThat, idChat } from './dat-ten'

export const ID_THANH = 'phien-cache'
export const CHU_KY_MS = 20_000
/** Độ dài tối đa của lời nhắc trên thanh trạng thái (tài liệu Orca không ghi giới hạn; giữ ngắn). */
export const TOOLTIP_TOI_DA = 500

export const catChu = (s: string, n: number) => (s.length <= n ? s : s.slice(0, n - 1) + '…')

let hen: ReturnType<typeof setInterval> | undefined

export default function activate(orca: OrcaWorkerApi): void {
  const td = new TheoDoi(orca.host as any, gocMacDinh(), Date.now, (s) => orca.log(s))
  let chuCu = ''
  let dsCu = ''

  const ma = (e: unknown) => String((e as { code?: string }).code ?? 'loi') // chỉ mã lỗi, không ghi thông điệp

  const capNhat = async () => {
    let buoc = 'lamMoi'
    try {
      await td.lamMoi()
      const ds = td.tom()
      // Báo các bảng đang mở khi danh sách đổi (bảng không tự hỏi lại theo giờ). Lỗi ở đây
      // không được chặn việc cập nhật thanh trạng thái.
      const dsChu = JSON.stringify(ds.map(({ cache, ...d }) => ({ ...d, cache: cache && { kind: cache.kind, hetLuc: cache.hetLuc } })))
      if (dsChu !== dsCu) {
        dsCu = dsChu
        try {
          orca.panels.post('phien.doi', { luc: Date.now() })
        } catch (e) {
          orca.log(`[loi] panels.post ${ma(e)}`)
        }
      }
      buoc = 'statusBar.update'
      const t = thanhTrangThai(ds)
      const chu = JSON.stringify(t)
      if (chu !== chuCu) {
        const doiChu = !chuCu || JSON.parse(chuCu).text !== t.text
        try {
          await orca.host.call('statusBar.update', { id: ID_THANH, text: catChu(t.text, 80), tone: t.tone, tooltip: catChu(t.tooltip, TOOLTIP_TOI_DA) })
        } catch (e) {
          // Orca từ chối (vd lời nhắc quá dài): cập nhật chữ và màu, bỏ lời nhắc.
          orca.log(`[loi] statusBar.update ${ma(e)}`)
          await orca.host.call('statusBar.update', { id: ID_THANH, text: catChu(t.text, 80), tone: t.tone })
        }
        chuCu = chu // chỉ nhớ sau khi cập nhật được, để lần sau thử lại nếu lỗi
        if (doiChu) orca.log(`[thanh] ${t.text}`) // chỉ ghi khi chữ đổi, không ghi mỗi lần lời nhắc đếm phút
      }
    } catch (e) {
      orca.log(`[loi] ${buoc} ${ma(e)}`)
    }
  }

  const datTen = new DatTen(
    { get: (k) => orca.storage.get(k), set: (k, v) => orca.storage.set(k, v as any) },
    doiTenThat,
    Date.now,
    (s) => orca.log(s)
  )
  const batDatTen = async () => (await orca.settings.get('datTen')) !== false
  void batDatTen().then((bat) => (bat ? datTen.damBaoMoc() : undefined)).catch(() => {})

  orca.events.on('agent.status.changed', async (p) => {
    td.suKien(p) // phiên đã biết: đổi trạng thái ngay; phiên lạ: lần làm mới dưới sẽ thêm vào
    await capNhat()
    // Đặt tên phiên chat mới (3A). Lỗi ở đây không được làm hỏng phần theo dõi.
    try {
      const id = idChat(p.paneKey)
      const tt = p.sessionId ? td.thongTin(p.sessionId) : null
      if (id && tt && (await batDatTen())) {
        const ten = await datTen.xet(id, tt.tep, tt.duAn)
        if (ten) orca.log(`[datTen] đã đặt: ${ten}`)
      }
    } catch (e) {
      orca.log(`[loi] datTen ${String((e as { code?: string }).code ?? 'loi')}`)
    }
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
