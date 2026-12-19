// Bộ dò chữ cấm dùng chung cho chu-cam.test.ts và panel.test.tsx (lý do và phạm vi quét: chu-cam.test.ts).
// Mẫu viết bằng `\s+` để chính tệp này (cũng bị quét) không tự trúng.

/** Cụm cấm (không phân biệt hoa thường, so trên dạng NFC). */
const CHU_CAM = /kho\s+mật\s+khẩu|mật\s+khẩu\s+(?:của\s+)?windows/iu

export function coChuCam(s: string): boolean {
  return CHU_CAM.test(s.normalize('NFC'))
}
