export const KHOA_ID_ORCA = 'lamAm.idOrca'
/** Chiều ngược: id chat Orca → phiên (sessionId) GẦN NHẤT thấy trong id chat đó. */
export const KHOA_PHIEN_CUA_ID = 'lamAm.phienCuaId'
/** Số mục tối đa giữ trong mỗi bảng id (cắt mục cũ nhất). */
export const SO_ID_TOI_DA = 300
export const LY_DO_CHUYEN_PHIEN = 'chat này đã chuyển sang phiên khác'
export const LY_DO_THIEU_ID = 'chưa biết id chat của phiên này (chờ phiên có hoạt động mới trong chat)'
export const LY_DO_CHUA_XAC_MINH = 'chờ hoạt động mới của chat (bảng id từ lần chạy trước chưa xác minh)'
export const LY_DO_LOI_GHI = 'lỗi ghi bảng id (storage): chờ lần ghi thành công'

export type PhuThuoc = {
  kho: { get(k: string): Promise<unknown>; set(k: string, v: unknown): Promise<void> }
  log: (s: string) => void
}

export class BangIdChat {
  /** Cặp chat X → phiên S thấy bằng sự kiện của CHÍNH lần chạy worker này (bảng lưu bền chỉ để đề cử). */
  private daXacMinh = new Map<string, string>()
  /** Khóa `c:<chat>` / `s:<phiên>` có lần ghi bảng id lỗi: không tin tới khi ghi lại thành công khóa đó. */
  private khongTin = new Set<string>()

  constructor(private p: PhuThuoc) {}

  // Đọc và ghi hai bảng theo thứ tự sự kiện.
  private hangId: Promise<unknown> = Promise.resolve()
  private noiTiep<T>(f: () => Promise<T>): Promise<T> {
    const p = this.hangId.then(f)
    this.hangId = p.catch(() => {})
    return p
  }

  private async bang(k: string): Promise<Record<string, string>> {
    return ((await this.p.kho.get(k)) as Record<string, string> | null) ?? {}
  }

  /** Đọc bảng id; lỗi storage thì ghi nhật ký mã lỗi (không nuốt im) và trả null để nơi gọi chặn kín. */
  private async docBang(k: string): Promise<Record<string, string> | null> {
    try {
      return await this.bang(k)
    } catch (e) {
      this.p.log(`[lamAm] loi doc bang id ${String((e as { code?: string })?.code ?? 'loi')}`)
      return null
    }
  }

  /** Ghi bảng id; lỗi storage thì đánh dấu không tin các khóa liên quan (không nuốt im), thành công thì gỡ đúng khóa đó. */
  private async ghiBang(khoa: string[], f: () => Promise<void>): Promise<boolean> {
    try {
      await f()
      for (const k of khoa) this.khongTin.delete(k)
      return true
    } catch (e) {
      for (const k of khoa) this.khongTin.add(k)
      this.p.log(`[lamAm] loi ghi bang id ${String((e as { code?: string })?.code ?? 'loi')}`)
      return false
    }
  }

  /** Đặt `k: v` lên cuối bảng (phần cắt 300 mục giữ mục mới thấy). Trả true nếu giá trị đổi thật. */
  private async ghiCuoi(bang: string, k: string, v: string): Promise<boolean> {
    const m = await this.bang(bang)
    const keys = Object.keys(m)
    const doi = m[k] !== v
    if (!doi && keys[keys.length - 1] === k) return false
    delete m[k]
    m[k] = v
    await this.p.kho.set(bang, Object.fromEntries(Object.entries(m).slice(-SO_ID_TOI_DA)))
    return doi
  }

  /** Sự kiện chat X báo phiên S: nhớ hai chiều (chiều ngược trước), dọn chiều ngược cũ của S, xác minh cặp. */
  nhoIdOrca(sessionId: string, idOrca: string): Promise<void> {
    const x = idOrca // đã chuẩn chữ thường ở idChat (một chỗ)
    return this.noiTiep(async () => {
      const xuoi = await this.docBang(KHOA_ID_ORCA)
      const nguoc = await this.docBang(KHOA_PHIEN_CUA_ID)
      const khoa = [`c:${x}`, `s:${sessionId}`]
      if (!xuoi || !nguoc) {
        for (const k of khoa) this.khongTin.add(k)
        this.daXacMinh.delete(x)
        return
      }
      const cuCuaS = xuoi[sessionId]
      const ok = await this.ghiBang(khoa, async () => {
        await this.ghiCuoi(KHOA_PHIEN_CUA_ID, x, sessionId)
        await this.ghiCuoi(KHOA_ID_ORCA, sessionId, x)
        // S đổi chat: bỏ chiều ngược cũ (rác chiếm chỗ trong 300 mục, kiểm mù Neon NHẸ).
        if (cuCuaS && cuCuaS !== x) {
          const n = await this.bang(KHOA_PHIEN_CUA_ID)
          if (n[cuCuaS] === sessionId) {
            delete n[cuCuaS]
            await this.p.kho.set(KHOA_PHIEN_CUA_ID, n)
          }
          if (this.daXacMinh.get(cuCuaS) === sessionId) this.daXacMinh.delete(cuCuaS)
        }
      })
      if (ok) this.daXacMinh.set(x, sessionId)
      else this.daXacMinh.delete(x)
    })
  }

