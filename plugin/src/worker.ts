// Worker của plugin (GĐ2): làm mới định kỳ + theo sự kiện, cập nhật thanh trạng thái, trả danh
// sách phiên cho bảng (GĐ3) qua `phien.ds`.
// Có `statusBarItems` nên Orca giữ worker chạy suốt khi plugin bật (host API, statusBar.update).
import type { OrcaWorkerApi } from 'orca/worker'
import './protocol'
import { TheoDoi, thanhTrangThai, TOOLTIP_TOI_DA, type DongTom } from './theo-doi'
import { gocMacDinh } from './tim-tep'
import { DatTen, doiTenThat, idChat } from './dat-ten'
import { docLichTuDongOrca, guiLamAm, xemChatOrca } from './gui-lam-am'
import { LAM_AM_MO, LOAI_DUOC_MO } from './lam-am'
import type { CongTac } from './protocol'
import { CAU_GUI, LamAm, type MucDanhBa } from './lam-am-chay'
import { dongMay, duongSapNguoi, TepSapNguoi, type DongMay } from './may'
import { kichHoatKeyApi, tatKeyApi } from './key-api/worker-key'

export const ID_THANH = 'phien-cache'
export const CHU_KY_MS = 20_000
// Giới hạn lời nhắc (256 ký tự, đo 15/12/2026) đặt ở theo-doi.ts. Lỗi vượt giới hạn làm thanh đứng yên
// từ khoảng 13:06 tới 15:46 cùng ngày.

export const catChu = (s: string, n: number) => (s.length <= n ? s : s.slice(0, n - 1) + '…')

let hen: ReturnType<typeof setInterval> | undefined

