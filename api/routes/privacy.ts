import { Router, Request, Response } from 'express'
import { requireAuth } from './auth.js'
import { getPrivacySettings, savePrivacySettings, clearLongTermMemories } from '../services/dataStore.js'
import { clearRollingSummary } from '../services/summaryService.js'

export const privacyRouter = Router()

privacyRouter.get('/privacy/settings', (req: Request, res: Response) => {
  if (!requireAuth(req, res)) return
  res.json(getPrivacySettings((req as any).user.id))
})

privacyRouter.put('/privacy/settings', async (req: Request, res: Response) => {
  if (!requireAuth(req, res)) return
  const current = getPrivacySettings((req as any).user.id)
  const allowed = ['longTermMemoryEnabled', 'autoExtractionEnabled', 'rollingSummaryEnabled', 'groupMemoryEnabled', 'diaryEnabled', 'proactiveMessagingEnabled'] as const
  const next = { ...current }
  for (const key of allowed) if (req.body?.[key] !== undefined) {
    if (typeof req.body[key] !== 'boolean') { res.status(400).json({ error: '隐私设置格式无效' }); return }
    next[key] = req.body[key]
  }
  await savePrivacySettings((req as any).user.id, next)
  if (!next.rollingSummaryEnabled) clearRollingSummary((req as any).user.id)
  res.json(next)
})

privacyRouter.delete('/privacy/memories', async (req: Request, res: Response) => {
  if (!requireAuth(req, res)) return
  const skillId = typeof req.body?.skillId === 'string' ? req.body.skillId : undefined
  if (skillId !== undefined && !/^[a-zA-Z0-9_-]{1,50}$/.test(skillId)) { res.status(400).json({ error: '角色 ID 无效' }); return }
  await clearLongTermMemories((req as any).user.id, skillId)
  res.json({ success: true })
})
