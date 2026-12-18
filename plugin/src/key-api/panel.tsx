// Bảng «Key API» (THIET-KE.md §7). Chỉ nhập `orca` và tệp tương đối; không nhập `node:`, không chạm kho bí mật
// (phép kiểm tĩnh duyệt đồ thị nhập của mọi panel trong manifest).
// - Ô nhập key là ô mật khẩu; ô bị xóa CẢ KHI thêm thất bại (key không nằm lại trên màn hình) — câu lỗi nói rõ
//   «ô key đã được xóa, dán lại», dưới nút tắt ghi vì sao tắt (kiểm mù PR #7, VỪA 2); thông báo chỉ là mã tự định nghĩa.
// - Lỗi của thao tác trên một dòng key (Tạm tắt / Bật / Xóa / Đặt giới hạn) hiện NGAY ở dòng đó (VỪA 4).
// - Mở link khuyến mại: xét lại bằng bộ lọc NGAY LÚC BẤM với trạng thái lọc hiện có trong storage;
//   chỉ gọi `shell.openExternal` trong hàm xử lý lúc bấm.
import {
  atom,
  Badge,
  Button,
  Callout,
  Card,
  Checkbox,
  EmptyState,
  Input,
  KeyValue,
  plugin,
  read,
  RelativeTime,
  Row,
  Select,
  set,
  shell,
  Stack,
  Switch,
  Tab,
  Table,
  Tabs,
  Text,
  type PanelContext
} from 'orca'
import './giao-thuc'
import type { ChuoiBang, DongKey, KetQua, TrangThaiCong } from './giao-thuc'
import type { Tin } from './khuyen-mai'
import { trangThaiLocRong, xepMau, type TrangThaiLoc } from './km-loc'
import { jsonThuan } from './json-thuan'

type Tone = 'neutral' | 'accent' | 'success' | 'warning' | 'danger'

export const congAtom = atom<TrangThaiCong | null>(null)
export const keysAtom = atom<{ khoa: string | null; keys: DongKey[] } | null>(null)
export const chuoiAtom = atom<{ models: { dich: string; bat: boolean }[]; chuoi: Record<string, ChuoiBang>; nha: { id: string; ten: string; trungGian: boolean; linkKey: string }[] } | null>(null)
export const kmAtom = atom<{ bat: boolean; tin: Tin[] } | null>(null)
/** Trạng thái lọc khuyến mại: lấy thẳng từ storage, luôn là bản hiện có (worker ghi). */
export const locAtom = atom<TrangThaiLoc | null>('keyApi.km.loc', null, { persist: 'storage' })

export const nhaNhap = atom('openrouter')
export const nhanNhap = atom('')
export const khoaNhap = atom('')
export const duAnNhap = atom('')
export const thongBao = atom<{ tone: Tone; chu: string } | null>(null)
/** Kết quả lần «Lưu key» gần nhất: hiện NGAY dưới nút (thông báo đầu bảng có thể nằm ngoài tầm mắt). */
export const ketQuaLuu = atom<{ tone: Tone; chu: string } | null>(null)
/** Kết quả «Thử key» theo id key: ĐẠT / LỖI kèm lý do, hiện cạnh dòng key. */
export const thuKq = atom<Record<string, { ok: boolean; chu: string; dang?: boolean; chuaKiem?: boolean }>>({})
/** Kết quả thao tác trên từng dòng key, theo id: hiện ngay ở dòng đó. */
export const kqDong = atom<Record<string, { tone: Tone; chu: string }>>({})
const xoaChoAtom = atom<string | null>(null)
const modelNhap = atom('')
// Điều khiển cấu hình (Codex vòng 1, điểm 13).
export const nganSachNhap = atom<{ key: string; nha: string; tong: string } | null>(null)
export const gioiHanNhap = atom<Record<string, string>>({})
export const goChanNhap = atom('')
export const themDichNhap = atom<Record<string, string>>({})
const soNguyen = (x: string) => (/^\d{1,7}$/.test(x.trim()) ? Number(x.trim()) : NaN)
/** Nhà của một đích `nhà/model`. */
const nhaCua = (d: string) => d.split('/')[0]
/** Ghi chuỗi: nhóm nhận luôn gồm nhà đầu tiên; bỏ nhà không còn trong chuỗi. */
function datChuoi(ten: string, dich: string[], nhom: string[] | null, ok: string) {
  const nhaCo = new Set(dich.map(nhaCua))
  const n = nhom === null ? null : [...new Set([nhaCua(dich[0]), ...nhom])].filter((x) => nhaCo.has(x))
  return lenh(yeuCau('chuoi.dat', { ten, dich, nhomDuPhong: n }), ok)
}

