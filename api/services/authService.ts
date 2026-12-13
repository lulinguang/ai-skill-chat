import jwt from 'jsonwebtoken'
import fs from 'fs'
import path from 'path'
import crypto from 'crypto'
import { fileURLToPath } from 'url'
import { saveCode, getCode, deleteCode, findUserById, findUserByEmail, createOrUpdateUser, recordCodeAttempt, MAX_CODE_ATTEMPTS, deleteUserCascade, validateInviteCodeForUse, consumeInviteCode, normalizeInviteCode, setUserPassword, verifyUserPassword, hasUserPassword, touchUserLogin } from './dataStore.js'
import { sendVerificationCode } from './mailService.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const secretPath = path.join(__dirname, '..', '..', 'data', '.jwt-secret')

const CODE_LENGTH = 6
const SEND_COOLDOWN_MS = 60 * 1000
const JWT_EXPIRES_IN = '30d'

let cachedSecret: string | null = null

function readSecretFile(): string | null {
  try {
    if (fs.existsSync(secretPath)) {
      const value = fs.readFileSync(secretPath, 'utf-8').trim()
      if (value) return value
    }
  } catch { /* ignore */ }
  return null
}

function persistSecret(value: string): boolean {
  try {
    fs.writeFileSync(secretPath, value, 'utf-8')
    return true
  } catch {
    return false
  }
}

function getJwtSecret(): string {
  if (cachedSecret) return cachedSecret
  const ready = assertJwtSecretReady()
  if (!ready.ok) {
    // 正常启动流程已在 assertJwtSecretReady 阶段拦截；这里只作为兜底，避免使用随机密钥签发无法验证的 token
    throw new Error(ready.error || 'JWT 密钥不可用')
  }
  return cachedSecret as string
}

/**
 * 启动期校验 JWT 密钥可用性。
 * 密钥必须来自 JWT_SECRET 或持久化文件；否则多实例/重启会导致所有登录态随机失效，
 * 属于难以排查的线上事故，因此在启动阶段直接失败（fail fast）。
 */
export function assertJwtSecretReady(): { ok: boolean; source: 'env' | 'file'; error?: string } {
  if (process.env.JWT_SECRET) {
    cachedSecret = process.env.JWT_SECRET
    return { ok: true, source: 'env' }
  }
  const existing = readSecretFile()
  if (existing) {
    cachedSecret = existing
    return { ok: true, source: 'file' }
  }
  // 尝试生成并落盘；失败则视为不可用
  const generated = crypto.randomUUID() + crypto.randomUUID()
  if (persistSecret(generated)) {
    cachedSecret = generated
    return { ok: true, source: 'file' }
  }
  return {
    ok: false,
    source: 'file',
    error: `无法读取或写入 JWT 密钥文件：${secretPath}。请设置环境变量 JWT_SECRET，或确保 data/ 目录可写。`,
  }
}

function generateCode(): string {
  let code = ''
  for (let i = 0; i < CODE_LENGTH; i++) {
    code += crypto.randomInt(0, 10).toString()
  }
  return code
}

export interface AuthUser {
  id: string
  email: string
}

export function issueToken(user: AuthUser & { tokenVersion: number }): string {
  return jwt.sign(
    { userId: user.id, email: user.email, tv: user.tokenVersion },
    getJwtSecret(),
    { expiresIn: JWT_EXPIRES_IN },
  )
}

export function verifyToken(token: string): AuthUser | null {
  try {
    const payload = jwt.verify(token, getJwtSecret()) as { userId: string; email: string; tv?: number }
    const user = findUserById(payload.userId)
    if (!user) return null
    if (user.bannedAt) return null
    // 多设备互踢：tokenVersion 不匹配 → 视为已被新设备挤下线
    if (typeof payload.tv === 'number' && payload.tv !== user.tokenVersion) return null
    return { id: user.id, email: user.email }
  } catch {
    return null
  }
}

// 注销账号：删除用户及全部云端数据
export async function deleteAccount(userId: string): Promise<void> {
  await deleteUserCascade(userId)
}

/**
 * 查询邮箱状态，供登录页「填邮箱 → 自动分流」使用。
 * 只返回流程所需的最小信息，不泄露任何账号细节。
 */
