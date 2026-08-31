import { Router, Request, Response } from 'express'
import { requireAuth } from './auth.js'
import { getLongTermMemories, getPrivacySettings, getUserConversation } from '../services/dataStore.js'
import { createDiaryEntry, listDiaryEntries } from '../services/diaryService.js'
import { readCustomSkills } from './customSkills.js'
import { skillManager } from '../services/skillManager.js'
import { getRelationshipState } from '../services/affinityService.js'

const SKILL_ID_PATTERN = /^[a-zA-Z0-9_-]+$/
function validSkillId(value: unknown): value is string {
  return typeof value === 'string' && value.length <= 50 && SKILL_ID_PATTERN.test(value)
}

export const relationshipRouter = Router()

relationshipRouter.get('/relationship/:skillId', (req: Request, res: Response) => {
  if (!requireAuth(req, res)) return
  if (!validSkillId(req.params.skillId)) return res.status(400).json({ error: '无效的技能 ID' })
  res.json({ relationship: getRelationshipState((req as any).user.id, req.params.skillId) })
})

relationshipRouter.get('/relationship/:skillId/timeline', (req: Request, res: Response) => {
  if (!requireAuth(req, res)) return
  if (!validSkillId(req.params.skillId)) return res.status(400).json({ error: '无效的技能 ID' })
  const userId = (req as any).user.id
  const skillId = req.params.skillId
  const memories = getLongTermMemories(userId, skillId).map((memory) => ({ type: 'memory', id: memory.id, content: memory.content, timestamp: memory.createdAt, mood: memory.mood }))
  const messages = getUserConversation(userId, skillId)
    .filter((message) => message.role === 'assistant' && message.mood)
    .slice(-30)
    .map((message, index) => ({ type: 'mood', id: `mood-${message.timestamp}-${index}`, content: '角色的心情发生了变化', timestamp: message.timestamp, mood: message.mood }))
  res.json({ events: [...memories, ...messages].sort((a, b) => b.timestamp - a.timestamp).slice(0, 40) })
})

relationshipRouter.get('/relationship/:skillId/diaries', (req: Request, res: Response) => {
  if (!requireAuth(req, res)) return
  if (!validSkillId(req.params.skillId)) return res.status(400).json({ error: '无效的技能 ID' })
  res.json({ entries: listDiaryEntries((req as any).user.id, req.params.skillId) })
})

relationshipRouter.post('/relationship/:skillId/diaries', async (req: Request, res: Response) => {
  if (!requireAuth(req, res)) return
  if (!validSkillId(req.params.skillId)) return res.status(400).json({ error: '无效的技能 ID' })
  const userId = (req as any).user.id
  const skillId = req.params.skillId
  const builtIn = skillManager.getSkill(skillId)?.systemPrompt
  const custom = readCustomSkills(userId).find((skill) => skill.id === skillId)?.systemPrompt
  const systemPrompt = custom || builtIn
  if (!systemPrompt) return res.status(400).json({ error: '技能不存在' })
  if (!getPrivacySettings(userId).diaryEnabled) return res.status(403).json({ error: '角色日记功能已关闭，请先在隐私设置中开启' })
  if (getUserConversation(userId, skillId).length < 2) return res.status(400).json({ error: '至少对话一轮后才能写日记' })
  const entry = await createDiaryEntry(userId, skillId, systemPrompt)
  res.json({ entry })
})