const MA_CHU: Record<string, string> = {
  kho_khoa: 'Kho bí mật của Orca chưa được bảo vệ bằng kho khóa của hệ điều hành: đã khóa ghi key và không chạy cổng.',
  thieu_api: 'Orca này không có phương thức kiểm bảo vệ kho: đã khóa ghi key và không chạy cổng.',
  loi_goi: 'Không kiểm được bảo vệ kho: đã khóa ghi key và không chạy cổng.',
  khong_bao_ve: 'Kho bí mật không có kho khóa của hệ điều hành: đã khóa ghi key và không chạy cổng.',
  nha_sai: 'Chưa chọn nhà cung cấp.',
  key_sai_dinh_dang: 'Key không đúng định dạng: cần 12–512 ký tự, không có khoảng trắng ở giữa. Chép lại nguyên key từ trang của nhà cung cấp rồi dán.',
  nhan_sai: 'Nhãn chỉ gồm chữ, số, khoảng trắng, _ . - (tối đa 32 ký tự).',
  nhan_giong_key: 'Nhãn trông giống key (dán nhầm?). Đặt nhãn ngắn, dễ đọc.',
  du_an_sai: 'Tên dự án chỉ gồm chữ không dấu, số, _ . -',
  key_trung: 'Key này đã có.',
  key_khac_nha: 'Key này trông như key của nhà khác (theo phần đầu của key). Chọn đúng nhà cung cấp ở ô trên.',
  key_dang_bien: 'Bạn đã dán cả tên biến (dạng TÊN_BIẾN=…). Chỉ dán phần key phía sau dấu =.',
  key_dang_bearer: 'Bạn đã dán cả chữ «Bearer». Chỉ dán phần key phía sau.',
  key_co_nhay: 'Key có dấu nháy (" hoặc \'). Chỉ dán phần key, bỏ dấu nháy hai đầu.',
  key_nha_khong_ho_tro: 'Đây là key của dịch vụ plugin không hỗ trợ (OpenAI, Anthropic, GitHub, Hugging Face, xAI). Lấy key ở trang của một nhà trong danh sách.',
  thu_chua_kiem_duoc: 'Nhà này không có cách kiểm key mà không tốn lượt, nên chưa kiểm được. Key vẫn đã lưu; gọi thử qua cổng để biết key đúng hay sai.',
  het_gio: 'Nhà cung cấp không trả lời kịp (quá giờ).',
  khong_ro_ket_qua: 'Không rõ kết quả (kết nối đứt giữa chừng).',
  nha_tra_sai_dinh_dang: 'Nhà cung cấp trả dữ liệu không đúng dạng.',
  khach_ngat: 'Phía gọi đã ngắt kết nối.',
  yeu_cau_sai: 'Yêu cầu không hợp lệ.',
  da_tat: 'Plugin đang tắt.',
  gioi_han_sai: 'Giới hạn phải là số nguyên dương.',
  da_thu_hoi: 'Token vừa bị thu hồi; bấm lại.',
  luu_loi: 'Không lưu được vào kho bí mật.',
  cred_loi: 'Không ghi được token vào Windows Credential Manager.',
  thu_hoi_chua_het: 'Thu hồi chưa xóa hết ở một nơi; bấm lại.',
  loi_noi_bo: 'Lỗi nội bộ (đã ghi mã vào nhật ký plugin).',
  khong_co: 'Không còn mục này.',
  key_hong: 'Key bị từ chối (401/403).',
  nha_429: 'Nhà cung cấp báo hết hạn mức (429).',
  nha_402: 'Nhà cung cấp báo cần thanh toán (402).',
  nha_5xx: 'Nhà cung cấp lỗi.',
  chuyen_huong: 'Nhà cung cấp chuyển hướng: đã chặn, không đi theo.',
  khong_ket_noi: 'Không kết nối được.',
  tat: 'Công tắc «Tải tin khuyến mại» đang tắt (Cài đặt của plugin).',
  model_sai: 'Tên phải dạng nhà/model.',
  key_trung_du_lieu: 'Dữ liệu đã lưu (nhãn, tên model/chuỗi, tên miền, tin) có một đoạn ≥ 8 ký tự trùng key này. Không thêm key; đổi hay xóa chỗ đó (có thể đã dán nhầm key) rồi thêm lại.',
  quet_loi: 'Không đọc được dữ liệu đã lưu để kiểm trước khi nhận key: chưa thêm. Thử lại.',
  nap_thieu: 'Kho bí mật chưa đọc được hết key (xem dòng «mất key»): tạm không nhận chữ mới. Xóa key đó, hoặc thử lại sau.',
  giong_key: 'Chữ này trùng một đoạn của key đã lưu: không ghi.',
  model_giong_key: 'Tên model trùng một đoạn của key đã lưu.',
  ten_mien_sai: 'Tên miền không hợp lệ hoặc trùng một đoạn của key đã lưu.',
  cong_dang_ban: 'Cổng đang bận (chương trình khác đang nghe). Đổi cổng trong Cài đặt; plugin không tự dò cổng khác.',
  xoa_loi: 'Kho mật khẩu Windows chưa xóa được key: key đã TẮT và chờ xóa, không được dùng. Bấm Xóa lại sau.',
  du_an_giong_key: 'Tên dự án trùng một đoạn của key (dán nhầm?).'
}
/** Chỗ DUY NHẤT trong bảng gọi worker: đầu vào làm sạch về JSON thuần. */
const yeuCau: typeof plugin.request = ((ten: string, input?: unknown) => plugin.request(ten as any, jsonThuan(input) as any)) as any