export default function activate(orca: OrcaWorkerApi): void {
  const td = new TheoDoi(orca.host as any, gocMacDinh(), Date.now, (s) => orca.log(s), undefined, docLichTuDongOrca)
  let chuCu = ''
  let dsCu = ''

  const ma = (e: unknown) => String((e as { code?: string }).code ?? 'loi') // chỉ mã lỗi, không ghi thông điệp

  // Làm ấm (khóa tổng LAM_AM_MO): xét ở mỗi chu kỳ; chỉ gửi khi đã mở khóa và qua ba lớp an toàn.
  const lamAm = new LamAm({
    mo: LAM_AM_MO,
    now: Date.now,
    kho: { get: (k) => orca.storage.get(k), set: (k, v) => orca.storage.set(k, v as any) },
    duLieu: (sid) => td.duLieuLamAm(sid),
    // Cổng gửi (lam-am-chay.ts guiNeuDuoc) hỏi mới cả danh bạ host lẫn chính chat ngay trước khi gửi.
    danhBa: async (wsId) => {
      try {
        const r = (await orca.host.call('agents.list', { workspaceId: wsId })) as { agents: MucDanhBa[] }
        return Array.isArray(r?.agents) ? r.agents : null
      } catch {
        return null
      }
    },
    xemChat: xemChatOrca,
    gui: guiLamAm,
    hen: (fn, ms) => {
      const h = setTimeout(fn, ms)
      ;(h as { unref?: () => void }).unref?.()
    },
    log: (s) => orca.log(s)
  })

  /** Công tắc làm ấm của mọi phiên làm ấm được (bảng tổng và lối cho máy dùng chung). */
  const congTacTatCa = async (): Promise<Record<string, CongTac>> => {
    const t = await lamAm.trang()
    const ra: Record<string, CongTac> = {}
    for (const d of td.tomHien()) {
      if (!d.sessionId || d.tinhTrang !== 'theo-doi' || !LOAI_DUOC_MO.includes(d.agent)) continue
      ra[d.sessionId] = await lamAm.congTac(d.sessionId, t[d.sessionId])
    }
    return ra
  }
  /** Danh sách phiên cho máy (phien.may, tệp sap-nguoi.json). */
  const dsMay = async (): Promise<DongMay[]> => {
    const now = Date.now()
    const ct = await congTacTatCa()
    const ds = td.tomHien().filter((d): d is DongTom & { sessionId: string } => !!d.sessionId)
    // Chỉ đưa id chat còn chứa đúng phiên (máy ngoài gửi theo id này: không đưa id đã chuyển phiên).
    const ra: DongMay[] = []
    for (const d of ds) ra.push(dongMay(d, now, ct[d.sessionId], (await lamAm.idGuiDuoc(d.sessionId)).id ?? undefined))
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
        const cid = await lamAm.chatDaNho(d.sessionId)
        if (cid) td.nhoChat(d.sessionId, cid)
      }
      await td.lamMoiLich()
      const ds = td.tomHien() // phiên nguội quá 1 giờ không hiện (theo-doi.ts conHien)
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
      buoc = 'datTen'
      await xetDatTenRef.chay()
      buoc = 'lamAm'
      await lamAm.xet()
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

  /** Phiên chat chờ đặt tên: id gốc (sessionId) → id Orca. Xét lại ở mỗi chu kỳ tới khi xong. */
  // Lưu trong storage: worker khởi động lại (lưu mã, mở lại Orca) không được làm mất phiên đang chờ.
  const KHOA_CHO = 'datTen.cho'
  const choDatTen = new Map<string, string>()
  const napCho = orca.storage
    .get(KHOA_CHO)
    .then((v) => {
      for (const [a, b] of Object.entries((v as Record<string, string> | null) ?? {})) choDatTen.set(a, b)
    })
    .catch(() => {})
  const luuCho = () => orca.storage.set(KHOA_CHO, Object.fromEntries([...choDatTen].slice(-200))).catch(() => {})
  const xetDatTen = async () => {
    await napCho
    if (choDatTen.size === 0 || !(await batDatTen())) return
    const truoc = choDatTen.size
    for (const [sid, idOrca] of [...choDatTen]) {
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
    const viecId = id && p.sessionId ? lamAm.nhoIdOrca(p.sessionId, id)
      // Chat mà không kèm phiên (chat mới, /clear…): chủ cũ của chat không còn chắc, bỏ.
      : id ? lamAm.xoaChat(id)
      // Phiên báo từ pane không phải chat (vd. resume trong terminal): quên id chat cũ, không gửi vào đó.
      : p.sessionId && p.paneKey ? lamAm.quenIdOrca(p.sessionId)
      : undefined
    await viecId?.catch((e) => orca.log(`[loi] bang id ${ma(e)}`))
    if (id && p.sessionId && !choDatTen.has(p.sessionId)) {
      await napCho
      choDatTen.set(p.sessionId, id)
      await luuCho()
    }
    await capNhat()
  })
  orca.panels.handle('lamAm.dat', async ({ sessionId, bat }) => lamAm.dat(sessionId, bat))
  orca.panels.handle('lamAm.xem', async ({ sessionId }) => {
    const t = (await lamAm.trang())[sessionId]
    const lt = await lamAm.lanToiDu(sessionId, t)
    return {
      khoa: !LAM_AM_MO,
      bat: !!t?.bat,
      soLanGui: t?.daGui.length ?? 0,
      tatLyDo: t?.tatLyDo ?? null,
      lanToi: lt.luc ?? null,
      lyDoKhong: lt.lyDoKhong ?? null,
      cuoi: t?.cuoi ?? null,
      cau: CAU_GUI
    }
  })
  // Công tắc làm ấm trên bảng tổng (anh Dũng 16/12/2026): mỗi phiên loại được làm ấm có bật/tắt
  // và lý do khóa, cùng luật với lệnh bật (`lyDoKhoa`).
  orca.panels.handle('lamAm.ds', async () => congTacTatCa())
  // Lối cho máy (Thủy Còi): danh sách phiên kèm phút còn lại, làm ấm, khóa. Xem src/may.ts.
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
