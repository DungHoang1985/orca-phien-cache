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
  CodeView,
  Collapsible,
  EmptyState,
  Input,
  KeyValue,
  plugin,
  read,
  Row,
  Select,
  set,
  shell,
  Stack,
  Switch,
  Tab,
  Tabs,
  Text,
  type PanelContext
} from 'orca'
import './giao-thuc'
import { lenhOpencode, MAU_OPENCODE, type MucChep } from './huong-dan'
import type { ChuoiBang, DongKey, KetQua, NhaBang, TrangThaiCong } from './giao-thuc'
import type { Tin } from './khuyen-mai'
import { KM_DU_LIEU } from './khuyen-mai-du-lieu'
import { MODEL_DE_XUAT } from './model-de-xuat'
import { canCapNhat, KM_CU_SAU_NGAY, LOAI_KM_CHU, loaiHienThi, tuoiNgay } from './khuyen-mai-kieu'
import { daXacMinh, trangThaiLocRong, xepMau, type TrangThaiLoc } from './km-loc'
import { jsonThuan } from './json-thuan'
import { BUOC_CHUNG, huongDanCua, THE_CHU, xepNha } from './them-key'
import { khopTienTo, nhaCuaTienTo, TIEN_TO_NHA } from './tien-to-key'

type Tone = 'neutral' | 'accent' | 'success' | 'warning' | 'danger'

export const congAtom = atom<TrangThaiCong | null>(null)
export const keysAtom = atom<{ khoa: string | null; keys: DongKey[] } | null>(null)
export const chuoiAtom = atom<{ models: { dich: string; bat: boolean }[]; chuoi: Record<string, ChuoiBang>; nha: NhaBang[]; loiNhaKhac?: boolean } | null>(null)
export const kmAtom = atom<{ bat: boolean; tin: Tin[] } | null>(null)
/** Trạng thái lọc khuyến mại: lấy thẳng từ storage, luôn là bản hiện có (worker ghi). */
export const locAtom = atom<TrangThaiLoc | null>('keyApi.km.loc', null, { persist: 'storage' })

/** Nhà đang chọn trong trình hướng dẫn thêm key, và bước đang ở (1 chọn nhà, 2 lấy key, 3 dán key). Lưu theo plugin:
 *  anh rời bảng sang trang của nhà lấy key rồi quay lại vẫn đúng bước; kịch bản chụp đặt để chụp từng bước. */
export const nhaNhap = atom('keyApi.themNha', 'google', { persist: 'plugin' })
export const themBuoc = atom<1 | 2 | 3>('keyApi.themBuoc', 1, { persist: 'plugin' })
/** Khung «Các nhà khác» ở bước 1. */
const nhaKhacRong = atom(false)
/** Khung «Tùy chọn thêm» ở bước 3 (tên gợi nhớ, dự án chung hạn mức). */
const tuyChonMo = atom(false)
/** Đang chạy «Kiểm và lưu» (nút tắt để khỏi bấm hai lần). */
const dangLuu = atom(false)
/** Nơi nhận (origin) anh đã xác nhận ở ô «Tôi chắc…» cho key không khớp tiền tố của nhà (fail-closed). Không lưu lại. */
const noiNhanXacNhan = atom('')
/** Nơi nhận của BẢN NHÁP: nhà, origin và URL (nhà tự nhập) đang hiện lúc anh dán key (docs/PHUONG-AN-NOI-NHAN-KEY.md §5).
 *  «Kiểm và lưu» gửi đúng nơi nhận này; nhà đổi/mất/đổi địa chỉ thì bản nháp bị xóa. Không lưu qua lần khởi động. */
export const banNhap = atom<{ nha: string; goc: string; url: string | null } | null>(null)
/** Lần tải `chuoi.ds` gần nhất lỗi: dữ liệu nhà có thể cũ, coi như bản nháp lệch (nút «Kiểm và lưu» tắt). */
const chuoiLoi = atom(false)
export const nhanNhap = atom('')
export const khoaNhap = atom('')
export const duAnNhap = atom('')
export const taiKhoanNhap = atom('')
// «Nhà khác…» (5b): anh tự nhập tên, URL gốc kiểu OpenAI /v1, link lấy key.
export const nhaKhacMo = atom(false)
export const nhaKhacNhap = atom<{ ten: string; baseUrl: string; linkKey: string }>({ ten: '', baseUrl: '', linkKey: '' })
export const thongBao = atom<{ tone: Tone; chu: string } | null>(null)
/** Kết quả lần «Kiểm và lưu» gần nhất: hiện NGAY dưới nút (thông báo đầu bảng có thể nằm ngoài tầm mắt). `ma`: mã gốc,
 *  chỉ hiện trong «Xem chi tiết». */
export const ketQuaLuu = atom<{ tone: Tone; chu: string; ma?: string; xong?: boolean; dungDuoc?: boolean } | null>(null)
/** Kết quả «Thử key» theo id key: ĐẠT / LỖI kèm lý do, hiện cạnh dòng key. */
export const thuKq = atom<Record<string, { ok: boolean; chu: string; dang?: boolean; chuaKiem?: boolean; choKH?: boolean }>>({})
/** Kết quả thao tác trên từng dòng key, theo id: hiện ngay ở dòng đó. */
export const kqDong = atom<Record<string, { tone: Tone; chu: string }>>({})
const xoaChoAtom = atom<string | null>(null)
/** Khung «Xem chi tiết» của từng key đang mở (theo id). */
export const chiTietMo = atom<Record<string, boolean>>({})
/** Thẻ mở đầu: bảng KHÔNG ghi atom này (luôn mở ở «Key»); chỉ kịch bản chụp (panel.check.ts) đặt để chụp thẻ khác. */
const theMoDau = atom('keyApi.theMoDau', 'key', { persist: 'plugin' })
/** Bốn thẻ (thiet-ke/key-api-ux/DE-XUAT.md §3, bước 2). Tên thẻ trong chữ dẫn đường của bảng (dạng: thẻ + tên trong ngoặc kép góc) phải là một nhãn ở đây
 *  (phép thử «chữ dẫn đường» quét mã nguồn). */
export const CAC_THE = [
  { value: 'key', label: 'Key' },
  { value: 'km', label: 'Miễn phí' },
  { value: 'opencode', label: 'OpenCode' },
  { value: 'nang-cao', label: 'Nâng cao' }
] as const
/** Tổng số ký tự nhãn thẻ tối đa: ảnh thật 360 px bước 2 (nhãn «Key của tôi», «Key miễn phí») làm thanh thẻ tràn
 *  ngang, thẻ «Nâng cao» bị cắt. Trần này CHƯA tính số đếm trên thẻ «Miễn phí»: bước 4 thêm số đếm thì chụp lại ảnh 360 px
 *  rồi đặt trần theo số đo. */
export const TRAN_NHAN_THE = 28
/** Các mục thu gọn của thẻ «Nâng cao» (§4.4): tên mục trong chữ dẫn đường phải là một tên ở đây. */
export const MUC_NANG_CAO = {
  cong: 'Đường nội bộ cho OpenCode',
  chuoi: 'Thứ tự đổi model (chuỗi)',
  nhaKhac: 'Nhà khác (tự nhập)',
  tin: 'Tin khuyến mại và chặn tên miền'
} as const
/** Các mục của thẻ «Nâng cao» đang mở (lưu theo plugin để mở lại bảng vẫn giữ; kịch bản chụp đặt để chụp mục đang mở). */
export const ncMo = atom<Record<string, boolean>>('keyApi.ncMo', {}, { persist: 'plugin' })
/** Khung «Tin khuyến mại mới từ mạng» ở thẻ «Miễn phí» (§5.6: thu gọn, cuối thẻ). */
export const tinMo = atom<boolean>('keyApi.tinMo', false, { persist: 'plugin' })
const kqChep = atom<{ muc: MucChep; ma?: string } | null>(null)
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

/** Câu giải thích cho MỌI mã worker có thể trả bảng (phép kiểm tĩnh `mọi mã có câu giải thích` giữ luật: thêm mã
 *  mới mà quên câu ở đây thì trượt; Duet nợ 1, 18/12/2026: bảng từng chỉ hiện «Mã: xoa_loi»). */
