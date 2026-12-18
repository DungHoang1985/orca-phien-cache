// Phần Key API của worker (THIET-KE.md §5–8): kho key, cổng nội bộ, khuyến mại, lệnh cho bảng.
// - Lệnh `key.*`, `chuoi.*`, `model.*`, `cong.*`, `km.*` chỉ nhận từ panel `key-api` (lọc contributionId).
// - Mọi handler bọc try/catch và chỉ trả mã; không bao giờ trả `e.message` hay key đầy đủ.
// - Bước 0: `secrets.protection` khác `os-keyring` → khóa ghi key và KHÔNG khởi động cổng.
import type { OrcaWorkerApi } from 'orca/worker'
import './giao-thuc'
import type { DongKey, TrangThaiCong } from './giao-thuc'
import { BoChe } from './che'
import { Cong, CAU_HINH_MAC_DINH, type CauHinhCong, type Chuoi } from './cong'
import { taoGhiCred } from './cred'
import { docThan, LoiGoiRa, taoGoiRa, type GoiRa } from './goi-ra'
import { KhoKey, type GhiCred } from './kho-key'
import { KhuyenMai, KM_DICH } from './khuyen-mai'
import { MAU_TEN_MIEN } from './km-loc'
import { jsonThuan, KhoGhi, LoiGhi } from './json-thuan'
import { DS_NHA, laNha, MAC_DINH_DA_GO, MODEL_MOI, NHA, NHA_MAC_DINH, tachDich, type IdNha } from './nha-cung-cap'

export const PANEL_KEY = 'key-api'
const KHOA_MODEL = 'keyApi.models'
const KHOA_CHUOI = 'keyApi.chuoi'
const KHOA_NGAN_SACH = 'keyApi.nganSach'
const KHOA_TRANG_THAI = 'keyApi.trangThai'
const NGAN_SACH_MAC_DINH = { key: 500, nha: 1000, tong: 2000 }
const MAU_TEN_CHUOI = /^[a-z0-9-]{1,32}$/
/** Lệnh chỉ đọc (bảng hỏi thường xuyên): không ghi log mỗi lần. */
const LENH_DOC = new Set(['key.ds', 'chuoi.ds', 'cong.trangThai', 'km.ds'])

export type TuyChonKeyApi = {
  /** Ghi đè cổng (phép thử dùng 0 = cổng ngẫu nhiên). */
  cong?: number
  cfg?: Partial<CauHinhCong>
  ghiCred?: GhiCred
  /** Đích thêm cho goiRa (chỉ phép thử: máy chủ giả). */
  dichThem?: string[]
  now?: () => number
}

type The = {
  cong: Cong | null
  hen: ReturnType<typeof setInterval>[]
  dangChay: boolean
  /** Tín hiệu hủy theo vòng đời worker: mọi lệnh gọi mạng (key.thu, tải tin) gắn vào đây (điểm 14). */
  song: AbortController
  /** Dừng cổng và ghi trạng thái lần cuối (điểm 5). */
  dongVaLuu: () => Promise<void>
}
let the: The | null = null

class LoiQuyen extends Error {
  code = 'not_permitted'
  constructor() {
    super('not_permitted')
  }
}

