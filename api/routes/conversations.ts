import { Router, Request, Response } from 'express'
import { requireAuth } from './auth.js'
import {
  getUserConversations,
  getUserConversation,
  saveUserConversation,
  deleteUserConversation,
  type StoredMessage,
} from '../services/dataStore.js'

export const conversationsRouter = Router()

const MAX_MESSAGES = 200
const MAX_MESSAGE_LENGTH = 4000
const SKILL_ID_PATTERN = /^[a-zA-Z0-9_-]+$/
// role 白名单：禁止 system 等注入角色
const ALLOWED_ROLES = new Set(['user', 'assistant'])

function isValidMessage(m: any): m is StoredMessage {
  return (
    m &&
    typeof m === 'object' &&
    typeof m.content === 'string' &&
    typeof m.role === 'string' &&
    ALLOWED_ROLES.has(m.role) &&
    typeof m.timestamp === 'number' &&
    m.content.length <= MAX_MESSAGE_LENGTH
  )
}

// 列出所有角色的对话摘要
conversationsRouter.get('/conversations', (req: Request, res: Response) => {
  if (!requireAuth(req, res)) return
  const userId = (req as any).user.id
  const all = getUserConversations(userId)
  const list = Object.entries(all).map(([skillId, messages]) => ({
    skillId,
    messageCount: messages.length,
    updatedAt: messages.length > 0 ? messages[messages.length - 1].timestamp : 0,
  }))
  res.json({ conversations: list })
})

// 获取某角色对话
conversationsRouter.get('/conversations/:skillId', (req: Request, res: Response) => {
  if (!requireAuth(req, res)) return
  const userId = (req as any).user.id
  const skillId = req.params.skillId
  if (typeof skillId !== 'string' || !SKILL_ID_PATTERN.test(skillId) || skillId.length > 50) {
    res.status(400).json({ error: '无效的技能 ID' })
    return
  }
  const messages = getUserConversation(userId, skillId)
  res.json({ skillId, messages })
})

// 保存某角色对话（整体覆盖）
conversationsRouter.post('/conversations/:skillId', async (req: Request, res: Response) => {
  if (!requireAuth(req, res)) return
  const userId = (req as any).user.id
  const skillId = req.params.skillId
  if (typeof skillId !== 'string' || !SKILL_ID_PATTERN.test(skillId) || skillId.length > 50) {
    res.status(400).json({ error: '无效的技能 ID' })
    return
  }
  const { messages } = req.body
  if (!Array.isArray(messages) || messages.length > MAX_MESSAGES) {
    res.status(400).json({ error: `消息列表无效（最多 ${MAX_MESSAGES} 条）` })
    return
  }
  for (const m of messages) {
    if (!isValidMessage(m)) {
      res.status(400).json({ error: '消息格式无效' })
      return
    }
  }
  await saveUserConversation(userId, skillId, messages as StoredMessage[])
  res.json({ success: true, count: messages.length })
})

// 删除某角色对话
conversationsRouter.delete('/conversations/:skillId', async (req: Request, res: Response) => {
  if (!requireAuth(req, res)) return
  const userId = (req as any).user.id
  const skillId = req.params.skillId
  if (typeof skillId !== 'string' || !SKILL_ID_PATTERN.test(skillId)) {
    res.status(400).json({ error: '无效的技能 ID' })
    return
  }
  await deleteUserConversation(userId, skillId)
  res.json({ success: true })
})