export const MA_CHU: Record<string, string> = {
  kho_khoa: 'Kho bí mật của Orca chưa được bảo vệ bằng kho khóa của hệ điều hành: đã khóa ghi key và không chạy cổng.',
  thieu_api: 'Orca này không có phương thức kiểm bảo vệ kho: đã khóa ghi key và không chạy cổng.',
  loi_goi: 'Không kiểm được bảo vệ kho: đã khóa ghi key và không chạy cổng.',
  khong_bao_ve: 'Kho bí mật không có kho khóa của hệ điều hành: đã khóa ghi key và không chạy cổng.',
  nha_sai: 'Chưa chọn nhà cung cấp.',
  key_sai_dinh_dang: 'Key không đúng định dạng: cần 12–512 ký tự, không có khoảng trắng ở giữa. Chép lại nguyên key từ trang của nhà cung cấp rồi dán.',
  nhan_sai: 'Nhãn chỉ gồm chữ, số, khoảng trắng, _ . - (tối đa 32 ký tự).',
  nhan_giong_key: 'Nhãn trông giống key (dán nhầm?). Đặt nhãn ngắn, dễ đọc.',
  du_an_sai: 'Tên dự án chỉ gồm chữ không dấu, số, _ . -',
  key_trung: 'Key này đã có trong danh sách key phía trên: không cần thêm lại.',
  key_khac_nha: 'Key này trông như key của nhà khác (theo phần đầu của key).',
  tien_to_lech: 'Key này mang phần đầu key của một nhà khác (lưu trước khi plugin nhận ra dạng key này): key không được gửi đi. Xóa key rồi thêm lại dưới đúng nhà.',
  can_xac_nhan_noi_nhan: 'Chưa gửi key đi đâu: bảng chưa xác nhận được nơi nhận key. Dán lại key ở bước 3 (đánh dấu ô «Tôi chắc…» nếu bảng hỏi) rồi bấm lại.',
  noi_nhan_lech: 'Chưa gửi key đi đâu: địa chỉ nhận key của nhà này vừa đổi so với địa chỉ bảng đã hiện cho bạn. Bảng đã tải lại: đọc địa chỉ mới rồi làm lại.',
  chua_xac_nhan_noi_nhan: 'Key lưu từ bản cũ, chưa xác nhận nơi nhận: key KHÔNG được gửi đi. Bấm nút «Xác nhận…» trong khung vàng đầu thẻ «Key».',
  noi_nhan_doi: 'Địa chỉ nhận key của nhà này đã đổi so với địa chỉ bạn xác nhận cho key: key KHÔNG được gửi tới địa chỉ mới. Xóa key rồi lưu lại nếu bạn tin địa chỉ mới.',
  nha_khong_co: 'Nhà của key này không còn trong danh sách: key không được gửi đi. Xóa key nếu không dùng nữa.',
  thieu_tai_khoan: 'Thiếu hoặc sai Account ID của key này: key không được gửi đi. Xóa key rồi lưu lại kèm Account ID đúng.',
  xac_nhan_ghi_loi: 'Chưa xác nhận được key nào: kho bí mật của Orca lỗi khi ghi (thường là tạm thời). Bấm lại nút xác nhận sau ít phút; không cần xóa key.',
  xac_nhan_mot_phan: 'Đã xác nhận một phần: vài key chưa ghi được vào kho bí mật (lỗi tạm thời). Bấm lại nút xác nhận sau ít phút.',
  xac_nhan_bo_qua: 'Đã xác nhận một phần: vài key không xác nhận được (thông tin nơi nhận hỏng, key mang phần đầu của nhà khác, hay địa chỉ đã đổi). Các key đó vẫn bị khóa: xóa rồi lưu lại.',
  cho_kich_hoat: 'Key mới tạo có thể cần khoảng một phút để kích hoạt: bảng tự kiểm lại sau khoảng một phút (để bảng mở), bạn không cần bấm lại.',
  luot_het: 'Lượt kiểm lại không còn (key vừa được thử lại, tạm tắt, xóa, hay quá 5 phút chờ): không kết luận gì từ lượt đó. Xem nhãn của key; cần thì bấm «Thử key».',
  key_sk_tron: 'Key bắt đầu bằng «sk-» là dạng key của OpenAI, DeepSeek hay Alibaba, không phải của nhà đang chọn (Alibaba nhận dạng key này; key OpenAI, DeepSeek thì plugin chưa hỗ trợ).',
  key_dang_bien: 'Bạn đã dán cả tên biến (dạng TÊN_BIẾN=…). Chỉ dán phần key phía sau dấu =.',
  key_dang_bearer: 'Bạn đã dán cả chữ «Bearer». Chỉ dán phần key phía sau.',
  key_co_nhay: 'Key có dấu nháy (" hoặc \'). Chỉ dán phần key, bỏ dấu nháy hai đầu.',
  key_nha_khong_ho_tro: 'Đây là key của dịch vụ plugin không hỗ trợ (OpenAI, Anthropic, GitHub, Hugging Face, xAI). Lấy key ở trang của một nhà trong danh sách.',
  model_cam: 'Có model bị cấm với key này; model khác vẫn dùng được.',
  thu_chua_kiem_duoc: 'Nhà này không có cách kiểm key mà không tốn lượt, nên chưa kiểm được. Key vẫn đã lưu; gọi thử qua cổng để biết key đúng hay sai.',
  luu_loi: 'Không lưu được vào kho bí mật.',
  cred_loi: 'Không ghi được token vào Windows Credential Manager.',
  thu_hoi_chua_het: 'Thu hồi chưa xóa hết ở một nơi; bấm lại.',
  loi_noi_bo: 'Lỗi nội bộ (đã ghi mã vào nhật ký plugin).',
  khong_co: 'Không còn mục này.',
  chep_loi: 'Chưa chép được vào clipboard: bôi đen chữ trong khung rồi bấm Ctrl+C.',
  key_hong: 'Key bị từ chối (401/403): chép lại key ở trang của nhà cung cấp; key sai thì xóa rồi lưu key mới.',
  nha_429: 'Nhà cung cấp báo hết lượt tạm thời (mã 429).',
  vua_duoc: 'Key đang nghỉ nốt sau một lượt bị từ chối, nhưng lượt khác vừa gọi được: tự dùng lại khi hết nghỉ, không cần làm gì.',
  nha_402: 'Nhà cung cấp báo cần thanh toán (402).',
  nha_5xx: 'Nhà cung cấp lỗi.',
  chuyen_huong: 'Nhà cung cấp chuyển hướng: đã chặn, không đi theo.',
  ip_noi_bo: 'Tên máy của nhà tự nhập trỏ về địa chỉ nội bộ (máy này/mạng LAN): đã chặn, CHƯA gửi key hay yêu cầu nào.',
  khong_ket_noi: 'Không kết nối được.',
  tat: 'Công tắc «Tải tin khuyến mại» đang tắt (Cài đặt của plugin).',
  model_sai: 'Tên phải dạng nhà/model.',
  key_trung_du_lieu: 'Dữ liệu đã lưu (nhãn, tên model/chuỗi, tên miền, tin) có một đoạn ≥ 8 ký tự trùng key này. Không thêm key; đổi hay xóa chỗ đó (có thể đã dán nhầm key) rồi thêm lại.',
  quet_loi: 'Không đọc được dữ liệu đã lưu để kiểm trước khi nhận key: chưa thêm. Thử lại.',
  nap_thieu: 'Kho bí mật chưa đọc được hết key (xem key có nhãn đỏ «Cần bạn xử lý» báo kho bí mật không còn key): tạm không nhận chữ mới. Xóa key đó, hoặc thử lại sau.',
  giong_key: 'Chữ này trùng một đoạn của key đã lưu: không ghi.',
  model_giong_key: 'Tên model trùng một đoạn của key đã lưu.',
  ten_mien_sai: 'Tên miền không hợp lệ hoặc trùng một đoạn của key đã lưu.',
  cong_dang_ban: 'Cổng đang bận (chương trình khác đang nghe). Đổi cổng trong Cài đặt; plugin không tự dò cổng khác.',
  khong_nghe_duoc: 'Cổng không mở được (lỗi hệ thống khi nghe 127.0.0.1). Xem nhật ký plugin.',
  xoa_loi:
    'Kho bí mật của Orca chưa xóa được key: key đã TẮT và chờ xóa, không bao giờ được dùng. Plugin tự thử xóa lại mỗi lần nạp; vẫn nhận thao tác khác bình thường. Bấm Xóa lại sau nếu muốn thử ngay.',
  du_an_giong_key: 'Tên dự án trùng một đoạn của key (dán nhầm?).',
  gioi_han_sai: 'Giới hạn phải là số nguyên dương (tối đa 10 triệu).',
  da_thu_hoi: 'Token vừa bị thu hồi trong lúc đổi: lần đổi này bỏ. Bấm «Đổi token» lại.',
  da_tat: 'Plugin đang tắt: lệnh bị hủy.',
  ten_sai: 'Tên chuỗi chỉ gồm chữ thường không dấu, số và dấu - (tối đa 32).',
  dich_sai: 'Chuỗi phải có 1–12 model dạng nhà/model đã có.',
  nhom_sai: 'Nhóm dự phòng có nhà không hợp lệ.',
  so_sai: 'Ngân sách phải là số nguyên từ 0 tới 1.000.000.',
  khoa_khong_hop_le: 'Lỗi nội bộ khi ghi (khóa dữ liệu không hợp lệ).',
  khong_ro_ket_qua: 'Nhà cung cấp đã nhận yêu cầu nhưng không rõ kết quả (mất kết nối/quá giờ): không tự thử lại để tránh tính phí hai lần.',
  het_ngan_sach: 'Hết ngân sách lượt/ngày (key, nhà hoặc toàn cổng).',
  cong_ban: 'Cổng đang xử lý quá nhiều yêu cầu cùng lúc.',
  het_gio: 'Nhà cung cấp trả lời quá giờ.',
  nha_tra_sai_dinh_dang: 'Nhà cung cấp trả dữ liệu sai định dạng (hoặc có đoạn trùng key): đã chặn.',
  khach_ngat: 'Chương trình gọi cổng đã ngắt giữa chừng.',
  model_khong_ro: 'Model không có trong danh sách đã bật.',
  yeu_cau_sai: 'Yêu cầu gửi cổng sai định dạng.',
  chua_xac_thuc: 'Thiếu hoặc sai token nội bộ.',
  nguon_cam: 'Yêu cầu từ trang web (có Origin): bị chặn.',
  header_sai: 'Header Host sai: bị chặn.',
  qua_lon: 'Yêu cầu quá lớn (> 4 MB).',
  tai_khoan_sai: 'Account ID phải là 32 ký tự hex (0–9, a–f), lấy ở trang Workers AI của Cloudflare. Nhà khác không cần ô này.',
  tai_khoan_giong_key: 'Account ID trùng một đoạn của key (dán nhầm key vào ô Account ID?).',
  nha_chua_xac_nhan: 'Chưa gửi key: nhà này chưa được xác nhận tên miền nhận key (thẻ «Nâng cao», mục «Nhà khác (tự nhập)»), hoặc không còn, hoặc thiếu Account ID.',
  thu_khong_ho_tro: 'Nhà này không có trang /models để thử key (404): chưa kết luận được key đúng hay sai; thử bằng một lượt gọi model thật.',
  ten_nha_sai: 'Tên nhà chỉ gồm chữ, số, khoảng trắng, _ . ( ) - (tối đa 40 ký tự).',
  url_sai: 'URL gốc không hợp lệ: chỉ dạng https://tên-miền/…/v1, không cổng, không ?…, không #…, không tên đăng nhập.',
  url_khong_https: 'URL gốc phải là https:// (key không bao giờ gửi qua http).',
  url_ten_mien_sai: 'URL gốc phải là tên miền công khai: không địa chỉ IP, không localhost hay tên nội bộ.',
  url_khong_v1: 'URL gốc phải kết thúc bằng /v1 (cổng kiểu OpenAI), ví dụ https://api.nha.com/v1.',
  link_sai: 'Link lấy key phải là https:// và không có tên đăng nhập.',
  link_bo_bot: 'Đã thêm nhà; link lấy key đã bỏ phần sau «?» hoặc «#» (phần đó có thể chứa mã bí mật).',
  link_co_bi_mat: 'Link lấy key có vẻ chứa mã bí mật (tham số token/key/code… hay một chuỗi dài giống token): không lưu. Mở trang lấy key, chép link trên thanh địa chỉ khi CHƯA đăng nhập, hoặc chỉ dán phần tên miền.',
  url_doi: 'Địa chỉ của nhà này đã đổi so với lúc lưu key: key KHÔNG được gửi tới địa chỉ mới. Nếu đúng ý bạn: xác nhận địa chỉ mới ở thẻ «Nâng cao», mục «Nhà khác (tự nhập)», xóa key này rồi lưu lại.',
  chua_ghim: 'Key này thiếu thông tin nơi nhận trong kho bí mật (khôi phục dữ liệu cũ?): key không được gửi đi. Xóa key rồi lưu lại.',
  ghim_hong: 'Thông tin nơi nhận của key trong kho bí mật bị hỏng (sửa tay hay khôi phục lệch?): key không được gửi đi. Xóa key rồi lưu lại.',
  cho_xac_minh: 'Đã ghi xác nhận nhưng chưa đọc lại được từ kho bí mật: nhà tạm chưa được gửi key. Mở lại bảng sau ít phút.',
  cau_hinh_doc_loi: 'Không đọc được cấu hình đã lưu (lỗi tạm thời): chưa ghi gì để không ghi đè. Thử lại sau ít phút.',
  ghim_lech_nha: 'Nhà của key này trong dữ liệu đã bị đổi so với lúc lưu: key không được gửi đi. Xóa key rồi lưu lại dưới đúng nhà.',
  url_doi_chua_xem: 'Địa chỉ của nhà vừa đổi trong lúc bạn xem: bảng đã tải lại, đọc địa chỉ mới rồi mới xác nhận.',
  nha_khac_doc_loi: 'Không đọc được danh sách «Nhà khác» đã lưu: chưa ghi gì để khỏi mất nhà cũ. Thử lại sau; vẫn lỗi thì báo Thủy Còi.',
  nha_trung: 'Đã có nhà với tên miền này.',
  qua_nhieu_nha: 'Tối đa 20 nhà tự nhập.',
  nha_con_key: 'Nhà này còn key: xóa hết key của nhà trước rồi mới xóa nhà.',
  nha_con_dung: 'Nhà này còn nằm trong một chuỗi hay một model đang bật (thẻ «Nâng cao», mục «Thứ tự đổi model (chuỗi)»): bỏ model đó khỏi chuỗi và tắt model của nhà trước rồi mới xóa nhà.',
  // lý do khóa / lý do lọc link (hiện trên huy hiệu)
  chinh_chu: 'trang chính chủ',
  blocklist: 'trong danh sách chặn',
  da_roi_blocklist_giu_chan: 'đã rời danh sách chặn nhưng vẫn giữ chặn',
  khong_https: 'không phải https',
  link_hong: 'link hỏng',
  co_thong_tin_dang_nhap: 'link chứa tên đăng nhập/mật khẩu',
  watchlist_chua_xac_minh: 'danh sách theo dõi chưa xác minh',
  chua_kiem: 'chưa kiểm',
  tai_loi: 'tải lỗi',
  rong: 'bản mới rỗng',
  muc_hong: 'bản mới có mục hỏng',
  giam_qua_20: 'bản mới giảm quá 20%',
  du_lieu_cu: 'dữ liệu cũ đã dọn',
  giong_bi_mat: 'có tên miền trùng một đoạn key đã lưu',
  can_xet_lai: 'cần xét lại (danh sách theo dõi)',
  watchlist: 'trong danh sách theo dõi'
}
/** Chỗ DUY NHẤT trong bảng gọi worker: đầu vào làm sạch về JSON thuần. */
const yeuCau: typeof plugin.request = ((ten: string, input?: unknown) => plugin.request(ten as any, jsonThuan(input) as any)) as any

export const chu = (ma: string | null | undefined) => (ma ? (MA_CHU[ma] ?? `Mã: ${ma}`) : '')