export async function kichHoatKeyApi(orca: OrcaWorkerApi, tc: TuyChonKeyApi = {}): Promise<void> {
  const now = tc.now ?? Date.now
  const che = new BoChe()
  const log = (s: string) => orca.log(che.day(s))
  /** Chữ tự nhập hay tải về: không chứa mảnh bí mật nào đang giữ (kiểm ở cửa vào, cho mã lỗi dễ hiểu). */
  const sach = (s: string) => !che.coManh(s)
  // KHO GHI DUY NHẤT (NGUYEN-NHAN-GOC.md §3): mọi lần ghi `keyApi.*` và mọi lần nhận bí mật mới chạy dưới một
  // khóa; lần ghi dính mảnh bí mật bị từ chối; nạp thiếu bí mật thì không nhận chữ mới. Không sửa dữ liệu đã lưu.
  let napDu = (): boolean => false
  const luuTru = new KhoGhi(orca.storage as any, (s) => che.coManh(s), () => napDu(), new Set([KHOA_TRANG_THAI]))
  const kho = new KhoKey(orca, luuTru, che, tc.ghiCred ?? taoGhiCred(), now)
  napDu = () => kho.napDu
  const st: The = { cong: null, hen: [], dangChay: true, song: new AbortController(), dongVaLuu: async () => {} }
  the = st

  const batTai = async () => (await orca.settings.get('taiTinKhuyenMai')) === true
  let taiBat = false
  orca.settings.onDidChange(async (c) => {
    if (c.key === 'taiTinKhuyenMai') taiBat = await batTai().catch(() => false)
    if (c.key === 'congKeyApi') await khoiDongLai()
  })
  const dich = () => [...DS_NHA.map((n) => NHA[n].baseUrl), ...(taiBat ? KM_DICH : []), ...(tc.dichThem ?? [])]
  const goiRa: GoiRa = taoGoiRa(dich)
  const km = new KhuyenMai(goiRa, luuTru, batTai, now, log, st.song.signal, sach)

  // Bảng model và chuỗi (không bí mật) trong storage.
  let models: Record<string, boolean> = {}
  let chuoi: Record<string, Chuoi> = {}
  let nganSach = { ...NGAN_SACH_MAC_DINH }
  // Chỉ kiểm cấu trúc (không lọc bí mật, không ghi lại): dữ liệu đã lưu sạch theo bất biến của KhoGhi.
  const locChuoi = (c: Record<string, Chuoi>) =>
    Object.fromEntries(Object.entries(c).filter(([ten, v]) => MAU_TEN_CHUOI.test(ten) && Array.isArray(v?.dich) && v.dich.every((d) => tachDich(d)))) as Record<string, Chuoi>
  const napCauHinh = async () => {
    const m = await luuTru.get(KHOA_MODEL)
    if (m && typeof m === 'object' && !Array.isArray(m)) models = Object.fromEntries(Object.entries(m).filter(([k, v]) => tachDich(k) && typeof v === 'boolean')) as Record<string, boolean>
    else models = Object.fromEntries(DS_NHA.flatMap((n) => MODEL_MOI[n].map((x) => [`${n}/${x}`, n === NHA_MAC_DINH]))) as Record<string, boolean>
    const c = await luuTru.get(KHOA_CHUOI)
    if (c && typeof c === 'object' && !Array.isArray(c)) chuoi = locChuoi(c as unknown as Record<string, Chuoi>)
    else chuoi = { 'mac-dinh': { dich: [`${NHA_MAC_DINH}/${MODEL_MOI[NHA_MAC_DINH][0]}`], nhomDuPhong: null } }
    // Chuỗi mặc định còn trỏ model mặc định cũ đã bị nhà gỡ (anh chưa sửa): dùng model mặc định mới, bật nó.
    const md = chuoi['mac-dinh']
    if (md && md.dich.length === 1 && MAC_DINH_DA_GO.includes(md.dich[0])) {
      const moi = `${NHA_MAC_DINH}/${MODEL_MOI[NHA_MAC_DINH][0]}`
      chuoi = { ...chuoi, 'mac-dinh': { dich: [moi], nhomDuPhong: md.nhomDuPhong } }
      models = { ...models, [moi]: true }
    }
    const ns = (await luuTru.get(KHOA_NGAN_SACH)) as typeof nganSach | null
    if (ns && [ns.key, ns.nha, ns.tong].every((x) => Number.isInteger(x) && x >= 0 && x <= 1e6)) nganSach = { key: ns.key, nha: ns.nha, tong: ns.tong }
  }
  const daBat = () => new Set(Object.entries(models).filter(([, b]) => b).map(([k]) => k))
  let ban = false
  const baoDoi = () => {
    ban = true
    try {
      orca.panels.post('keyApi.doi', { luc: now() } as any)
    } catch {}
  }

  /** Bản trạng thái cổng cũ trong bộ nhớ (NẶNG 5). */
  let trangThaiNho: unknown = null
  /** Cổng trong Cài đặt của plugin (mặc định 3101); bảng hiện số này ở Bước 3 khi cổng chưa chạy. */
  const congCaiDat = async (): Promise<number> => {
    const n = tc.cong ?? Number((await orca.settings.get('congKeyApi').catch(() => 3101)) ?? 3101)
    return Number.isInteger(n) && n >= 0 && n <= 65535 ? n : 3101
  }
  const taoCong = async (): Promise<void> => {
    if (!st.dangChay) return
    if (!kho.baoVe.ok) {
      log(`[cong] khoa ${(kho.baoVe as { lyDo: string }).lyDo}`)
      return
    }
    const c = new Cong(
      { ...CAU_HINH_MAC_DINH, cong: await congCaiDat(), ...tc.cfg },
      { token: () => kho.token, keys: () => kho.keyCong(), models: daBat, chuoi: () => chuoi, nganSach: () => nganSach },
      goiRa,
      che,
      now,
      log,
      () => (ban = true)
    )
    c.nap(trangThaiNho ?? (await luuTru.get(KHOA_TRANG_THAI).catch(() => null)))
    if (!st.dangChay || the !== st) return
    st.cong = c
    try {
      await c.nghe()
      // Plugin bị tắt trong lúc đang khởi động: đóng ngay, không để cổng mồ côi.
      if (!st.dangChay || the !== st) return void (await c.dong())
      log(`[cong] nghe 127.0.0.1:${c.diaChi?.port}`)
    } catch {
      // Cổng bận: báo lỗi trên bảng, không tự dò cổng khác.
    }
  }
  /** Dừng nhận, hủy lượt đang chạy, rồi ghi trạng thái lần cuối TRƯỚC khi bỏ đối tượng cổng (điểm 5). */
  const dongVaLuu = async () => {
    const c = st.cong
    if (!c) return
    await c.dong()
    st.cong = null
    // Giữ bản đếm trong bộ nhớ để cổng mới nạp lại, kể cả khi lần ghi cuối lỗi (Codex xác nhận hẹp, NẶNG 5).
    trangThaiNho = c.xuat()
    try {
      await luuTru.set(KHOA_TRANG_THAI, trangThaiNho as any)
      ban = false
    } catch {
      ban = true // lịch ghi theo lô sẽ thử ghi lại từ cổng mới
      log('[cong] luu_cuoi_loi')
    }
  }
  st.dongVaLuu = dongVaLuu
  const khoiDongLai = async () => {
    await dongVaLuu()
    if (st.dangChay) await taoCong()
    baoDoi()
  }
  // Khởi động chạy nền; lệnh cho bảng được đăng ký NGAY (đồng bộ) và chờ khởi động xong, để bảng mở sớm
  // không gặp `unknown_method` (thấy qua `orca plugin check` 17/12/2026).
  const sanSang = (async () => {
    taiBat = await batTai().catch(() => false)
    // Nạp kho trước để bộ che biết bí mật, rồi mới lọc cấu hình (model/chuỗi chứa mảnh key thì bỏ).
    await kho.nap().catch(() => log('[key] nap_kho_loi'))
    await napCauHinh().catch(() => log('[key] nap_cau_hinh_loi'))
    await taoCong()
    if (!st.dangChay) return
    // Ghi trạng thái theo lô, tối đa 10 giây một lần. Chỉ số, mã, giờ.
    const luuLo = setInterval(() => {
      if (!ban || !st.cong) return
      ban = false
      // Lỗi lưu: dựng lại cờ để lần sau ghi lại, không bỏ qua.
      void luuTru.set(KHOA_TRANG_THAI, st.cong.xuat() as any).catch(() => {
        ban = true
        log('[cong] luu_lo_loi')
      })
    }, 10_000)
    ;(luuLo as { unref?: () => void }).unref?.()
    st.hen.push(luuLo)
    const henKm = setInterval(() => void km.henNgay().then(baoDoi).catch(() => log('[km] loi')), 60 * 60 * 1000)
    ;(henKm as { unref?: () => void }).unref?.()
    st.hen.push(henKm)
    void km.henNgay().catch(() => {})
  })().catch(() => log('[key] khoi_dong_loi'))

  /** Chỉ nhận từ panel `key-api`; lỗi chỉ thành mã (lần ghi bị KhoGhi từ chối: đúng mã của nó). Không lọc
   *  phản hồi: dữ liệu bảng lấy từ storage và bộ nhớ đã qua cửa vào (lọc ở đây từng làm mất `nganSach`). */
  const xu = <I, O>(ten: string, fn: (input: I) => Promise<O>) =>
    orca.panels.handle(ten as any, async (input: unknown, ctx: { panel: { contributionId: string } }) => {
      if (ctx?.panel?.contributionId !== PANEL_KEY) throw new LoiQuyen()
      let ra: O
      try {
        await sanSang
        // Nạp thiếu bí mật (đọc lỗi lúc khởi động): thử nạp lại trước mỗi lệnh; đủ rồi thì nạp lại cấu hình.
        // Cả khi kho bí mật chưa đạt bảo vệ (lỗi thoáng qua lúc khởi động): nạp lại để token vào bộ che và cổng chạy.
        if (!kho.napDu || !kho.baoVe.ok) {
          await kho.nap().catch(() => log('[key] nap_kho_loi'))
          if (kho.napDu) await napCauHinh().catch(() => log('[key] nap_cau_hinh_loi'))
          if (kho.baoVe.ok && !st.cong && st.dangChay) await khoiDongLai()
        }
        ra = await fn((input ?? {}) as I)
        // Ghi log MÃ kết quả của lệnh đổi dữ liệu (không ghi đầu vào): tra được vì sao bảng báo lỗi (anh Dũng 18/12/2026:
        // thêm key không được mà log trống).
        if (!LENH_DOC.has(ten)) log(`[key] ${ten} ${(ra as { ok?: unknown; ma?: unknown })?.ok === false ? String((ra as { ma?: unknown }).ma ?? 'loi') : 'ok'}`)
      } catch (e) {
        if (e instanceof LoiGhi) {
          ra = { ok: false, ma: e.ma } as O
          log(`[key] ${ten} ${e.ma}`)
        }
        else {
          log(`[key] ${ten} loi_noi_bo`)
          ra = { ok: false, ma: 'loi_noi_bo' } as O
        }
      }
      return jsonThuan(ra)
    })

  const dongKey = (): DongKey[] =>
    kho.ds().map((m) => {
      const tt = st.cong?.tinhTrangKey({ id: m.id, nha: m.nha, khoa: '', bat: m.bat, duAn: m.duAn, gioiHanNgay: m.gioiHanNgay })
      return { ...m, phanTram: tt?.phanTram ?? null, so429: tt?.so429 ?? 0, luot: tt?.luot ?? 0, maLoi: tt?.maLoi ?? null, nghiDen: tt?.nghiDen ?? null, cham90: tt?.cham90 ?? false }
    })

  xu('key.ds', async () => ({ khoa: kho.baoVe.ok ? null : (kho.baoVe as { lyDo: string }).lyDo, keys: dongKey() }))
  xu('key.them', async (i: { nha: string; nhan: string; khoa: string; duAn?: string; gioiHanNgay?: number }) => {
    // Trọn gói dưới khóa ghi: dữ liệu đã lưu có mảnh của key mới thì không nhận key (không dọn gì sau đó).
    const kq = await kho.them(i)
    if (!kq.ok) {
      baoDoi()
      return { ok: false, ma: kq.ma }
    }
    // Chưa có token nội bộ thì tạo luôn: không có token mọi yêu cầu tới cổng bị từ chối, người dùng không biết phải
    // sang thẻ «Cổng» bấm «Đổi token» (kiểm mù PR #7, VỪA 1). Tạo lỗi: key vẫn đã lưu, báo mã để bảng hướng dẫn.
    let maToken: string | undefined
    if (!kho.coToken && kho.baoVe.ok) {
      const t = await kho.doiToken().catch(() => ({ ok: false, ma: 'loi_noi_bo' }))
      if (!t.ok) maToken = t.ma ?? 'loi_noi_bo'
    }
    baoDoi()
    if (!st.cong?.diaChi && kho.baoVe.ok) await khoiDongLai()
    return maToken ? { ok: true, maToken } : { ok: true }
  })
  xu('key.xoa', async (i: { id: string }) => {
    const kq = await kho.xoa(String(i.id))
    if (kq.ok) st.cong?.boKey(String(i.id))
    baoDoi()
    return kq
  })
  xu('key.gioiHan', async (i: { id: string; gioiHanNgay: number | null }) => {
    const kq = await kho.gioiHan(String(i.id), i.gioiHanNgay ?? null)
    baoDoi()
    return kq
  })
  xu('key.bat', async (i: { id: string; bat: boolean }) => {
    const ok = await kho.bat(String(i.id), i.bat === true)
    baoDoi()
    return ok ? { ok } : { ok, ma: 'khong_co' }
  })
  xu('key.thu', async (i: { id: string }) => {
    const k = kho.khoaCua(String(i.id))
    if (!k) return { ok: false, ma: 'khong_co' }
    const base = tc.cfg?.baseUrl?.[k.nha] ?? NHA[k.nha].baseUrl
    // Chỉ điểm kiểm CÓ xác thực mới cho ra ĐẠT; nhà không có thì không gửi key đi, báo «chưa kiểm được».
    const diem = NHA[k.nha].diemThu
    if (!diem) return { ok: false, ma: 'thu_chua_kiem_duoc' }
    const ctl = new AbortController()
    const h = setTimeout(() => ctl.abort(), 15_000)
    // Tắt plugin thì hủy ngay (điểm 14).
    const tat = () => ctl.abort()
    st.song.signal.addEventListener('abort', tat, { once: true })
    try {
      if (st.song.signal.aborted) return { ok: false, ma: 'da_tat' }
      const r = await goiRa(`${base}${diem}`, { khoa: k.khoa, signal: ctl.signal })
      await docThan(r, 4 * 1024 * 1024).catch(() => null) // đọc rồi bỏ: không trả thân cho bảng
      if (r.ok) return { ok: true }
      const keyHong = r.status === 401 || r.status === 403 || (r.status === 400 && NHA[k.nha].ma400LaKeyHong === true)
      return { ok: false, ma: keyHong ? 'key_hong' : r.status === 429 ? 'nha_429' : r.status === 402 ? 'nha_402' : 'nha_5xx' }
    } catch (e) {
      return { ok: false, ma: e instanceof LoiGoiRa ? (e.ma === 'chuyen_huong' ? 'chuyen_huong' : 'khong_ket_noi') : 'loi_noi_bo' }
    } finally {
      clearTimeout(h)
      st.song.signal.removeEventListener('abort', tat)
    }
  })

  xu('chuoi.ds', async () => ({
    models: Object.entries(models).map(([dich, bat]) => ({ dich, bat })),
    chuoi: locChuoi(chuoi),
    nha: DS_NHA.map((id) => ({ id, ten: NHA[id].ten, trungGian: NHA[id].trungGian, linkKey: NHA[id].linkKey }))
  }))
  xu('model.dat', async (i: { dich: string; bat: boolean }) => {
    if (!tachDich(i.dich)) return { ok: false, ma: 'model_sai' }
    if (!sach(i.dich)) return { ok: false, ma: 'model_giong_key' }
    // Ghi RỒI mới đổi bộ nhớ: bị từ chối thì /v1/models và bảng giữ bản khớp storage.
    // Tính bản mới TRONG khóa ghi (hai lệnh song song không ghi đè nhau).
    await luuTru.doc(async (w) => {
      const m2 = { ...models, [i.dich]: i.bat === true }
      await w.set(KHOA_MODEL, m2)
      models = m2
    })
    baoDoi()
    return { ok: true }
  })
  xu('chuoi.dat', async (i: { ten: string; dich: string[]; nhomDuPhong: string[] | null }) => {
    if (typeof i.ten !== 'string' || !MAU_TEN_CHUOI.test(i.ten)) return { ok: false, ma: 'ten_sai' }
    if (!Array.isArray(i.dich) || i.dich.length < 1 || i.dich.length > 12 || !i.dich.every((d) => tachDich(d))) return { ok: false, ma: 'dich_sai' }
    if (!sach(i.ten) || !i.dich.every(sach)) return { ok: false, ma: 'giong_key' }
    let nhom: IdNha[] | null = null
    if (i.nhomDuPhong !== null && i.nhomDuPhong !== undefined) {
      if (!Array.isArray(i.nhomDuPhong) || !i.nhomDuPhong.every(laNha)) return { ok: false, ma: 'nhom_sai' }
      nhom = [...new Set(i.nhomDuPhong as IdNha[])]
    }
    await luuTru.doc(async (w) => {
      const c2 = { ...chuoi, [i.ten]: { dich: i.dich, nhomDuPhong: nhom } }
      await w.set(KHOA_CHUOI, c2)
      chuoi = c2
    })
    baoDoi()
    return { ok: true }
  })

  xu('cong.trangThai', async (): Promise<TrangThaiCong> => {
    const c = st.cong
    const d = c?.diaChi
    return {
      khoa: kho.baoVe.ok ? null : (kho.baoVe as { lyDo: string }).lyDo,
      dangNghe: !!d,
      diaChi: d ? `${d.address}:${d.port}` : null,
      loi: c?.loiNghe ?? null,
      coToken: kho.coToken,
      congCaiDat: await congCaiDat(),
      luotHomNay: c?.st.tong ?? 0,
      nganSach,
      conTong: Math.max(0, nganSach.tong - (c?.st.tong ?? 0))
    }
  })
  xu('cong.doiToken', async () => {
    const kq = await kho.doiToken()
    baoDoi()
    return kq
  })
  xu('cong.thuHoi', async () => {
    const kq = await kho.thuHoi()
    baoDoi()
    return kq
  })
  xu('cong.nganSach', async (i: { key: number; nha: number; tong: number }) => {
    if (![i.key, i.nha, i.tong].every((x) => Number.isInteger(x) && x >= 0 && x <= 1e6)) return { ok: false, ma: 'so_sai' }
    const ns = { key: i.key, nha: i.nha, tong: i.tong }
    await luuTru.doc(async (w) => {
      await w.set(KHOA_NGAN_SACH, ns)
      nganSach = ns
    })
    baoDoi()
    return { ok: true }
  })

  xu('km.ds', async () => {
    return { bat: await batTai(), tin: await km.tin(), loc: await km.loc() }
  })
  xu('km.kiem', async (i: { ep?: boolean }) => {
    const kq = await km.kiem(i.ep === true)
    baoDoi()
    return kq
  })
  xu('km.daXem', async (i: { id: string }) => {
    await km.daXem(String(i.id))
    baoDoi()
    return { ok: true }
  })
  xu('km.goChan', async (i: { domain: string }) => {
    if (typeof i.domain !== 'string' || !MAU_TEN_MIEN.test(i.domain) || !sach(i.domain)) return { ok: false, ma: 'ten_mien_sai' }
    await km.goChan(i.domain)
    baoDoi()
    return { ok: true }
  })
  await sanSang
}

/** deactivate: đóng cổng và mọi kết nối, hủy lịch hẹn, hủy lệnh gọi đang chạy. */
export async function tatKeyApi(): Promise<void> {
  const st = the
  the = null
  if (!st) return
  st.dangChay = false
  st.song.abort()
  for (const h of st.hen) clearInterval(h)
  st.hen = []
  await st.dongVaLuu()
  st.cong = null
}

/** Cho phép thử: cổng đang chạy (null nếu không). */
export const congHienTai = () => the?.cong ?? null
