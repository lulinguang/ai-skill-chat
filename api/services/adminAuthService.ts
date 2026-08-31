import crypto from 'crypto'
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import { verifyPassword } from './aiService.js'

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
