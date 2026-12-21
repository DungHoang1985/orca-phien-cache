// Bảng "Phiên & cache" (GĐ3): trang tổng mọi agent, và trang chi tiết một phiên.
// Không có DOM, không hook: trạng thái trong atom. Số liệu do worker tính (phien.ds, phien.chiTiet);
// bảng không tự hỏi lại theo giờ, chỉ hỏi khi worker báo `phien.doi`. Đồng hồ đếm ngược dùng
// RelativeTime (Orca tự cập nhật), không đếm bằng tay.
//
// Biểu đồ vẽ bằng Box theo phần trăm: Orca không nhận SVG trong bảng components (đo ở GĐ0).
import {
  atom,
  Badge,
  Box,
  Callout,
  EmptyState,
  Heading,
  Button,
  KeyValue,
  plugin,
  read,
  RelativeTime,
  Row,
  set,
  Spinner,
  Switch,
  update,
  Stack,
  Text,
  type PanelContext
} from 'orca'
import { k } from './core/dinh-dang'
import { canBaoSapNguoi, GIA_DOC_CACHE, type CuaSoHanMuc, type HanMucCodex } from './model'
import { LOAI_DUOC_MO } from './lam-am'
import './protocol'
import type { CongTac } from './protocol'
import type { ChiTiet, DongTom } from './theo-doi'

type Tone = 'neutral' | 'accent' | 'success' | 'warning' | 'danger'

export const dsAtom = atom<DongTom[] | null>(null)
/** Phiên đang xem chi tiết (sessionId); null là trang tổng. */
export const chonAtom = atom<string | null>('chon', null, { persist: 'plugin' })
export const chiTietAtom = atom<ChiTiet | null | 'dang-tai'>(null)
const loiAtom = atom<string | null>(null)
type LamAmXem = {
  khoa: boolean
  bat: boolean
  soLanGui: number
  tatLyDo: string | null
  lanToi: number | null
  lyDoKhong: string | null
  cuoi: { luc: number; ok: boolean; ma?: string } | null
  cau: string
  loi?: string
}
const lamAmAtom = atom<LamAmXem | null>(null)
/** Công tắc làm ấm của mọi phiên (bảng tổng), theo sessionId; null là chưa tải được. */
export const congTacAtom = atom<Record<string, CongTac> | null>(null)
/** Lý do lần bấm bật vừa rồi không được, theo sessionId. */
const loiDatAtom = atom<Record<string, string>>({})

async function taiCongTac(): Promise<void> {
  try {
    set(congTacAtom, await plugin.request('lamAm.ds'))
  } catch {
    set(congTacAtom, null)
  }
}

async function taiLamAm(id: string): Promise<void> {
  try {
    const x = await plugin.request('lamAm.xem', { sessionId: id })
    if (read(chonAtom) === id) set(lamAmAtom, x)
  } catch {
    if (read(chonAtom) === id) set(lamAmAtom, null)
  }
}

export async function datLamAm(id: string, bat: boolean): Promise<void> {
  const r = await plugin.request('lamAm.dat', { sessionId: id, bat })
  update(loiDatAtom, (m) => {
    const { [id]: _bo, ...con } = m
    return r.ok ? con : { ...con, [id]: r.lyDo ?? 'Không bật được.' }
  })
  await taiCongTac()
  if (read(chonAtom) === id) await taiLamAm(id)
  if (!r.ok && read(chonAtom) === id) update(lamAmAtom, (x) => (x ? { ...x, loi: r.lyDo } : x))
}

const TEN: Record<string, string> = { claude: 'Claude', codex: 'Codex', antigravity: 'Antigravity' }
const ten = (a: string) => TEN[a] ?? a

const TRANG_THAI: Record<DongTom['trangThai'], { chu: string; tone: Tone }> = {
  working: { chu: 'đang chạy', tone: 'accent' },
  waiting: { chu: 'chờ anh', tone: 'warning' },
  blocked: { chu: 'chờ duyệt', tone: 'warning' },
  done: { chu: 'đang nghỉ', tone: 'neutral' }
}

