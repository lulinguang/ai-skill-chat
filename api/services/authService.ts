import jwt from 'jsonwebtoken'
import fs from 'fs'
import path from 'path'
import crypto from 'crypto'
import { fileURLToPath } from 'url'
import { saveCode, getCode, deleteCode, findUserById, findUserByEmail, createOrUpdateUser, recordCodeAttempt, MAX_CODE_ATTEMPTS, deleteUserCascade } from './dataStore.js'
import { sendVerificationCode } from './mailService.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const secretPath = path.join(__dirname, '..', '..', 'data', '.jwt-secret')

const CODE_LENGTH = 6
const SEND_COOLDOWN_MS = 60 * 1000
const JWT_EXPIRES_IN = '30d'

let cachedSecret: string | null = null

function getJwtSecret(): string {
  if (cachedSecret) return cachedSecret
  if (process.env.JWT_SECRET) {
    cachedSecret = process.env.JWT_SECRET
    return cachedSecret
  }
  try {
    if (fs.existsSync(secretPath)) {
      cachedSecret = fs.readFileSync(secretPath, 'utf-8').trim()
    } else {
      cachedSecret = crypto.randomUUID() + crypto.randomUUID()
      fs.writeFileSync(secretPath, cachedSecret, 'utf-8')
    }
  } catch {
    cachedSecret = crypto.randomUUID() + crypto.randomUUID()
  }
  return cachedSecret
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

export async function sendCode(email: string): Promise<{ success: boolean; error?: string }> {
  const existingUser = findUserByEmail(email)
  if (existingUser?.bannedAt) {
    return { success: false, error: '该账号已被封禁' }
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

export async function verifyCodeAndLogin(email: string, code: string): Promise<{ success: boolean; token?: string; user?: AuthUser; error?: string }> {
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

  await deleteCode(email)
  const user = await createOrUpdateUser(email)
  const token = issueToken({ id: user.id, email: user.email, tokenVersion: user.tokenVersion })
  return { success: true, token, user: { id: user.id, email: user.email } }
}
