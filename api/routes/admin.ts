import { Router, Request, Response } from 'express'
import { authenticateAdmin } from '../services/adminAuthService.js'
import { requireAdmin } from '../middleware/adminAuth.js'
import {
  getModerationState,
  setModerationEnabled,
  banIp,
  unbanIp,
  clearViolations,
  getModerationAiConfigMasked,
  updateModerationAiConfig,
  hasModerationAiKey,
} from '../services/moderationService.js'
import { banUser, getUserCounts, listUsers, unbanUser } from '../services/dataStore.js'
import { getJobStats } from '../services/jobService.js'
import { getRecentErrorCount, getRuntimeMetrics } from '../services/metricsService.js'
import { isFeedbackStatus, listFeedback, updateFeedbackStatus } from '../services/feedbackService.js'
import { createDatabaseBackup, getDatabaseBackupStatus } from '../services/databaseService.js'
import { getSecurityMonitoringSnapshot } from '../services/securityMonitoringService.js'

export const adminRouter = Router()

adminRouter.post('/admin/login', (req: Request, res: Response) => {
  const token = authenticateAdmin(typeof req.body?.password === 'string' ? req.body.password : '')
  if (!token) { res.status(403).json({ error: '管理员密码错误' }); return }
  res.json({ token, expiresIn: 1800 })
})

adminRouter.post('/moderation/status', requireAdmin, (_req: Request, res: Response) => {
  res.json(getModerationState())
})

adminRouter.post('/moderation/toggle', requireAdmin, (req: Request, res: Response) => {
  const { enabled } = req.body
  if (typeof enabled !== 'boolean') {
    res.status(400).json({ error: '请提供 enabled (true/false)' })
    return
  }
  setModerationEnabled(enabled)
  res.json({ success: true, enabled })
})

adminRouter.post('/moderation/ban', requireAdmin, (req: Request, res: Response) => {
  const { ip, days, reason } = req.body
  if (!ip || typeof ip !== 'string') {
    res.status(400).json({ error: '请提供有效的 IP 地址' })
    return
  }
  if (!days || typeof days !== 'number' || days < 1 || days > 365) {
    res.status(400).json({ error: '请提供封禁天数（1-365）' })
    return
  }
  banIp(ip.trim(), days, reason || '违规内容')
  res.json({ success: true, ip: ip.trim(), days })
})

adminRouter.post('/moderation/unban', requireAdmin, (req: Request, res: Response) => {
  const { ip } = req.body
  if (!ip || typeof ip !== 'string') {
    res.status(400).json({ error: '请提供 IP 地址' })
    return
  }
  unbanIp(ip.trim())
  res.json({ success: true, ip: ip.trim() })
})

adminRouter.post('/moderation/clear-violations', requireAdmin, (req: Request, res: Response) => {
  const { ip } = req.body
  if (!ip || typeof ip !== 'string') {
    res.status(400).json({ error: '请提供 IP 地址' })
    return
  }
  clearViolations(ip.trim())
  res.json({ success: true, ip: ip.trim() })
})

adminRouter.post('/moderation/ai-config', requireAdmin, (_req: Request, res: Response) => {
  res.json(getModerationAiConfigMasked())
})

adminRouter.post('/moderation/save-ai-config', requireAdmin, (req: Request, res: Response) => {
  const { apiKey, baseUrl, model } = req.body
  if (apiKey !== undefined && (typeof apiKey !== 'string' || apiKey.length > 1000)) {
    res.status(400).json({ error: '审核 API Key 格式无效' })
    return
  }
  if (baseUrl !== undefined && (typeof baseUrl !== 'string' || baseUrl.length > 500)) {
    res.status(400).json({ error: '审核 API 地址格式无效' })
    return
  }
  if (model !== undefined && (typeof model !== 'string' || model.length > 200)) {
    res.status(400).json({ error: '审核模型名称格式无效' })
    return
  }
  const saved = updateModerationAiConfig(
    typeof apiKey === 'string' ? apiKey : undefined,
    typeof baseUrl === 'string' ? baseUrl : undefined,
    typeof model === 'string' ? model : undefined,
  )
  if (!saved) {
    res.status(400).json({ error: '请提供审核 API Key' })
    return
  }
  res.json({ success: true })
})

adminRouter.post('/users/list', requireAdmin, (req: Request, res: Response) => {
  const { query } = req.body
  if (query !== undefined && (typeof query !== 'string' || query.length > 100)) {
    res.status(400).json({ error: '搜索内容无效' })
    return
  }
  const users = listUsers(query || '').map((user) => ({
    id: user.id,
    email: user.email,
    createdAt: user.createdAt,
    lastLoginAt: user.lastLoginAt,
    bannedAt: user.bannedAt,
    bannedReason: user.bannedReason,
  }))
  res.json({ users })
})

adminRouter.post('/runtime-metrics', requireAdmin, (_req: Request, res: Response) => {
  res.json({
    ...getRuntimeMetrics(),
    users: getUserCounts(),
    jobs: getJobStats(),
    database: getDatabaseBackupStatus(),
    uptime: Math.floor(process.uptime()),
    recentErrors: getRecentErrorCount(),
  })
})

adminRouter.post('/security-monitoring', requireAdmin, (_req: Request, res: Response) => {
  res.json(getSecurityMonitoringSnapshot())
})

adminRouter.post('/backup/status', requireAdmin, (_req: Request, res: Response) => {
  res.json(getDatabaseBackupStatus())
})

adminRouter.post('/backup/create', requireAdmin, (_req: Request, res: Response) => {
  try {
    res.json({ success: true, ...createDatabaseBackup() })
  } catch {
    res.status(500).json({ error: '数据库备份失败，请检查 data 目录写入权限' })
  }
})

adminRouter.post('/feedback/list', requireAdmin, (req: Request, res: Response) => {
  const { status } = req.body
  if (status !== undefined && !isFeedbackStatus(status)) {
    res.status(400).json({ error: '反馈状态无效' })
    return
  }
  res.json({ feedback: listFeedback(status) })
})

adminRouter.post('/feedback/status', requireAdmin, (req: Request, res: Response) => {
  const { id, status } = req.body
  if (typeof id !== 'string' || id.length > 100 || !isFeedbackStatus(status)) {
    res.status(400).json({ error: '反馈更新参数无效' })
    return
  }
  if (!updateFeedbackStatus(id, status)) {
    res.status(404).json({ error: '反馈不存在' })
    return
  }
  res.json({ success: true })
})

adminRouter.post('/users/ban', requireAdmin, async (req: Request, res: Response) => {
  const { userId, reason } = req.body
  if (!userId || typeof userId !== 'string') {
    res.status(400).json({ error: '请选择要封禁的账号' })
    return
  }
  if (reason !== undefined && (typeof reason !== 'string' || reason.length > 200)) {
    res.status(400).json({ error: '封禁原因无效' })
    return
  }
  const user = await banUser(userId, reason?.trim() || '违反社区规则')
  if (!user) {
    res.status(404).json({ error: '账号不存在' })
    return
  }
  res.json({ success: true })
})

adminRouter.post('/users/unban', requireAdmin, async (req: Request, res: Response) => {
  const { userId } = req.body
  if (!userId || typeof userId !== 'string') {
    res.status(400).json({ error: '请选择要解封的账号' })
    return
  }
  const user = await unbanUser(userId)
  if (!user) {
    res.status(404).json({ error: '账号不存在' })
    return
  }
  res.json({ success: true })
})
