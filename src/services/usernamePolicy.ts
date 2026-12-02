// Mirrors oauth2 UsernamePolicy: 3-30 chars of a-z, 0-9 and '.', no leading/trailing or doubled dots.
export const usernameHint =
  'Tên đăng nhập 3-30 ký tự, chỉ gồm chữ thường, số và dấu chấm (không bắt đầu/kết thúc bằng dấu chấm, không có hai dấu chấm liền nhau)'

export function normalizeUsername(value: string): string {
  return value.trim().toLowerCase()
}

export function validUsername(username: string): boolean {
  return /^(?=.{3,30}$)[a-z0-9]+(\.[a-z0-9]+)*$/.test(username)
}

/** Suggested username from the part of the email before '@' (the user can still edit it). */
export function usernameFromEmail(email: string): string {
  let local = email.trim().toLowerCase().split('@')[0] ?? ''
  local = local.replace(/[^a-z0-9.]/g, '').replace(/\.{2,}/g, '.').replace(/^\.+|\.+$/g, '')
  return local.slice(0, 30).replace(/\.+$/, '')
}