const chu = (ma: string | null | undefined) => (ma ? (MA_CHU[ma] ?? `Mã: ${ma}`) : '')

async function tai(): Promise<void> {
  // Từng lệnh riêng: một lệnh lỗi không làm trống cả bảng (trước đây Promise.all: một lỗi là mọi thẻ «Đang tải…»).
  const [c, k, ch, km] = await Promise.allSettled([yeuCau('cong.trangThai'), yeuCau('key.ds'), yeuCau('chuoi.ds'), yeuCau('km.ds')])
  if (c.status === 'fulfilled') set(congAtom, c.value)
  if (k.status === 'fulfilled') set(keysAtom, k.value)
  if (ch.status === 'fulfilled') set(chuoiAtom, ch.value)
  if (km.status === 'fulfilled') set(kmAtom, { bat: km.value.bat, tin: km.value.tin })
  const loi = [c, k, ch, km].find((x) => x.status === 'rejected') as PromiseRejectedResult | undefined
  if (loi) {
    // Chỉ hiện mã lỗi của host (không hiện thông điệp).
    const ma = String((loi.reason as { code?: unknown })?.code ?? 'loi').replace(/[^a-z_]/g, '').slice(0, 32)
    set(thongBao, { tone: 'danger', chu: `Không hỏi được worker (${ma}): đóng rồi mở lại tab Key API; còn lỗi thì xem «orca plugin logs local.phien-cache».` })
  }
}

export function setup(ctx: PanelContext): void {
  ctx.subscriptions.push(plugin.on('keyApi.doi', () => void tai()))
  void tai()
}

async function themKey(): Promise<void> {
  set(ketQuaLuu, { tone: 'neutral', chu: 'Đang lưu…' })
  // Bỏ khoảng trắng / xuống dòng thừa ở hai đầu (dán từ trang web hay kèm theo).
  const khoa = read(khoaNhap).trim()
  // Xóa ô nhập NGAY, cả khi thêm thất bại.
  set(khoaNhap, '')
  const kq = await yeuCau('key.them', { nha: read(nhaNhap), nhan: read(nhanNhap), khoa, duAn: read(duAnNhap) || undefined }).catch((): KetQua => ({ ok: false, ma: 'loi_noi_bo' }))
  const tb = !kq.ok
    ? { tone: 'danger' as Tone, chu: `Chưa lưu: ${chu(kq.ma)} Ô «Key» đã được xóa để key không nằm lại trên màn hình: dán lại key rồi bấm «Lưu key».` }
    : kq.maToken
      ? { tone: 'warning' as Tone, chu: `Đã lưu key, nhưng chưa tạo được token nội bộ cho cổng (${chu(kq.maToken)}). Mở thẻ «Cổng», bấm «Đổi token».` }
      : { tone: 'success' as Tone, chu: 'Đã lưu key (dòng mới ở bảng bên dưới). Bấm «Thử key» để kiểm.' }
  // Chỉ hiện ngay dưới nút «Lưu key» (không lặp ở đầu bảng: hai chỗ cùng câu làm người dùng không biết nhìn đâu).
  set(thongBao, null)
  set(ketQuaLuu, tb)
  if (kq.ok) set(nhanNhap, '')
  await tai()
}

async function lenh(p: Promise<{ ok: boolean; ma?: string }>, ok: string): Promise<void> {
  const kq = await p.catch(() => ({ ok: false, ma: 'loi_noi_bo' }))
  set(thongBao, kq.ok ? { tone: 'success', chu: ok } : { tone: 'danger', chu: chu(kq.ma) })
  await tai()
}

/** Lệnh trên một dòng key: kết quả (đạt hay lỗi) hiện ngay ở dòng đó, không ở đầu bảng. */
async function lenhDong(id: string, p: Promise<{ ok: boolean; ma?: string }>, ok: string): Promise<void> {
  const kq = await p.catch(() => ({ ok: false, ma: 'loi_noi_bo' }))
  set(kqDong, { ...read(kqDong), [id]: kq.ok ? { tone: 'success', chu: ok } : { tone: 'danger', chu: chu(kq.ma) } })
  await tai()
}

