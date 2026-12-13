import crypto from 'crypto'
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import { verifyPassword } from './aiService.js'
import { executeDatabase, queryDatabase } from './databaseService.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const SECRET_FILE = path.join(__dirname, '..', '..', '.admin-token-secret')
const TOKEN_TTL_MS = 30 * 60 * 1000

function getSecret(): string {
  try {
    const value = fs.readFileSync(SECRET_FILE, 'utf-8').trim()
    if (value) return value
  } catch {}
  const value = crypto.randomBytes(32).toString('hex')
  try { fs.writeFileSync(SECRET_FILE, value, { encoding: 'utf-8', mode: 0o600 }) } catch {}
  return value
}

const secret = getSecret()

function sign(payload: string): string {
  return crypto.createHmac('sha256', secret).update(payload).digest('base64url')
}

export function createAdminToken(): string {
  const payload = Buffer.from(JSON.stringify({ exp: Date.now() + TOKEN_TTL_MS })).toString('base64url')
  return `${payload}.${sign(payload)}`
}

export function verifyAdminToken(token: string): boolean {
  const [payload, signature] = token.split('.')
  if (!payload || !signature) return false
  const expected = sign(payload)
  if (signature.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expected))) return false
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf-8')) as { exp?: number }
    return typeof data.exp === 'number' && data.exp > Date.now()
  } catch {
    return false
  }
}

export function authenticateAdmin(password: string): string | null {
  return password && verifyPassword(password) ? createAdminToken() : null
}

// ===== 管理员邮箱（管理员登录 = 邮箱 + 管理员密码） =====
// 设计原则：没有默认值。必须在 .env 中以 ADMIN_EMAIL 手动指定，
// 避免默认值泄漏、多环境串号，或误以为"换台服务器还是同一个管理员邮箱"。
function normalizeEmail(email: string): string {
  return email.toLowerCase().trim()
}

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && email.length <= 100
}

const ADMIN_EMAIL_HINT = '未配置管理员登录邮箱：请在 .env 中手动设置 ADMIN_EMAIL=你的邮箱，然后重启服务'

/** 返回已配置的管理员邮箱；未配置或格式非法时返回 null（绝不回退默认值） */
export function getAdminEmail(): string | null {
  const fromEnv = process.env.ADMIN_EMAIL
  if (!fromEnv) return null
  const normalized = normalizeEmail(fromEnv)
  return isValidEmail(normalized) ? normalized : null
}

export function isAdminEmailConfigured(): boolean {
  return getAdminEmail() !== null
}

export function getAdminEmailConfigError(): string | null {
  const raw = process.env.ADMIN_EMAIL
  if (!raw) return ADMIN_EMAIL_HINT
  if (!isValidEmail(normalizeEmail(raw))) return 'ADMIN_EMAIL 格式无效，请在 .env 中填写正确的邮箱地址后重启服务'
  return null
}

/** 启动期校验：未配置管理员邮箱则拒绝启动（fail fast），避免部署后才发现无法登录后台 */
export function assertAdminEmailReady(): { ok: boolean; email?: string; error?: string } {
  const email = getAdminEmail()
  if (email) return { ok: true, email }
  return { ok: false, error: getAdminEmailConfigError() || ADMIN_EMAIL_HINT }
}

export function isAdminEmail(email: string): boolean {
  const configured = getAdminEmail()
  if (!configured) return false
  if (!email || !isValidEmail(normalizeEmail(email))) return false
  return normalizeEmail(email) === configured
}

// 管理员登录校验：邮箱必须匹配 + 管理员密码正确
export function authenticateAdminWithEmail(email: string, password: string): { token?: string; error?: string; code?: string } {
  const configured = getAdminEmail()
  if (!configured) {
    return { error: getAdminEmailConfigError() || ADMIN_EMAIL_HINT, code: 'ADMIN_EMAIL_NOT_CONFIGURED' }
  }
  if (!isValidEmail(normalizeEmail(email))) return { error: '请输入有效的管理员邮箱' }
  if (!isAdminEmail(email)) return { error: '管理员邮箱或密码错误' }
  const token = authenticateAdmin(password)
  if (!token) return { error: '管理员邮箱或密码错误' }
  return { token }
}

// ===== 管理员登录失败锁定（防止分布式慢速爆破） =====
const MAX_FAILED_ATTEMPTS = 5
const LOCKOUT_MS = 15 * 60 * 1000
const ATTEMPT_WINDOW_MS = 15 * 60 * 1000

interface AttemptRecord {
  failures: number
  windowStartedAt: number
  lockedUntil: number
}

const attempts = new Map<string, AttemptRecord>()

function attemptKey(email: string, ip: string): string {
  // 同时按邮箱与来源 IP 计数：换 IP 也绕不过按邮箱的锁定
  return `${normalizeEmail(email)}::${ip}`
}

export function getAdminLockoutSeconds(email: string, ip: string): number {
  const record = attempts.get(attemptKey(email, ip))
  if (!record) return 0
  const remaining = record.lockedUntil - Date.now()
  return remaining > 0 ? Math.ceil(remaining / 1000) : 0
}

export function recordAdminLoginFailure(email: string, ip: string): { locked: boolean; failedAttempts: number } {
  const key = attemptKey(email, ip)
  const now = Date.now()
  let record = attempts.get(key)
  if (!record || now - record.windowStartedAt > ATTEMPT_WINDOW_MS) {
    record = { failures: 0, windowStartedAt: now, lockedUntil: 0 }
  }
  record.failures += 1
  if (record.failures >= MAX_FAILED_ATTEMPTS) {
    record.lockedUntil = now + LOCKOUT_MS
    record.failures = 0
    record.windowStartedAt = now
  }
  attempts.set(key, record)
  return { locked: record.lockedUntil > now, failedAttempts: record.failures }
}

export function clearAdminLoginFailures(email: string, ip: string): void {
  attempts.delete(attemptKey(email, ip))
}

export function getAdminLockoutPolicy(): { maxAttempts: number; lockoutMinutes: number } {
  return { maxAttempts: MAX_FAILED_ATTEMPTS, lockoutMinutes: Math.round(LOCKOUT_MS / 60000) }
}

// ===== 管理员登录审计 =====
export function recordAdminLoginAudit(event: 'success' | 'failure' | 'locked', email: string, ip: string, source?: string): void {
  try {
    executeDatabase(
      'INSERT INTO admin_login_audits (event, email, source_ip, source, created_at) VALUES (?, ?, ?, ?, ?)',
      [event, normalizeEmail(email).slice(0, 100) || null, ip.slice(0, 100) || null, (source || '').slice(0, 200) || null, Date.now()],
    )
  } catch { /* 审计失败不影响登录流程 */ }
}

export interface AdminLoginAuditRow {
  id: number
  event: string
  email: string | null
  sourceIp: string | null
  source: string | null
  createdAt: number
}

export function listAdminLoginAudits(limit = 50): AdminLoginAuditRow[] {
  const capped = Math.min(Math.max(Math.floor(limit) || 50, 1), 200)
  try {
    return queryDatabase<AdminLoginAuditRow>(
      'SELECT id, event, email, source_ip AS sourceIp, source, created_at AS createdAt FROM admin_login_audits ORDER BY created_at DESC LIMIT ?',
      [capped],
    )
  } catch {
    return []
  }
}
