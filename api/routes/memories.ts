import { Router, Request, Response } from 'express'
import { requireAuth } from './auth.js'
import { deleteLongTermMemory, getLongTermMemories } from '../services/dataStore.js'
import { refreshLongTermMemories } from '../services/memoryService.js'

const SKILL_ID_PATTERN = /^[a-zA-Z0-9_-]+$/

function validSkillId(skillId: unknown): skillId is string {
  return typeof skillId === 'string' && skillId.length <= 50 && SKILL_ID_PATTERN.test(skillId)
}

export const memoriesRouter = Router()

memoriesRouter.get('/memories/:skillId', (req: Request, res: Response) => {
  if (!requireAuth(req, res)) return
  if (!validSkillId(req.params.skillId)) {
    res.status(400).json({ error: '无效的技能 ID' })
    return
  }
  const userId = (req as any).user.id
  res.json({ memories: getLongTermMemories(userId, req.params.skillId) })
})

memoriesRouter.post('/memories/:skillId/refresh', async (req: Request, res: Response) => {
  if (!requireAuth(req, res)) return
  if (!validSkillId(req.params.skillId)) {
    res.status(400).json({ error: '无效的技能 ID' })
    return
  }
  const userId = (req as any).user.id
  const memories = await refreshLongTermMemories(userId, req.params.skillId, true)
  res.json({ memories })
})

memoriesRouter.delete('/memories/:skillId/:memoryId', async (req: Request, res: Response) => {
  if (!requireAuth(req, res)) return
  if (!validSkillId(req.params.skillId) || typeof req.params.memoryId !== 'string' || !/^[a-f0-9-]{36}$/i.test(req.params.memoryId)) {
    res.status(400).json({ error: '无效的记忆 ID' })
    return
  }
  const userId = (req as any).user.id
  const deleted = await deleteLongTermMemory(userId, req.params.skillId, req.params.memoryId)
  if (!deleted) {
    res.status(404).json({ error: '记忆不存在' })
    return
  }
  res.json({ success: true })
})
