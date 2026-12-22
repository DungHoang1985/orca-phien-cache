// Worker của plugin (GĐ2): làm mới định kỳ + theo sự kiện, cập nhật thanh trạng thái, trả danh
// sách phiên cho bảng (GĐ3) qua `phien.ds`.
// Có `statusBarItems` nên Orca giữ worker chạy suốt khi plugin bật (host API, statusBar.update).
import type { OrcaWorkerApi } from 'orca/worker'
import './protocol'
import { TheoDoi, thanhTrangThai, TOOLTIP_TOI_DA, type DongTom } from './theo-doi'
import { gocMacDinh } from './tim-tep'
import { DatTen, doiTenThat, idChat } from './dat-ten'
import { docLichTuDongOrca } from './lich-tu-dong'
import { BangIdChat } from './bang-id-chat'
import { dongMay, duongSapNguoi, TepSapNguoi, type DongMay } from './may'
import { kichHoatKeyApi, tatKeyApi } from './key-api/worker-key'

export const ID_THANH = 'phien-cache'
export const CHU_KY_MS = 20_000
/** Phiên chờ đặt tên quá bấy lâu thì thôi (đã đóng, hay không có tệp nhật ký). */
export const CHO_DAT_TEN_MS = 24 * 3_600_000
// Giới hạn lời nhắc (256 ký tự, đo 15/12/2026) đặt ở theo-doi.ts. Lỗi vượt giới hạn làm thanh đứng yên
// từ khoảng 13:06 tới 15:46 cùng ngày.

export const catChu = (s: string, n: number) => (s.length <= n ? s : s.slice(0, n - 1) + '…')

let hen: ReturnType<typeof setInterval> | undefined

