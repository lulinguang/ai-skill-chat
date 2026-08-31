import { Router, Request, Response } from 'express'
import { sendCode, verifyCodeAndLogin, verifyToken, deleteAccount } from '../services/authService.js'
import { isMailConfigured } from '../services/mailService.js'

export const authRouter = Router()

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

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

// 发送验证码
authRouter.post('/auth/send-code', async (req: Request, res: Response) => {
  const { email } = req.body
  if (!email || typeof email !== 'string' || !EMAIL_REGEX.test(email) || email.length > 100) {
    res.status(400).json({ error: '请提供有效的邮箱地址' })
    return
  }
  if (!isMailConfigured()) {
    res.status(503).json({ error: '邮件服务未配置，请联系管理员' })
    return
  }
  const result = await sendCode(email.toLowerCase().trim())
  if (!result.success) {
    res.status(400).json({ error: result.error })
    return
  }
  res.json({ success: true })
})

// 验证码登录
authRouter.post('/auth/verify', async (req: Request, res: Response) => {
  const { email, code } = req.body
  if (!email || typeof email !== 'string' || !EMAIL_REGEX.test(email)) {
    res.status(400).json({ error: '请提供有效的邮箱地址' })
    return
  }
  if (!code || typeof code !== 'string' || !/^\d{6}$/.test(code)) {
    res.status(400).json({ error: '验证码应为 6 位数字' })
    return
  }
  const result = await verifyCodeAndLogin(email.toLowerCase().trim(), code)
  if (!result.success) {
    res.status(400).json({ error: result.error })
    return
  }
  res.json({ token: result.token, user: result.user })
})

// 获取当前登录用户
authRouter.get('/auth/me', (req: Request, res: Response) => {
  const user = extractUser(req)
  if (!user) {
    res.status(401).json({ error: '未登录' })
    return
  }
  res.json({ user })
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