export function lookupEmail(email: string): {
  registered: boolean
  hasPassword: boolean
  banned: boolean
} {
  const user = findUserByEmail(email)
  if (!user) return { registered: false, hasPassword: false, banned: false }
  return {
    registered: true,
    hasPassword: hasUserPassword(user),
    banned: Boolean(user.bannedAt),
  }
}

/** 密码登录。账号未设置密码时返回专用错误码，前端引导改用验证码 */
export async function loginWithPassword(email: string, password: string): Promise<{ success: boolean; token?: string; user?: AuthUser; error?: string; code?: string }> {
  const user = findUserByEmail(email)
  if (!user) {
    // 不区分「账号不存在」与「密码错误」，避免枚举邮箱
    return { success: false, error: '邮箱或密码错误' }
  }
  if (user.bannedAt) return { success: false, error: '该账号已被封禁' }
  if (!hasUserPassword(user)) {
    return { success: false, error: '该账号还未设置密码，请使用邮箱验证码登录', code: 'PASSWORD_NOT_SET' }
  }
  if (!verifyUserPassword(user, password)) {
    return { success: false, error: '邮箱或密码错误' }
  }
  // 登录成功：更新登录时间并递增 tokenVersion（多设备互踢）
  const updated = await touchUserLogin(user.id)
  if (!updated) return { success: false, error: '登录失败，请稍后再试' }
  const token = issueToken({ id: updated.id, email: updated.email, tokenVersion: updated.tokenVersion })
  return { success: true, token, user: { id: updated.id, email: updated.email } }
}

/** 设置/修改/清除密码：必须先通过邮箱验证码校验（由路由层完成） */
export async function updateUserPassword(userId: string, password: string | null): Promise<{ success: boolean; error?: string }> {
  const user = findUserById(userId)
  if (!user) return { success: false, error: '账号不存在' }
  if (password !== null) {
    const policy = checkPasswordStrength(password)
    if (!policy.ok) return { success: false, error: policy.error }
  }
  const ok = await setUserPassword(userId, password)
  if (!ok) return { success: false, error: '保存失败，请稍后再试' }
  return { success: true }
}

/** 密码强度要求：至少 8 位，且不能全是同一个字符 */
export function checkPasswordStrength(password: string): { ok: boolean; error?: string } {
  if (typeof password !== 'string' || password.length < 8) {
    return { ok: false, error: '密码至少需要 8 位' }
  }
  if (password.length > 128) {
    return { ok: false, error: '密码不能超过 128 位' }
  }
  if (/^(.)\1+$/.test(password)) {
    return { ok: false, error: '密码不能是重复的单一字符' }
  }
  return { ok: true }
}

// 发送邮箱验证码
// purpose = 'login'    ：登录用（新邮箱必须先提供有效且未使用的邀请码）
// purpose = 'password' ：设置/修改密码用（必须是已注册账号）
export async function sendCode(
  email: string,
  inviteCode?: string,
  purpose: 'login' | 'password' = 'login',
): Promise<{ success: boolean; error?: string; code?: string }> {
  const normalizedInvite = inviteCode ? normalizeInviteCode(inviteCode) : ''
  const existingUser = findUserByEmail(email)
  if (existingUser?.bannedAt) {
    return { success: false, error: '该账号已被封禁' }
  }

  if (purpose === 'password') {
    // 改密码只能给已注册账号发码，避免被用来给任意邮箱发信
    if (!existingUser) {
      return { success: false, error: '该邮箱尚未注册', code: 'NOT_REGISTERED' }
    }
  } else if (!existingUser) {
    // 新账号注册：必须携带有效邀请码
    if (!normalizedInvite) {
      return { success: false, error: '首次注册需要填写邀请码', code: 'INVITE_REQUIRED' }
    }
    const check = validateInviteCodeForUse(normalizedInvite)
    if (!check.ok) {
      return { success: false, error: check.error, code: 'INVITE_INVALID' }
    }
  } else if (hasUserPassword(existingUser) && !normalizedInvite) {
    // 已设置密码的账号：验证码登录仍可用（作为找回途径），这里不拦截
  }

  const existing = getCode(email)
  if (existing && Date.now() - existing.sentAt < SEND_COOLDOWN_MS) {
    const wait = Math.ceil((SEND_COOLDOWN_MS - (Date.now() - existing.sentAt)) / 1000)
    return { success: false, error: `请 ${wait} 秒后再试` }
  }

  const code = generateCode()
  await saveCode(email, code)

  try {
    await sendVerificationCode(email, code)
    return { success: true }
  } catch (err) {
    await deleteCode(email)
    const msg = err instanceof Error ? err.message : '邮件发送失败'
    return { success: false, error: msg }
  }
}