const TINH_TRANG: Record<Exclude<DongTom['tinhTrang'], 'theo-doi'>, string> = {
  'chua-nhan-ra': 'Chưa nhận ra nhật ký của phiên này',
  'khong-ho-tro': 'Chưa hỗ trợ loại agent này',
  'khong-co-du-lieu': 'Nhật ký không ghi số token',
  'chua-co-buoc': 'Chưa có lượt nào',
  'khong-theo-doi-duoc': 'Không theo dõi được (máy khác/WSL)'
}

/** Nhãn cache: chữ và màu. Codex/Antigravity không có hạn cache biết chắc. */
function nhanCache(d: DongTom): { chu: string; tone: Tone } | null {
  if (d.tinhTrang !== 'theo-doi') return null
  switch (d.cache?.kind) {
    case 'warm':
      return { chu: d.cache.uocLuong ? 'ấm (ước lượng)' : 'cache ấm', tone: 'success' }
    case 'low':
      if (d.trangThai === 'done' || d.lichTuDong) return { chu: d.cache.uocLuong ? 'ấm (ước lượng)' : 'cache ấm', tone: 'success' }
      return { chu: d.cache.uocLuong ? 'sắp nguội (ước lượng)' : 'sắp nguội', tone: 'danger' }
    case 'cold':
      return { chu: d.cache.uocLuong ? 'đã nguội (ước lượng)' : 'đã nguội', tone: 'neutral' }
    case undefined:
      return d.agent === 'claude' ? { chu: 'chưa rõ hạn', tone: 'neutral' } : { chu: 'hạn cache không rõ', tone: 'neutral' }
    default:
      return { chu: 'chưa rõ hạn', tone: 'neutral' }
  }
}

const nguCanhChu = (d: DongTom) =>
  d.nguCanh === undefined
    ? undefined
    : `ngữ cảnh ${k(d.nguCanh)}${d.cuaSo ? ` / ${k(d.cuaSo)} (${Math.round((d.nguCanh / d.cuaSo) * 100)}%)` : ''} token`

/** Tên ngắn của cửa sổ hạn mức Codex: 300 phút → «5h», 10080 phút → «7d». */
const tenCuaSo = (phut: number | undefined, macDinh: string): string => {
  if (!phut) return macDinh
  if (phut % 1440 === 0) return `${phut / 1440}d`
  if (phut % 60 === 0) return `${phut / 60}h`
  return `${phut}m`
}

/** Chuỗi tóm tắt hạn mức Codex cục bộ (vd «hạn mức 5h 46% · 7d 42%»). */
export function nhanHanMucCodex(hm: HanMucCodex | undefined): { chu: string; tone: Tone } | null {
  if (!hm || (!hm.chinh && !hm.phu)) return null
  const phan: string[] = []
  const muc = (c: CuaSoHanMuc | undefined, md: string) => {
    if (c) phan.push(`${tenCuaSo(c.phut, md)} ${c.daDung}%`)
  }
  muc(hm.chinh, '5h')
  muc(hm.phu, '7d')
  const maxPct = Math.max(hm.chinh?.daDung ?? 0, hm.phu?.daDung ?? 0)
  const tone: Tone = maxPct >= 95 ? 'danger' : maxPct >= 80 ? 'warning' : 'neutral'
  return { chu: `hạn mức ${phan.join(' · ')}`, tone }
}

/** Một câu "nên làm gì" ngắn cho trang tổng (phản biện GĐ3: lời khuyên không được chôn ở trang chi tiết). */
export function nenLamNgan(d: DongTom): string | undefined {
  if (d.tinhTrang !== 'theo-doi') return undefined
  if (baoDong(d)) return 'Nhắn tiếp trước khi cache nguội'
  if (d.mucNguCanh === 2) return 'Nên mở phiên mới'
  if (d.mucNguCanh === 1) return 'Xong việc thì /compact'
  if (d.cache?.kind === 'cold') return 'Cache đã nguội: lần nhắn tới phải ghi lại'
  return undefined
}

/**
 * Báo động (anh Dũng 16/12/2026; Item 59 21/12/2026): cache còn khoảng 10 phút (ngưỡng do worker tính,
 * `loaiCache`) mà agent không đang chạy, chưa xong việc (`done`), và không phải cuộc chạy lịch tự động.
 * Dòng đổi nền đỏ; Orca không có kiểu nhấp nháy cho bảng components.
 */
export const baoDong = (d: DongTom) => canBaoSapNguoi(d)

