// 管理员登录：邮箱 + 管理员密码
export const ADMIN_TOKEN_KEY = 'admin-token'
const ADMIN_EMAIL_KEY = 'admin-email'

export function getStoredAdminEmail(): string {
  try {
    return localStorage.getItem(ADMIN_EMAIL_KEY) || ''
  } catch {
    return ''
  }
}

function storeAdminEmail(email: string): void {
  try {
    localStorage.setItem(ADMIN_EMAIL_KEY, email)
  } catch { /* ignore */ }
}

export function getAdminToken(): string {
  try {
    return sessionStorage.getItem(ADMIN_TOKEN_KEY) || ''
  } catch {
    return ''
  }
}

export function setAdminToken(token: string): void {
  try {
    sessionStorage.setItem(ADMIN_TOKEN_KEY, token)
  } catch { /* ignore */ }
}

/**
 * 管理员登录。成功返回 token，失败返回 error。
 * 统一处理邮箱+密码校验与 token 落盘。
 */
export async function adminLogin(email: string, password: string): Promise<{ token?: string; error?: string }> {
  const trimmedEmail = email.trim()
  if (!trimmedEmail) return { error: '请输入管理员邮箱' }
  if (!password) return { error: '请输入管理员密码' }
  try {
    const res = await fetch('/api/admin/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: trimmedEmail, password }),
    })
    const data = await res.json().catch(() => ({}))
    if (!res.ok || typeof data.token !== 'string') {
      return { error: data.error || '管理员邮箱或密码错误' }
    }
    storeAdminEmail(trimmedEmail)
    setAdminToken(data.token)
    return { token: data.token }
  } catch {
    return { error: '网络错误，请稍后再试' }
  }
}