export async function verifyCodeAndLogin(
  email: string,
  code: string,
  inviteCode?: string,
  /** 新注册时可选同时设置密码；不传则注册后只能继续用验证码登录 */
  password?: string,
): Promise<{ success: boolean; token?: string; user?: AuthUser; error?: string; code?: string }> {
  const record = getCode(email)
  if (!record) {
    return { success: false, error: '请先获取验证码' }
  }
  if (Date.now() > record.expiresAt) {
    await deleteCode(email)
    return { success: false, error: '验证码已过期，请重新获取' }
  }
  if (record.code !== code) {
    const remaining = await recordCodeAttempt(email)
    if (remaining === 0) {
      return { success: false, error: `验证码错误次数过多，已作废，请重新获取` }
    }
    return { success: false, error: `验证码错误，剩余 ${remaining} 次尝试机会` }
  }

  const existingUser = findUserByEmail(email)
  if (existingUser?.bannedAt) {
    await deleteCode(email)
    return { success: false, error: '该账号已被封禁' }
  }

  // 注册时若带了密码，先校验强度（在消耗验证码之前，避免白跑一趟）
  if (password) {
    const policy = checkPasswordStrength(password)
    if (!policy.ok) return { success: false, error: policy.error }
  }

  // 新账号注册：验证码已通过，此时才核销邀请码（一码一用）
  const normalizedInvite = inviteCode ? normalizeInviteCode(inviteCode) : ''
  if (!existingUser) {
    if (!normalizedInvite) {
      return { success: false, error: '首次注册需要填写邀请码', code: 'INVITE_REQUIRED' }
    }
    const check = validateInviteCodeForUse(normalizedInvite)
    if (!check.ok) {
      return { success: false, error: check.error, code: 'INVITE_INVALID' }
    }
  }

  // 验证码一次性：先作废，避免后续异常导致 5 分钟内被重复使用
  await deleteCode(email)

  const user = await createOrUpdateUser(email, normalizedInvite || undefined, password || undefined)

  if (!existingUser && normalizedInvite) {
    const consumed = await consumeInviteCode(normalizedInvite, user.id, user.email)
    if (!consumed.ok) {
      // 极端并发下同一邀请码被抢占：回滚刚创建的账号，避免无邀请码注册
      await deleteUserCascade(user.id)
      return { success: false, error: consumed.error || '邀请码已被使用', code: 'INVITE_INVALID' }
    }
  }

  const token = issueToken({ id: user.id, email: user.email, tokenVersion: user.tokenVersion })
  return { success: true, token, user: { id: user.id, email: user.email } }
}

/**
 * 校验验证码但不登录：用于「设置/修改密码」这类敏感操作的二次验证。
 * 校验通过后验证码立即作废。
 */
export async function verifyCodeOnly(email: string, code: string): Promise<{ success: boolean; error?: string }> {
  const record = getCode(email)
  if (!record) return { success: false, error: '请先获取验证码' }
  if (Date.now() > record.expiresAt) {
    await deleteCode(email)
    return { success: false, error: '验证码已过期，请重新获取' }
  }
  if (record.code !== code) {
    const remaining = await recordCodeAttempt(email)
    if (remaining === 0) {
      return { success: false, error: '验证码错误次数过多，已作废，请重新获取' }
    }
    return { success: false, error: `验证码错误，剩余 ${remaining} 次尝试机会` }
  }
  await deleteCode(email)
  return { success: true }
}

// 预检邀请码：用于登录页即时提示（不消耗邀请码）
export function checkInviteCode(inviteCode: string): { valid: boolean; error?: string; emailRegistered?: boolean } {
  return { valid: validateInviteCodeForUse(inviteCode).ok }
}