/** Phiên cần chú ý: báo động sắp nguội, hoặc đang chờ anh / chờ duyệt (không phải lịch tự động). */
export const canChuY = (d: DongTom) =>
  baoDong(d) || ((d.trangThai === 'waiting' || d.trangThai === 'blocked') && d.lichTuDong !== true)

async function taiDs(): Promise<void> {
  try {
    set(dsAtom, await plugin.request('phien.ds'))
    set(loiAtom, null)
    await taiCongTac()
  } catch (e) {
    set(loiAtom, String((e as { code?: string }).code ?? 'loi'))
  }
}

async function taiChiTiet(id: string): Promise<void> {
  let kq: ChiTiet | null
  try {
    kq = await plugin.request('phien.chiTiet', { sessionId: id })
  } catch {
    kq = null
  }
  // Trả lời về muộn của phiên cũ không được ghi đè phiên đang chọn, hay trang tổng (Codex review GĐ3).
  if (read(chonAtom) === id) set(chiTietAtom, kq)
  if (kq && LOAI_DUOC_MO.includes(kq.dong.agent)) await taiLamAm(id)
}

export function moChiTiet(id: string): void {
  set(lamAmAtom, null)
  set(chonAtom, id)
  set(chiTietAtom, 'dang-tai')
  void taiChiTiet(id)
}

function veTrangTong(): void {
  set(chonAtom, null)
  set(chiTietAtom, null)
}

export function setup(ctx: PanelContext): void {
  ctx.subscriptions.push(
    plugin.on('phien.doi', () => {
      void taiDs()
      const id = read(chonAtom)
      if (id) void taiChiTiet(id)
    })
  )
  void taiDs()
  const id = read(chonAtom)
  if (id) {
    set(chiTietAtom, 'dang-tai')
    void taiChiTiet(id)
  }
}

// ---------- trang tổng ----------

function DongPhien(props: { d: DongTom }) {
  const d = props.d
  const tt = TRANG_THAI[d.trangThai]
  const nc = nhanCache(d)
  const hm = nhanHanMucCodex(d.hanMucCodex)
  const coChiTiet = d.tinhTrang === 'theo-doi' && !!d.sessionId
  const moTa = d.tinhTrang !== 'theo-doi' ? TINH_TRANG[d.tinhTrang] : nguCanhChu(d)
  const nen = nenLamNgan(d)
  // Mỗi phiên một ô có viền, cách nhau (góp ý anh Dũng 15/12/2026: không chia ô thì rối mắt).
  // Phiên cần chú ý có viền màu cảnh báo.
  return (
    <Box border={baoDong(d) ? 'danger' : canChuY(d) ? 'warning' : true} background={baoDong(d) ? 'danger' : undefined} radius="md" padding="sm" gap="xs">
      <Row justify="between" align="center" gap="xs">
        <Text weight="semibold" truncate>{`${ten(d.agent)} · ${d.workspace}`}</Text>
        {coChiTiet ? (
          <Button key={`ct-${d.sessionId}`} variant="ghost" size="xs" onPress={() => moChiTiet(d.sessionId!)}>
            Chi tiết ›
          </Button>
        ) : null}
      </Row>
      {moTa ? (
        <Text size="xs" muted>
          {moTa}
        </Text>
      ) : null}
      <Row gap="xs" wrap>
        <Badge tone={tt.tone}>{tt.chu}</Badge>
        {d.lichTuDong ? <Badge tone="neutral">lịch tự động</Badge> : null}
        {nc ? <Badge tone={nc.tone}>{nc.chu}</Badge> : null}
        {d.tyLeTrung !== undefined ? <Badge tone="neutral">{`dùng lại cache ${Math.round(d.tyLeTrung * 100)}%`}</Badge> : null}
        {hm ? <Badge tone={hm.tone}>{hm.chu}</Badge> : null}
      </Row>
      {(d.cache?.kind === 'warm' || d.cache?.kind === 'low') && d.cache.hetLuc ? (
        <Text size="xs" muted={!baoDong(d)} tone={baoDong(d) ? 'danger' : undefined} weight={baoDong(d) ? 'semibold' : undefined}>
          {baoDong(d) ? '⚠ Cache sắp nguội, hết hạn ' : 'Cache hết hạn '}
          <RelativeTime at={d.cache.hetLuc} />
        </Text>
      ) : null}
      {d.cache?.kind === 'cold' ? (
        <Text size="xs" muted>
          Cache đã nguội{d.cache.hetLuc ? ' ' : ''}
          {d.cache.hetLuc ? <RelativeTime at={d.cache.hetLuc} /> : null}
        </Text>
      ) : null}
      {nen ? (
        <Text size="xs" tone={baoDong(d) ? 'danger' : d.cache?.kind === 'low' || d.mucNguCanh === 2 ? 'warning' : undefined}>
          {`→ ${nen}`}
        </Text>
      ) : null}
      {d.sessionId && LOAI_DUOC_MO.includes(d.agent) ? <CongTacDong id={d.sessionId} /> : null}
    </Box>
  )
}