/** Mở link: xét lại NGAY LÚC BẤM với danh sách lọc hiện có (không dùng màu đã lưu). */
export async function moLink(url: string): Promise<void> {
  const kq = xepMau(url, read(locAtom) ?? trangThaiLocRong(), Date.now())
  if (!kq.moDuoc) {
    set(thongBao, { tone: 'warning', chu: `Không mở ${kq.host ?? 'link'}: ${kq.lyDo}.` })
    return
  }
  try {
    await shell.openExternal(url) // anh hủy hộp thoại: không tự mở lại
  } catch {}
}

function mauKey(d: DongKey): { tone: Tone; chu: string } {
  if (d.matKhoa) return { tone: 'danger', chu: 'mất key trong kho bí mật (xóa để dùng tiếp)' }
  if (!d.bat) return { tone: 'neutral', chu: 'tạm tắt' }
  if (d.maLoi === 'key_hong' || d.maLoi === 'nha_402') return { tone: 'danger', chu: d.maLoi === 'key_hong' ? 'key hỏng' : 'hết tiền/ngày' }
  if (d.nghiDen || d.cham90) return { tone: 'warning', chu: d.cham90 ? 'đã dùng ≥ 90%' : 'đang nghỉ' }
  return { tone: 'success', chu: 'dùng được' }
}

function OSoNganSach({ ns }: { ns: { key: number; nha: number; tong: number } }) {
  const v = read(nganSachNhap) ?? { key: String(ns.key), nha: String(ns.nha), tong: String(ns.tong) }
  const doi = (k: 'key' | 'nha' | 'tong', x: string) => set(nganSachNhap, { ...v, [k]: x })
  return (
    <Card title="Ngân sách lượt/ngày">
      <Stack gap="xs">
        <Input label="Mỗi key" value={v.key} maxLength={7} onChange={(x) => doi('key', x)} />
        <Input label="Mỗi nhà" value={v.nha} maxLength={7} onChange={(x) => doi('nha', x)} />
        <Input label="Toàn cổng" value={v.tong} maxLength={7} onChange={(x) => doi('tong', x)} />
        <Button
          size="sm"
          onPress={async () => {
            const kq = { key: soNguyen(v.key), nha: soNguyen(v.nha), tong: soNguyen(v.tong) }
            if (Object.values(kq).some((x) => Number.isNaN(x))) return set(thongBao, { tone: 'danger', chu: 'Ngân sách phải là số nguyên không âm.' })
            set(nganSachNhap, null)
            await lenh(yeuCau('cong.nganSach', kq), 'Đã lưu ngân sách.')
          }}
        >
          Lưu ngân sách
        </Button>
      </Stack>
    </Card>
  )
}

function TabCong() {
  const c = read(congAtom)
  if (!c) return <Text muted>Đang tải…</Text>
  return (
    <Stack gap="sm">
      {c.khoa ? (
        <Callout tone="danger" title="Đã khóa kho key và cổng">
          {chu(c.khoa)}
        </Callout>
      ) : null}
      {c.loi ? <Callout tone="danger">{chu(c.loi)}</Callout> : null}
      <KeyValue
        items={[
          { label: 'Cổng', value: c.dangNghe ? `đang nghe ${c.diaChi}` : 'không chạy' },
          { label: 'Token nội bộ', value: c.coToken ? 'có (trong Credential Manager: phien-cache-cong)' : 'chưa có — mọi yêu cầu bị từ chối' },
          { label: 'Lượt hôm nay', value: String(c.luotHomNay) },
          { label: 'Ngân sách còn (toàn cổng)', value: `${c.conTong}/${c.nganSach.tong}` }
        ]}
      />
      <Row gap="sm">
        <Button icon="refresh" disabled={!!c.khoa} onPress={() => lenh(yeuCau('cong.doiToken'), 'Đã đổi token; token cũ hết hiệu lực.')}>
          Đổi token
        </Button>
        <Button tone="danger" variant="outline" onPress={() => lenh(yeuCau('cong.thuHoi'), 'Đã thu hồi token.')}>
          Thu hồi
        </Button>
      </Row>
      <Text muted size="sm">
        Thu hồi: mọi chương trình đang dùng cổng bị từ chối. Lần «Lưu key» kế tiếp sẽ tự tạo token mới (cổng dùng lại được); muốn tắt hẳn thì tạm tắt hay xóa các key.
      </Text>
      <OSoNganSach ns={c.nganSach} />
      <Text muted size="sm">
        Script Python đọc token bằng goi_cong.py (Credential Manager) và chỉ gửi sau khi xác minh đầu bên kia của chính kết nối là Orca.
      </Text>
    </Stack>
  )
}

