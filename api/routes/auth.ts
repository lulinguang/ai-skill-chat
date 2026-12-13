import express, { Router, Request, Response } from 'express'
import fs from 'fs'
import path from 'path'
import {
  sendCode,
  verifyCodeAndLogin,
  verifyCodeOnly,
  verifyToken,
  deleteAccount,
  checkInviteCode,
  lookupEmail,
  loginWithPassword,
  updateUserPassword,
  checkPasswordStrength,
} from '../services/authService.js'
import { findUserById, hasUserPassword,
  updateUserProfile,
  setUserAvatar,
  clearUserAvatar,
} from '../services/dataStore.js'
import { isMailConfigured } from '../services/mailService.js'

export const authRouter = Router()

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const INVITE_CODE_MAX_LENGTH = 40
const MAX_PASSWORD_LENGTH = 128

function readInviteCode(body: any): string | undefined {
  const value = body?.inviteCode
  if (typeof value !== 'string') return undefined
  const trimmed = value.trim()
  if (!trimmed || trimmed.length > INVITE_CODE_MAX_LENGTH) return undefined
  return trimmed
}

function readPassword(body: any): string | undefined {
  const value = body?.password
  if (typeof value !== 'string' || !value || value.length > MAX_PASSWORD_LENGTH) return undefined
  return value
}

function readEmail(body: any): string | null {
  const value = body?.email
  if (!value || typeof value !== 'string' || !EMAIL_REGEX.test(value) || value.length > 100) return null
  return value.toLowerCase().trim()
}

export function extractUser(req: Request): { id: string; email: string } | null {
  const auth = req.headers.authorization
  if (!auth || !auth.startsWith('Bearer ')) return null
  const token = auth.slice(7)
  return verifyToken(token)
}

export function requireAuth(req: Request, res: Response): boolean {
  const user = extractUser(req)
  if (!user) {
    const auth = req.headers.authorization
    if (auth && auth.startsWith('Bearer ')) {
      // 有 token 但无效（过期/被踢/伪造）
      res.status(401).json({ error: '登录已过期，请重新登录', code: 'AUTH_EXPIRED' })
    } else {
      res.status(401).json({ error: '请先登录', code: 'NO_TOKEN' })
    }
    return false
  }
  ;(req as any).user = user
  return true
}

// 检查登录服务状态
authRouter.get('/auth/status', (_req: Request, res: Response) => {
  res.json({ mailConfigured: isMailConfigured() })
})

// 邀请码预检（不消耗邀请码）：仅用于登录页即时提示
authRouter.post('/auth/check-invite', (req: Request, res: Response) => {
  const inviteCode = readInviteCode(req.body)
  if (!inviteCode) {
    res.status(400).json({ error: '请输入邀请码', valid: false })
    return
  }
  const result = checkInviteCode(inviteCode)
  res.json(result)
})

// 邮箱状态查询：登录页「填完邮箱 → 自动分流」用
authRouter.post('/auth/lookup', (req: Request, res: Response) => {
  const email = readEmail(req.body)
  if (!email) {
    res.status(400).json({ error: '请提供有效的邮箱地址' })
    return
  }
  res.json(lookupEmail(email))
})

// 密码登录
authRouter.post('/auth/login', async (req: Request, res: Response) => {
  const email = readEmail(req.body)
  if (!email) {
    res.status(400).json({ error: '请提供有效的邮箱地址' })
    return
  }
  const password = readPassword(req.body)
  if (!password) {
    res.status(400).json({ error: '请输入密码' })
    return
  }
  const result = await loginWithPassword(email, password)
  if (!result.success) {
    res.status(400).json({ error: result.error, code: result.code })
    return
  }
  res.json({ token: result.token, user: result.user })
})

// 发送验证码
// purpose=login（默认）：注册/验证码登录；新邮箱必须携带有效邀请码
// purpose=password：设置或修改密码用；只允许给已注册邮箱发码
authRouter.post('/auth/send-code', async (req: Request, res: Response) => {
  const email = readEmail(req.body)
  if (!email) {
    res.status(400).json({ error: '请提供有效的邮箱地址' })
    return
  }
  if (!isMailConfigured()) {
    res.status(503).json({ error: '邮件服务未配置，请联系管理员' })
    return
  }
  const purpose = req.body?.purpose === 'password' ? 'password' : 'login'
  const result = await sendCode(email, readInviteCode(req.body), purpose)
  if (!result.success) {
    res.status(400).json({ error: result.error, code: result.code })
    return
  }
  res.json({ success: true })
})

