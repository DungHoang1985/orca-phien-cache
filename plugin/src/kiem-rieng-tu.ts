// Máy kiểm riêng tư: một giá trị JSON (dòng mẫu nhật ký, dữ liệu storage) không được chứa
// trường có thể mang chữ của hội thoại. Dùng cho mẫu kiểm (GĐ1) và quét storage (GĐ2 trở đi).

/** Tên trường cấm ở bất kỳ độ sâu nào. */
export const TRUONG_CAM = ['content', 'thinking', 'text', 'title', 'prompt', 'message_text', 'summary', 'base_instructions']

/** Trường được phép mang chuỗi. Mọi chuỗi ở trường khác bị coi là có thể lộ. */
export const CHUOI_CHO_PHEP = new Set([
  'type',
  'requestId',
  'timestamp',
  'created_at',
  'model',
  'status',
  'sessionId',
  'agent',
  'ttl',
  'trangThai',
  'hanCache',
  'khoa'
])

/** Chuỗi kỹ thuật (model, giờ, id, loại) không có khoảng trắng và ngắn; chữ hội thoại thì có. */
export const CHUOI_KY_THUAT = /^[^\s]{0,80}$/

export function kiemRiengTu(v: unknown, duong = '$'): string[] {
  const loi: string[] = []
  if (typeof v === 'string') {
    if (duong === '$') loi.push('chuỗi ở gốc $')
    return loi
  }
  if (Array.isArray(v)) v.forEach((x, i) => loi.push(...kiemRiengTu(x, `${duong}[${i}]`)))
  else if (v && typeof v === 'object') {
    for (const [k, x] of Object.entries(v)) {
      const d = `${duong}.${k}`
      if (TRUONG_CAM.includes(k.toLowerCase())) loi.push(`trường cấm ${d}`)
      if (typeof x === 'string') {
        if (!CHUOI_CHO_PHEP.has(k)) loi.push(`chuỗi ở trường không cho phép ${d}`)
        else if (!CHUOI_KY_THUAT.test(x)) loi.push(`chuỗi không giống giá trị kỹ thuật ${d}`)
      } else loi.push(...kiemRiengTu(x, d))
    }
  }
  return loi
}

/** Kiểm một tệp mẫu .jsonl: mọi dòng JSON phải qua kiemRiengTu. */
export function kiemMau(text: string): string[] {
  const loi: string[] = []
  text.split('\n').forEach((l, i) => {
    if (!l.trim()) return
    let o: unknown
    try {
      o = JSON.parse(l)
    } catch {
      if (l !== '{"dong-hong-gia": ') loi.push(`dòng ${i + 1}: không phải JSON và không phải dòng hỏng giả`)
      return
    }
    for (const e of kiemRiengTu(o)) loi.push(`dòng ${i + 1}: ${e}`)
  })
  return loi
}