/** Hướng dẫn 3 bước cho người không chuyên: lấy key ở đâu, dán ở đâu, dùng thế nào. */
function HuongDan() {
  const c = read(congAtom)
  // Cổng chưa chạy: lấy số cổng trong Cài đặt (không ghi cứng 3101: Duet vòng 1).
  const dc = c?.diaChi ?? `127.0.0.1:${c?.congCaiDat ?? 3101}`
  return (
    <Callout tone="neutral" title="Cách dùng (3 bước)">
      <Stack gap="xs">
        <Text size="sm">Bước 1 — Lấy key: chọn nhà cung cấp bên dưới, bấm «Trang lấy key», đăng nhập trang đó rồi tạo và chép key.</Text>
        <Text size="sm">Bước 2 — Dán key vào ô «Key», bấm «Lưu key». Key nằm trong kho mật khẩu của Windows, bảng chỉ hiện 4 ký tự cuối. Bấm «Thử key» để kiểm.</Text>
        <Text size="sm">{`Bước 3 — Dùng với OpenCode: mở cửa sổ lệnh ở thư mục dự án bạn muốn làm, gõ «python D:\\orca-phien-cache\\cong-cu\\key-api\\goi_cong.py opencode -- opencode» (dự án phien-cache ở chỗ khác thì thay phần đầu đường dẫn). Lệnh này tự lấy token nội bộ và nối OpenCode vào cổng: bạn không phải chép token.`}</Text>
        <Text size="sm">{`Chỉ làm một lần — thêm vào tệp cấu hình OpenCode (opencode.json) một nhà cung cấp: "provider": { "phien-cache": { "npm": "@ai-sdk/openai-compatible", "options": { "baseURL": "{env:PHIEN_CACHE_BASE_URL}", "apiKey": "{env:PHIEN_CACHE_KEY}" }, "models": { "chuoi:mac-dinh": {} } } }. Thêm model khác dạng «nhà/model» (thẻ «Chuỗi») vào mục "models" nếu cần.`}</Text>
        {c && !c.coToken ? (
          <Text size="sm" tone="warning">Chưa có token nội bộ: lưu một key sẽ tự tạo, hoặc mở thẻ «Cổng» bấm «Đổi token».</Text>
        ) : null}
        <Text size="sm" muted>{c?.dangNghe ? `Cổng đang nghe ${dc}.` : c?.loi ? `Cổng chưa chạy: ${chu(c.loi)}` : `Cổng chưa chạy (thường do chưa có key). Địa chỉ theo Cài đặt: ${dc}.`}</Text>
      </Stack>
    </Callout>
  )
}

/** Nút mở trang lấy key của nhà đang chọn (xét lại bộ lọc lúc bấm). */
function ThongTinNha({ linkKey }: { linkKey: string | null }) {
  if (!linkKey) return null
  return (
    <Button size="xs" icon="open-external" variant="outline" onPress={() => moLink(linkKey)}>
      Trang lấy key
    </Button>
  )
}

async function thuKey(id: string): Promise<void> {
  set(thuKq, { ...read(thuKq), [id]: { ok: false, chu: 'đang thử…', dang: true } })
  const kq = await yeuCau('key.thu', { id }).catch(() => ({ ok: false, ma: 'loi_noi_bo' }))
  // «Chưa kiểm được» (nhà không có điểm kiểm cần xác thực) KHÔNG phải ĐẠT, cũng không phải LỖI.
  set(thuKq, { ...read(thuKq), [id]: { ok: kq.ok, chu: kq.ok ? '' : chu(kq.ma), chuaKiem: kq.ma === 'thu_chua_kiem_duoc' } })
}

/** Nhãn kết quả «Thử key» cạnh dòng key. */
function NhanThu({ t }: { t: { ok: boolean; chu: string; dang?: boolean; chuaKiem?: boolean } }) {
  if (t.dang) return <Badge tone="neutral">đang thử…</Badge>
  if (t.ok) return <Badge tone="success">ĐẠT: key dùng được</Badge>
  // Badge chỉ giữ chữ ngắn; lời giải thích dài để ở dòng chữ bên cạnh (không bị cắt).
  if (t.chuaKiem)
    return (
      <Row gap="xs">
        <Badge tone="warning">CHƯA KIỂM ĐƯỢC</Badge>
        <Text size="sm" muted>
          {t.chu}
        </Text>
      </Row>
    )
  return <Badge tone="danger">{`LỖI: ${t.chu}`}</Badge>
}