/**
 * Công tắc làm ấm ngay trên dòng của trang tổng (anh Dũng 16/12/2026). Khóa thì hiện lý do ngay
 * cạnh, lấy nguyên văn từ worker (`lyDoKhoa`): cùng luật với lệnh bật, không tự đoán ở bảng.
 * Đang bật thì luôn tắt được.
 */
export function CongTacDong(props: { id: string }) {
  const ct = read(congTacAtom)?.[props.id]
  const loi = read(loiDatAtom)[props.id]
  if (!ct) return null
  const khoa = !ct.bat && !!ct.khoaLyDo
  return (
    <Stack gap="xs">
      <Switch key={`la-${props.id}`} label="Làm ấm" checked={ct.bat} disabled={khoa} onChange={(b) => void datLamAm(props.id, b)} />
      {khoa ? <Text size="xs" tone="warning">{`Khóa: ${ct.khoaLyDo}`}</Text> : null}
      {ct.bat && ct.lanToi ? (
        <Text size="xs" muted>
          Lần gửi tới <RelativeTime at={ct.lanToi} />
        </Text>
      ) : null}
      {ct.bat && ct.lyDoKhong ? <Text size="xs" tone="warning">{`Sẽ không gửi: ${ct.lyDoKhong}`}</Text> : null}
      {!ct.bat && ct.tatLyDo ? <Text size="xs" tone="warning">{`Đã tự tắt: ${ct.tatLyDo}`}</Text> : null}
      {loi ? <Text size="xs" tone="danger">{loi}</Text> : null}
    </Stack>
  )
}

function TrangTong() {
  const ds = read(dsAtom)
  const loi = read(loiAtom)
  if (loi && !ds) return <Callout tone="danger" title="Không hỏi được worker">Mã lỗi: {loi}</Callout>
  const cu = loi ? <Callout tone="warning" title="Số liệu có thể đã cũ">Lần hỏi worker gần nhất lỗi (mã {loi}).</Callout> : null
  if (!ds) return <Spinner label="Đang đọc nhật ký các agent" />
  if (ds.length === 0)
    return (
      <EmptyState
        title="Không có agent nào đang chạy"
        description="Mở một agent trong Orca, bảng sẽ tự hiện phiên đó."
        icon="agent"
      />
    )
  const chuY = ds.filter(canChuY)
  return (
    <Stack gap="sm">
      {cu}
      {chuY.length > 0 ? (
        <Callout tone="warning" title={`${chuY.length} phiên cần chú ý`}>
          {chuY.map((d) => `${ten(d.agent)} · ${d.workspace}`).join(', ')}
        </Callout>
      ) : null}
      <Stack gap="sm">
        {ds.map((d, i) => (
          <DongPhien key={d.sessionId ?? `i${i}`} d={d} />
        ))}
      </Stack>
      <Text size="xs" muted>
        Chỉ Claude cho biết chắc cache còn bao lâu. Codex và Antigravity: hạn 30 phút là ước lượng (đo ngày 15/12/2026), không bảo đảm. Chi phí ($) chưa tính ở bản này: cần bảng giá theo model.
      </Text>
    </Stack>
  )
}

// ---------- trang chi tiết ----------

const TONE_NEN: Record<string, Tone> = { error: 'danger', warning: 'warning', success: 'success' }

