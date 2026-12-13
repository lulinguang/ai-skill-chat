import crypto from 'crypto'

/**
 * 通用密码哈希（scrypt + salt）。
 * 独立成模块是为了让「管理员密码」和「用户账号密码」共用同一套算法，
 * 同时避免 dataStore 与 aiService 之间产生循环依赖。
 */
export interface PasswordHash {
  salt: string
  hash: string
}

export function hashPassword(password: string): PasswordHash {
  const salt = crypto.randomBytes(16).toString('hex')
  const hash = crypto.scryptSync(password, salt, 64).toString('hex')
  return { salt, hash }
}

/** 恒定时间比较，避免通过响应耗时推断密码 */
export function verifyPasswordHash(password: string, record: PasswordHash): boolean {
  try {
    const inputHash = crypto.scryptSync(password, record.salt, 64).toString('hex')
    const a = Buffer.from(inputHash)
    const b = Buffer.from(record.hash)
    if (a.length !== b.length) return false
    return crypto.timingSafeEqual(a, b)
  } catch {
    return false
  }
}
