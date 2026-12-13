import { create } from 'zustand'

interface AuthUser {
  id: string
  email: string
  nickname?: string
  avatarEmoji?: string
  avatarUrl?: string
}

interface AuthState {
  token: string | null
  user: AuthUser | null
  loading: boolean
  sendCodeLoading: boolean
  authError: string | null

  restore: () => Promise<void>
  checkInvite: (inviteCode: string) => Promise<{ valid: boolean; error?: string }>
  lookupEmail: (email: string) => Promise<{ registered: boolean; hasPassword: boolean; banned: boolean } | null>
  loginWithPassword: (email: string, password: string) => Promise<{ success: boolean; error?: string; code?: string }>
  sendCode: (email: string, inviteCode?: string, purpose?: 'login' | 'password') => Promise<{ success: boolean; error?: string; code?: string }>
  verifyCode: (email: string, code: string, inviteCode?: string, password?: string) => Promise<{ success: boolean; error?: string }>
  logout: () => void
  notifyAuthError: (msg: string) => void
  updateUser: (patch: Partial<AuthUser>) => void
  clearAuthError: () => void
  deleteAccount: () => Promise<{ success: boolean; error?: string }>
}

const TOKEN_KEY = 'auth-token'
const USER_KEY = 'auth-user'

export function getAuthToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY)
  } catch {
    return null
  }
}

export function authHeaders(): Record<string, string> {
  const token = getAuthToken()
  return token ? { Authorization: `Bearer ${token}` } : {}
}

// 内测期不再对访客开放：未登录一律回登录页
export function redirectToLogin(reason?: string): void {
  try {
    const params = new URLSearchParams(window.location.search)
    if (params.get('login') === '1') return
    window.location.replace(reason ? `/login?reason=${encodeURIComponent(reason)}` : '/login')
  } catch {
    window.location.replace('/login')
  }
}

export function requireLogin(): boolean {
  if (getAuthToken()) return true
  redirectToLogin()
  return false
}

function readStoredUser(): AuthUser | null {
  try {
    const raw = localStorage.getItem(USER_KEY)
    return raw ? (JSON.parse(raw) as AuthUser) : null
  } catch {
    return null
  }
}

export const useAuthStore = create<AuthState>((set, get) => ({
  token: getAuthToken(),
  user: readStoredUser(),
  loading: false,
  sendCodeLoading: false,
  authError: null,

  restore: async () => {
    const token = getAuthToken()
    if (!token) {
      set({ token: null, user: null })
      return
    }
    set({ loading: true })
    try {
      const res = await fetch('/api/auth/me', {
        headers: { Authorization: `Bearer ${token}` },
      })
      if (!res.ok) {
        const data = await res.json().catch(() => ({}))
        localStorage.removeItem(TOKEN_KEY)
        localStorage.removeItem(USER_KEY)
        const hadUser = !!get().user
        set({ token: null, user: null, loading: false })
        // 仅当原本是登录态时才弹窗，避免首屏初次恢复时打扰
        if (hadUser && data?.code === 'AUTH_EXPIRED') {
          get().notifyAuthError(data.error || '登录已过期，请重新登录')
        }
        return
      }
      const data = await res.json()
      set({ token, user: data.user, loading: false })
    } catch {
      set({ loading: false })
    }
  },

  updateUser: (patch) => {
    const current = get().user
    if (!current) return
    const next = { ...current, ...patch }
    try { localStorage.setItem(USER_KEY, JSON.stringify(next)) } catch {}
    set({ user: next })
  },

  notifyAuthError: (msg) => {
    // 清 token 但保留错误消息，让 UI 层弹窗
    localStorage.removeItem(TOKEN_KEY)
    localStorage.removeItem(USER_KEY)
    set({ token: null, user: null, authError: msg })
    // 内测期：登录态失效直接回登录页，不再弹出游客登录窗
    redirectToLogin(msg)
  },

  clearAuthError: () => set({ authError: null }),

  sendCode: async (email, inviteCode, purpose = 'login') => {
    set({ sendCodeLoading: true })
    try {
      const res = await fetch('/api/auth/send-code', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, inviteCode, purpose }),
      })
      const data = await res.json()
      set({ sendCodeLoading: false })
      if (!res.ok) {
        return { success: false, error: data.error || '发送失败', code: data.code }
      }
      return { success: true }
    } catch {
      set({ sendCodeLoading: false })
      return { success: false, error: '网络错误，请稍后重试' }
    }
  },

  /** 查邮箱状态：登录页据此把用户分流到密码登录 / 验证码 / 注册 */
  lookupEmail: async (email) => {
    try {
      const res = await fetch('/api/auth/lookup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      })
      if (!res.ok) return null
      const data = await res.json()
      return {
        registered: Boolean(data.registered),
        hasPassword: Boolean(data.hasPassword),
        banned: Boolean(data.banned),
      }
    } catch {
      return null
    }
  },

  loginWithPassword: async (email, password) => {
    set({ loading: true })
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      })
      const data = await res.json().catch(() => ({}))
      set({ loading: false })
      if (!res.ok) {
        return { success: false, error: data.error || '登录失败', code: data.code }
      }
      localStorage.setItem(TOKEN_KEY, data.token)
      localStorage.setItem(USER_KEY, JSON.stringify(data.user))
      set({ token: data.token, user: data.user })
      return { success: true }
    } catch {
      set({ loading: false })
      return { success: false, error: '网络错误，请稍后重试' }
    }
  },

  checkInvite: async (inviteCode) => {
    try {
      const res = await fetch('/api/auth/check-invite', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ inviteCode }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) return { valid: false, error: data.error || '邀请码校验失败' }
      return { valid: !!data.valid, error: data.error }
    } catch {
      return { valid: false, error: '网络错误，请稍后重试' }
    }
  },

  verifyCode: async (email, code, inviteCode, password) => {
    set({ loading: true })
    try {
      const res = await fetch('/api/auth/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, code, inviteCode, password }),
      })
      const data = await res.json()
      set({ loading: false })
      if (!res.ok) {
        return { success: false, error: data.error || '验证失败' }
      }
      localStorage.setItem(TOKEN_KEY, data.token)
      localStorage.setItem(USER_KEY, JSON.stringify(data.user))
      set({ token: data.token, user: data.user })
      return { success: true }
    } catch {
      set({ loading: false })
      return { success: false, error: '网络错误，请稍后重试' }
    }
  },

  logout: () => {
    localStorage.removeItem(TOKEN_KEY)
    localStorage.removeItem(USER_KEY)
    set({ token: null, user: null })
  },

  deleteAccount: async () => {
    const token = getAuthToken()
    if (!token) return { success: false, error: '未登录' }
    try {
      const res = await fetch('/api/auth/account', {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        return { success: false, error: data.error || '注销失败' }
      }
      // 清除全部本地数据：登录态 + 本地自定义角色
      localStorage.removeItem(TOKEN_KEY)
      localStorage.removeItem(USER_KEY)
      localStorage.removeItem('custom-skills-v1')
      set({ token: null, user: null })
      // 通知界面刷新（自定义角色列表等）
      try {
        window.dispatchEvent(new CustomEvent('custom-skills-changed'))
      } catch {}
      return { success: true }
    } catch {
      return { success: false, error: '网络错误，请稍后再试' }
    }
  },
}))