/** Cột chồng một bước: đọc cache (xanh), ghi cache (vàng), đầu vào mới (đỏ), theo % bước lớn nhất. */
/**
 * Phần trăm nguyên của các đoạn trên một cột: đoạn khác 0 ít nhất 2% để còn thấy; tổng không vượt
 * phần của cột (làm tròn xuống, phần dôi lấy từ đoạn lớn nhất). Codex review GĐ3: làm tròn riêng
 * từng đoạn làm tổng lệch.
 */
export function chiaPhan(gt: number[], max: number): number[] {
  const tong = gt.reduce((a, x) => a + x, 0)
  if (max <= 0 || tong <= 0) return gt.map(() => 0)
  const cot = Math.max(1, Math.min(100, Math.round((tong / max) * 100)))
  const p = gt.map((x) => (x > 0 ? Math.max(2, Math.floor((x / tong) * cot)) : 0))
  let du = p.reduce((a, x) => a + x, 0) - cot
  while (du > 0) {
    const i = p.indexOf(Math.max(...p))
    if (p[i] <= 2) break
    p[i]--
    du--
  }
  return p
}

function Cot(props: { doc: number; ghi: number; moi: number; max: number }) {
  const [a, b, c] = chiaPhan([props.doc, props.ghi, props.moi], props.max)
  const w = (x: number) => `${x}%` as const
  return (
    <Box direction="row" width="100%" height={8}>
      {a > 0 ? <Box width={w(a)} height={8} background="success" border="success" /> : null}
      {b > 0 ? <Box width={w(b)} height={8} background="warning" border="warning" /> : null}
      {c > 0 ? <Box width={w(c)} height={8} background="danger" border="danger" /> : null}
    </Box>
  )
}

/** Ô màu chú thích, cùng kiểu với cột (không dùng Badge: dễ tưởng là nút). */
function ChuThich(props: { tone: Tone; chu: string }) {
  return (
    <Row gap="xs" align="center">
      <Box width={10} height={10} background={props.tone} border={props.tone} />
      <Text size="xs">{props.chu}</Text>
    </Row>
  )
}

function TrangChiTiet(props: { id: string }) {
  const ct = read(chiTietAtom)
  const dau = (tieuDe: string) => (
    <Row gap="xs" align="center">
      <Button variant="ghost" size="sm" onPress={veTrangTong}>
        ‹ Trang tổng
      </Button>
      <Heading level={2}>{tieuDe}</Heading>
    </Row>
  )
  if (ct === 'dang-tai') return <Stack gap="sm">{dau('Chi tiết')}<Spinner label="Đang đọc phiên" /></Stack>
  if (!ct)
    return (
      <Stack gap="sm">
        {dau('Chi tiết')}
        <EmptyState title="Phiên này không còn được theo dõi" description="Agent đã đóng, hoặc đã xong quá 2 giờ." icon="info" />
      </Stack>
    )
  const d = ct.dong
  const nc = nhanCache(d)
  const hm = nhanHanMucCodex(d.hanMucCodex)
  const max = Math.max(1, ...ct.buoc.map((b) => b.doc + b.ghi + b.moi))
  const items: { label: string; value: string | number | null; tone?: Tone }[] = [
    { label: 'Trạng thái', value: TRANG_THAI[d.trangThai].chu },
    { label: 'Cache', value: nc?.chu ?? '—', tone: nc?.tone },
    { label: 'Ngữ cảnh', value: d.nguCanh === undefined ? '—' : `${k(d.nguCanh)}${d.cuaSo ? ` / ${k(d.cuaSo)} (${Math.round((d.nguCanh / d.cuaSo) * 100)}%)` : ''}`, tone: d.mucNguCanh === 2 ? 'danger' : d.mucNguCanh === 1 ? 'warning' : undefined },
    { label: 'Dùng lại cache', value: d.tyLeTrung === undefined ? '—' : `${Math.round(d.tyLeTrung * 100)}%` },
    ...(hm ? [{ label: `Hạn mức Codex${d.hanMucCodex?.goi ? ` (${d.hanMucCodex.goi})` : ''}`, value: hm.chu.replace(/^hạn mức /, ''), tone: hm.tone }] : []),
    { label: 'Giá đọc lại cache', value: `${String(GIA_DOC_CACHE[d.agent as keyof typeof GIA_DOC_CACHE] ?? '—').replace('.', ',')} × giá đầu vào` },
    { label: 'Chi phí', value: 'chưa tính ở bản này' },
    { label: 'Model', value: d.model ?? '—' },
    { label: 'Số bước đang giữ', value: d.soBuoc }
  ]
  return (
    <Stack gap="md">
      {dau(`${ten(d.agent)} · ${d.workspace}`)}
      {(d.cache?.kind === 'warm' || d.cache?.kind === 'low') && d.cache.hetLuc ? (
        <Text>
          Cache nguội <RelativeTime at={d.cache.hetLuc} />
        </Text>
      ) : null}
      {ct.nenLam.slice(0, 3).map((x, i) => (
        <Callout key={`n${i}`} tone={TONE_NEN[x.tone] ?? 'neutral'} title={x.title}>
          {x.detail ?? ''}
        </Callout>
      ))}
      <KeyValue items={items} />
      {LOAI_DUOC_MO.includes(d.agent) ? <OLamAm id={props.id} /> : null}
      <Heading level={3}>{`${ct.buoc.length} bước gần nhất`}</Heading>
      <Row gap="sm" wrap>
        <ChuThich tone="success" chu="đọc lại từ cache (rẻ)" />
        <ChuThich tone="warning" chu="ghi vào cache" />
        <ChuThich tone="danger" chu="đầu vào mới (đắt)" />
      </Row>
      <Stack gap="xs">
        {ct.buoc.map((b, i) => (
          <Cot key={`b${i}`} doc={b.doc} ghi={b.ghi} moi={b.moi} max={max} />
        ))}
      </Stack>
      <Text size="xs" muted>
        Mỗi dòng là một lần gọi model, cũ ở trên, mới ở dưới. Độ dài theo bước lớn nhất ({k(max)} token). Phần đỏ càng dài càng tốn.
      </Text>
    </Stack>
  )
}