// 验证码登录 / 注册（注册需携带有效邀请码，一码一用；可同时设置密码）
authRouter.post('/auth/verify', async (req: Request, res: Response) => {
  const email = readEmail(req.body)
  if (!email) {
    res.status(400).json({ error: '请提供有效的邮箱地址' })
    return
  }
  const { code } = req.body
  if (!code || typeof code !== 'string' || !/^\d{6}$/.test(code)) {
    res.status(400).json({ error: '验证码应为 6 位数字' })
    return
  }
  // 密码是可选字段：传了就校验，非法直接拒绝，避免注册出无密码账号
  let password: string | undefined
  if (req.body?.password !== undefined && req.body?.password !== '') {
    password = readPassword(req.body)
    if (!password) {
      res.status(400).json({ error: `密码不能超过 ${MAX_PASSWORD_LENGTH} 位` })
      return
    }
  }
  const result = await verifyCodeAndLogin(email, code, readInviteCode(req.body), password)
  if (!result.success) {
    res.status(400).json({ error: result.error, code: result.code })
    return
  }
  res.json({ token: result.token, user: result.user })
})

// 获取当前登录用户（附带是否已设置密码，供设置页渲染）
authRouter.get('/auth/me', (req: Request, res: Response) => {
  const user = extractUser(req)
  if (!user) {
    res.status(401).json({ error: '未登录' })
    return
  }
  const record = findUserById(user.id)
  res.json({
    user: {
      ...user,
      ...(record?.nickname ? { nickname: record.nickname } : {}),
      ...(record?.avatarEmoji ? { avatarEmoji: record.avatarEmoji } : {}),
      ...(record?.avatarExt ? { avatarUrl: `/api/avatar/${record.id}?v=${record.avatarUpdatedAt || 0}` } : {}),
    },
    hasPassword: record ? hasUserPassword(record) : false,
  })
})

// ===== 头像上传 =====

const AVATAR_DIR = path.join(process.cwd(), 'data', 'avatars')
const AVATAR_EXT: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
}
const AVATAR_ID_RE = /^[a-f0-9-]{36}$/i

