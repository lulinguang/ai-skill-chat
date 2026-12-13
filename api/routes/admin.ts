import { Router, Request, Response } from 'express'
import { authenticateAdminWithEmail, getAdminLockoutSeconds, recordAdminLoginFailure, clearAdminLoginFailures, recordAdminLoginAudit, listAdminLoginAudits, getAdminLockoutPolicy } from '../services/adminAuthService.js'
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
import { banUser, getUserCounts, listUsers, unbanUser, createInviteCodes, listInviteCodes, getInviteCodeStats, revokeInviteCode, deleteInviteCode, normalizeInviteCode } from '../services/dataStore.js'
import { getJobStats } from '../services/jobService.js'
import { getRecentErrorCount, getRuntimeMetrics } from '../services/metricsService.js'
import { isFeedbackStatus, listFeedback, updateFeedbackStatus } from '../services/feedbackService.js'
import { createDatabaseBackup, getDatabaseBackupStatus } from '../services/databaseService.js'
import { getSecurityMonitoringSnapshot } from '../services/securityMonitoringService.js'
import { aiService } from '../services/aiService.js'
import { sanitizeGenerationOptions } from '../services/generationOptions.js'

export const adminRouter = Router()

// ===== 站方 AI 端点配置（原「侧边栏设置」里的站方部分，已迁到管理控制台） =====
adminRouter.post('/admin/site-ai-config', requireAdmin, (_req: Request, res: Response) => {
  res.json(aiService.getMaskedConfig())
})

// 站方生成参数：思考强度 / 温度 / 输出上限
adminRouter.post('/admin/site-ai-generation', requireAdmin, (req: Request, res: Response) => {
  const parsed = sanitizeGenerationOptions(req.body?.generation)
  if (!parsed.ok) {
    res.status(400).json({ error: parsed.error })
    return
  }
  aiService.saveGeneration(parsed.value)
  res.json({ success: true, generation: aiService.getMaskedConfig().generation })
})

// 管理员登录：邮箱 + 管理员密码（失败 5 次锁定 15 分钟，并记录审计）
adminRouter.post('/admin/login', (req: Request, res: Response) => {
  const email = typeof req.body?.email === 'string' ? req.body.email : ''
  const password = typeof req.body?.password === 'string' ? req.body.password : ''
  const ip = req.ip || req.socket.remoteAddress || '0.0.0.0'
  const source = typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : ''

  const lockedSeconds = getAdminLockoutSeconds(email, ip)
  if (lockedSeconds > 0) {
    recordAdminLoginAudit('locked', email, ip, source)
    res.status(429).json({ error: `尝试次数过多，请在 ${Math.ceil(lockedSeconds / 60)} 分钟后重试`, retryAfterSeconds: lockedSeconds })
    return
  }

  // 密码长度上限，避免超长输入拖垮 scrypt
  if (password.length > 200) {
    recordAdminLoginFailure(email, ip)
    recordAdminLoginAudit('failure', email, ip, source)
    res.status(403).json({ error: '管理员邮箱或密码错误' })
    return
  }

  const result = authenticateAdminWithEmail(email, password)
  if (!result.token) {
    // 管理员邮箱未配置属部署问题：不计数、不返回"密码错误"以免误导排查方向
    if (result.code === 'ADMIN_EMAIL_NOT_CONFIGURED') {
      res.status(503).json({ error: result.error, code: result.code })
      return
    }
    const { locked } = recordAdminLoginFailure(email, ip)
    recordAdminLoginAudit(locked ? 'locked' : 'failure', email, ip, source)
    if (locked) {
      res.status(429).json({ error: '失败次数过多，已锁定 15 分钟', retryAfterSeconds: 15 * 60 })
      return
    }
    res.status(403).json({ error: result.error || '管理员邮箱或密码错误' })
    return
  }

  clearAdminLoginFailures(email, ip)
  recordAdminLoginAudit('success', email, ip, source)
  res.json({ token: result.token, expiresIn: 1800 })
})

// 管理员登录审计（仅登录事件，不含密码）
adminRouter.post('/admin/login-audits', requireAdmin, (req: Request, res: Response) => {
  const rawLimit = req.body?.limit
  const limit = typeof rawLimit === 'number' && Number.isFinite(rawLimit) ? rawLimit : 50
  res.json({
    audits: listAdminLoginAudits(limit),
    lockout: getAdminLockoutPolicy(),
  })
})

// ===== 内测邀请码管理 =====
const handleListInviteCodes = (_req: Request, res: Response) => {
  res.json({ codes: listInviteCodes(), stats: getInviteCodeStats() })
}

adminRouter.get('/admin/invite-codes', requireAdmin, handleListInviteCodes)
adminRouter.post('/admin/invite-codes', requireAdmin, handleListInviteCodes)

adminRouter.post('/admin/invite-codes/generate', requireAdmin, async (req: Request, res: Response) => {
  const rawCount = req.body?.count
  const count = typeof rawCount === 'number' ? Math.floor(rawCount) : 1
  if (!Number.isFinite(count) || count < 1 || count > 50) {
    res.status(400).json({ error: '单次生成数量需在 1-50 之间' })
    return
  }
  const note = typeof req.body?.note === 'string' && req.body.note.trim() ? req.body.note.trim().slice(0, 100) : undefined
  const created = await createInviteCodes(count, 'admin', note)
  res.json({ success: true, created, stats: getInviteCodeStats() })
})

adminRouter.post('/admin/invite-codes/revoke', requireAdmin, async (req: Request, res: Response) => {
  const raw = typeof req.body?.code === 'string' ? req.body.code : ''
  const code = normalizeInviteCode(raw)
  if (!code) {
    res.status(400).json({ error: '请提供邀请码' })
    return
  }
  const result = await revokeInviteCode(code, 'admin')
  if (!result.ok) {
    res.status(400).json({ error: result.error || '作废失败' })
    return
  }
  res.json({ success: true, code, stats: getInviteCodeStats() })
})

// 删除邀请码记录（仅用于清理未使用/已作废的码）
adminRouter.post('/admin/invite-codes/delete', requireAdmin, async (req: Request, res: Response) => {
  const raw = typeof req.body?.code === 'string' ? req.body.code : ''
  const code = normalizeInviteCode(raw)
  if (!code) {
    res.status(400).json({ error: '请提供邀请码' })
    return
  }
  const result = await deleteInviteCode(code)
  if (!result.ok) {
    res.status(400).json({ error: result.error || '删除失败' })
    return
  }
  res.json({ success: true, code, stats: getInviteCodeStats() })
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