/** Công tắc làm ấm một phiên Claude. Khóa cho tới khi anh Dũng duyệt kết quả GĐ5a. */
function OLamAm(props: { id: string }) {
  const x = read(lamAmAtom)
  if (!x) return null
  return (
    <Box border radius="md" padding="sm" gap="xs">
      <Switch label="Làm ấm phiên này (thử nghiệm)" checked={x.bat} disabled={x.khoa} onChange={(b) => void datLamAm(props.id, b)} />
      {x.khoa ? (
        <Text size="xs" muted>
          Đang khóa: chờ anh Dũng duyệt kết quả thử nghiệm GĐ5a. Không bật cho phiên điều phối.
        </Text>
      ) : (
        <Text size="xs" muted>
          Plugin tự gửi một tin vào phiên này ở phút 55 và 110 sau tin thật cuối, chỉ khi agent đã xong lượt; tin thành một lượt trong hội thoại. Tối đa 4 tin mỗi lần bật; tự tắt sau 2 giờ nghỉ hay khi cache trượt. Không bật cho phiên điều phối.
        </Text>
      )}
      <Text size="xs" muted>{`Câu gửi: ${x.cau}`}</Text>
      {x.bat && x.lanToi ? (
        <Text size="xs">
          Lần gửi tới <RelativeTime at={x.lanToi} />
        </Text>
      ) : null}
      {x.bat && x.lyDoKhong ? <Text size="xs" tone="warning">{`Sẽ không gửi: ${x.lyDoKhong}`}</Text> : null}
      {x.soLanGui > 0 ? <Text size="xs">{`Đã làm ấm ${x.soLanGui} lần.`}</Text> : null}
      {x.cuoi ? (
        <Text size="xs" tone={x.cuoi.ok ? undefined : 'danger'}>
          Lần gần nhất <RelativeTime at={x.cuoi.luc} />: {x.cuoi.ok ? 'gửi được' : `lỗi ${x.cuoi.ma ?? ''}`}
        </Text>
      ) : null}
      {x.tatLyDo ? <Text size="xs" tone="warning">{`Đã tự tắt: ${x.tatLyDo}`}</Text> : null}
      {x.loi ? <Text size="xs" tone="danger">{x.loi}</Text> : null}
    </Box>
  )
}

export default function Panel() {
  const id = read(chonAtom)
  return (
    <Box padding="sm">
      {id ? <TrangChiTiet id={id} /> : (
        <Stack gap="sm">
          <Heading level={2}>Phiên & cache</Heading>
          <TrangTong />
        </Stack>
      )}
    </Box>
  )
}