function TabKey() {
  const k = read(keysAtom)
  const ch = read(chuoiAtom)
  const xoaCho = read(xoaChoAtom)
  if (!k) return <Text muted>Đang tải…</Text>
  return (
    <Stack gap="sm">
      {k.khoa ? <Callout tone="danger">{chu(k.khoa)}</Callout> : null}
      <HuongDan />
      <Card title="Lưu key mới">
        <Stack gap="xs">
          <Select label="Nhà cung cấp" value={read(nhaNhap)} options={(ch?.nha ?? []).map((n) => ({ value: n.id, label: n.trungGian ? `${n.ten} (trung gian)` : n.ten }))} onChange={(v) => set(nhaNhap, v)} />
          <ThongTinNha linkKey={ch?.nha.find((x) => x.id === read(nhaNhap))?.linkKey ?? null} />
          <Input label="Key" type="password" placeholder="Dán key vào đây" value={read(khoaNhap)} maxLength={512} onChange={(v) => set(khoaNhap, v)} />
          <Input label="Nhãn (tùy chọn)" placeholder="để trống: tự đặt" value={read(nhanNhap)} maxLength={32} onChange={(v) => set(nhanNhap, v)} />
          <Input label="Dự án chung hạn mức (tùy chọn)" value={read(duAnNhap)} maxLength={32} onChange={(v) => set(duAnNhap, v)} />
          <Button icon="add" tone="accent" disabled={!!k.khoa || !read(khoaNhap)} onPress={themKey}>
            Lưu key
          </Button>
          {k.khoa ? <Text size="sm" tone="danger">{`Chưa lưu được: ${chu(k.khoa)}`}</Text> : !read(khoaNhap) ? <Text size="sm" muted>Nút «Lưu key» bật khi ô «Key» có chữ: dán key vào ô trên.</Text> : null}
          {read(ketQuaLuu) ? <Callout tone={read(ketQuaLuu)!.tone}>{read(ketQuaLuu)!.chu}</Callout> : null}
        </Stack>
      </Card>
      {k.keys.length === 0 ? (
        <EmptyState title="Chưa có key" description="Lấy key ở trang chính chủ của nhà cung cấp rồi dán vào đây." icon="plug" />
      ) : (
        <Table
          label="Danh sách key"
          columns={[
            { key: 'nha', label: 'Nhà' },
            { key: 'nhan', label: 'Nhãn' },
            { key: 'che', label: 'Key' },
            { key: 'tt', label: 'Trạng thái' },
            { key: 'dung', label: 'Đã dùng' },
            { key: 'l429', label: '429 hôm nay' },
            { key: 'loi', label: 'Lỗi gần nhất' }
          ]}
          rows={k.keys.map((d) => {
            const m = mauKey(d)
            return {
              key: d.id,
              cells: {
                nha: d.nha,
                nhan: d.nhan,
                che: d.che,
                tt: m.chu,
                dung: d.phanTram === null ? 'không đo được' : `${d.phanTram}%`,
                l429: String(d.so429),
                loi: d.maLoi ? chu(d.maLoi) : '—'
              }
            }
          })}
        />
      )}
      {k.keys.map((d) => (
        <Row gap="xs" key={d.id}>
          <Text size="sm">
            {d.nhan} {d.che}
          </Text>
          {d.nghiDen ? <RelativeTime at={d.nghiDen} muted /> : null}
          <Button size="xs" variant="outline" onPress={() => lenhDong(d.id, yeuCau('key.bat', { id: d.id, bat: !d.bat }), d.bat ? 'Đã tạm tắt.' : 'Đã bật.')}>
            {d.bat ? 'Tạm tắt' : 'Bật'}
          </Button>
          <Button size="xs" variant="outline" onPress={() => thuKey(d.id)}>
            Thử key
          </Button>
          {read(thuKq)[d.id] ? <NhanThu t={read(thuKq)[d.id]} /> : null}
          <Input
            label={`Giới hạn lượt/ngày ${d.nhan}`}
            labelHidden
            placeholder={d.gioiHanNgay ? String(d.gioiHanNgay) : 'giới hạn/ngày'}
            value={read(gioiHanNhap)[d.id] ?? ''}
            maxLength={7}
            onChange={(x) => set(gioiHanNhap, { ...read(gioiHanNhap), [d.id]: x })}
          />
          <Button
            size="xs"
            variant="outline"
            onPress={async () => {
              const x = (read(gioiHanNhap)[d.id] ?? '').trim()
              const n = x === '' ? null : soNguyen(x)
              if (n !== null && (Number.isNaN(n) || n <= 0)) return set(kqDong, { ...read(kqDong), [d.id]: { tone: 'danger', chu: 'Giới hạn phải là số nguyên dương (để trống: bỏ giới hạn).' } })
              set(gioiHanNhap, { ...read(gioiHanNhap), [d.id]: '' })
              await lenhDong(d.id, yeuCau('key.gioiHan', { id: d.id, gioiHanNgay: n }), n === null ? 'Đã bỏ giới hạn.' : 'Đã đặt giới hạn.')
            }}
          >
            Đặt giới hạn
          </Button>
          {xoaCho === d.id ? (
            <Button
              size="xs"
              tone="danger"
              onPress={async () => {
                set(xoaChoAtom, null)
                const kq = await yeuCau('key.xoa', { id: d.id }).catch(() => ({ ok: false, ma: 'loi_noi_bo' }))
                if (kq.ok) {
                  // Dòng biến mất là đủ thấy; bỏ câu «Đã lưu key (dòng mới…)» cũ để không nói sai (kiểm mù NHẸ 4).
                  set(ketQuaLuu, { tone: 'success', chu: `Đã xóa key ${d.nhan}.` })
                  const { [d.id]: _bo, ...con } = read(kqDong)
                  set(kqDong, con)
                } else set(kqDong, { ...read(kqDong), [d.id]: { tone: 'danger', chu: chu(kq.ma) } })
                await tai()
              }}
            >
              Xác nhận xóa
            </Button>
          ) : (
            <Button size="xs" tone="danger" variant="ghost" onPress={() => set(xoaChoAtom, d.id)}>
              Xóa
            </Button>
          )}
          {read(kqDong)[d.id] ? (
            <Text size="sm" tone={read(kqDong)[d.id].tone === 'success' ? 'success' : 'danger'}>
              {read(kqDong)[d.id].chu}
            </Text>
          ) : null}
        </Row>
      ))}
    </Stack>
  )
}