function detectImageExt(buffer: Buffer): string | null {
  if (buffer.length < 12) return null
  if (buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47) return 'png'
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return 'jpg'
  if (buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP') return 'webp'
  return null
}

function avatarFilePath(userId: string, ext: string): string {
  return path.join(AVATAR_DIR, `${userId}.${ext}`)
}

function removeAvatarFiles(userId: string): void {
  for (const ext of ['png', 'jpg', 'webp']) {
    try { fs.unlinkSync(avatarFilePath(userId, ext)) } catch {}
  }
}

authRouter.post(
  '/auth/avatar',
  express.raw({ type: Object.keys(AVATAR_EXT), limit: '1mb' }),
  async (req: Request, res: Response) => {
    if (!requireAuth(req, res)) return
    const current = extractUser(req)
    if (!current) return
    const buffer = Buffer.isBuffer(req.body) ? req.body : null
    if (!buffer || buffer.length === 0) {
      res.status(400).json({ error: '请选择图片文件' })
      return
    }
    const ext = detectImageExt(buffer)
    if (!ext) {
      res.status(400).json({ error: '仅支持 PNG / JPG / WebP 图片' })
      return
    }
    fs.mkdirSync(AVATAR_DIR, { recursive: true })
    removeAvatarFiles(current.id)
    fs.writeFileSync(avatarFilePath(current.id, ext), buffer)
    const updated = await setUserAvatar(current.id, ext)
    if (!updated) {
      res.status(404).json({ error: '账号不存在' })
      return
    }
    res.json({ avatarUrl: `/api/avatar/${current.id}?v=${updated.avatarUpdatedAt}` })
  },
)

authRouter.delete('/auth/avatar', async (req: Request, res: Response) => {
  if (!requireAuth(req, res)) return
  const current = extractUser(req)
  if (!current) return
  removeAvatarFiles(current.id)
  await clearUserAvatar(current.id)
  res.json({ success: true })
})

authRouter.get('/avatar/:userId', (req: Request, res: Response) => {
  const userId = String(req.params.userId || '')
  if (!AVATAR_ID_RE.test(userId)) {
    res.status(404).end()
    return
  }
  for (const ext of ['png', 'jpg', 'webp']) {
    const file = avatarFilePath(userId, ext)
    if (fs.existsSync(file)) {
      res.setHeader('Content-Type', ext === 'jpg' ? 'image/jpeg' : `image/${ext}`)
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable')
      fs.createReadStream(file).pipe(res)
      return
    }
  }
  res.status(404).end()
})

// ===== 个人资料 =====

authRouter.get('/auth/profile', (req: Request, res: Response) => {
  if (!requireAuth(req, res)) return
  const current = extractUser(req)
  if (!current) return
  const record = findUserById(current.id)
  if (!record) {
    res.status(404).json({ error: '账号不存在' })
    return
  }
  res.json({ profile: { nickname: record.nickname || '', avatarEmoji: record.avatarEmoji || '', avatarUrl: record.avatarExt ? `/api/avatar/${record.id}?v=${record.avatarUpdatedAt || 0}` : '' } })
})

authRouter.put('/auth/profile', async (req: Request, res: Response) => {
  if (!requireAuth(req, res)) return
  const current = extractUser(req)
  if (!current) return
  const body = (req.body || {}) as { nickname?: unknown; avatarEmoji?: unknown }
  const nickname = typeof body.nickname === 'string' ? body.nickname.trim() : undefined
  const avatarEmoji = typeof body.avatarEmoji === 'string' ? body.avatarEmoji.trim() : undefined
  if (nickname !== undefined) {
    if (nickname.length > 12) {
      res.status(400).json({ error: '昵称最多 12 个字符' })
      return
    }
    if (nickname && !/^[\p{L}\p{N}_\-.· ]+$/u.test(nickname)) {
      res.status(400).json({ error: '昵称只能包含文字、数字和 _ - . · 空格' })
      return
    }
  }
  if (avatarEmoji !== undefined && avatarEmoji.length > 8) {
    res.status(400).json({ error: '头像不合法' })
    return
  }
  const updated = await updateUserProfile(current.id, { nickname, avatarEmoji })
  if (!updated) {
    res.status(404).json({ error: '账号不存在' })
    return
  }
  res.json({ profile: { nickname: updated.nickname || '', avatarEmoji: updated.avatarEmoji || '' } })
})

// ===== 设置页：账号安全 =====

// 当前账号是否已设置密码
authRouter.get('/auth/password-status', (req: Request, res: Response) => {
  if (!requireAuth(req, res)) return
  const record = findUserById((req as any).user.id)
  res.json({
    hasPassword: record ? hasUserPassword(record) : false,
    updatedAt: record?.passwordUpdatedAt ?? null,
  })
})

// 校验密码强度（前端即时提示用，不涉及账号状态）
authRouter.post('/auth/password-policy', (req: Request, res: Response) => {
  const password = typeof req.body?.password === 'string' ? req.body.password : ''
  res.json(checkPasswordStrength(password))
})

/**
 * 设置 / 修改 / 清除密码
 * 必须先通过邮箱验证码校验：能收到验证码即证明是本人，
 * 因此「首次设置」与「忘记密码后重置」共用这一套流程。
 */
authRouter.post('/auth/password', async (req: Request, res: Response) => {
  if (!requireAuth(req, res)) return
  const user = (req as any).user as { id: string; email: string }

  const { code, clear } = req.body
  if (!code || typeof code !== 'string' || !/^\d{6}$/.test(code)) {
    res.status(400).json({ error: '请输入 6 位邮箱验证码' })
    return
  }

  // 清除密码（改为仅验证码登录）
  const clearing = clear === true
  let password: string | null = null
  if (!clearing) {
    password = readPassword(req.body) ?? null
    if (!password) {
      res.status(400).json({ error: '请输入新密码' })
      return
    }
  }

  const verified = await verifyCodeOnly(user.email, code)
  if (!verified.success) {
    res.status(400).json({ error: verified.error })
    return
  }

  const result = await updateUserPassword(user.id, password)
  if (!result.success) {
    res.status(400).json({ error: result.error })
    return
  }
  res.json({ success: true, cleared: clearing })
})

// 注销账号：删除用户及全部云端数据
authRouter.delete('/auth/account', async (req: Request, res: Response) => {
  if (!requireAuth(req, res)) return
  const userId = (req as any).user.id
  try {
    await deleteAccount(userId)
    res.json({ success: true })
  } catch (err) {
    res.status(500).json({ error: '注销失败，请稍后再试' })
  }
})
