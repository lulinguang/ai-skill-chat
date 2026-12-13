import { Router, Request, Response } from 'express'
import { requireAuth } from './auth.js'
import { requireAdmin } from '../middleware/adminAuth.js'
import {
  getUserEndpointConfig,
  getUserEndpointView,
  listUserEndpointRows,
  recordUserEndpointAudit,
  setApproved,
  setDisabled,
  setRejected,
  testEndpointConfig,
  updateUserEndpointGeneration,
  upsertUserEndpoint,
} from '../services/userEndpointService.js'
import { sanitizeGenerationOptions, type GenerationOptions } from '../services/generationOptions.js'

export const userEndpointRouter = Router()

// ===== 用户侧 =====

// 查看自己的端点配置（脱敏视图）
userEndpointRouter.get('/user-endpoint', (req: Request, res: Response) => {
  if (!requireAuth(req, res)) return
  res.json(getUserEndpointView((req as any).user.id))
})

// 提交/修改自己的端点配置
userEndpointRouter.put('/user-endpoint', async (req: Request, res: Response) => {
  if (!requireAuth(req, res)) return
  const userId = (req as any).user.id
  const { baseUrl, model, apiKey, note, outputMode } = req.body ?? {}

  if (baseUrl !== undefined && (typeof baseUrl !== 'string' || !baseUrl.trim() || baseUrl.length > 200)) {
    res.status(400).json({ error: 'API 地址无效（≤200 字符）' })
    return
  }
  if (model !== undefined && (typeof model !== 'string' || !model.trim() || model.trim().length > 100)) {
    res.status(400).json({ error: '模型名称无效（≤100 字符）' })
    return
  }
  if (apiKey !== undefined && (typeof apiKey !== 'string' || !apiKey.trim() || apiKey.trim().length > 1000)) {
    res.status(400).json({ error: 'API Key 无效（≤1000 字符）' })
    return
  }
  if (note !== undefined && (typeof note !== 'string' || note.length > 200)) {
    res.status(400).json({ error: '备注无效（≤200 字符）' })
    return
  }
  if (outputMode !== undefined && outputMode !== 'standard' && outputMode !== 'extended') {
    res.status(400).json({ error: '输出模式无效' })
    return
  }

  const result = await upsertUserEndpoint(userId, {
    baseUrl: baseUrl === undefined ? undefined : baseUrl.trim(),
    model: model === undefined ? undefined : model.trim(),
    apiKey: apiKey === undefined ? undefined : apiKey.trim(),
    note: note === undefined ? undefined : note.trim(),
    outputMode: outputMode === undefined ? undefined : outputMode,
  })
  if ('error' in result) {
    res.status(400).json(result)
    return
  }
  res.json(getUserEndpointView(userId))
})

// 只调整生成参数（思考强度/温度/输出上限）与输出模式：不触发重新审核
userEndpointRouter.put('/user-endpoint/generation', async (req: Request, res: Response) => {
  if (!requireAuth(req, res)) return
  const userId = (req as any).user.id
  const { generation, outputMode } = req.body ?? {}

  if (outputMode !== undefined && outputMode !== 'standard' && outputMode !== 'extended') {
    res.status(400).json({ error: '输出模式无效' })
    return
  }
  let sanitized: GenerationOptions | undefined
  if (generation !== undefined) {
    const parsed = sanitizeGenerationOptions(generation)
    if (!parsed.ok) {
      res.status(400).json({ error: parsed.error })
      return
    }
    sanitized = parsed.value
  }

  const result = await updateUserEndpointGeneration(userId, {
    ...(sanitized !== undefined ? { generation: sanitized } : {}),
    ...(outputMode !== undefined ? { outputMode } : {}),
  })
  if ('error' in result) {
    res.status(400).json(result)
    return
  }
  res.json(getUserEndpointView(userId))
})

// ===== 管理员侧 =====

// 全部用户端点配置列表（脱敏）
userEndpointRouter.post('/admin/user-endpoints', requireAdmin, (_req: Request, res: Response) => {
  res.json({ endpoints: listUserEndpointRows() })
})

// 审核通过（pending → active）
userEndpointRouter.post('/admin/user-endpoints/:userId/approve', requireAdmin, (req: Request, res: Response) => {
  if (!setApproved(req.params.userId)) {
    res.status(404).json({ error: '该用户没有待审核的配置' })
    return
  }
  res.json({ success: true })
})

// 审核拒绝（记录原因，展示给用户）
userEndpointRouter.post('/admin/user-endpoints/:userId/reject', requireAdmin, (req: Request, res: Response) => {
  const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim().slice(0, 200) : ''
  if (!reason) {
    res.status(400).json({ error: '请填写拒绝原因' })
    return
  }
  if (!setRejected(req.params.userId, reason)) {
    res.status(404).json({ error: '该用户没有待审核的配置' })
    return
  }
  res.json({ success: true })
})

// 测试连接（用明文 key 验证端点可用性，key 不返回前端）
userEndpointRouter.post('/admin/user-endpoints/:userId/test', requireAdmin, async (req: Request, res: Response) => {
  const config = getUserEndpointConfig(req.params.userId)
  if (!config) {
    res.status(404).json({ error: '该用户没有端点配置' })
    return
  }
  const baseUrl = config.pending?.baseUrl || config.active?.baseUrl
  const model = config.pending?.model || config.active?.model
  if (!baseUrl || !model || !config.apiKey) {
    res.status(400).json({ error: '缺少可测试的端点或 API Key' })
    return
  }
  const result = await testEndpointConfig(baseUrl, config.apiKey, model)
  recordUserEndpointAudit(req.params.userId, 'test', baseUrl, config.apiKey, undefined, result.message)
  res.json(result)
})

// 停用/恢复（停用后该用户回退站方端点）
userEndpointRouter.post('/admin/user-endpoints/:userId/disable', requireAdmin, (req: Request, res: Response) => {
  const disabled = typeof req.body?.disabled === 'boolean' ? req.body.disabled : true
  if (!setDisabled(req.params.userId, disabled)) {
    res.status(404).json({ error: '该用户没有端点配置' })
    return
  }
  res.json({ success: true, disabled })
})