function TabChuoi() {
  const ch = read(chuoiAtom)
  if (!ch) return <Text muted>Đang tải…</Text>
  const trungGian = new Set(ch.nha.filter((n) => n.trungGian).map((n) => n.id))
  return (
    <Stack gap="sm">
      <Text size="sm" muted>
        Khách phải gọi rõ «nhà/model» hoặc «chuoi:tên». Model lạ bị từ chối; không có «auto».
      </Text>
      {ch.models.map((m) => (
        <Switch key={m.dich} label={`${m.dich}${trungGian.has(m.dich.split('/')[0]) ? ' (trung gian: chuyển prompt cho bên thứ ba)' : ''}`} checked={m.bat} onChange={(b) => lenh(yeuCau('model.dat', { dich: m.dich, bat: b }), 'Đã lưu.')} />
      ))}
      <Row gap="xs">
        <Input label="Thêm model (nhà/model)" value={read(modelNhap)} maxLength={140} onChange={(v) => set(modelNhap, v)} />
        <Button
          size="sm"
          onPress={async () => {
            const d = read(modelNhap)
            set(modelNhap, '')
            await lenh(yeuCau('model.dat', { dich: d, bat: true }), 'Đã thêm model.')
          }}
        >
          Thêm
        </Button>
      </Row>
      {Object.entries(ch.chuoi).map(([ten, c]) => {
        const conLai = ch.models.filter((m) => m.bat && !c.dich.includes(m.dich)).map((m) => ({ value: m.dich, label: m.dich }))
        const nhaTrongChuoi = [...new Set(c.dich.map(nhaCua))]
        return (
          <Card key={ten} title={`chuoi:${ten}`} description={c.dich.join(' → ')}>
            <Stack gap="xs">
              {c.dich.map((d, i) => (
                <Row gap="xs" key={d}>
                  <Text size="sm">{`${i + 1}. ${d}`}</Text>
                  <Button size="xs" variant="ghost" disabled={i === 0} onPress={() => datChuoi(ten, [...c.dich.slice(0, i - 1), d, c.dich[i - 1], ...c.dich.slice(i + 1)], c.nhomDuPhong, 'Đã đổi thứ tự.')}>
                    Lên
                  </Button>
                  <Button size="xs" variant="ghost" tone="danger" disabled={c.dich.length === 1} onPress={() => datChuoi(ten, c.dich.filter((x) => x !== d), c.nhomDuPhong, 'Đã bỏ đích.')}>
                    Bỏ
                  </Button>
                </Row>
              ))}
              {conLai.length ? (
                <Row gap="xs">
                  <Select label={`Thêm đích vào chuoi:${ten}`} value={read(themDichNhap)[ten] ?? conLai[0].value} options={conLai} onChange={(v) => set(themDichNhap, { ...read(themDichNhap), [ten]: v })} />
                  <Button size="xs" onPress={() => datChuoi(ten, [...c.dich, read(themDichNhap)[ten] ?? conLai[0].value], c.nhomDuPhong, 'Đã thêm đích.')}>
                    Thêm đích
                  </Button>
                </Row>
              ) : null}
              <Switch
                label="Nhóm dự phòng (sang nhà khác khi lỗi)"
                checked={c.nhomDuPhong !== null}
                onChange={(b) => datChuoi(ten, c.dich, b ? nhaTrongChuoi : null, b ? 'Đã bật nhóm dự phòng.' : 'Đã tắt nhóm dự phòng.')}
              />
              <Text size="sm" tone="warning">
                Chuyển nhà là gửi CẢ lịch sử hội thoại và kết quả công cụ sang nhà khác.
              </Text>
              {c.nhomDuPhong
                ? nhaTrongChuoi.slice(1).map((n) => (
                    <Checkbox
                      key={n}
                      label={`Cho ${n} nhận${trungGian.has(n) ? ' (trung gian)' : ''}`}
                      checked={(c.nhomDuPhong as string[]).includes(n)}
                      onChange={(b) => datChuoi(ten, c.dich, b ? [...c.nhomDuPhong!, n] : c.nhomDuPhong!.filter((x) => x !== n), 'Đã lưu nhóm nhận.')}
                    />
                  ))
                : null}
              {c.nhomDuPhong ? <Text size="sm">Nhà được nhận: {c.nhomDuPhong.join(', ')}</Text> : null}
            </Stack>
          </Card>
        )
      })}
    </Stack>
  )
}

