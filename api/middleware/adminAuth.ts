import { Request, Response, NextFunction } from 'express'
import { verifyAdminToken } from '../services/adminAuthService.js'

export function requireAdmin(req: Request, res: Response, next: NextFunction): void {
  const header = req.headers.authorization
  const token = header?.startsWith('Bearer ') ? header.slice(7) : ''
  if (!token || !verifyAdminToken(token)) {
    res.status(401).json({ error: '管理员登录已过期，请重新登录', code: 'ADMIN_AUTH_EXPIRED' })
    return
  }
  next()
}
