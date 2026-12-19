// Chữ để CHÉP ở mục «Cách dùng»: lệnh mở OpenCode và mẫu opencode.json. Bảng hiện đúng chuỗi mà worker chép vào
// clipboard (cùng hàm), nên «thấy gì chép nấy». Mã thuần, không nhập `node:` (bảng dùng). Không chứa bí mật: token nội
// bộ đi qua biến môi trường do goi_cong.py đặt.

export type MucChep = 'lenh' | 'json'

/** Không tìm thấy tệp goi_cong.py cạnh plugin (chỉ cài riêng thư mục plugin): người dùng tự thay phần trong <…>. */
export const GOI_CONG_MAU = '<thư mục phien-cache>\\cong-cu\\key-api\\goi_cong.py'

/** Nháy kép chạy được cả PowerShell lẫn cmd; đường dẫn có `$` hay dấu huyền thì PowerShell sẽ thay biến trong nháy kép,
 *  nên bọc nháy đơn (chỉ PowerShell, đúng như hướng dẫn). */
const boc = (p: string) => (/[$`]/.test(p) ? `'${p.replace(/'/g, "''")}'` : `"${p}"`)

export const lenhOpencode = (goiCong: string | null, soCong: string) => `python ${boc(goiCong ?? GOI_CONG_MAU)} --cong ${soCong} opencode -- opencode`

export const MAU_OPENCODE = JSON.stringify(
  {
    $schema: 'https://opencode.ai/config.json',
    provider: {
      'phien-cache': {
        npm: '@ai-sdk/openai-compatible',
        name: 'Phiên & cache',
        options: { baseURL: '{env:PHIEN_CACHE_BASE_URL}', apiKey: '{env:PHIEN_CACHE_KEY}' },
        models: { 'chuoi:mac-dinh': {}, 'chuoi:viet-ma': {}, 'chuoi:tieng-viet': {}, 'chuoi:doc-dai': {} }
      }
    },
    model: 'phien-cache/chuoi:mac-dinh'
  },
  null,
  2
)
