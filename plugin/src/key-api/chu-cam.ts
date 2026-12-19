// Bộ dò chữ cấm dùng chung cho chu-cam.test.ts và panel.test.tsx (lý do và phạm vi quét: chu-cam.test.ts).
// Mẫu viết bằng `\s+` để chính tệp này (cũng bị quét) không tự trúng.

/** Cụm cấm (không phân biệt hoa thường, so trên dạng NFC):
 *  - mẫu đầu: tên sai cho nơi cất key (xem ca cố ý sai trong chu-cam.test.ts);
 *  - chữ «key» và tên kho thông tin xác thực của Windows trong cùng một câu, theo CẢ HAI trật tự, giữa hai chữ không có
 *    «token»: nói sai rằng key được cất ở kho đó (chỉ TOKEN nội bộ của cổng nằm đó; phản biện PR #12, xác nhận hẹp Neon).
 *    Chiều tên kho đứng trước dừng ở «;» để không bắt câu tách vế (token ở kho đó; key ở kho bí mật). */
const CHU_CAM = [
  /kho\s+mật\s+khẩu|mật\s+khẩu\s+(?:của\s+)?windows/iu,
  /\bkeys?\b(?:(?!token)[^.\n]){0,60}credential\s+manager/iu,
  /credential\s+manager(?:(?!token)[^.;\n]){0,60}\bkeys?\b/iu
]

export function coChuCam(s: string): boolean {
  const t = s.normalize('NFC')
  return CHU_CAM.some((m) => m.test(t))
}
