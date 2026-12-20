// Từ công khai (NGUYEN-NHAN-GOC.md §3): tên trường cố định, mã do mã tự đặt, mã nhà cung cấp, tên model mồi,
// tiền tố key công khai. Mảnh của bí mật nằm TRỌN trong một từ ở đây không phải bí mật (ai cũng đọc được từ
// mã nguồn), nên không đưa vào so khớp: nhờ vậy tên trường `gioiHanNgay` hay mã `khong_ro_ket_qua` không bao giờ
// bị coi là «dính key» (Codex lần 4, VỪA 6). Thiếu một từ ở đây chỉ làm từ chối nhầm, không làm lọt.
// Phép kiểm `tu-cong-khai` trong diem-ra.test.ts đối chiếu bảng mã của cong.ts và mọi tên trường thấy trong storage.
import { DS_NHA, MODEL_MOI } from './nha-cung-cap'

const TRUONG = [
  // storage keyApi.*
  'id', 'nha', 'nhan', 'duoi', 'bat', 'duAn', 'gioiHanNgay', 'them', 'choXoa', 'dich', 'nhomDuPhong', 'key', 'tong',
  'banTot', 'luc', 'domains', 'tungChan', 'roi', 'goChan', 'watch', 'muc', 'checkedOn', 'lanTai', 'ok', 'lyDo',
  'watchLoi', 'nguon', 'tieuDe', 'link', 'tenMien', 'daXem', 'claw', 'free', 'web', 'ngay', 'theoNha', 'keys',
  'nghi', 'hanMucNhom', 'lanLoi', 'lan', 'luot', 'so429', 'maLoi', 'nghiDen', 'hanMuc', 'ten', 'limit', 'remaining', 'datLaiLuc',
  'den', 'ma', 'taiKhoan', 'baseUrl', 'linkKey', 'daXacNhan',
  // phản hồi bảng
  'khoa', 'che', 'phanTram', 'cham90', 'dangNghe', 'diaChi', 'loi', 'coToken', 'luotHomNay', 'nganSach', 'conTong',
  'models', 'chuoi', 'tin', 'loc', 'soTinMoi', 'trungGian', 'linkKey', 'matKhoa',
  'ghiChu', 'tuNhap', 'host', 'canTaiKhoan', 'kiemDat', 'daKiem', 'coDiemKiem', 'noiNhan', 'chacSai', 'thuDuoc', 'goc', 'urlNhan', 'choKichHoat', 'so', 'boQua', 'loiGhi', 'conMs', 'luotCho', 'ids', 'choLuot', 'choConMs',
  // phản hồi HTTP
  'object', 'created', 'model', 'choices', 'index', 'message', 'delta', 'role', 'content', 'tool_calls', 'type',
  'function', 'name', 'arguments', 'finish_reason', 'usage', 'prompt_tokens', 'completion_tokens', 'total_tokens',
  'error', 'code', 'thu_lai_sau', 'dat_lai_luc', 'data', 'owned_by', 'list', 'chat.completion.chunk', 'assistant',
  'phien-cache', 'x-phien-cache-nha', 'tool_calls', 'content_filter', 'call_pc'
]

const MA = [
  // cong.ts MA_HTTP và mã lỗi lưu trong trạng thái
  'model_khong_ro', 'model_cam', 'vua_duoc', 'yeu_cau_sai', 'het_ngan_sach', 'cong_ban', 'nha_429', 'nha_402', 'key_hong', 'nha_5xx', 'het_gio',
  'khong_ro_ket_qua', 'chuyen_huong', 'nha_tra_sai_dinh_dang', 'khach_ngat', 'loi_noi_bo', 'chua_xac_thuc',
  'nguon_cam', 'header_sai', 'qua_lon', 'khong_co', 'ip_noi_bo',
  // cửa sổ hạn mức (loi.ts docHanMuc)
  'requests-day', 'tokens-day', 'requests-minute', 'tokens-minute', 'chung',
  // khuyến mại: lyDo, nguồn
  'tai_loi', 'rong', 'muc_hong', 'giam_qua_20', 'du_lieu_cu', 'giong_bi_mat', 'free-llm', 'free_tier', 'website',
  // mã trả bảng
  'nhan_sai', 'nhan_giong_key', 'du_an_sai', 'du_an_giong_key', 'key_sai_dinh_dang', 'key_trung', 'luu_loi',
  'kho_khoa', 'nha_sai', 'gioi_han_sai', 'xoa_loi', 'model_sai', 'model_giong_key', 'ten_sai', 'dich_sai',
  'giong_key', 'nhom_sai', 'so_sai', 'ten_mien_sai', 'da_tat', 'cred_loi', 'da_thu_hoi', 'thu_hoi_chua_het',
  'khong_ket_noi', 'key_trung_du_lieu', 'quet_loi', 'nap_thieu', 'mat_khoa', 'thieu_api', 'loi_goi', 'khong_bao_ve',
  'not_permitted', 'os-keyring', 'da-che', 'mac-dinh', 'chuoi:', 'ten_da_che', 'key_khac_nha',
  'tai_khoan_sai', 'tai_khoan_giong_key', 'nha_chua_xac_nhan', 'ten_nha_sai', 'url_sai', 'url_khong_https',
  'url_ten_mien_sai', 'url_khong_v1', 'link_sai', 'nha_trung', 'qua_nhieu_nha', 'nha_con_key', 'thu_khong_ho_tro',
  'ghim_hong', 'cho_xac_minh', 'cau_hinh_doc_loi', 'pb', 'can_xac_nhan_noi_nhan', 'tien_to_lech', 'daDuoc',
  'noi_nhan_lech', 'noi_nhan_doi', 'chua_xac_nhan_noi_nhan', 'cho_kich_hoat', 'xac_nhan_bo_qua', 'nha_khong_co', 'thieu_tai_khoan', 'xac_nhan_ghi_loi', 'xac_nhan_mot_phan', 'luot_het'
]

/** Tiền tố công khai, giống nhau ở mọi key của một nhà. */
export const TIEN_TO_CONG_KHAI = ['sk-or-v1-']

/** Mọi từ công khai, chữ thường ASCII. */
export const TU_CONG_KHAI: readonly string[] = [
  ...new Set([...TRUONG, ...MA, ...DS_NHA, ...Object.values(MODEL_MOI).flat(), ...DS_NHA.flatMap((n) => MODEL_MOI[n].map((m) => `${n}/${m}`)), ...TIEN_TO_CONG_KHAI].map((s) => s.replace(/[A-Z]/g, (c) => c.toLowerCase())))
]