  /** Sự kiện chat X KHÔNG kèm phiên (vd. chat mới, /clear): chủ cũ của X không còn chắc, bỏ ở hai bảng. */
  xoaChat(idOrca: string): Promise<void> {
    const x = idOrca // đã chuẩn chữ thường ở idChat (một chỗ)
    return this.noiTiep(async () => {
      this.daXacMinh.delete(x)
      const nguoc = await this.docBang(KHOA_PHIEN_CUA_ID)
      if (!nguoc) {
        this.khongTin.add(`c:${x}`)
        return
      }
      const chu = nguoc[x]
      if (chu === undefined) return
      await this.ghiBang([`c:${x}`, `s:${chu}`], async () => {
        delete nguoc[x]
        await this.p.kho.set(KHOA_PHIEN_CUA_ID, nguoc)
        const xuoi = await this.bang(KHOA_ID_ORCA)
        if (xuoi[chu] === x) {
          delete xuoi[chu]
          await this.p.kho.set(KHOA_ID_ORCA, xuoi)
        }
      })
    })
  }

  /**
   * Phiên báo sự kiện từ một pane KHÔNG phải chat (vd. resume trong terminal): quên id chat cũ,
   * để không nhận nhầm chat cũ (nay có thể chứa phiên khác).
   */
  quenIdOrca(sessionId: string): Promise<void> {
    return this.noiTiep(async () => {
      const xuoi = await this.docBang(KHOA_ID_ORCA)
      if (!xuoi) {
        this.khongTin.add(`s:${sessionId}`)
        return
      }
      const cu = xuoi[sessionId]
      if (cu === undefined) return
      if (this.daXacMinh.get(cu) === sessionId) this.daXacMinh.delete(cu)
      await this.ghiBang([`s:${sessionId}`, `c:${cu}`], async () => {
        delete xuoi[sessionId]
        await this.p.kho.set(KHOA_ID_ORCA, xuoi)
        const nguoc = await this.bang(KHOA_PHIEN_CUA_ID)
        if (nguoc[cu] === sessionId) {
          delete nguoc[cu]
          await this.p.kho.set(KHOA_PHIEN_CUA_ID, nguoc)
        }
      })
    })
  }

  /** Chỉ trả id đã xác minh trong lần chạy này và còn khớp hai chiều. */
  idGuiDuoc(sid: string): Promise<{ id: string | null; lyDo?: string }> {
    return this.noiTiep(async () => {
      const xuoi = await this.docBang(KHOA_ID_ORCA)
      const nguoc = await this.docBang(KHOA_PHIEN_CUA_ID)
      if (!xuoi || !nguoc) return { id: null, lyDo: LY_DO_LOI_GHI }
      const x = xuoi[sid]
      if (!x) return { id: null, lyDo: LY_DO_THIEU_ID }
      const chu = nguoc[x]
      if (chu !== sid) {
        if (!chu) return { id: null, lyDo: LY_DO_THIEU_ID }
        return { id: null, lyDo: LY_DO_CHUYEN_PHIEN }
      }
      if (this.khongTin.has(`c:${x}`) || this.khongTin.has(`s:${sid}`)) return { id: null, lyDo: LY_DO_LOI_GHI }
      if (this.daXacMinh.get(x) !== sid) return { id: null, lyDo: LY_DO_CHUA_XAC_MINH }
      return { id: x }
    })
  }

  /** Bảng cũ chỉ dùng để nhận diện lịch tự động. */
  async chatDaNho(sid: string): Promise<string | null> {
    try {
      const m = (await this.p.kho.get(KHOA_ID_ORCA)) as Record<string, string> | null
      const v = m?.[sid]
      return typeof v === 'string' && v ? v.toLowerCase() : null
    } catch {
      return null
    }
  }
}