const MAU_TONE: Record<string, Tone> = { do: 'danger', vang: 'warning', xanh: 'success' }

function TabKhuyenMai() {
  const km = read(kmAtom)
  const loc = read(locAtom) ?? trangThaiLocRong()
  if (!km) return <Text muted>Đang tải…</Text>
  const now = Date.now()
  return (
    <Stack gap="sm">
      <Callout tone="neutral" title="Chỉ là đầu mối, chưa kiểm">
        RSS DEVKIT AI và hai danh mục free chỉ là đầu mối; ưu đãi chưa được kiểm. Không tự đăng ký, không tự mở trang.
      </Callout>
      {!km.bat ? <Text muted>Công tắc «Tải tin khuyến mại» đang tắt (Cài đặt của plugin). Tắt thì không có lệnh gọi mạng nào cho mục này.</Text> : null}
      {loc.lanTai && !loc.lanTai.ok ? <Callout tone="warning">Lần tải blocklist gần nhất bị bỏ ({loc.lanTai.lyDo === 'giong_bi_mat' ? 'có tên miền trùng một đoạn key đã lưu' : loc.lanTai.lyDo}); chỉ mở link nhà chính chủ.</Callout> : null}
      <Row gap="sm">
        <Button icon="refresh" disabled={!km.bat} onPress={() => lenh(yeuCau('km.kiem', {}), 'Đã kiểm.')}>
          Kiểm ngay
        </Button>
        <Button variant="outline" disabled={!km.bat} onPress={() => lenh(yeuCau('km.kiem', { ep: true }), 'Đã nhận bản mới (vẫn giữ chặn cũ).')}>
          Nhận bản mới
        </Button>
      </Row>
      <Row gap="xs">
        <Input label="Gỡ chặn tên miền" value={read(goChanNhap)} maxLength={253} onChange={(v) => set(goChanNhap, v)} />
        <Button
          size="sm"
          tone="danger"
          variant="outline"
          onPress={async () => {
            const d = read(goChanNhap).trim().toLowerCase()
            set(goChanNhap, '')
            await lenh(yeuCau('km.goChan', { domain: d }), `Đã gỡ chặn ${d}.`)
          }}
        >
          Gỡ chặn
        </Button>
      </Row>
      {km.tin.length === 0 ? <EmptyState title="Chưa có tin" icon="star" /> : null}
      {km.tin.map((t) => {
        const x = t.link ? xepMau(t.link, loc, now) : null
        return (
          <Card key={t.id} title={t.tieuDe} description={`${t.nguon} · chưa kiểm`}>
            <Stack gap="xs">
              {t.tenMien.length ? <Text size="sm" muted>Tên miền nhắc trong mô tả (chỉ là chữ): {t.tenMien.join(', ')}</Text> : null}
              <Row gap="xs">
                {x ? <Badge tone={MAU_TONE[x.mau]}>{`${x.host ?? ''} · ${x.lyDo}`}</Badge> : null}
                {t.link ? (
                  <Button size="xs" icon="open-external" variant="outline" onPress={() => moLink(t.link!)}>
                    Mở trang
                  </Button>
                ) : null}
                {!t.daXem ? (
                  <Button size="xs" variant="ghost" onPress={() => lenh(yeuCau('km.daXem', { id: t.id }), 'Đã đánh dấu.')}>
                    Đã xem
                  </Button>
                ) : null}
              </Row>
            </Stack>
          </Card>
        )
      })}
    </Stack>
  )
}

export default function Panel() {
  const tb = read(thongBao)
  return (
    <Stack gap="md">
      {tb ? <Callout tone={tb.tone}>{tb.chu}</Callout> : null}
      <Tabs label="Key API" defaultValue="key">
        <Tab value="key" label="Key">
          <TabKey />
        </Tab>
        <Tab value="cong" label="Cổng">
          <TabCong />
        </Tab>
        <Tab value="chuoi" label="Chuỗi">
          <TabChuoi />
        </Tab>
        <Tab value="km" label="Khuyến mại">
          <TabKhuyenMai />
        </Tab>
      </Tabs>
    </Stack>
  )
}
