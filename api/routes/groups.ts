import { Router, Request, Response } from 'express'
import crypto from 'crypto'
import type { AIMessage } from '../../shared/types.js'
import { aiService } from '../services/aiService.js'
import { skillManager } from '../services/skillManager.js'
import { checkMessage, getBanReason, recordViolation, MODERATION_CONTEXT_LIMIT } from '../services/moderationService.js'
import { extractUser, requireAuth } from './auth.js'
import { readCustomSkills } from './customSkills.js'
import { appendGroupMessage, createGroupConversation, deleteGroupConversation, getGroupConversation, listGroupConversations } from '../services/dataStore.js'
import { formatGroupMemories, queueGroupMemoryRefresh } from '../services/groupMemoryService.js'
import { appendRoleIntegrity } from '../services/rolePromptService.js'
import { getApprovedUserEndpoint } from '../services/userEndpointService.js'
import { formatTimeContext } from '../services/timeContext.js'

const BUILTIN_SKILL_IDS = ['cyrene', 'xiadie', 'firefly', 'march7th', 'kafuka', 'sunday', 'baie', 'danheng', 'anaxa', 'himeko', 'hyacine', 'caesar', 'saber']
const MAX_GROUP_MEMBERS = 4
const MAX_GROUP_MESSAGES = 36
const MAX_GROUP_MESSAGE_LENGTH = 1200
const FOLLOW_UP_PROBABILITY = 0.28

export const groupsRouter = Router()

function resolveSkill(userId: string, skillId: string): { id: string; name: string; systemPrompt: string } | undefined {
  if (BUILTIN_SKILL_IDS.includes(skillId)) {
    const skill = skillManager.getSkill(skillId)
    return skill ? { id: skill.id, name: skill.name, systemPrompt: skill.systemPrompt } : undefined
  }
  if (!skillId.startsWith('custom-')) return undefined
  const custom = readCustomSkills(userId).find((skill) => skill.id === skillId)
  return custom ? { id: custom.id, name: custom.name, systemPrompt: custom.systemPrompt } : undefined
}

function selectSpeakers(message: string, members: Array<{ id: string; name: string }>, messages: Array<{ role: string; skillId?: string }>): Array<{ id: string; name: string }> {
  const normalized = message.toLowerCase()
  const mentioned = members.filter((member) => normalized.includes(member.id.toLowerCase()) || normalized.includes(member.name.toLowerCase()))
  const lastAssistant = [...messages].reverse().find((item) => item.role === 'assistant')?.skillId
  const prioritized = mentioned.length > 0 ? mentioned : members.filter((member) => member.id !== lastAssistant)
  const selected = prioritized.slice(0, 3)
  const remaining = members
    .filter((member) => !selected.some((speaker) => speaker.id === member.id))
    .sort(() => Math.random() - 0.5)
  const speakerCount = members.length >= 3 && Math.random() < 0.45 ? 3 : 2

  return [...selected, ...remaining].slice(0, speakerCount)
}

function groupHistory(messages: Array<{ role: 'user' | 'assistant'; content: string; skillId?: string }>, members: Map<string, string>): AIMessage[] {
  return messages.slice(-MAX_GROUP_MESSAGES).map((message) => ({
    role: message.role,
    content: message.role === 'assistant' ? `${members.get(message.skillId || '') || '角色'}：${message.content}` : message.content,
  }))
}

/**
 * 剥掉回复开头的「角色名：」标注。
 *
 * 背景：groupHistory() 把历史发言渲染成 `角色名：内容`，模型会把这个格式当成
 * 输出范式来模仿，在自己的回复开头也加上「白厄：」「昔涟：」，甚至叠加成
 * 「白厄：白厄：」。实测 95 条群聊发言中有 60 条（63%）带这种前缀，
 * 属于本不该出现在正文里的内容。
 *
 * 由于前缀可能跨多个 chunk 到达，开头要先缓冲，确认不是前缀再放行；
 * 缓冲到一定长度或遇到换行就认为不是前缀，避免吞掉正常开场。
 */
