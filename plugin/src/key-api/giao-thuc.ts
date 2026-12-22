// Hợp đồng bảng «Key API» ↔ worker. Không có trường nào mang key đầy đủ hay token.
import type { IdNha } from './nha-cung-cap'
import type { Tin } from './khuyen-mai'
import type { TrangThaiLoc } from './km-loc'
export {}

export type DongKey = {
  id: string
  nha: IdNha
  nhan: string
  /** `…abcd` hoặc `****`. */
  che: string
  bat: boolean
  duAn?: string
  gioiHanNgay?: number
  them: number
  choXoa?: boolean
  /** Kho bí mật không đọc được key này (mất hoặc đọc lỗi): plugin không nhận chữ mới tới khi anh xóa nó. */
  matKhoa: boolean
  phanTram: number | null
  so429: number
  luot: number
  maLoi: string | null
  nghiDen: number | null
  cham90: boolean
  /** Đang nghỉ cả key vì lỗi nào (`key_hong`, `nha_402`; `vua_duoc`: bị từ chối nhưng lượt khác vừa gọi được);
   *  null: không (hay nghỉ vì hạn mức). */
  nghiVi: string | null
  /** Model riêng đang nghỉ vì bị cấm với key này: số lượng và giờ dùng lại sớm nhất. */
  nghiModel: { so: number; den: number } | null
  nghiModel402?: { so: number; den: number } | null
  hetMoiModel402?: boolean
  /** Không model nào chắc gọi được vì 402 nhưng chưa tới mức đỏ: hiện vàng «chờ thử lại». */
  choModel402?: boolean
  /** Giờ sớm nhất có model ĐANG BẬT hết nghỉ vì 402; null: có model thử lại được ngay. */
  den402?: number | null
  /** Nhà đã xác thực key này ít nhất một lần («Thử key» đạt hay một lượt gọi thành công). Không có trường (dữ liệu cũ, bảng
   *  thử): coi như đã kiểm. */
  daKiem?: boolean
  /** Nhà có điểm kiểm key: chỉ khi đó «Thử key» mới gỡ được nghỉ vì bị từ chối. */
  thuDuoc: boolean
  /** Vì sao key KHÔNG được gửi đi (ghim trong kho bí mật lệch cấu hình); null: không bị khóa vì ghim. */
  khoaGui: 'chua_ghim' | 'ghim_hong' | 'ghim_lech_nha' | 'chua_xac_nhan_noi_nhan' | 'noi_nhan_doi' | 'nha_chua_xac_nhan' | 'url_doi' | 'tien_to_lech' | 'nha_khong_co' | 'thieu_tai_khoan' | null
}
/** `maToken`: chỉ ở `key.them` khi key đã lưu mà chưa tạo được token nội bộ cho cổng. `id`: chỉ ở `key.them` thành công,
 *  mã dòng key vừa lưu (ngẫu nhiên, không phải key). */
export type KetQua = { ok: boolean; ma?: string; maToken?: string; id?: string; so?: number; boQua?: number; loiGhi?: number }
/** Một nhà cung cấp trên bảng (có sẵn hay anh tự nhập). */
export type NhaBang = {
  id: IdNha
  ten: string
  trungGian: boolean
  linkKey: string
  ghiChu: string | null
  tuNhap: boolean
  /** Nhà tự nhập: anh đã xác nhận tên máy nhận key. Chưa thì không key nào được gửi tới đó. */
  daXacNhan: boolean
  /** Tên máy sẽ nhận key. */
  host: string
  /** Nơi nhận key (origin `https://host[:port]`) theo cấu hình hiện hành: bảng gắn bản nháp với chuỗi này. */
  goc: string | null
  /** Nhà tự nhập: URL đầy đủ sẽ nhận key (bảng gửi lại đúng chuỗi này khi xác nhận). Nhà có sẵn: null. */
  baseUrl: string | null
  /** Nhà tự nhập: URL anh đã xác nhận (kho bí mật); khác `baseUrl` = cấu hình đã đổi sau khi xác nhận. */
  urlDaXacNhan: string | null
  /** Mỗi key cần mã tài khoản (Cloudflare). */
  canTaiKhoan: boolean
  /** Nhà có điểm kiểm key cần xác thực: «Kiểm và lưu» gửi key đi kiểm ngay. Không: key chỉ được gửi khi dùng. */
  coDiemKiem?: boolean
}
export type ChuoiBang = { dich: string[]; nhomDuPhong: IdNha[] | null }
export type TrangThaiCong = {
  /** null: kho đạt bảo vệ; khác: lý do khóa ghi key và không khởi động cổng. */
  khoa: string | null
  dangNghe: boolean
  diaChi: string | null
  loi: string | null
  coToken: boolean
  /** Cổng ghi trong Cài đặt của plugin (cổng sẽ nghe khi chạy). */
  congCaiDat: number
  /** Đường dẫn goi_cong.py theo chỗ plugin đang chạy; null: không thấy tệp đó. */
  goiCong: string | null
  luotHomNay: number
  nganSach: { key: number; nha: number; tong: number }
  conTong: number
}

declare module 'orca' {
  interface PluginRequests {
    'key.ds': { output: { khoa: string | null; keys: DongKey[] } }
    'key.them': { input: { nha: string; nhan: string; khoa: string; duAn?: string; gioiHanNgay?: number; taiKhoan?: string; noiNhan?: string; urlNhan?: string; xacNhanKey?: string }; output: KetQua }
    'key.xacNhanNoiNhan': { input: { nha: string; noiNhan: string; urlNhan?: string; ids: string[] }; output: KetQua }
    'key.xoa': { input: { id: string }; output: KetQua }
    'key.gioiHan': { input: { id: string; gioiHanNgay: number | null }; output: KetQua }
    'key.bat': { input: { id: string; bat: boolean }; output: KetQua }
    'key.thu': { input: { id: string }; output: KetQua }
    'chuoi.ds': { output: { models: { dich: string; bat: boolean }[]; chuoi: Record<string, ChuoiBang>; nha: NhaBang[]; loiNhaKhac: boolean } }
    'nha.them': { input: { ten: string; baseUrl: string; linkKey?: string }; output: KetQua }
    'nha.xacNhan': { input: { id: string; url: string }; output: KetQua }
    'nha.xoa': { input: { id: string }; output: KetQua }
    'chuoi.dat': { input: { ten: string; dich: string[]; nhomDuPhong: string[] | null }; output: KetQua }
    'model.dat': { input: { dich: string; bat: boolean }; output: KetQua }
    'huongDan.chep': { input: { muc: string }; output: KetQua }
    'cong.trangThai': { output: TrangThaiCong }
    'cong.doiToken': { output: KetQua }
    'cong.thuHoi': { output: KetQua }
    'cong.nganSach': { input: { key: number; nha: number; tong: number }; output: KetQua }
    'km.ds': { output: { bat: boolean; tin: Tin[]; loc: TrangThaiLoc } }
    'km.bat': { input: { bat: boolean }; output: KetQua & { bat?: boolean; soTinMoi?: number; luc?: number; locOk?: boolean; locLyDo?: string | null } }
    'km.kiem': { input: { ep?: boolean }; output: KetQua & { soTinMoi?: number } }
    'km.daXem': { input: { id: string }; output: KetQua }
    'km.goChan': { input: { domain: string }; output: KetQua }
  }
  interface PluginPanelEvents {
    /** Worker báo dữ liệu Key API đổi; bảng hỏi lại. */
    'keyApi.doi': { luc: number }
  }
}