export default async function activate(orca: OrcaWorkerApi): Promise<void> {
  const td = new TheoDoi(orca.host as any, gocMacDinh(), Date.now, (s) => orca.log(s), docLichTuDongOrca)
  let chuCu = ''
  let dsCu = ''

  const ma = (e: unknown) => String((e as { code?: string })?.code ?? 'loi') // chỉ mã lỗi, không ghi thông điệp

  const bangId = new BangIdChat({
    kho: { get: (k) => orca.storage.get(k), set: (k, v) => orca.storage.set(k, v as any) },
    log: (s) => orca.log(s)
  })

  /** Danh sách phiên cho máy (phien.may, tệp sap-nguoi.json). */
  const dsMay = async (): Promise<DongMay[]> => {
    const now = Date.now()
    const ds = td.tomHien().filter((d): d is DongTom & { sessionId: string } => !!d.sessionId)
    // Chỉ đưa id chat còn chứa đúng phiên (máy ngoài gửi theo id này: không đưa id đã chuyển phiên).
    const ra: DongMay[] = []
    for (const d of ds) ra.push(dongMay(d, now, (await bangId.idGuiDuoc(d.sessionId)).id ?? undefined))
    return ra
  }
  const tepSapNguoi = new TepSapNguoi(duongSapNguoi())

  // capNhat chạy trước khi xetDatTen được khai báo: gọi qua tham chiếu.
  const xetDatTenRef = { chay: async () => {} }
  const capNhat = async () => {
    let buoc = 'lamMoi'
    try {
      await td.lamMoi()
      for (const d of td.tomHien()) {
        if (!d.sessionId) continue
        const cid = await bangId.chatDaNho(d.sessionId)
        if (cid) td.nhoChat(d.sessionId, cid)
      }
      await td.lamMoiLich()
      const ds = td.tomHien() // phiên nguội quá 1 giờ không hiện (theo-doi.ts conHien)
      // Báo các bảng đang mở khi danh sách đổi (bảng không tự hỏi lại theo giờ). Lỗi ở đây
      // không được chặn việc cập nhật thanh trạng thái.
      // Kèm cờ «đã qua giờ đặt lại» của từng cửa sổ Codex: qua giờ đó thì bảng phải vẽ lại dù số liệu không đổi.
      const now = Date.now()
      const daQua = (c?: { datLaiLuc?: number }) => c?.datLaiLuc !== undefined && c.datLaiLuc <= now
      const dsChu = JSON.stringify(ds.map(({ cache, ...d }) => ({ ...d, cache: cache && { kind: cache.kind, hetLuc: cache.hetLuc }, quaDatLai: [daQua(d.hanMucCodex?.chinh), daQua(d.hanMucCodex?.phu)] })))
      if (dsChu !== dsCu) {
        dsCu = dsChu
        try {
          orca.panels.post('phien.doi', { luc: Date.now() })
        } catch (e) {
          orca.log(`[loi] panels.post ${ma(e)}`)
        }
      }
      buoc = 'datTen'
      await xetDatTenRef.chay()
      buoc = 'sapNguoi.json'
      await tepSapNguoi.capNhat(await dsMay(), Date.now())
      buoc = 'statusBar.update'
      const t = thanhTrangThai(ds)
      const chu = JSON.stringify(t)
      if (chu !== chuCu) {
        const doiChu = !chuCu || JSON.parse(chuCu).text !== t.text
        try {
          await orca.host.call('statusBar.update', { id: ID_THANH, text: catChu(t.text, 80), tone: t.tone, icon: t.icon, tooltip: catChu(t.tooltip, TOOLTIP_TOI_DA) })
        } catch (e) {
          // Orca từ chối (vd lời nhắc quá dài): cập nhật chữ và màu, bỏ lời nhắc.
          orca.log(`[loi] statusBar.update ${ma(e)}`)
          await orca.host.call('statusBar.update', { id: ID_THANH, text: catChu(t.text, 80), tone: t.tone, icon: t.icon })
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

  /** Phiên chat chờ đặt tên: id gốc (sessionId) → id Orca và lúc xếp hàng. Xét lại ở mỗi chu kỳ tới khi xong hoặc quá hạn. */
  // Lưu trong storage: worker khởi động lại (lưu mã, mở lại Orca) không được làm mất phiên đang chờ.
  const KHOA_CHO = 'datTen.cho'
  const choDatTen = new Map<string, { id: string; luc: number }>()
  const napCho = orca.storage
    .get(KHOA_CHO)
    .then((v) => {
      // Bản cũ lưu thẳng id, không có giờ: tính hạn từ lúc nạp.
      for (const [a, b] of Object.entries((v as Record<string, string | { id: string; luc: number }> | null) ?? {})) choDatTen.set(a, typeof b === 'string' ? { id: b, luc: Date.now() } : b)
    })
    .catch(() => {})
  const luuCho = () => orca.storage.set(KHOA_CHO, Object.fromEntries([...choDatTen].slice(-200))).catch(() => {})
  const xetDatTen = async () => {
    await napCho
    if (choDatTen.size === 0 || !(await batDatTen())) return
    const truoc = choDatTen.size
    for (const [sid, { id: idOrca, luc }] of [...choDatTen]) {
      // Xét TRƯỚC thongTin: phiên đã rời danh bạ thì thongTin trả null, mục không bao giờ được dọn.
      if (Date.now() - luc > CHO_DAT_TEN_MS || (await datTen.daXet(idOrca))) {
        choDatTen.delete(sid)
        continue
      }
      const tt = td.thongTin(sid)
      if (!tt) continue // chưa có trong danh bạ, hay ở máy khác
      if (!tt.tep) continue // chưa thấy tệp nhật ký: chờ chu kỳ sau
      try {
        const ten = await datTen.xet(idOrca, tt.tep, tt.duAn)
        if (ten) orca.log(`[datTen] đã đặt: ${ten}`)
        if (await datTen.daXet(idOrca)) choDatTen.delete(sid)
      } catch (e) {
        orca.log(`[loi] datTen ${ma(e)}`)
      }
    }
    if (choDatTen.size !== truoc) await luuCho()
  }

  xetDatTenRef.chay = xetDatTen

  orca.events.on('agent.status.changed', async (p) => {
    td.suKien(p) // phiên đã biết: đổi trạng thái ngay; phiên lạ: lần làm mới dưới sẽ thêm vào
    const id = idChat(p.paneKey)
    // Xếp hàng bảng id NGAY (trước mọi await khác) để giữ thứ tự sự kiện. Lỗi storage được xử lý bên trong
    // (đánh dấu không tin, ghi nhật ký), không nuốt im.
    const viecId = id && p.sessionId ? bangId.nhoIdOrca(p.sessionId, id)
      // Chat mà không kèm phiên (chat mới, /clear…): chủ cũ của chat không còn chắc, bỏ.
      : id ? bangId.xoaChat(id)
      // Phiên báo từ pane không phải chat (vd. resume trong terminal): quên id chat cũ, không gửi vào đó.
      : p.sessionId && p.paneKey ? bangId.quenIdOrca(p.sessionId)
      : undefined
    await viecId?.catch((e) => orca.log(`[loi] bang id ${ma(e)}`))
    if (id && p.sessionId && !choDatTen.has(p.sessionId)) {
      await napCho
      choDatTen.set(p.sessionId, { id, luc: Date.now() })
      await luuCho()
    }
    await capNhat()
  })
  orca.panels.handle('phien.may', async () => {
    await td.lamMoi()
    return JSON.parse(JSON.stringify(await dsMay()))
  })
  orca.panels.handle('phien.ds', async () => {
    await td.lamMoi()
    return JSON.parse(JSON.stringify(td.tomHien()))
  })
  orca.panels.handle('phien.chiTiet', async ({ sessionId }) => {
    await td.lamMoi()
    return JSON.parse(JSON.stringify(td.chiTiet(sessionId)))
  })
  // Tab Key API (kho key, cổng nội bộ 127.0.0.1, khuyến mại): xem key-api/worker-key.ts.
  void kichHoatKeyApi(orca).catch(() => orca.log('[key] kich_hoat_loi'))
  void capNhat()
  hen = setInterval(() => void capNhat(), CHU_KY_MS)
  // Không giữ tiến trình sống chỉ vì bộ hẹn giờ (Orca tự giữ worker khi có statusBarItems).
  ;(hen as { unref?: () => void }).unref?.()
}

export async function deactivate(): Promise<void> {
  if (hen) clearInterval(hen)
  hen = undefined
  await tatKeyApi()
}