async function tai(): Promise<void> {
  // Từng lệnh riêng: một lệnh lỗi không làm trống cả bảng (trước đây Promise.all: một lỗi là mọi thẻ hiện «Đang tải…»).
  const [c, k, ch, km] = await Promise.allSettled([yeuCau('cong.trangThai'), yeuCau('key.ds'), yeuCau('chuoi.ds'), yeuCau('km.ds')])
  if (c.status === 'fulfilled') set(congAtom, c.value)
  if (k.status === 'fulfilled') {
    set(keysAtom, k.value)
    noiVongCho(k.value.keys)
  }
  if (ch.status === 'fulfilled') set(chuoiAtom, ch.value)
  set(chuoiLoi, ch.status !== 'fulfilled')
  kiemBanNhap()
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

/** Câu kết quả «Kiểm và lưu» (DE-XUAT.md §4.1 bước 3): lời thường kèm cách xử lý; mã gốc để trong «Xem chi tiết».
 *  `them`: kết quả `key.them`; `thu`: kết quả `key.thu` (key đã lưu); `xoa`: kết quả xóa key bị nhà từ chối. */
export function cauKiemVaLuu(
  them: KetQua,
  thu: { ok: boolean; ma?: string; chacSai?: boolean } | null,
  xoa: { ok: boolean; ma?: string } | null,
  tenNha: string
): { tone: Tone; chu: string; ma?: string; xong?: boolean; dungDuoc?: boolean } {
  if (!them.ok) return { tone: 'danger', chu: `Chưa lưu: ${chu(them.ma)} ${viecTiep(them.ma)}`, ma: them.ma }
  const token = them.maToken ? ` Chưa tạo được mã truy cập nội bộ cho OpenCode (${chu(them.maToken)}): ${DOI_TOKEN}.` : ''
  const ma = [thu?.ma, them.maToken].filter(Boolean).join(', ') || undefined
  if (thu?.ok) return { tone: token ? 'warning' : 'success', chu: `Dùng được. Đã lưu vào kho bí mật mã hóa của Orca.${token}`, ma, xong: true, dungDuoc: true }
  if (thu?.ma === 'thu_chua_kiem_duoc')
    return { tone: 'warning', chu: `Đã lưu. Nhà này không cho thử key trước, nên chỉ biết key tốt hay không ở lần dùng đầu tiên.${token}`, ma, xong: true }
  // Hết các vòng chờ mà key vẫn chưa kích hoạt: KHÔNG còn ai tự kiểm lại (phản biện Opus, NHẸ: câu từng hứa «tự kiểm lại»).
  if (thu?.ma === 'cho_kich_hoat')
    return { tone: 'warning', chu: `Đã lưu. ${tenNha} chưa kích hoạt xong key sau mấy phút chờ: bấm «Thử key» ở khung của key sau ít phút.${token}`, ma, xong: true }
  // Lượt kiểm lại không còn (key vừa được thử lại, tắt, xóa, quá hạn): giữ key, không kết luận từ lượt đó.
  if (thu?.ma === 'luot_het')
    return { tone: 'warning', chu: `Đã lưu. Lượt kiểm lại không còn (key vừa được thử lại, tạm tắt hay quá hạn chờ): xem nhãn của key; cần thì bấm «Thử key».${token}`, ma, xong: true }
  if (thu?.ma === 'key_hong' && !thu.chacSai)
    // 403 hay 400 (Google): có thể key sai, có thể nhà chặn vùng hay tổ chức; key tốt mà xóa thì không lấy lại được (nhiều
    // trang chỉ hiện key một lần), nên GIỮ key và nói rõ hai khả năng.
    return {
      tone: 'danger',
      chu: `Đã lưu, nhưng ${tenNha} từ chối key này: có thể key sai, hoặc nhà chặn tài khoản hay vùng của bạn. Kiểm lại key trên trang của họ; key sai thì bấm «Xóa» ở khung của key này phía trên rồi thêm key mới.${token}`,
      ma,
      xong: true
    }
  if (thu?.ma === 'key_hong') {
    // Nhà trả 401: key chắc chắn sai, vô dụng nên bỏ khỏi kho, câu nói «chưa lưu» như khi dán sai.
    // Nhiều trang chỉ hiện key một lần: chỉ đường tạo key MỚI, không bảo chép lại key cũ (Muse soát chữ, 20/12/2026).
    if (xoa?.ok)
      return { tone: 'danger', chu: `Chưa lưu: ${tenNha} từ chối key này (chép thiếu, dán nhầm chữ khác, hoặc key đã bị xóa trên trang của họ). Bấm «Quay lại bước 2», tạo một key mới trên trang của họ, chép rồi dán vào đây.`, ma }
    return {
      tone: 'danger',
      chu: `${tenNha} từ chối key này, và plugin chưa bỏ được key khỏi kho: ${chu(xoa?.ma ?? 'loi_noi_bo')} Key hỏng không được dùng; bấm «Xóa» ở khung của nó phía trên, rồi thêm key mới.`,
      ma: [ma, xoa?.ma].filter(Boolean).join(', ')
    }
  }
  if (thu?.ma === 'nha_402') return { tone: 'warning', chu: `Đã lưu, nhưng ${tenNha} báo cần nạp tiền mới dùng được key này. Nạp tiền trên trang của họ, rồi bấm «Thử key» ở khung của key này phía trên.${token}`, ma, xong: true }
  const sau = thu?.ma === 'thu_khong_ho_tro' ? 'Dùng thử một lượt qua OpenCode (thẻ «OpenCode») để biết key tốt hay không.' : 'Sau ít phút, bấm «Thử key» ở khung của key này phía trên để kiểm lại.'
  return { tone: 'warning', chu: `Đã lưu, nhưng chưa kiểm được: ${chu(thu?.ma ?? 'loi_noi_bo')} ${sau}${token}`, ma, xong: true }
}

const DA_XOA_O = 'Ô «Key» đã được xóa để key không nằm lại trên màn hình: dán lại key rồi bấm «Kiểm và lưu».'
/** Việc tiếp theo sau khi chưa lưu, theo từng mã (kiểm mù Codex PR #17, NHẸ: một câu chung «dán lại» làm anh lặp đúng lỗi cũ). */
export function viecTiep(ma: string | undefined): string {
  if (ma === 'key_trung') return 'Ô «Key» đã được xóa.'
  if (ma === 'key_khac_nha' || ma === 'key_sk_tron') return 'Ô «Key» đã được xóa. Bấm «Quay lại bước 2» rồi «Chọn nhà khác» để chọn đúng nhà của key, rồi dán lại.'
  return DA_XOA_O
}
export { KICH_HOAT_CHAM } from './nha-cung-cap'
/** Bảng đợi phía mình (không giữ yêu cầu nào tới worker) cho tới lúc worker kiểm lại key Google mới, rồi mới hỏi kết quả lượt
 *  kiểm lại đó. `cho` thay được trong phép thử. */
export const choKichHoat = { cho: (ms: number) => new Promise<void>((ok) => setTimeout(ok, ms)) }
/** Lượt nhập: tăng mỗi khi anh rời bước nhập hay sửa ô key; kết quả của lượt cũ không được ghi lên biểu mẫu mới. */
let luotNhap = 0
/** Rời bước nhập (quay lại, chọn nhà khác, thêm key khác): xóa key nháp, xác nhận tên máy và kết quả cũ. */
export function roiBuocNhap(): void {
  luotNhap++
  set(khoaNhap, '')
  set(noiNhanXacNhan, '')
  set(banNhap, null)
  set(ketQuaLuu, null)
}
/** Nơi nhận của một nhà trên bảng (để so với bản nháp). */
const noiCua = (n: NhaBang) => ({ nha: n.id, goc: n.goc ?? '', url: n.tuNhap ? n.baseUrl : null })
/** Bản nháp còn khớp nhà đang hiện không (cùng nhà, cùng origin, cùng URL với nhà tự nhập; dữ liệu nhà tải được). */
export function banNhapKhop(n: NhaBang | null): boolean {
  const b = read(banNhap)
  if (!b || !n || read(chuoiLoi) || !n.goc) return false
  const c = noiCua(n)
  return b.nha === c.nha && b.goc === c.goc && b.url === c.url
}
/** Sau mỗi lần tải: nhà của bản nháp không còn, không chọn được, hay đổi địa chỉ → xóa bản nháp và đặt lại bước THẬT
 *  (không chỉ đổi giá trị hiển thị; xác nhận hẹp Codex PR #17, NẶNG). Nhà đang chọn không còn thì về bước 1. */
export function kiemBanNhap(): void {
  const ds = read(chuoiAtom)?.nha
  // Chưa tải hay lần tải gần nhất lỗi: không kết luận gì (nút «Kiểm và lưu» đã tắt vì `banNhapKhop`), không xóa nháp.
  if (!ds || read(chuoiLoi)) return
  const n = nhaChonDuoc(ds).find((x) => x.id === read(nhaNhap)) ?? null
  const b = read(banNhap)
  // Có key nháp đang chờ gửi: ghi nhận TRƯỚC khi xóa (roiBuocNhap xóa luôn banNhap), để mọi nhánh đều báo anh.
  const coNhap = !!b || !!read(khoaNhap).trim()
  const bao = () => set(thongBao, { tone: 'warning', chu: `Địa chỉ nhận key của nhà bạn đang chọn vừa đổi (hoặc nhà không còn): bảng đã xóa key nháp, chưa gửi đi đâu. Xem lại địa chỉ rồi dán lại key.` })
  if (!n) {
    // Nhà đang chọn không còn / không chọn được: về bước 1 THẬT; có nháp thì xóa và báo (xác nhận hẹp Codex lần 2, NHẸ).
    if (read(themBuoc) !== 1 || coNhap) {
      roiBuocNhap()
      set(themBuoc, 1)
      if (coNhap) bao()
    }
    return
  }
  if (b && !(b.nha === read(nhaNhap) && banNhapKhop(n))) {
    roiBuocNhap()
    if (read(themBuoc) === 3) set(themBuoc, 2)
    bao()
  }
}

/** «Kiểm và lưu»: `key.them` rồi `key.thu` trên key vừa lưu. Key chỉ đi qua `key.them` (worker cất vào kho bí mật);
 *  bảng không giữ key sau khi bấm. */
export async function kiemVaLuu(): Promise<void> {
  if (read(dangLuu)) return
  set(dangLuu, true)
  const luot = ++luotNhap
  const cungLuot = () => luot === luotNhap
  set(ketQuaLuu, { tone: 'neutral', chu: 'Đang lưu và kiểm…' })
  // Bỏ khoảng trắng / xuống dòng thừa ở hai đầu (dán từ trang web hay kèm theo).
  const khoa = read(khoaNhap).trim()
  // Nơi nhận gửi kèm: ĐÚNG nơi nhận của bản nháp (nhà, origin, URL lúc dán). Worker so với cấu hình trong khóa ghi.
  const nhap = read(banNhap)
  // Xác nhận riêng cho key không rõ tiền tố: CHỈ khi anh đã tích ô «Tôi chắc…» (worker đòi trường này khi tiền tố không khớp).
  const xacNhan = read(noiNhanXacNhan)
  // Xóa ô nhập NGAY, cả khi thêm thất bại.
  set(khoaNhap, '')
  set(noiNhanXacNhan, '')
  set(banNhap, null)
  try {
    // Nhà của BẢN NHÁP (nơi nhận đã gắn lúc dán), không phải nhà đang chọn lúc này.
    const nha = read(chuoiAtom)?.nha.find((n) => n.id === (nhap?.nha ?? read(nhaNhap)))
    const kq = await yeuCau('key.them', { nha: nhap?.nha ?? read(nhaNhap), nhan: read(nhanNhap), khoa, duAn: read(duAnNhap) || undefined, taiKhoan: nha?.canTaiKhoan ? read(taiKhoanNhap).trim() : undefined, noiNhan: nhap?.goc, urlNhan: nhap?.url ?? undefined, xacNhanKey: xacNhan || undefined }).catch(
      (): KetQua => ({ ok: false, ma: 'loi_noi_bo' })
    )
    let thu: { ok: boolean; ma?: string; chacSai?: boolean; choKichHoat?: boolean; conMs?: number; luotCho?: number } | null = null
    let xoa: { ok: boolean; ma?: string } | null = null
    // Giữ chỗ vòng hỏi của key vừa lưu NGAY khi có id: lần tải do sự kiện không mở vòng thứ hai cho cùng key.
    if (kq.ok && kq.id) dangHoi.add(kq.id)
    try {
      if (kq.ok) {
        if (cungLuot()) {
          set(nhanNhap, '')
          set(taiKhoanNhap, '')
        }
        const thuKey = () => (kq.id ? yeuCau('key.thu', { id: kq.id }).catch(() => ({ ok: false, ma: 'loi_noi_bo' })) : Promise.resolve({ ok: false, ma: 'loi_noi_bo' }))
        thu = await thuKey()
        // Worker báo đang chờ kích hoạt (key Google mới, 401 lần đầu): đợi phía bảng rồi hỏi theo MÃ LƯỢT (§10); chỉ lượt kiểm
        // lại quyết. Lượt không còn (`luot_het`: key đã được thử lại, tắt, xóa, quá hạn) thì không tự xóa key theo kết quả cũ.
        if (thu.choKichHoat && kq.id) {
          if (cungLuot()) set(ketQuaLuu, { tone: 'neutral', chu: `${nha?.ten ?? 'Nhà cung cấp'} trả 401: key mới tạo có thể cần khoảng một phút để kích hoạt. Đang chờ rồi kiểm lại…` })
          thu = await hoiTheoLuot(kq.id, thu)
        }
        if (thu.ma === 'key_hong' && thu.chacSai && kq.id) xoa = await yeuCau('key.xoa', { id: kq.id }).catch(() => ({ ok: false, ma: 'loi_noi_bo' }))
      }
    } finally {
      if (kq.id) dangHoi.delete(kq.id)
    }
    // Chỉ hiện ngay dưới nút; lượt nhập đã đổi (anh quay lại, đổi nhà, dán key khác) thì không đè lên biểu mẫu mới.
    const cau = cauKiemVaLuu(kq, thu, xoa, nha?.ten ?? 'Nhà cung cấp')
    if (cungLuot()) {
      set(thongBao, null)
      set(ketQuaLuu, cau)
    } else {
      // Anh đã sửa ô / rời bước trong lúc chờ: kết quả của key TRƯỚC vẫn phải tới tay (đã lưu? đã tự bỏ sau 401?), nhưng ở
      // thông báo đầu bảng, không đè lên biểu mẫu mới (phản biện phương án, NHẸ).
      set(thongBao, { tone: cau.tone, chu: `Key bạn bấm «Kiểm và lưu» trước đó: ${cau.chu}` })
    }
  } finally {
    set(dangLuu, false)
  }
  await tai()
}

/** Kết quả lệnh → thông báo. `ok` KÈM mã (`cho_xac_minh`, `link_bo_bot`…) là thành công CÓ ĐIỀU KIỆN: hiện câu của mã
 *  (cảnh báo), không hiện câu thành công chung (xác nhận hẹp PR #8 lượt 2: «Đã xác nhận…» từng hiện khi chưa xác minh). */
export function thongBaoKq(kq: { ok: boolean; ma?: string }, ok: string): { tone: Tone; chu: string } {
  if (!kq.ok) return { tone: 'danger', chu: chu(kq.ma) }
  return kq.ma ? { tone: 'warning', chu: chu(kq.ma) } : { tone: 'success', chu: ok }
}

async function lenh(p: Promise<{ ok: boolean; ma?: string }>, ok: string): Promise<boolean> {
  const kq = await p.catch(() => ({ ok: false, ma: 'loi_noi_bo' }))
  set(thongBao, thongBaoKq(kq, ok))
  await tai()
  return kq.ok
}

/** Xác nhận nhà tự nhập: chỉ báo «đã xác nhận» khi bảng ĐỌC LẠI thấy nhà đã xác nhận đúng URL vừa gửi. */
async function xacNhanNha(id: string, url: string): Promise<void> {
  const kq = await yeuCau('nha.xacNhan', { id, url }).catch(() => ({ ok: false, ma: 'loi_noi_bo' }))
  await tai()
  const n = read(chuoiAtom)?.nha.find((x) => x.id === id)
  const daDocLai = !!n && n.daXacNhan && n.urlDaXacNhan === url
  set(thongBao, kq.ok && !kq.ma && !daDocLai ? { tone: 'warning', chu: chu('cho_xac_minh') } : thongBaoKq(kq, `Đã xác nhận gửi key tới ${url}.`))
}

/** Lệnh trên một dòng key: kết quả (đạt hay lỗi) hiện ngay ở dòng đó, không ở đầu bảng. */
async function lenhDong(id: string, p: Promise<{ ok: boolean; ma?: string }>, ok: string): Promise<void> {
  const kq = await p.catch(() => ({ ok: false, ma: 'loi_noi_bo' }))
  set(kqDong, { ...read(kqDong), [id]: thongBaoKq(kq, ok) })
  await tai()
}

/** Mở link: xét lại NGAY LÚC BẤM với danh sách lọc hiện có (không dùng màu đã lưu). */
export async function moLink(url: string): Promise<void> {
  const kq = xepMau(url, read(locAtom) ?? trangThaiLocRong(), dongHoBang.now())
  if (!kq.moDuoc) {
    set(thongBao, { tone: 'warning', chu: `Không mở ${kq.host ?? 'link'}: ${chu(kq.lyDo)}.` })
    return
  }
  try {
    await shell.openExternal(url) // anh hủy hộp thoại: không tự mở lại
  } catch {}
}

/** Đường tới nút «Đổi token» (thẻ Cổng cũ nay là một mục của thẻ «Nâng cao»). */
const DOI_TOKEN = 'mở thẻ «Nâng cao», mục «Đường nội bộ cho OpenCode», bấm «Đổi token»'

const LAU_HON = 'Lỗi lặp lại thì chờ lâu hơn (5 tới 60 phút).'

/** Nhóm trạng thái key cho người không chuyên (thiet-ke/key-api-ux/DE-XUAT.md §4.2): xanh dùng được, vàng có lưu ý
 *  hoặc đang nghỉ tự hồi (máy tự lo), đỏ cần anh xử lý, xám anh tạm tắt. */
export type NhomKey = 'xanh' | 'vang' | 'do' | 'xam'

/** Tình trạng một key: `chu` ngắn cho huy hiệu (huy hiệu cắt chữ dài, lời thường, không mã); `them` nói vì sao, tới khi
 *  nào và cần làm gì. */
export function mauKey(d: DongKey): { nhom: NhomKey; tone: Tone; chu: string; them?: string; chiTiet?: string } {
  // Key đang chờ xóa (kho bí mật của Orca chưa xóa được): đã tắt, không bao giờ được dùng; «Bật» bị kho từ chối nên không mời bật.
  if (d.choXoa) return { nhom: 'xam', tone: 'neutral', chu: 'Đang xóa', them: chu('xoa_loi') }
  if (d.matKhoa) return { nhom: 'do', tone: 'danger', chu: 'Cần bạn xử lý', them: 'Kho bí mật không còn key này: bấm «Xóa» rồi thêm lại key.' }
  // Key bị khóa gửi vì nơi nhận lệch ghim trong kho bí mật (kiểm mù PR #8, NẶNG).
  if (d.khoaGui)
    return { nhom: 'do', tone: 'danger', chu: 'Cần bạn xử lý', them: d.khoaGui === 'nha_chua_xac_nhan' ? 'Nhà chưa xác nhận địa chỉ nhận key (thẻ «Nâng cao», mục «Nhà khác (tự nhập)»).' : chu(d.khoaGui) }
  // Key Google mới vừa trả 401 lần đầu: đang chờ kích hoạt, chưa kết luận hỏng (xác nhận hẹp Codex PR #17, VỪA).
  if (d.choKichHoat && d.bat) return { nhom: 'vang', tone: 'warning', chu: 'Chờ kích hoạt', them: 'Key mới tạo có thể cần khoảng một phút để kích hoạt: bảng tự kiểm lại sau khoảng một phút (để bảng mở), bạn không cần xóa key.' }
  if (!d.bat) return { nhom: 'xam', tone: 'neutral', chu: 'Tạm tắt', them: 'Bạn đã tạm tắt key này. Bấm «Bật lại» để dùng.' }
  if (d.nghiDen && d.nghiVi === 'nha_402')
    return { nhom: 'do', tone: 'danger', chu: 'Cần nạp tiền', them: `Nhà cung cấp báo cần thanh toán. Tạm nghỉ, thử lại lúc ${gioDungLai(d.nghiDen)}. Chờ không tự khỏi: hãy nạp tiền ở trang của họ hoặc dùng key khác.`, chiTiet: LAU_HON }
  if (d.nghiDen && d.nghiVi === 'vua_duoc')
    return { nhom: 'vang', tone: 'warning', chu: 'Đang nghỉ', them: `Có lượt bị từ chối, nhưng lượt khác dùng key này vừa gọi được: tự dùng lại lúc ${gioDungLai(d.nghiDen)}, bạn không cần làm gì.` }
  if (d.nghiDen && d.nghiVi) {
    // Nhà không có điểm kiểm thì «Thử key» không gỡ nghỉ: không hứa (kiểm mù PR #9, VỪA).
    const daSua = d.thuDuoc
      ? 'bấm «Thử key»: đạt thì hết nghỉ vì bị từ chối'
      : 'hãy chờ tới giờ trên: nhà này chưa có cách kiểm key nên «Thử key» không gỡ nghỉ'
    return {
      nhom: 'do',
      tone: 'danger',
      chu: 'Key không dùng được',
      // Mặt chính chỉ «vì sao + làm gì» (ảnh thật 360 px: đoạn đỏ 7 dòng); phần còn lại vào «Xem chi tiết».
      them: `Nhà cung cấp từ chối key này (key sai, đã bị xóa hoặc chép thiếu). Tạm nghỉ, thử lại lúc ${gioDungLai(d.nghiDen)}. Key sai thì chờ không tự khỏi: chép lại key ở trang nhà cung cấp, xóa key này rồi lưu key mới.`,
      chiTiet: `Đã sửa ở phía nhà cung cấp thì ${daSua}. ${LAU_HON}`
    }
  }
  if (d.nghiDen)
    return { nhom: 'vang', tone: 'warning', chu: 'Đang nghỉ', them: `${d.cham90 ? 'Gần hết hạn mức' : 'Hết lượt tạm thời'}: tự dùng lại lúc ${gioDungLai(d.nghiDen)}, bạn không cần làm gì. Trong lúc chờ, plugin dùng key khác.` }
  // Vừa hết giờ nghỉ vì bị từ chối / đòi thanh toán: xét TRƯỚC «gần hết lượt» và «model bị cấm» để khung key và câu tổng
  // nói cùng một điều (kiểm mù PR #12, NHẸ).
  if (d.maLoi === 'key_hong' || d.maLoi === 'nha_402') return { nhom: 'vang', tone: 'warning', chu: 'Chờ thử lại', them: 'Đã hết thời gian nghỉ: lượt gọi kế tiếp sẽ thử lại key này.' }
  // Chưa từng được nhà xác thực (nhà không có điểm kiểm, kiểm lỗi mạng/429/503): không nói «Dùng được» (kiểm mù Codex PR #17).
  // Xét TRƯỚC «gần hết lượt» và «model bị cấm»: key chưa xác thực mà bị cấm một model vẫn là «Chưa kiểm» (xác nhận hẹp, VỪA).
  if (d.daKiem === false) {
    const them = d.nghiModel ? ` ${d.nghiModel.so} model bị cấm với key này, thử lại lúc ${gioDungLai(d.nghiModel.den)}.` : d.cham90 ? ' Đã dùng từ 90% hạn mức của nhà cung cấp.' : ''
    return { nhom: 'vang', tone: 'warning', chu: 'Chưa kiểm', them: `Chưa kiểm được key này: lần dùng đầu (OpenCode) sẽ cho biết key tốt hay không.${them}` }
  }
  if (d.cham90) return { nhom: 'vang', tone: 'warning', chu: 'Gần hết lượt', them: 'Đã dùng từ 90% hạn mức của nhà cung cấp: sắp phải nghỉ, plugin sẽ tự đổi key.' }
  if (d.nghiModel)
    return { nhom: 'vang', tone: 'warning', chu: 'Dùng được', them: `${d.nghiModel.so} model bị cấm với key này, thử lại lúc ${gioDungLai(d.nghiModel.den)}; model khác vẫn chạy.` }
  return { nhom: 'xanh', tone: 'success', chu: 'Dùng được', them: `Hôm nay đã dùng ${d.luot} lượt.` }
}

/** Key vừa hết giờ nghỉ vì bị từ chối / đòi thanh toán: chưa chắc dùng được, lượt kế tiếp sẽ thử lại. */
const dangThuLai = (d: DongKey) =>
  d.bat && !d.choXoa && !d.matKhoa && !d.khoaGui && !d.nghiDen && (d.maLoi === 'key_hong' || d.maLoi === 'nha_402')
/** Key còn gọi được ngay (xanh, hay vàng mà không nghỉ cả key và không phải đang thử lại sau khi bị từ chối). */
const dungNgay = (d: DongKey, m = mauKey(d)) => d.daKiem !== false && (m.nhom === 'xanh' || (m.nhom === 'vang' && !d.nghiDen && !dangThuLai(d)))
/** Key chưa từng được nhà xác thực mà không vướng gì khác (bật, không khóa, không nghỉ cả key): chỉ «chưa kiểm», chưa tính
 *  là dùng được. Tính từ DỮ LIỆU, không so chữ huy hiệu (xác nhận hẹp Codex PR #17, VỪA). */
const chuaKiem = (d: DongKey) => d.daKiem === false && d.bat && !d.choXoa && !d.matKhoa && !d.khoaGui && !d.nghiDen

/** Câu tổng đầu thẻ Key (DE-XUAT.md §3). Xét theo thứ tự Đỏ → Vàng → Xanh để mọi ca trộn rơi vào đúng một màu.
 *  Chưa biết anh đã cài vào dự án nào (bước 6 mới có), nên câu xanh không nói «sẵn sàng», chỉ nói đường gọi được. */
export function cauTong(
  k: { khoa: string | null; keys: DongKey[] } | null,
  c: TrangThaiCong | null,
  now = dongHoBang.now()
): { tone: Tone; cau: string; phu?: string } | null {
  if (!k) return null
  if (k.khoa || c?.khoa) return { tone: 'danger', cau: 'Kho key đang bị khóa: chưa dùng được key nào.', phu: chu(k.khoa ?? c?.khoa) }
  const ds = k.keys.filter((d) => !d.choXoa)
  if (ds.length === 0) return { tone: 'danger', cau: 'Bạn chưa có key nào dùng được.', phu: 'Thêm key đầu tiên ở thẻ «Key»: làm theo 3 bước của khung «Thêm key».' }
  const m = ds.map((d) => ({ d, m: mauKey(d) }))
  const dung = m.filter((x) => dungNgay(x.d, x.m)).length
  const tuHoi = m.filter((x) => x.m.nhom === 'vang' && x.d.nghiDen)
  const canXuLy = m.filter((x) => x.m.nhom === 'do').length
  const thuLai = ds.filter(dangThuLai).length
  const n = ds.length
  const xuLy = canXuLy ? ` ${canXuLy} key cần bạn xử lý (key có nhãn đỏ ở thẻ «Key»).` : ''
  // Cổng nghe mà chưa có token: nhắc cả khi mọi key đang nghỉ, không chỉ hứa «bạn không cần làm gì» (phản biện PR #12).
  const thieuToken = c && c.dangNghe && !c.coToken ? ` Chưa có token nội bộ cho OpenCode: ${DOI_TOKEN}.` : ''
  // Câu tổng hiện ở MỌI thẻ (bước 2): lỗi cổng phải nói ở đây cả khi mọi key đang nghỉ, không chỉ hứa «bạn không cần
  // làm gì» (phản biện bước 2: dòng «Cổng chưa chạy» ở thẻ Key cũ đã bỏ).
  const congHong = c && !c.dangNghe ? ` Đường cho OpenCode chưa chạy: ${c.loi ? chu(c.loi) : 'mở thẻ «Nâng cao», mục «Đường nội bộ cho OpenCode» để xem lý do.'}` : ''
  const soChuaKiem = m.filter((x) => chuaKiem(x.d)).length
  const chuaKiemCau = soChuaKiem ? ` ${soChuaKiem} key chưa kiểm được: lần dùng đầu sẽ cho biết.` : ''
  if (dung === 0 && tuHoi.length === 0 && soChuaKiem > 0)
    return { tone: 'warning', cau: `Bạn có ${n} key, chưa key nào được nhà cung cấp xác nhận dùng được.`, phu: `${chuaKiemCau.trim()}${xuLy}${thieuToken}${congHong}` }
  if (dung === 0 && tuHoi.length === 0 && thuLai > 0)
    return { tone: 'warning', cau: `Bạn có ${n} key, chưa chắc key nào dùng được.`, phu: `${thuLai} key vừa hết giờ nghỉ sau khi bị từ chối: lượt gọi kế tiếp sẽ thử lại.${xuLy}${thieuToken}${congHong}` }
  if (dung === 0 && tuHoi.length === 0)
    return {
      tone: 'danger',
      cau: `Bạn có ${n} key nhưng chưa key nào dùng được.`,
      // Chỉ khuyên «Bật lại» khi thật có key đang tắt (xác nhận hẹp Codex PR #17, VỪA).
      phu: canXuLy ? 'Xem các key có nhãn đỏ ở thẻ «Key»: mỗi key nói cách xử lý.' : ds.some((d) => !d.bat) ? 'Các key đang tạm tắt: bấm «Bật lại» ở khung của key (thẻ «Key»).' : 'Xem nhãn của từng key ở thẻ «Key».'
    }
  if (dung === 0) {
    const som = Math.min(...tuHoi.map((x) => x.d.nghiDen as number))
    return { tone: 'warning', cau: `Bạn có ${n} key, tạm thời chưa key nào dùng được.`, phu: `Key sớm nhất tự dùng lại lúc ${gioDungLai(som, now)}${xuLy || thieuToken || congHong ? '.' : ', bạn không cần làm gì.'}${xuLy}${thieuToken}${congHong}` }
  }
  const dau = `Bạn có ${n} key, ${dung} key đang dùng được.`
  if (c && !c.dangNghe)
    return { tone: 'warning', cau: `${dau} Đường cho OpenCode chưa chạy.`, phu: `${c.loi ? chu(c.loi) : 'Mở thẻ «Nâng cao», mục «Đường nội bộ cho OpenCode» để xem lý do.'}${xuLy}` }
  // Cổng nghe mà chưa có token nội bộ: mọi yêu cầu bị từ chối (401), không được báo xanh (kiểm mù PR #12, VỪA).
  if (c && !c.coToken)
    return { tone: 'warning', cau: `${dau} Chưa có token nội bộ cho OpenCode.`, phu: `${DOI_TOKEN[0].toUpperCase()}${DOI_TOKEN.slice(1)} (hoặc lưu một key mới).${xuLy}` }
  if (canXuLy) return { tone: 'warning', cau: dau, phu: xuLy.trim() }
  const nghi = tuHoi.length + thuLai
  // Chưa đọc được trạng thái cổng (null): không khẳng định gì về OpenCode.
  const phu = `${nghi ? `${nghi} key đang nghỉ hay chờ thử lại, plugin tự lo: bạn không cần làm gì.` : ''}${chuaKiemCau}`.trim()
  return { tone: 'success', cau: c ? `${dau} OpenCode gọi được qua plugin.` : dau, phu: phu || undefined }
}

/** Lựa chọn của ô «Thêm model vào chuỗi»: giá trị đã chọn nếu còn trong danh sách, không thì mục đầu. Ô chọn và nút
 *  dùng CHUNG, nên model vừa thêm (đã rời danh sách) không bị gửi lại. */
export function chonHopLe(daChon: string | undefined, ds: readonly { value: string }[]): string {
  return daChon !== undefined && ds.some((x) => x.value === daChon) ? daChon : ds[0].value
}

/** Đồng hồ của bảng (giờ hiện «dùng lại lúc …», «cùng ngày»). Phép thử nối worker có đồng hồ giả đặt `now` cùng đồng
 *  hồ đó, để bảng và worker dùng chung một mốc giờ tất định (kiểm mù PR #16: trộn hai đồng hồ làm phép thử lệ thuộc ngày
 *  chạy). Mã thật không đổi giá trị này. */
export const dongHoBang = { now: (): number => Date.now() }

/** Giờ dùng lại theo giờ máy: «14:05», khác ngày thì «14:05 ngày 20/12». */
export function gioDungLai(den: number, now = dongHoBang.now()): string {
  const d = new Date(den)
  const hai = (n: number) => String(n).padStart(2, '0')
  const gio = `${hai(d.getHours())}:${hai(d.getMinutes())}`
  return d.toDateString() === new Date(now).toDateString() ? gio : `${gio} ngày ${d.getDate()}/${d.getMonth() + 1}`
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
        <Text size="sm" muted>Số lượt gọi nhiều nhất trong một ngày; chạm một trong ba mức thì ngừng gọi tới ngày mai. Đặt 0 là chặn hết.</Text>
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
      <Text size="sm">Cổng là cửa nội bộ (chỉ máy này dùng được) để OpenCode gọi AI bằng key đã lưu. Bình thường bạn không cần làm gì ở mục này.</Text>
      <KeyValue
        items={[
          { label: 'Cổng', value: c.dangNghe ? `đang nghe ${c.diaChi}` : 'không chạy' },
          { label: 'Token nội bộ', value: c.coToken ? 'có (trong Credential Manager: phien-cache-cong)' : 'chưa có — mọi yêu cầu bị từ chối' },
          { label: 'Lượt hôm nay', value: String(c.luotHomNay) },
          { label: 'Lượt còn lại hôm nay', value: `${c.conTong} trên ${c.nganSach.tong}` }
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
        Đổi token: token cũ hết hiệu lực, OpenCode đang mở phải mở lại. Thu hồi: mọi chương trình đang dùng cổng bị từ chối, OpenCode đang mở mất kết nối tới khi có token mới (bấm «Đổi token», hoặc lần «Kiểm và lưu» kế tiếp tự tạo) rồi chạy lại lệnh ở thẻ «OpenCode», Bước 2; muốn tắt hẳn thì tạm tắt hay xóa các key.
      </Text>
      <OSoNganSach ns={c.nganSach} />
      <Text muted size="sm">
        Script Python đọc token bằng goi_cong.py (Credential Manager) và chỉ gửi sau khi xác minh đầu bên kia của chính kết nối là Orca.
      </Text>
    </Stack>
  )
}

async function chep(muc: MucChep): Promise<void> {
  set(kqChep, null)
  const kq = await yeuCau('huongDan.chep', { muc }).catch(() => ({ ok: false, ma: 'loi_noi_bo' }))
  set(kqChep, { muc, ma: kq.ok ? undefined : (kq.ma ?? 'chep_loi') })
}

/** Khối chữ để chép: giữ nguyên xuống dòng, nút chép và kết quả ngay dưới. */
function KhoiChep({ muc, nhan, nut, ma, ngonNgu, tat }: { muc: MucChep; nhan: string; nut: string; ma: string; ngonNgu: string; tat?: boolean }) {
  const kq = read(kqChep)
  return (
    <Stack gap="xs">
      <CodeView label={nhan} code={ma} language={ngonNgu} wrap maxHeight="none" />
      <Row gap="xs">
        <Button size="sm" variant="outline" icon="copy" disabled={tat} onPress={() => chep(muc)}>
          {nut}
        </Button>
        {kq?.muc === muc ? (
          <Text size="sm" tone={kq.ma ? 'danger' : 'success'}>
            {kq.ma ? chu(kq.ma) : 'Đã chép. Dán bằng Ctrl+V.'}
          </Text>
        ) : null}
      </Row>
    </Stack>
  )
}

/** Một dòng «kiểm tra nhanh» ở thẻ OpenCode: `ok` true ✓, false ! (cần làm), null ? (chưa biết). */
export type DongKiem = { ok: boolean | null; chu: string; /** đỏ (kho bị khóa, cùng màu câu tổng); không có: vàng */ nang?: boolean }

/** Kiểm tra nhanh 3 dòng (DE-XUAT.md §4.3): có key dùng được · đường nội bộ đang chạy · đã cài vào dự án chưa.
 *  Dòng 3 chưa kiểm được tự động (cài tự động là bước 6), nên luôn là «chưa biết» kèm việc cần làm. */
export function kiemNhanh(k: { khoa: string | null; keys: DongKey[] } | null, c: TrangThaiCong | null): DongKiem[] {
  const ds = k ? k.keys.filter((d) => !d.choXoa) : []
  const dung = ds.filter((d) => dungNgay(d)).length
  const dongKey: DongKiem = !k
    ? { ok: null, chu: 'Chưa đọc được danh sách key.' }
    : k.khoa || c?.khoa
      ? { ok: false, nang: true, chu: `Kho key đang bị khóa: ${chu(k.khoa ?? c?.khoa)}` }
      : dung
        ? { ok: true, chu: `Có ${dung} key dùng được.` }
        : ds.some((d) => chuaKiem(d))
          ? { ok: null, chu: 'Có key chưa kiểm được: lần dùng đầu sẽ cho biết key tốt hay không.' }
          : { ok: false, chu: ds.length ? 'Chưa key nào dùng được ngay: câu ở đầu bảng nói lý do.' : 'Chưa có key: thêm key ở thẻ «Key».' }
  const dongCong: DongKiem = !c
    ? { ok: null, chu: 'Chưa đọc được trạng thái đường nội bộ.' }
    : c.khoa
      ? { ok: false, nang: true, chu: 'Đường nội bộ cho OpenCode chưa chạy vì kho key đang bị khóa.' }
      : !c.dangNghe
        ? {
            ok: false,
            chu: c.loi
              ? `Đường nội bộ cho OpenCode chưa chạy: ${chu(c.loi)}`
              : ds.length
                ? 'Đường nội bộ cho OpenCode chưa chạy: xem lý do ở thẻ «Nâng cao», mục «Đường nội bộ cho OpenCode».'
                : 'Đường nội bộ cho OpenCode chưa chạy vì chưa có key: thêm key ở thẻ «Key».'
          }
        : !c.coToken
          ? { ok: false, chu: `Đường nội bộ cho OpenCode đang chạy nhưng thiếu token nội bộ (mã để OpenCode nối vào): ${DOI_TOKEN}.` }
          : { ok: true, chu: 'Đường nội bộ cho OpenCode đang chạy.' }
  return [dongKey, dongCong, { ok: null, chu: 'Plugin chưa kiểm được bạn đã cài vào dự án nào: mỗi dự án mới làm Bước 1 dưới đây một lần.' }]
}

/** Thẻ «OpenCode» (§4.3, bước 2): kiểm tra nhanh + chép cấu hình, chép lệnh. Cài tự động vào dự án là bước 6. */
function TabOpenCode() {
  const c = read(congAtom)
  // Cổng chưa chạy: lấy số cổng trong Cài đặt (không ghi cứng 3101: Duet vòng 1).
  const dc = c?.diaChi ?? `127.0.0.1:${c?.congCaiDat ?? 3101}`
  // Lệnh truyền đúng cổng đang nghe (hay cổng theo Cài đặt): goi_cong.py mặc định 3101 (kiểm mù PR #8, VỪA).
  const soCong = dc.slice(dc.lastIndexOf(':') + 1)
  return (
    <Stack gap="sm">
      <Card title="Kiểm tra nhanh">
        <Stack gap="xs">
          {kiemNhanh(read(keysAtom), c).map((d, i) => (
            <Text key={i} size="sm" tone={d.ok === true ? 'success' : d.ok === false ? (d.nang ? 'danger' : 'warning') : undefined}>
              {`${d.ok === true ? '✓' : d.ok === false ? '!' : '?'} ${d.chu}`}
            </Text>
          ))}
        </Stack>
      </Card>
      <Text size="sm">Bước 1 — Cài vào dự án (làm một lần cho mỗi dự án): trong thư mục dự án bạn muốn làm, tạo tệp tên opencode.json, dán nội dung dưới đây rồi lưu. Tệp đó đã có sẵn thì KHÔNG dán đè: giữ nguyên nội dung cũ, chỉ thêm mục "phien-cache" vào phần "provider"; không chắc thì nhờ trợ lý lập trình (như OpenCode) làm giúp.</Text>
      <KhoiChep muc="json" nhan="Nội dung opencode.json" nut="Chép nội dung tệp" ma={MAU_OPENCODE} ngonNgu="json" />
      <Text size="sm">Bước 2 — Mở OpenCode (mỗi lần dùng): mở PowerShell tại thư mục dự án đó, dán lệnh dưới đây rồi nhấn Enter. Bạn không phải chép token: lệnh tự lấy.</Text>
      <KhoiChep muc="lenh" nhan="Lệnh mở OpenCode" nut="Chép lệnh" ma={lenhOpencode(c?.goiCong ?? null, soCong)} ngonNgu="powershell" tat={!c} />
      {c && !c.goiCong ? (
        <Text size="sm" tone="warning">Không thấy goi_cong.py cạnh plugin: thay phần trong dấu &lt; &gt; bằng thư mục chứa phien-cache.</Text>
      ) : null}
    </Stack>
  )
}

/** Id đang có vòng hỏi theo mã lượt (dòng key, «Kiểm và lưu», hay nối lại khi tải): không mở vòng thứ hai cho cùng id. */
const dangHoi = new Set<string>()
/** Đợi phía bảng rồi hỏi kết quả THEO MÃ LƯỢT (worker không tự hẹn giờ: §10), tối đa 3 vòng. */
async function hoiTheoLuot(id: string, kq: KetQua): Promise<KetQua> {
  for (let lan = 0; kq.choKichHoat && kq.luotCho !== undefined && lan < 3; lan++) {
    await choKichHoat.cho(kq.conMs ?? 0)
    kq = await yeuCau('key.thu', { id, luotCho: kq.luotCho }).catch((): KetQua => ({ ok: false, ma: 'loi_noi_bo' }))
  }
  return kq
}
/** Bảng mở lại / tải lại khi key đang chờ kích hoạt: tự nối vòng hỏi theo mã lượt (vòng chờ cũ đã mất cùng bảng cũ). */
function noiVongCho(keys: DongKey[]): void {
  for (const d of keys) {
    if (!d.choKichHoat || d.choLuot === undefined || dangHoi.has(d.id)) continue
    dangHoi.add(d.id)
    set(thuKq, { ...read(thuKq), [d.id]: { ok: false, chu: chu('cho_kich_hoat'), choKH: true } })
    void hoiTheoLuot(d.id, { ok: false, ma: 'cho_kich_hoat', choKichHoat: true, luotCho: d.choLuot, conMs: d.choConMs ?? 0 })
      .then((kq) => {
        set(thuKq, { ...read(thuKq), [d.id]: { ok: kq.ok, chu: kq.ok ? '' : chu(kq.ma), chuaKiem: kq.ma === 'thu_chua_kiem_duoc' || kq.ma === 'luot_het', choKH: kq.ma === 'cho_kich_hoat' } })
        return tai()
      })
      .finally(() => dangHoi.delete(d.id))
  }
}

async function thuKey(id: string): Promise<void> {
  set(thuKq, { ...read(thuKq), [id]: { ok: false, chu: 'đang thử…', dang: true } })
  dangHoi.add(id)
  let kq: KetQua
  try {
    kq = await yeuCau('key.thu', { id }).catch((): KetQua => ({ ok: false, ma: 'loi_noi_bo' }))
    // Gặp lúc chờ kích hoạt: hiện «CHỜ KÍCH HOẠT», đợi phía bảng rồi hỏi theo mã lượt.
    if (kq.choKichHoat) {
      set(thuKq, { ...read(thuKq), [id]: { ok: false, chu: chu('cho_kich_hoat'), choKH: true } })
      await tai()
      kq = await hoiTheoLuot(id, kq)
    }
  } finally {
    dangHoi.delete(id)
  }
  // «Chưa kiểm được» (nhà không có điểm kiểm cần xác thực), «chờ kích hoạt» và «lượt đã hết» KHÔNG phải ĐẠT, cũng không phải LỖI.
  set(thuKq, { ...read(thuKq), [id]: { ok: kq.ok, chu: kq.ok ? '' : chu(kq.ma), chuaKiem: kq.ma === 'thu_chua_kiem_duoc' || kq.ma === 'luot_het', choKH: kq.ma === 'cho_kich_hoat' } })
  // «Thử key» có thể cho key nghỉ hay hết nghỉ: vẽ lại bảng.
  await tai()
}

/** Nhãn kết quả «Thử key» cạnh dòng key. */
function NhanThu({ t }: { t: { ok: boolean; chu: string; dang?: boolean; chuaKiem?: boolean; choKH?: boolean } }) {
  if (t.dang) return <Badge tone="neutral">đang thử…</Badge>
  if (t.ok) return <Badge tone="success">ĐẠT: key dùng được</Badge>
  if (t.choKH)
    return (
      <Row gap="xs">
        <Badge tone="warning">CHỜ KÍCH HOẠT</Badge>
        <Text size="sm" muted>
          {t.chu}
        </Text>
      </Row>
    )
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
  return (
    <Row gap="xs">
      <Badge tone="danger">LỖI</Badge>
      <Text size="sm" tone="danger">
        {t.chu}
      </Text>
    </Row>
  )
}

/** Nhà hiện được ở bước 1: nhà có sẵn, và nhà tự nhập ĐÃ xác nhận (chưa xác nhận thì worker không nhận key). */
const nhaChonDuoc = (ds: NhaBang[]) => ds.filter((n) => !n.tuNhap || n.daXacNhan)

/** Nhà mà phần đầu key cho biết, khi khác nhà đang chọn và có trong danh sách: bảng hỏi lại TRƯỚC khi gửi key (§4.1).
 *  Chỉ đọc ô nhập trên bảng, không gửi gì đi. */
export function nhaLech(khoa: string, nhaChon: string, ds: readonly NhaBang[]): NhaBang | null {
  const id = nhaCuaTienTo(khoa.trim())
  return id && id !== nhaChon ? (ds.find((n) => n.id === id) ?? null) : null
}

/** Một dòng nhà ở bước 1: tên, huy hiệu, câu lợi ích, nút chọn. */
function DongNha({ n }: { n: NhaBang }) {
  const hd = huongDanCua(n.id)
  return (
    <Stack gap="xs">
      {/* Tên một dòng riêng: chung hàng với huy hiệu thì ở 360 px tên bị bóp thành cột, vỡ từng chữ (ảnh thật 20/12/2026). */}
      <Text weight="semibold">{n.ten}</Text>
      <Row gap="xs">
        {hd?.nenChon ? <Badge tone="accent">Nên chọn</Badge> : null}
        {hd ? <Badge tone={THE_CHU[hd.the].tone}>{THE_CHU[hd.the].chu}</Badge> : null}
        {n.tuNhap ? <Badge tone="neutral">Tự nhập</Badge> : null}
      </Row>
      <Text size="sm" muted>
        {hd?.loiIch ?? n.ghiChu ?? (n.tuNhap ? `Nhà bạn tự nhập; key được gửi tới địa chỉ ${n.host}.` : '')}
      </Text>
      <Row gap="xs">
        <Button
          size="sm"
          variant={hd?.nenChon ? 'solid' : 'outline'}
          tone={hd?.nenChon ? 'accent' : undefined}
          onPress={() => {
            roiBuocNhap()
            set(nhaNhap, n.id)
            set(themBuoc, 2)
          }}
        >
          {`Chọn ${n.ten}`}
        </Button>
      </Row>
    </Stack>
  )
}

/** Câu báo sau «Xác nhận: gửi … key»: đúng số đã xác nhận, số chưa ghi được (bấm lại) và số không xác nhận được (lưu lại
 *  key) — xác nhận hẹp Codex lần 2 PR #17, VỪA: không ghi được key nào từng báo «một phần» và khuyên xóa key. */
export function cauXacNhan(kq: KetQua, n: { ten: string; host: string }): { tone: Tone; chu: string } {
  const so = kq.so ?? 0
  const loiGhi = kq.loiGhi ?? 0
  const boQua = kq.boQua ?? 0
  if (!kq.ok && kq.ma !== 'xac_nhan_ghi_loi') return { tone: 'danger', chu: chu(kq.ma) }
  const phan: string[] = []
  if (so) phan.push(`Đã xác nhận ${so} key ${n.ten}: chỉ gửi tới ${n.host}.`)
  if (loiGhi) phan.push(`${loiGhi} key chưa ghi được vào kho bí mật của Orca (lỗi thường tạm thời): vẫn bị khóa, bấm lại nút xác nhận sau ít phút, không cần xóa key.`)
  if (boQua) phan.push(`${boQua} key không xác nhận được (thông tin nơi nhận hỏng, phần đầu key của nhà khác hay địa chỉ đã đổi): vẫn bị khóa, xóa key đó rồi lưu lại.`)
  if (!phan.length) phan.push('Không còn key nào của nhà này cần xác nhận.')
  return { tone: so && !loiGhi && !boQua ? 'success' : so ? 'warning' : 'danger', chu: phan.join(' ') }
}
/** `ids`: ĐÚNG các key nút đang nêu (anh đã thấy); worker chỉ ghi cho các id này và tự xét lại từng key (xác nhận hẹp lần 3, NẶNG). */
async function xacNhanTheoNha(n: NhaBang, ids: string[]): Promise<void> {
  const kq = await yeuCau('key.xacNhanNoiNhan', { nha: n.id, noiNhan: n.goc ?? '', urlNhan: n.tuNhap ? (n.baseUrl ?? undefined) : undefined, ids }).catch((): KetQua => ({ ok: false, ma: 'loi_noi_bo' }))
  set(thongBao, cauXacNhan(kq, n))
  await tai()
}

/** Key từ bản cũ, ghim chưa có nơi nhận: mỗi nhà một nút xác nhận (docs/PHUONG-AN-NOI-NHAN-KEY.md §4). Bảng gửi lại đúng
 *  origin (và URL với nhà tự nhập) nó đang hiện; worker so với cấu hình trong khóa ghi. */
export function XacNhanKeyCu({ keys, dsNha }: { keys: DongKey[]; dsNha: NhaBang[] }) {
  const cho = keys.filter((d) => !d.choXoa && d.khoaGui === 'chua_xac_nhan_noi_nhan')
  if (!cho.length) return null
  const theoNha = [...new Set(cho.map((d) => d.nha))].map((id) => ({ n: dsNha.find((x) => x.id === id) ?? null, so: cho.filter((d) => d.nha === id).length, id }))
  return (
    <Callout tone="warning" title={`${cho.length} key lưu từ bản cũ chưa xác nhận nơi nhận`}>
      <Stack gap="xs">
        <Text size="sm">Bản này chỉ gửi mỗi key tới đúng địa chỉ bạn đã xác nhận cho key đó. Các key dưới đây chưa có xác nhận nên tạm KHÔNG được gửi đi. Chỉ xác nhận khi bạn chắc key là của nhà đó.</Text>
        {theoNha.map(({ n, so, id }) =>
          n?.goc ? (
            <Row key={id} gap="xs">
              <Button
                size="sm"
                tone="accent"
                onPress={() => void xacNhanTheoNha(n, cho.filter((d) => d.nha === n.id).map((d) => d.id))}
              >
                {`Xác nhận: gửi ${so} key ${n.ten} tới ${n.host}`}
              </Button>
            </Row>
          ) : (
            <Text key={id} size="sm" muted>{`${so} key của nhà «${id}» (nhà không còn hoặc chưa xác nhận địa chỉ): xóa key rồi lưu lại.`}</Text>
          )
        )}
      </Stack>
    </Callout>
  )
}

/** Trình hướng dẫn thêm key 3 bước (DE-XUAT.md §4.1, bước 3 của §6). */
function ThemKey({ khoaKho, dsNha }: { khoaKho: string | null; dsNha: NhaBang[] }) {
  // Chỉ nhà chọn được ở bước 1: nhà tự nhập vừa mất xác nhận (đổi địa chỉ) thì quay về bước 1 (phản biện Opus, NHẸ).
  const nha = nhaChonDuoc(dsNha).find((x) => x.id === read(nhaNhap)) ?? null
  // Nhà đã chọn không còn (nhà tự nhập bị xóa): quay về bước 1.
  const buoc = nha ? read(themBuoc) : 1
  const khoaLoi = khoaKho ? <Callout tone="danger" title="Tạm chưa thêm được key">{chu(khoaKho)}</Callout> : null
  if (buoc === 1) {
    const ds = xepNha(nhaChonDuoc(dsNha))
    const nen = ds.filter((n) => huongDanCua(n.id)?.nenChon)
    const khac = ds.filter((n) => !huongDanCua(n.id)?.nenChon)
    return (
      <Card title="Thêm key — bước 1/3: chọn nơi lấy key">
        <Stack gap="sm">
          {khoaLoi}
          <Text size="sm" muted>Chọn một nhà cung cấp. «Nên chọn» là nhà dễ bắt đầu nhất: miễn phí lâu dài, không cần thẻ ngân hàng (điều kiện do nhà cung cấp quyết, có thể đổi). Trong «Các nhà khác» cũng có nhà miễn phí.</Text>
          {nen.map((n) => (
            <DongNha key={n.id} n={n} />
          ))}
          <Collapsible title={`Các nhà khác (${khac.length})`} open={read(nhaKhacRong)} onChange={(v) => set(nhaKhacRong, v)}>
            <Stack gap="sm">
              {khac.map((n) => (
                <DongNha key={n.id} n={n} />
              ))}
              <Text size="sm" muted>Không thấy nhà bạn cần? Mở thẻ «Nâng cao», mục «Nhà khác (tự nhập)».</Text>
            </Stack>
          </Collapsible>
        </Stack>
      </Card>
    )
  }
  const n = nha!
  const hd = huongDanCua(n.id)
  if (buoc === 2) {
    const cacBuoc = hd?.buoc ?? BUOC_CHUNG
    return (
      <Card title={`Bước 2/3: lấy key trên trang của ${n.ten}`}>
        <Stack gap="xs">
          {khoaLoi}
          {n.ghiChu ? <Text size="sm" tone="warning">{n.ghiChu}</Text> : null}
          {n.tuNhap ? (
            n.linkKey ? <Text size="sm" muted>{`Trang lấy key (anh tự nhập, tự mở): ${n.linkKey}`}</Text> : null
          ) : (
            <Row gap="xs">
              <Button size="sm" icon="open-external" variant="outline" onPress={() => moLink(n.linkKey)}>
                Mở trang lấy key
              </Button>
            </Row>
          )}
          {cacBuoc.map((c, i) => (
            <Text key={i} size="sm">{`${i + 1}. ${c}`}</Text>
          ))}
          <Text size="sm" muted>Chữ trên trang có thể khác đôi chút; không tìm thấy thì bấm «Chọn nhà khác».</Text>
          <Text size="sm" muted>Key giống mật khẩu: không gửi cho ai, chỉ dán vào ô ở bước 3.</Text>
          {/* Mỗi nút một hàng: hai nút chung hàng tràn ngang ở 360 px (ảnh thật 20/12/2026, «Chọn nhà khác» bị cắt). */}
          <Row gap="xs">
            <Button
              size="sm"
              tone="accent"
              onPress={() => {
                roiBuocNhap()
                set(themBuoc, 3)
              }}
            >
              Đã chép key, sang bước dán
            </Button>
          </Row>
          <Row gap="xs">
            <Button
              size="sm"
              variant="ghost"
              onPress={() => {
                roiBuocNhap()
                set(themBuoc, 1)
              }}
            >
              Chọn nhà khác
            </Button>
          </Row>
        </Stack>
      </Card>
    )
  }
  const o = read(khoaNhap)
  const lech = nhaLech(o, n.id, dsNha)
  const kq = read(ketQuaLuu)
  const dang = read(dangLuu)
  // Cloudflare: thiếu Account ID thì chặn nút ngay (không để bấm rồi mới báo lỗi).
  const thieuTk = n.canTaiKhoan && !MAU_TK.test(read(taiKhoanNhap).trim())
  // Fail-closed: key không khớp dương tiền tố của chính nhà này (kể cả nhà tự nhập) thì phải xác nhận nơi nhận trước khi gửi.
  const canXacNhan = !!o.trim() && !lech && !khopTienTo(o.trim(), n.id)
  const chuaXacNhan = canXacNhan && (!n.goc || read(noiNhanXacNhan) !== n.goc)
  // Bản nháp phải gắn đúng nơi nhận đang hiện (dữ liệu nhà tải được); lệch thì không gửi.
  const nhapLech = !!o.trim() && !banNhapKhop(n)
  const tat = !!khoaKho || !o.trim() || !!lech || dang || thieuTk || chuaXacNhan || nhapLech
  return (
    <Card title={`Bước 3/3: dán key ${n.ten}`}>
      <Stack gap="xs">
        {khoaLoi}
        <Text size="sm" muted>
          {n.coDiemKiem === false
            ? `«Kiểm và lưu» cất key trong kho bí mật mã hóa của Orca. Nhà này không có cách kiểm key trước: key chỉ được gửi tới ${n.host} khi dùng. Bảng chỉ hiện 4 ký tự cuối của key.`
            : `«Kiểm và lưu» cất key trong kho bí mật mã hóa của Orca, rồi gửi tới ${n.host} để kiểm. Bảng chỉ hiện 4 ký tự cuối của key.`}
        </Text>
        <Input
          label="Key"
          type="password"
          placeholder="Dán key vào đây"
          value={o}
          maxLength={512}
          onChange={(v) => {
            // Sửa ô là lượt nhập mới: bỏ xác nhận nơi nhận và kết quả cũ (kết quả cũ không nói về key mới), KỂ CẢ khi lượt
            // trước đang chạy (dòng «đang xử lý» riêng theo `dangLuu`; kết quả lượt trước báo ở đầu bảng).
            luotNhap++
            set(khoaNhap, v)
            set(noiNhanXacNhan, '')
            set(ketQuaLuu, null)
            // Bản nháp gắn với nơi nhận đang hiện LÚC DÁN (docs/PHUONG-AN-NOI-NHAN-KEY.md §5); ô trống thì bỏ.
            if (!v) set(banNhap, null)
            else if (!read(banNhap) && !read(chuoiLoi) && n.goc) set(banNhap, noiCua(n))
          }}
        />
        {n.canTaiKhoan ? (
          <Input label="Account ID (32 ký tự hex)" placeholder="32 chữ số và chữ a–f, chép ở trang Workers AI" value={read(taiKhoanNhap)} maxLength={32} onChange={(v) => set(taiKhoanNhap, v)} />
        ) : null}
        {lech ? (
          <Callout tone="warning" title={`Key này của ${lech.ten}. Lưu vào ${lech.ten}?`}>
            <Stack gap="xs">
              <Text size="sm">{`Phần đầu key giống key của ${lech.ten}, không phải của ${n.ten}. Gửi cho ${n.ten} thì key sẽ bị từ chối, nên bảng chưa gửi key đi đâu.`}</Text>
              {/* Nơi nhận MỚI phải hiện trước khi gửi (xác nhận hẹp Codex lần 2, NHẸ: nút chỉ nêu tên nhà, khung còn nêu host cũ). */}
              <Text size="sm">{lech.canTaiKhoan ? `Bấm «Lưu vào ${lech.ten}» để chuyển sang ${lech.ten}: điền Account ID rồi bấm «Kiểm và lưu»; key sẽ được gửi tới ${lech.host}.` : `Bấm «Lưu vào ${lech.ten}»: key sẽ được gửi tới ${lech.host}${lech.coDiemKiem === false ? ' khi dùng' : ' để kiểm'}.`}</Text>
              <Row gap="xs">
                <Button
                  size="sm"
                  tone="accent"
                  disabled={!!khoaKho || dang}
                  onPress={() => {
                    set(nhaNhap, lech.id)
                    // Bản nháp gắn lại với nơi nhận của nhà đích (tiền tố khớp dương của nhà đó; câu trên đã nêu tên nhà).
                    set(banNhap, lech.goc && !read(chuoiLoi) ? noiCua(lech) : null)
                    set(noiNhanXacNhan, '')
                    // Nhà đích cần Account ID: chỉ đổi nhà, để anh điền ô đó rồi tự bấm «Kiểm và lưu».
                    if (!lech.canTaiKhoan && read(banNhap)) void kiemVaLuu()
                  }}
                >
                  {`Lưu vào ${lech.ten}`}
                </Button>
                <Button size="sm" variant="ghost" onPress={roiBuocNhap}>
                  Xóa ô key
                </Button>
              </Row>
            </Stack>
          </Callout>
        ) : null}
        {canXacNhan ? (
          <Callout tone="warning" title={`Gửi key tới ${n.host}?`}>
            <Stack gap="xs">
              <Text size="sm">
                {`Phần đầu key không giống key quen của ${n.ten}${TIEN_TO_NHA[n.id] ? ` (thường bắt đầu bằng ${TIEN_TO_NHA[n.id].join(' hoặc ')})` : ''}. Chỉ gửi khi bạn chắc đây là key của ${n.ten}: key sẽ được gửi tới ${n.host}.`}
              </Text>
              <Checkbox label={`Tôi chắc: gửi key tới ${n.host}`} checked={!!n.goc && read(noiNhanXacNhan) === n.goc} onChange={(v) => set(noiNhanXacNhan, v && n.goc ? n.goc : '')} />
            </Stack>
          </Callout>
        ) : null}
        <Collapsible title="Tùy chọn thêm" open={read(tuyChonMo)} onChange={(v) => set(tuyChonMo, v)}>
          <Stack gap="xs">
            <Input label="Tên gợi nhớ (tùy chọn)" placeholder="Để trống: plugin tự đặt tên" value={read(nhanNhap)} maxLength={32} onChange={(v) => set(nhanNhap, v)} />
            <Input label="Dự án chung hạn mức (tùy chọn)" placeholder="Không rõ thì để trống" value={read(duAnNhap)} maxLength={32} onChange={(v) => set(duAnNhap, v)} />
            <Text size="sm" muted>Chỉ điền (cùng một tên) khi nhiều key thuộc cùng một dự án và dùng chung hạn mức.</Text>
          </Stack>
        </Collapsible>
        <Row gap="xs">
          <Button icon="check" tone="accent" disabled={tat} onPress={kiemVaLuu}>
            Kiểm và lưu
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onPress={() => {
              // Rời bước dán: key nháp bị xóa khỏi bộ nhớ bảng (kiểm mù Codex PR #17, VỪA).
              roiBuocNhap()
              set(themBuoc, 2)
            }}
          >
            Quay lại bước 2
          </Button>
        </Row>
        {dang && !kq ? <Text size="sm" muted>Đang lưu và kiểm key trước đó (có thể tới khoảng một phút): chờ xong rồi bấm.</Text> : null}
        {nhapLech && !dang ? <Text size="sm" tone="warning">Dữ liệu nhà chưa tải được hoặc địa chỉ nhận key vừa đổi: xóa ô key rồi dán lại.</Text> : null}
        {khoaKho ? null : dang ? null : lech ? null : !o.trim() ? <Text size="sm" muted>Nút «Kiểm và lưu» bật khi ô «Key» có chữ: dán key vào ô trên.</Text> : thieuTk ? <Text size="sm" muted>Nút «Kiểm và lưu» bật khi ô «Account ID» đủ 32 ký tự (chữ số và chữ a–f).</Text> : null}
        {kq ? <Callout tone={kq.tone}>{kq.chu}</Callout> : null}
        {kq?.ma ? (
          <Collapsible title="Xem chi tiết" open={read(chiTietLuuMo)} onChange={(v) => set(chiTietLuuMo, v)}>
            <Text size="sm" muted>{`Mã lỗi (để báo khi nhờ hỗ trợ; không phải key): ${kq.ma}`}</Text>
          </Collapsible>
        ) : null}
        {kq?.xong ? (
          <Row gap="xs">
            {kq.dungDuoc ? <Text size="sm">Dùng với OpenCode: mở thẻ «OpenCode».</Text> : null}
            <Button
              size="sm"
              variant="outline"
              icon="add"
              onPress={() => {
                roiBuocNhap()
                set(themBuoc, 1)
              }}
            >
              Thêm key khác
            </Button>
          </Row>
        ) : null}
      </Stack>
    </Card>
  )
}
const chiTietLuuMo = atom(false)
/** Account ID của Cloudflare (cùng mẫu với worker `MAU_TAI_KHOAN`, không phân biệt hoa thường: worker hạ chữ thường). */
const MAU_TK = /^[0-9a-fA-F]{32}$/

/** «Nhà khác…» (5b): thêm nhà kiểu OpenAI tự nhập; key chỉ được gửi sau khi anh xác nhận tên máy nhận key. */
function NhaKhac() {
  const ch = read(chuoiAtom)
  const v = read(nhaKhacNhap)
  const tuNhap = (ch?.nha ?? []).filter((n) => n.tuNhap)
  const doi = (k: 'ten' | 'baseUrl' | 'linkKey', x: string) => set(nhaKhacNhap, { ...v, [k]: x })
  let hostXem: string | null = null
  try {
    hostXem = v.baseUrl.trim() ? new URL(v.baseUrl.trim()).hostname : null
  } catch {}
  return (
    <Stack gap="xs">
      <Stack gap="xs">
        <Text size="sm" muted>Nhà không có trong danh sách mà có cổng kiểu OpenAI: thêm ở đây. Key chỉ được gửi sau khi bạn xác nhận tên máy nhận key.</Text>
        {ch?.loiNhaKhac ? <Callout tone="danger" title="Không đọc được danh sách nhà đã lưu">{chu('nha_khac_doc_loi')}</Callout> : null}
        {tuNhap.map((n) => (
          <Stack gap="xs" key={n.id}>
            <Row gap="xs">
              <Text size="sm">{`${n.ten} — key gửi tới ${n.host}`}</Text>
              {n.daXacNhan ? <Badge tone="success">đã xác nhận</Badge> : <Badge tone="warning">chưa xác nhận: chưa gửi key nào</Badge>}
              <Button size="sm" tone="danger" variant="ghost" onPress={() => lenh(yeuCau('nha.xoa', { id: n.id }), 'Đã xóa nhà.')}>
                Xóa nhà
              </Button>
            </Row>
            {!n.daXacNhan ? (
              <Callout tone="warning" title={`Gửi key tới ${n.host}?`}>
                <Stack gap="xs">
                  {n.urlDaXacNhan && n.urlDaXacNhan !== n.baseUrl ? (
                    <Text size="sm" tone="danger">{`Địa chỉ đã ĐỔI sau khi bạn xác nhận: trước là ${n.urlDaXacNhan}, nay là ${n.baseUrl}. Key đã lưu vẫn chỉ gửi tới địa chỉ cũ nên đang bị khóa; xác nhận địa chỉ mới thì phải lưu lại key.`}</Text>
                  ) : null}
                  <Text size="sm">{`Mọi key bạn thêm cho «${n.ten}» sẽ được gửi (header Authorization) tới đúng địa chỉ ${n.baseUrl}, cùng toàn bộ prompt. Chỉ xác nhận nếu bạn tin tên miền ${n.host}.`}</Text>
                  <Button size="sm" tone="danger" onPress={() => xacNhanNha(n.id, n.baseUrl ?? '')}>
                    {`Xác nhận gửi key tới ${n.host}`}
                  </Button>
                </Stack>
              </Callout>
            ) : null}
          </Stack>
        ))}
        {read(nhaKhacMo) ? (
          <Stack gap="xs">
            <Input label="Tên nhà" value={v.ten} maxLength={40} onChange={(x) => doi('ten', x)} />
            <Input label="URL gốc kiểu OpenAI (https://…/v1)" value={v.baseUrl} maxLength={200} onChange={(x) => doi('baseUrl', x)} />
            <Input label="Link trang lấy key (tùy chọn)" value={v.linkKey} maxLength={300} onChange={(x) => doi('linkKey', x)} />
            {hostXem ? <Text size="sm" tone="warning">{`Key sẽ gửi tới: ${hostXem} (sau khi anh xác nhận ở bước sau)`}</Text> : null}
            <Row gap="xs">
              <Button
                size="sm"
                onPress={async () => {
                  const kq = await yeuCau('nha.them', { ten: v.ten, baseUrl: v.baseUrl, linkKey: v.linkKey || undefined }).catch(() => ({ ok: false, ma: 'loi_noi_bo' }))
                  const boBot = kq.ok && kq.ma === 'link_bo_bot' ? ' Link lấy key đã bỏ phần sau «?» hoặc «#» (phần đó có thể chứa mã bí mật).' : ''
                  set(thongBao, kq.ok ? { tone: 'warning', chu: `Đã thêm nhà. Xác nhận địa chỉ nhận key trước khi dùng.${boBot}` } : { tone: 'danger', chu: chu(kq.ma) })
                  if (kq.ok) {
                    set(nhaKhacNhap, { ten: '', baseUrl: '', linkKey: '' })
                    set(nhaKhacMo, false)
                  }
                  await tai()
                }}
              >
                Thêm nhà
              </Button>
              <Button size="sm" variant="ghost" onPress={() => set(nhaKhacMo, false)}>
                Thôi
              </Button>
            </Row>
          </Stack>
        ) : (
          <Button size="sm" variant="outline" icon="add" onPress={() => set(nhaKhacMo, true)}>
            Nhà khác…
          </Button>
        )}
      </Stack>
    </Stack>
  )
}

function TabKey() {
  const k = read(keysAtom)
  const ch = read(chuoiAtom)
  const xoaCho = read(xoaChoAtom)
  if (!k) return <Text muted>Đang tải…</Text>
  // Đã có key thì danh sách key đứng ngay dưới câu tổng: trạng thái trước, biểu mẫu thêm key sau (ảnh thật 360 px:
  // khung key đầu tiên nằm dưới ~900 px biểu mẫu, ngoài màn đầu).
  const dsKey = k.keys.map((d) => {
      const m = mauKey(d)
      const nha = ch?.nha.find((n) => n.id === d.nha)?.ten ?? d.nha
      // Mất key hay khóa gửi: «Xóa» là việc chính, để ngoài; còn lại nằm trong «Xem chi tiết».
      // Đỏ (trừ nhà chưa xác nhận: việc cần làm là xác nhận, không phải xóa) và đang chờ xóa: «Xóa» để ngoài.
      const xoaNgoai = (m.nhom === 'do' && d.khoaGui !== 'nha_chua_xac_nhan') || !!d.choXoa
      const nhaObj = ch?.nha.find((n) => n.id === d.nha)
      const linkNha = nhaObj?.linkKey
      // Nhà tự nhập: link chỉ hiện dạng chữ, không có nút mở (cùng luật ThongTinNha; kiểm mù PR #12, VỪA).
      const moTrang = m.nhom === 'do' && !d.matKhoa && !d.khoaGui && !!linkNha && !nhaObj?.tuNhap
      const nutXoa = (
        <Row gap="xs">
          {xoaCho === d.id ? (
            <Row gap="xs">
              <Button
                size="sm"
                tone="danger"
                onPress={async () => {
                  set(xoaChoAtom, null)
                  const kq = await yeuCau('key.xoa', { id: d.id }).catch(() => ({ ok: false, ma: 'loi_noi_bo' }))
                  if (kq.ok) {
                    // Báo ở đầu bảng (danh sách key ở đầu thẻ; trình hướng dẫn thêm key có thể khuất ở 360 px) và bỏ câu
                    // «Đã lưu key…» cũ để không nói sai (kiểm mù NHẸ 4, PR #12).
                    set(thongBao, { tone: 'success', chu: `Đã xóa key ${d.nhan}.` })
                    set(ketQuaLuu, null)
                    const { [d.id]: _bo, ...con } = read(kqDong)
                    set(kqDong, con)
                    const { [d.id]: _mo, ...conMo } = read(chiTietMo)
                    set(chiTietMo, conMo)
                  } else set(kqDong, { ...read(kqDong), [d.id]: { tone: 'danger', chu: chu(kq.ma) } })
                  await tai()
                }}
              >
                Xác nhận xóa
              </Button>
              <Button size="sm" variant="ghost" onPress={() => set(xoaChoAtom, null)}>
                Thôi
              </Button>
            </Row>
          ) : (
            <Button size="sm" tone="danger" variant="ghost" onPress={() => set(xoaChoAtom, d.id)}>
              Xóa
            </Button>
          )}
        </Row>
      )
      return (
        <Card key={d.id} title={`${d.nhan} ${d.che}`} description={nha}>
          <Stack gap="xs">
            <Row gap="xs">
              <Badge tone={m.tone}>{m.chu}</Badge>
            </Row>
            {m.them ? (
              <Text size="sm" tone={m.tone === 'neutral' ? undefined : m.tone}>
                {m.them}
              </Text>
            ) : null}
            <Row gap="xs">
              {moTrang ? (
                <Button size="sm" tone="accent" icon="open-external" onPress={() => moLink(linkNha!)}>
                  {d.nghiVi === 'nha_402' ? 'Mở trang của nhà cung cấp' : 'Mở trang lấy key'}
                </Button>
              ) : m.nhom === 'do' && !d.matKhoa && !d.khoaGui && linkNha && nhaObj?.tuNhap ? (
                // Nhà tự nhập: không nút mở, nhưng vẫn chỉ đường tới trang (cùng chữ với ThongTinNha).
                <Text size="sm" muted>{`Trang lấy key (anh tự nhập, tự mở): ${linkNha}`}</Text>
              ) : null}
              {m.nhom === 'xam' && !d.choXoa ? (
                <Button size="sm" variant="outline" onPress={() => lenhDong(d.id, yeuCau('key.bat', { id: d.id, bat: true }), 'Đã bật.')}>
                  Bật lại
                </Button>
              ) : null}
              {/* Key chờ xóa / mất trong kho: «Thử key» chắc chắn báo lỗi «Không còn mục này», không mời bấm. */}
              {d.choXoa || d.matKhoa ? null : (
                // Đang chờ kích hoạt: worker tự kiểm lại; không mời bấm lặp.
                <Button size="sm" variant="outline" disabled={!!d.choKichHoat || !!read(thuKq)[d.id]?.dang} onPress={() => thuKey(d.id)}>
                  Thử key
                </Button>
              )}
            </Row>
            {/* Nhãn «CHỜ KÍCH HOẠT» chỉ khi key VẪN đang chờ: lượt kiểm lại của worker xong thì khung key nói kết quả. */}
            {read(thuKq)[d.id] && !(read(thuKq)[d.id].choKH && !d.choKichHoat) ? <NhanThu t={read(thuKq)[d.id]} /> : null}
            {xoaNgoai ? nutXoa : null}
            <Collapsible title={`Xem chi tiết — ${d.nhan} ${d.che}`} open={!!read(chiTietMo)[d.id]} onChange={(v) => set(chiTietMo, { ...read(chiTietMo), [d.id]: v })}>
              <Stack gap="xs">
                {m.chiTiet ? <Text size="sm">{m.chiTiet}</Text> : null}
                <Text size="sm" muted>{`Đã dùng hạn mức: ${d.phanTram === null ? 'nhà này không cho biết' : `${d.phanTram}%`}. Số lần hết lượt tạm thời hôm nay (mã 429): ${d.so429}.`}</Text>
                {d.maLoi && !d.nghiVi ? <Text size="sm" muted>{`Lỗi gần nhất: ${chu(d.maLoi)}`}</Text> : null}
                {d.choXoa || m.nhom === 'xam' ? null : (
                  <Row gap="xs">
                    <Button size="sm" variant="outline" onPress={() => lenhDong(d.id, yeuCau('key.bat', { id: d.id, bat: !d.bat }), d.bat ? 'Đã tạm tắt.' : 'Đã bật.')}>
                      {d.bat ? 'Tạm tắt' : 'Bật'}
                    </Button>
                  </Row>
                )}
                <Input
                  label={`Giới hạn lượt/ngày ${d.nhan}`}
                  placeholder={d.gioiHanNgay ? String(d.gioiHanNgay) : 'để trống: không giới hạn'}
                  value={read(gioiHanNhap)[d.id] ?? ''}
                  maxLength={7}
                  onChange={(x) => set(gioiHanNhap, { ...read(gioiHanNhap), [d.id]: x })}
                />
                <Row gap="xs">
                  <Button
                    size="sm"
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
                </Row>
                {xoaNgoai ? null : nutXoa}
              </Stack>
            </Collapsible>
            {read(kqDong)[d.id] ? (
              <Text size="sm" tone={read(kqDong)[d.id].tone === 'success' ? 'success' : 'danger'}>
                {read(kqDong)[d.id].chu}
              </Text>
            ) : null}
          </Stack>
        </Card>
      )
    })
  return (
    <Stack gap="sm">
      <XacNhanKeyCu keys={k.keys} dsNha={ch?.nha ?? []} />
      {dsKey}
      {k.keys.length === 0 ? <EmptyState title="Chưa có key" description="Làm theo 3 bước bên dưới: chọn nhà, lấy key trên trang của họ, dán key." icon="plug" /> : null}
      <ThemKey khoaKho={k.khoa} dsNha={ch?.nha ?? []} />
      {k.keys.length > 0 ? <Text size="sm" muted>Có key dùng được rồi thì dùng với OpenCode: mở thẻ «OpenCode».</Text> : null}
    </Stack>
  )
}

/** Điều kiện dùng của model đề xuất (tín dụng có hạn…) kèm ngày kiểm, hiện ngay cạnh công tắc (kiểm mù PR #8, VỪA). */
export function dieuKienModel(dich: string): string {
  const m = MODEL_DE_XUAT.find((x) => x.dich === dich)
  if (!m?.dieuKien) return ''
  return ` — ${m.coTheTinhPhi ? 'CÓ THỂ TÍNH PHÍ, không tự bật: ' : ''}${m.dieuKien} (kiểm ${m.kiemNgay ?? '?'})`
}

function TabChuoi() {
  const ch = read(chuoiAtom)
  if (!ch) return <Text muted>Đang tải…</Text>
  const trungGian = new Set(ch.nha.filter((n) => n.trungGian).map((n) => n.id))
  return (
    <Stack gap="sm">
      <Text size="sm">Chuỗi là danh sách model xếp thứ tự: model đứng trước hết lượt hay lỗi thì dùng model kế tiếp. Trong OpenCode chọn «chuoi:tên».</Text>
      <Text size="sm" muted>
        Chương trình gọi AI phải ghi rõ «nhà/model» hoặc «chuoi:tên». Tên model lạ bị từ chối; không có «auto».
      </Text>
      <Text size="sm">
        Chuỗi gợi ý có sẵn: «chuoi:mac-dinh» (các model miễn phí của OpenRouter), «chuoi:viet-ma» (viết mã), «chuoi:tieng-viet» (trả lời tiếng Việt), «chuoi:doc-dai» (đọc tài liệu dài). Thứ tự là thứ tự xoay; sửa bằng nút «Lên», «Bỏ», «Thêm vào chuỗi». «Cho sang nhà khác khi lỗi» mặc định tắt: chuỗi chỉ gọi nhà của model đứng đầu, không gửi hội thoại sang nhà khác.
      </Text>
      {ch.models.map((m) => (
        <Switch
          key={m.dich}
          label={`${m.dich}${trungGian.has(m.dich.split('/')[0]) ? ' (trung gian: chuyển prompt cho bên thứ ba)' : ''}${dieuKienModel(m.dich)}`}
          checked={m.bat}
          onChange={(b) => lenh(yeuCau('model.dat', { dich: m.dich, bat: b }), 'Đã lưu.')}
        />
      ))}
      <Row gap="xs">
        <Input label="Thêm model (nhà/model)" value={read(modelNhap)} maxLength={140} onChange={(v) => set(modelNhap, v)} />
        <Button
          size="sm"
          onPress={async () => {
            const d = read(modelNhap)
            // Chỉ xóa ô khi thêm được: lỗi thì chữ còn đó để sửa.
            if ((await lenh(yeuCau('model.dat', { dich: d, bat: true }), 'Đã thêm model.')) && read(modelNhap) === d) set(modelNhap, '')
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
                  <Button size="sm" variant="ghost" disabled={i === 0} onPress={() => datChuoi(ten, [...c.dich.slice(0, i - 1), d, c.dich[i - 1], ...c.dich.slice(i + 1)], c.nhomDuPhong, 'Đã đổi thứ tự.')}>
                    Lên
                  </Button>
                  <Button size="sm" variant="ghost" tone="danger" disabled={c.dich.length === 1} onPress={() => datChuoi(ten, c.dich.filter((x) => x !== d), c.nhomDuPhong, 'Đã bỏ khỏi chuỗi.')}>
                    Bỏ
                  </Button>
                </Row>
              ))}
              {conLai.length ? (
                <Row gap="xs">
                  <Select label={`Thêm model vào chuoi:${ten}`} value={chonHopLe(read(themDichNhap)[ten], conLai)} options={conLai} onChange={(v) => set(themDichNhap, { ...read(themDichNhap), [ten]: v })} />
                  <Button size="sm" onPress={() => datChuoi(ten, [...c.dich, chonHopLe(read(themDichNhap)[ten], conLai)], c.nhomDuPhong, 'Đã thêm vào chuỗi.')}>
                    Thêm vào chuỗi
                  </Button>
                </Row>
              ) : null}
              <Switch
                label="Cho sang nhà khác khi lỗi"
                checked={c.nhomDuPhong !== null}
                onChange={(b) => datChuoi(ten, c.dich, b ? nhaTrongChuoi : null, b ? 'Đã cho sang nhà khác.' : 'Đã tắt sang nhà khác.')}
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

/** Chỉ tên máy của link: link dài không xuống dòng được, làm thẻ tràn ngang ở khung hẹp. */
function tenMay(url: string): string {
  try {
    return new URL(url).hostname
  } catch {
    return 'không rõ'
  }
}

const MAU_TONE: Record<string, Tone> = { do: 'danger', vang: 'warning', xanh: 'success' }

/** Bảng «API miễn phí / khuyến mại» (Muse nghiên cứu, có ngày kiểm và link nguồn). Dữ liệu cũ quá 14 ngày: «cần cập nhật». */
function BangApiMienPhi({ now, loc, bat }: { now: number; loc: TrangThaiLoc; bat: boolean }) {
  const cu = KM_DU_LIEU.filter((m) => canCapNhat(m.checked_at, now)).length
  // Bảng hiện cả khi tắt tải tin (bước 2), mà link ngoài trang chính chủ chỉ mở được khi danh sách theo dõi đã xác minh:
  // nói trước trên bảng và khóa nút sẽ bị từ chối (phản biện bước 2, VỪA). Lúc bấm, moLink vẫn xét lại.
  // Cùng điều kiện với xepMau (km-loc.ts): danh sách theo dõi lỗi/chưa có, HOẶC danh sách trang xấu chưa xác minh (chưa
  // có bản tốt, lần tải gần nhất bị bỏ, bản tốt quá 7 ngày) — kiểm mù PR #16, VỪA.
  const chuaXacMinh = !!loc.watchLoi || !loc.watch || !daXacMinh(loc, now)
  const taiBo = !!loc.lanTai && !loc.lanTai.ok
  return (
    <Stack gap="xs">
      <Text size="sm" muted>
        {`Nhà cho dùng AI miễn phí hoặc tặng tín dụng (${KM_DU_LIEU.length} nhà), tra trên web, ngày kiểm ghi ở từng nhà. Số liệu có thể đã đổi: ${chuaXacMinh ? 'xem lại trang nguồn khi mở được link, trước khi đăng ký.' : 'bấm «Nguồn» xem lại trước khi đăng ký.'}`}
      </Text>
      {chuaXacMinh ? (
        <Callout tone="neutral" title="Một số link chưa mở được">
          {`Link không phải trang chính chủ (phần lớn nút «Nguồn», vài nút «Đăng ký») chỉ mở được sau khi plugin tải được danh sách trang xấu${taiBo ? ' (lần tải gần nhất bị bỏ)' : ''}: ${bat ? 'bấm «Kiểm ngay» ở thẻ «Nâng cao», mục «Tin khuyến mại và chặn tên miền».' : 'bật công tắc «Tải tin khuyến mại» trong Cài đặt của plugin.'}`}
        </Callout>
      ) : null}
      {cu ? <Callout tone="warning" title="Cần cập nhật">{`${cu}/${KM_DU_LIEU.length} mục kiểm đã quá ${KM_CU_SAU_NGAY} ngày: số liệu có thể đã đổi.`}</Callout> : null}
      {KM_DU_LIEU.map((m) => {
        const tuoi = tuoiNgay(m.checked_at, now)
        const canCN = canCapNhat(m.checked_at, now)
        const nguon = xepMau(m.source_url, loc, now)
        const dangKy = xepMau(m.signup_url, loc, now)
        const khoa = [!nguon.moDuoc ? `«Nguồn»: ${chu(nguon.lyDo)}` : '', !dangKy.moDuoc ? `«Đăng ký»: ${chu(dangKy.lyDo)}` : ''].filter(Boolean)
        return (
          <Card key={m.provider} title={m.provider} description={`${LOAI_KM_CHU[loaiHienThi(m, now)] ?? m.kind} · kiểm ${m.checked_at}${canCN ? ' · cần cập nhật' : tuoi !== null ? ` (${tuoi} ngày trước)` : ''}`}>
            <Stack gap="xs">
              <Text size="sm">{m.limits}</Text>
              {m.best_models.length ? <Text size="sm" muted>{`Model: ${m.best_models.join(', ')}`}</Text> : null}
              <Text size="sm" muted>{`Đăng ký: ${m.signup_requirements}`}</Text>
              {m.expires ? <Text size="sm" muted>{`Hạn: ${m.expires}`}</Text> : null}
              {canCN ? <Badge tone="warning">cần cập nhật</Badge> : null}
              <Row gap="xs">
                <Button size="sm" icon="open-external" variant="outline" disabled={!nguon.moDuoc} onPress={() => moLink(m.source_url)}>
                  Nguồn
                </Button>
                <Button size="sm" icon="open-external" variant="ghost" disabled={!dangKy.moDuoc} onPress={() => moLink(m.signup_url)}>
                  Đăng ký
                </Button>
              </Row>
              <Text size="sm" muted>{`Nguồn ở: ${tenMay(m.source_url)}`}</Text>
              {khoa.length ? <Text size="sm" muted>{`Chưa mở được ${khoa.join('; ')}.`}</Text> : null}
            </Stack>
          </Card>
        )
      })}
    </Stack>
  )
}

/** Mục «Tin khuyến mại và chặn tên miền» của «Nâng cao» (§5.6): nút tải tin, nhận bản mới, gỡ chặn. */
function MucTin() {
  const km = read(kmAtom)
  const loc = read(locAtom) ?? trangThaiLocRong()
  if (!km) return <Text muted>Đang tải…</Text>
  return (
    <Stack gap="sm">
      {!km.bat ? <Text size="sm" muted>Công tắc «Tải tin khuyến mại» đang tắt (Cài đặt của plugin). Tắt thì không có lệnh gọi mạng nào cho mục này.</Text> : null}
      {loc.lanTai && !loc.lanTai.ok ? <Callout tone="warning">Lần tải blocklist gần nhất bị bỏ ({chu(loc.lanTai.lyDo)}); chỉ mở link nhà chính chủ.</Callout> : null}
      <Row gap="sm">
        <Button icon="refresh" disabled={!km.bat} onPress={() => lenh(yeuCau('km.kiem', {}), 'Đã kiểm.')}>
          Kiểm ngay
        </Button>
        <Button variant="outline" disabled={!km.bat} onPress={() => lenh(yeuCau('km.kiem', { ep: true }), 'Đã nhận bản mới (vẫn giữ chặn cũ).')}>
          Nhận bản mới
        </Button>
      </Row>
      <Text size="sm" muted>«Kiểm ngay»: tải tin và danh sách trang xấu mới nhất. «Nhận bản mới»: chỉ khi lần tải báo bị bỏ mà bạn vẫn muốn nhận. «Gỡ chặn»: chỉ khi chắc một tên miền bị chặn nhầm.</Text>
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
    </Stack>
  )
}

/** Thẻ «Miễn phí» (bước 2): bảng dữ liệu khuyến mại đang có (đóng gói trong mã, không gọi mạng) và tin từ mạng
 *  trong khung thu gọn cuối thẻ. Bảng hiện cả khi công tắc tải tin tắt: công tắc chỉ quyết việc TẢI tin. */
function TabKhuyenMai() {
  const km = read(kmAtom)
  const loc = read(locAtom) ?? trangThaiLocRong()
  const now = dongHoBang.now()
  return (
    <Stack gap="sm">
      <BangApiMienPhi now={now} loc={loc} bat={!!km?.bat} />
      <Collapsible title="Tin khuyến mại mới từ mạng" description="Chưa kiểm, chỉ để tham khảo" open={read(tinMo)} onChange={(v) => set(tinMo, v)}>
        <Stack gap="xs">
          {!km ? <Text muted>Đang tải…</Text> : null}
          {km && !km.bat ? <Text size="sm" muted>Công tắc «Tải tin khuyến mại» đang tắt (Cài đặt của plugin): plugin không tải tin mới. Bật công tắc đó nếu muốn xem.</Text> : null}
          {km && km.bat && km.tin.length === 0 ? <EmptyState title="Chưa có tin" icon="star" /> : null}
          {(km?.tin ?? []).map((t) => {
            const x = t.link ? xepMau(t.link, loc, now) : null
            return (
              <Card key={t.id} title={t.tieuDe} description={`${t.nguon} · chưa kiểm`}>
                <Stack gap="xs">
                  {t.tenMien.length ? <Text size="sm" muted>Tên miền nhắc trong mô tả (chỉ là chữ): {t.tenMien.join(', ')}</Text> : null}
                  {/* Dòng riêng, tự xuống dòng: để chung hàng với nút thì thẻ tràn ngang ở khung hẹp. */}
                  {x ? <Text size="sm" tone={MAU_TONE[x.mau]}>{`${x.host ?? ''} · ${chu(x.lyDo)}`}</Text> : null}
                  <Row gap="xs">
                    {t.link ? (
                      <Button size="sm" icon="open-external" variant="outline" onPress={() => moLink(t.link!)}>
                        Mở trang
                      </Button>
                    ) : null}
                    {!t.daXem ? (
                      <Button size="sm" variant="ghost" onPress={() => lenh(yeuCau('km.daXem', { id: t.id }), 'Đã đánh dấu.')}>
                        Đã xem
                      </Button>
                    ) : null}
                  </Row>
                </Stack>
              </Card>
            )
          })}
          <Text size="sm" muted>Tải tin, nhận bản mới, gỡ chặn tên miền: thẻ «Nâng cao», mục «Tin khuyến mại và chặn tên miền».</Text>
        </Stack>
      </Collapsible>
    </Stack>
  )
}

/** Thẻ «Nâng cao» (§4.4): mọi phần kỹ thuật, mỗi phần một khung thu gọn. */
function TabNangCao() {
  const mo = read(ncMo)
  const muc = (id: keyof typeof MUC_NANG_CAO, moTa: string, noiDung: unknown) => (
    <Collapsible key={id} title={MUC_NANG_CAO[id]} description={moTa} open={!!mo[id]} onChange={(v) => set(ncMo, { ...read(ncMo), [id]: v })}>
      {noiDung as any}
    </Collapsible>
  )
  return (
    <Stack gap="sm">
      <Text size="sm" muted>Bình thường bạn không cần mở thẻ này: plugin đã đặt sẵn mặc định an toàn.</Text>
      {muc('cong', 'Cổng, token nội bộ, ngân sách lượt/ngày', <TabCong />)}
      {muc('chuoi', 'Model nào dùng trước, có cho sang nhà khác khi lỗi', <TabChuoi />)}
      {muc('nhaKhac', 'Thêm nhà có cổng kiểu OpenAI', <NhaKhac />)}
      {muc('tin', 'Tải tin, nhận bản mới, gỡ chặn', <MucTin />)}
    </Stack>
  )
}

export default function Panel() {
  const tb = read(thongBao)
  // Câu tổng luôn ở đầu bảng, trên thanh thẻ (DE-XUAT.md §3).
  const tong = cauTong(read(keysAtom), read(congAtom))
  // Giá trị cũ không còn là thẻ (vd. «cong», «chuoi» trước bước 2): mở thẻ đầu.
  const dau = read(theMoDau)
  const theDau = CAC_THE.some((t) => t.value === dau) ? dau : 'key'
  return (
    <Stack gap="md">
      {tong ? (
        <Callout tone={tong.tone} title={tong.cau}>
          {tong.phu ?? ''}
        </Callout>
      ) : null}
      {tb ? <Callout tone={tb.tone}>{tb.chu}</Callout> : null}
      <Tabs label="Key API" defaultValue={theDau}>
        <Tab value="key" label={CAC_THE[0].label}>
          <TabKey />
        </Tab>
        <Tab value="km" label={CAC_THE[1].label}>
          <TabKhuyenMai />
        </Tab>
        <Tab value="opencode" label={CAC_THE[2].label}>
          <TabOpenCode />
        </Tab>
        <Tab value="nang-cao" label={CAC_THE[3].label}>
          <TabNangCao />
        </Tab>
      </Tabs>
    </Stack>
  )
}