function createSpeakerLabelStripper(names: string[]) {
  const alternation = names
    .filter(Boolean)
    .map((name) => name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    .join('|')

  const patterns = alternation
    ? [
        // 【白厄】/（白厄）/ [白厄]，冒号可有可无
        new RegExp(`^\\s*[【\\[（(]\\s*(?:${alternation})\\s*[】\\]）)]\\s*[：:]?\\s*`),
        // 白厄：/ 白厄:  （必须带冒号，避免误伤正文里提到名字）
        new RegExp(`^\\s*(?:${alternation})\\s*[：:]\\s*`),
      ]
    : []

  let buffer = ''
  let settled = patterns.length === 0

  function settle(): void {
    if (settled) return
    let guard = 0
    while (guard++ < 5) {
      const hit = patterns.map((re) => buffer.match(re)).find((m) => m !== null) as RegExpMatchArray | undefined
      if (!hit) break
      buffer = buffer.slice(hit[0].length)
    }
    if (buffer.length >= 12 || buffer.includes('\n')) settled = true
  }

  return {
    /** 返回可以立即发给前端的文本；空串表示还要继续缓冲 */
    push(chunk: string): string {
      if (settled) return chunk
      buffer += chunk
      settle()
      if (!settled) return ''
      const out = buffer
      buffer = ''
      return out
    },
    /** 流结束时把缓冲区剩余内容吐出来 */
    flush(): string {
      settled = true
      const out = buffer
      buffer = ''
      return out
    },
  }
}

groupsRouter.get('/groups', (req: Request, res: Response) => {
  if (!requireAuth(req, res)) return
  res.json({ groups: listGroupConversations((req as any).user.id) })
})

groupsRouter.post('/groups', async (req: Request, res: Response) => {
  if (!requireAuth(req, res)) return
  const userId = (req as any).user.id as string
  const { title, memberSkillIds } = req.body as { title?: string; memberSkillIds?: string[] }
  const members = Array.isArray(memberSkillIds) ? [...new Set(memberSkillIds)] : []
  if (typeof title !== 'string' || !title.trim() || title.trim().length > 40) {
    res.status(400).json({ error: '群聊名称应为 1 到 40 个字符' })
    return
  }
  if (members.length < 2 || members.length > MAX_GROUP_MEMBERS || members.some((id) => !resolveSkill(userId, id))) {
    res.status(400).json({ error: `请选择 2 到 ${MAX_GROUP_MEMBERS} 名可用角色` })
    return
  }
  const group = await createGroupConversation(userId, title.trim(), members)
  res.status(201).json({ group })
})

groupsRouter.get('/groups/:groupId', (req: Request, res: Response) => {
  if (!requireAuth(req, res)) return
  const group = getGroupConversation((req as any).user.id, req.params.groupId)
  if (!group) {
    res.status(404).json({ error: '群聊不存在' })
    return
  }
  res.json({ group })
})

groupsRouter.delete('/groups/:groupId', async (req: Request, res: Response) => {
  if (!requireAuth(req, res)) return
  const removed = await deleteGroupConversation((req as any).user.id, req.params.groupId)
  if (!removed) {
    res.status(404).json({ error: '群聊不存在' })
    return
  }
  res.json({ success: true })
})

groupsRouter.post('/groups/:groupId/stream', async (req: Request, res: Response) => {
  if (!requireAuth(req, res)) return
  const user = extractUser(req)!
  const { message } = req.body as { message?: string }
  if (typeof message !== 'string' || !message.trim() || message.length > MAX_GROUP_MESSAGE_LENGTH) {
    res.status(400).json({ error: `消息应为 1 到 ${MAX_GROUP_MESSAGE_LENGTH} 个字符` })
    return
  }
  const group = getGroupConversation(user.id, req.params.groupId)
  if (!group) {
    res.status(404).json({ error: '群聊不存在' })
    return
  }
  const clientIp = req.ip || req.socket.remoteAddress || '0.0.0.0'
  const banReason = getBanReason(clientIp)
  if (banReason) {
    res.status(403).json({ error: banReason })
    return
  }
  // 群聊同样带上最近上下文，避免断章取义
  const moderationContext = (group.messages || [])
    .slice(-MODERATION_CONTEXT_LIMIT)
    .map((item) => ({ role: item.role as 'user' | 'assistant', content: item.content }))
  const moderation = await checkMessage(message, moderationContext)
  if (moderation.status === 'unavailable') {
    res.status(503).json({ error: moderation.reason })
    return
  }
  if (moderation.status === 'blocked') {
    const count = recordViolation(clientIp, message, user.email, moderation)
    res.status(400).json({ error: `消息包含违规内容，已被拦截。该IP累计违规 ${count} 次。` })
    return
  }
  const members = group.memberSkillIds.map((id) => resolveSkill(user.id, id)).filter(Boolean) as Array<{ id: string; name: string; systemPrompt: string }>
  if (members.length < 2) {
    res.status(400).json({ error: '群聊成员已不可用，请重新创建群聊' })
    return
  }
  const userMessage = { id: crypto.randomUUID(), role: 'user' as const, content: message.trim(), timestamp: Date.now() }
  const updatedGroup = await appendGroupMessage(user.id, group.id, userMessage)
  if (!updatedGroup) {
    res.status(404).json({ error: '群聊不存在' })
    return
  }
  res.setHeader('Content-Type', 'text/event-stream')
  res.setHeader('Cache-Control', 'no-cache, no-transform')
  res.setHeader('X-Accel-Buffering', 'no')
  res.flushHeaders()
  const controller = new AbortController()
  let closed = false
  const onClose = () => { closed = true; controller.abort() }
  req.on('close', onClose)
  // 已审核通过的用户端点：群聊所有角色发言都走用户自己的 key；否则走站方端点
  const userEndpoint = getApprovedUserEndpoint(user.id, true) || undefined
  const names = new Map(members.map((member) => [member.id, member.name]))
  const speakers = selectSpeakers(message, members, updatedGroup.messages)
  const emit = (data: unknown) => res.write(`data: ${JSON.stringify(data)}\n\n`)
  let followUpUsed = false
  try {
    for (const speaker of speakers) {
      if (closed) break
      const role = members.find((member) => member.id === speaker.id)!
      const memberNames = members.map((member) => member.name).join('、')
      const current = getGroupConversation(user.id, group.id)
      if (!current) break
      const messageId = crypto.randomUUID()
      const systemPrompt = formatTimeContext() + appendRoleIntegrity(`${role.systemPrompt}\n\n【群聊规则】你正在与用户和其他角色参加私密 AI 群聊。群成员：${memberNames}。你现在扮演${role.name}，只能代表自己说话；可以自然回应用户或上一位角色，不要替其他角色发言。必须提供新信息、独立感受或具体回应，禁止复述已出现的观点。保持简洁，通常 1 到 3 段。只能输出文字，禁止图片、图片链接或 Markdown 图片语法。直接以${role.name}的口吻说话即可：不要在开头写自己的名字，不要出现「名字：」这种格式（尤其不要重复自己的名字），也不要用「【名字】」这类发言标注。${formatGroupMemories(current.memory?.memories)}`)
      emit({ type: 'speaker-start', messageId, skillId: role.id })
      const stripper = createSpeakerLabelStripper([...names.values()])
      let content = ''
      for await (const chunk of aiService.chatStream('', systemPrompt, groupHistory(current.messages, names), controller.signal, '', undefined, userEndpoint)) {
        if (closed) break
        // 剥掉模型模仿历史格式加上的「角色名：」前缀
        const clean = stripper.push(chunk)
        if (!clean) continue
        content += clean
        emit({ type: 'chunk', messageId, skillId: role.id, content: clean })
      }
      if (!closed) {
        const tail = stripper.flush()
        if (tail) {
          content += tail
          emit({ type: 'chunk', messageId, skillId: role.id, content: tail })
        }
      }
      if (content.trim()) {
        await appendGroupMessage(user.id, group.id, { id: messageId, role: 'assistant', skillId: role.id, content: content.trim(), timestamp: Date.now() })
      }
      emit({ type: 'speaker-end', messageId, skillId: role.id })

      if (closed || followUpUsed || !content.trim() || Math.random() >= FOLLOW_UP_PROBABILITY) continue
      const followUpCandidates = members.filter((member) => member.id !== role.id)
      const followUpRole = followUpCandidates[Math.floor(Math.random() * followUpCandidates.length)]
      const latest = getGroupConversation(user.id, group.id)
      if (!followUpRole || !latest) continue
      followUpUsed = true
      const followUpMessageId = crypto.randomUUID()
      const followUpPrompt = formatTimeContext() + appendRoleIntegrity(`${followUpRole.systemPrompt}\n\n【群聊接话】你正在与用户和其他角色参加私密 AI 群聊。${role.name}刚刚说完一段话。仅在确实有值得补充、回应或提出不同看法时接话；不要复述、不要客套附和、不要替其他角色发言。只写 1 到 2 句，保持自然。只能输出文字，禁止图片、图片链接或 Markdown 图片语法。直接以${followUpRole.name}的口吻说话即可：不要在开头写自己的名字，不要出现「名字：」这种格式，也不要用「【名字】」这类发言标注。${formatGroupMemories(latest.memory?.memories)}`)
      // 上一段是「别的角色」说的，不能放进 assistant 角色 ——
      // 否则模型会认为「我上一条说的就是这句」，进而继续以那个角色的身份说话
      // （线上出现过 skillId 是昔涟、正文却自称遐蝶的情况）。
      // 改用 user 角色 + 方括号标注：既表达「这是别人刚说的」，也不会被当成输出格式模仿。
      const followUpHistory: AIMessage[] = [
        { role: 'user', content: `【${role.name}】${content.trim()}` },
      ]
      emit({ type: 'speaker-start', messageId: followUpMessageId, skillId: followUpRole.id })
      const followUpStripper = createSpeakerLabelStripper([...names.values()])
      let followUpContent = ''
      for await (const chunk of aiService.chatStream('', followUpPrompt, followUpHistory, controller.signal, '', undefined, userEndpoint)) {
        if (closed) break
        const clean = followUpStripper.push(chunk)
        if (!clean) continue
        followUpContent += clean
        emit({ type: 'chunk', messageId: followUpMessageId, skillId: followUpRole.id, content: clean })
      }
      if (!closed) {
        const tail = followUpStripper.flush()
        if (tail) {
          followUpContent += tail
          emit({ type: 'chunk', messageId: followUpMessageId, skillId: followUpRole.id, content: tail })
        }
      }
      if (followUpContent.trim()) {
        await appendGroupMessage(user.id, group.id, { id: followUpMessageId, role: 'assistant', skillId: followUpRole.id, content: followUpContent.trim(), timestamp: Date.now() })
      }
      emit({ type: 'speaker-end', messageId: followUpMessageId, skillId: followUpRole.id })
    }
    if (!closed) {
      queueGroupMemoryRefresh(user.id, group.id, names)
      emit({ type: 'done', groupId: group.id })
      res.end()
    }
  } catch (error) {
    if (!closed) {
      emit({ type: 'error', error: error instanceof Error ? error.message : '群聊回复失败，请稍后重试' })
      res.end()
    }
  } finally {
    req.off('close', onClose)
  }
})
