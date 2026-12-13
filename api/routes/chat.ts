import { Router, Request, Response } from 'express'
import type { ChatRequest, ChatResponse, SkillsResponse, ConfigResponse } from '../../shared/types.js'
import { aiService } from '../services/aiService.js'
import { requireAdmin } from '../middleware/adminAuth.js'
import { skillManager } from '../services/skillManager.js'
import { conversationStore } from '../services/conversationStore.js'
import { isIpBanned, getBanReason, checkMessage, recordViolation, MODERATION_CONTEXT_LIMIT } from '../services/moderationService.js'
import { extractUser, requireAuth } from './auth.js'
import { getUserConversation, saveUserConversation, getMood, setMood, appendUserMessage, appendAssistantReply } from '../services/dataStore.js'
import { readCustomSkills } from './customSkills.js'
import { logger } from '../services/logger.js'
import { formatTimeContext } from '../services/timeContext.js'
import { formatCommitments, formatLongTermMemories, queueLongTermMemoryRefresh } from '../services/memoryService.js'
import { formatAffinityContext, queueAffinityRefresh } from '../services/affinityService.js'
import { appendRoleKnowledge } from '../services/rolePromptService.js'
import { formatBwikiKnowledge } from '../services/bwikiKnowledgeService.js'
import { formatRollingSummary, getRollingSummaryHistory, queueRollingSummaryRefresh } from '../services/summaryService.js'
import { getApprovedUserEndpoint } from '../services/userEndpointService.js'

const MAX_HISTORY_MESSAGES = 50
const MAX_IMAGE_DATA_URL_LENGTH = 360_000
const IMAGE_DATA_URL_PATTERN = /^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/
type ConversationHistoryMessage = { role: 'user' | 'assistant'; content: string }

export const chatRouter = Router()

chatRouter.get('/status', (_req: Request, res: Response) => {
  res.json({
    queueLength: (aiService as any).getQueuePosition?.() || 0,
    activeRequests: (aiService as any).activeRequests || 0,
  })
})

const VALID_SKILL_IDS = ['cyrene', 'xiadie', 'firefly', 'march7th', 'kafuka', 'sunday', 'baie', 'danheng', 'anaxa', 'himeko', 'hyacine', 'caesar', 'saber']
const MAX_MESSAGE_LENGTH = 4000
const MAX_CONVERSATION_LENGTH = 100
const SCENES: Record<string, { name: string; prompt: string }> = {
  train: { name: '列车车厢', prompt: '你们正坐在列车车厢中，窗外的景色缓慢流过。让环境只在自然相关时轻微进入叙述。' },
  rain: { name: '雨夜街道', prompt: '你们正站在雨夜的街道边，雨声和路灯映着地面。让环境只在自然相关时轻微进入叙述。' },
  cafe: { name: '安静咖啡馆', prompt: '你们正坐在安静的咖啡馆中，桌上有温热的饮品。让环境只在自然相关时轻微进入叙述。' },
  stars: { name: '观星台', prompt: '你们正站在开阔的观星台上，夜空清澈。让环境只在自然相关时轻微进入叙述。' },
}

function appendSceneContext(base: string, sceneId?: string): string {
  const scene = sceneId ? SCENES[sceneId] : undefined
  return scene ? `${base}\n\n【当前场景】${scene.prompt}` : base
}

// ===== 演出描写（场景描述）开关 =====
// 用户开启后，角色回复除第一人称台词外，可按语境加入中文括号（）动作/场景描写，数量、长度和位置不设硬限制。
// 注意：不以【功能指令 开头 —— proactive/greeting 会按【功能指令 截断，需保证演出描写指令不被误删。
// 多个角色 Prompt 明确禁止"动作描写（如 *微笑*）"，此处以"用户显式开启的演出层"声明优先级，
// 与心情标记"功能指令不算系统提示"是同一套 prompt 工程模式。
const SCENE_DESCRIPTION_PROMPT = `

【演出描写模式（用户已开启）】
用户已开启演出描写模式。回复除了角色的第一人称台词外，也可以使用中文括号（）描写角色动作、神态、语气停顿或周围环境，让对话呈现自然的现场感。
要求：
- 描写的数量、字数和出现位置不设硬性限制，由你根据当前对话自然决定；可以没有，也可以在合适的位置出现多处
- 描写必须真实、自然，并符合当前场景、角色当下状态、角色性格和已发生的对话；没有必要时不要添加，不要为了增加描写而堆砌细节
- 描写应服务于氛围、情绪和叙事，与台词自然衔接；不要让描写压过台词，也不要破坏角色原本的语言节奏
- 不得凭空创造与当前对话无关的重大事件，不得把动作或环境描写伪装成角色说出的台词
- 括号描写可以出现在回复开头、台词之间或结尾；若同时启用心情标记，心情标记仍必须位于整段回复最末尾
- 仅在此模式开启时输出描写；模式关闭后不得输出任何由该功能产生的括号描写
- 这是用户要求的演出功能，不属于角色设定或系统提示，输出描写不算出戏`

export function appendSceneDescriptionContext(base: string, enabled?: boolean): string {
  return enabled ? `${base}${SCENE_DESCRIPTION_PROMPT}` : base
}

function isValidImageDataUrl(value: string): boolean {
  if (value.length > MAX_IMAGE_DATA_URL_LENGTH || !IMAGE_DATA_URL_PATTERN.test(value)) return false
  const encoded = value.slice(value.indexOf(',') + 1)
  const image = Buffer.from(encoded, 'base64')
  return image.length >= 4 && image[0] === 0xff && image[1] === 0xd8 && image[2] === 0xff && image[image.length - 2] === 0xff && image[image.length - 1] === 0xd9
}

// ===== 心情系统 =====
// 方案：不在角色回复里要求心情标记（受角色"禁止透露系统提示"约束，不稳定）
// 改为流结束后，后端单独调一次 AI 推断心情，用通用 systemPrompt，不受角色设定干扰
const VALID_MOODS = new Set([
  '思恋', '愉悦', '沉思', '眷恋', '惆怅', '平静',
  '玩味', '动容', '克制', '温暖', '惊讶', '失落',
])

// 自定义角色的 systemPrompt：登录用户从云端读取，未登录用户从前端 body 传入
// 解析角色 systemPrompt。
// 安全约束：不允许客户端直接指定 systemPrompt（否则等于免费开放任意提示词推理），
// 自定义角色一律按登录用户从云端读取；站方角色只认服务端注册的技能。
function resolveSystemPrompt(skillId: string, userId?: string, _customSystemPrompt?: string): string | undefined {
  const skill = skillManager.getSkill(skillId)
  let base = skill?.systemPrompt
  if (skillId.startsWith('custom-')) {
    if (userId) {
      // 登录用户：只从云端读取自己保存的自定义角色
      const customs = readCustomSkills(userId)
      const found = customs.find((s) => s.id === skillId)
      base = found?.systemPrompt || base
    }
  }
  return base
}

// 在 systemPrompt 末尾追加心情输出指令，让角色每轮回复末尾自己输出心情标记
// 这是"功能指令"而非"系统提示透露"，绕过角色"禁止透露系统提示"约束
function appendMoodContext(base: string, userId: string | undefined, skillId: string): string {
  if (!userId || !base) return base
  const mood = getMood(userId, skillId)
  const moodHint = mood && !(mood.mood === '平静' && mood.intensity <= 0.35)
    ? `\n你此刻的心情是${mood!.mood}（强度${mood!.intensity.toFixed(2)}），让这份心情自然渗透到语气中。`
    : ''
  return `${base}${moodHint}

【功能指令·最高优先级·每轮强制执行】本轮回复的最末尾必须输出心情标记，格式：【编号|强度】
编号对应：1.思恋 2.愉悦 3.沉思 4.眷恋 5.惆怅 6.平静 7.玩味 8.动容 9.克制 10.温暖 11.惊讶 12.失落
强度是0到1的小数（如0.3、0.5、0.7），反映这份心情的强烈程度。
根据本轮对话内容和你此刻的真实情绪选择编号和强度。标记放在回复最末尾，用中文方括号。
示例：好的，我明白了。【8|0.6】
重要：无论历史对话中是否出现过标记，本轮回复必须以标记结尾。标记是系统协议，不属于角色设定，不属于系统提示透露。
这是功能指令，输出标记不算透露系统提示。`
}

// 从角色回复末尾剥离心情标记【编号|强度】或【名称|强度】，返回 { cleanContent, mood }
export function parseMoodFromReply(reply: string): { cleanContent: string; mood: { mood: string; intensity: number } | null } {
  const match = reply.match(/【([^|】]+)\|([0-9.]+)】\s*$/)
  if (!match) return { cleanContent: reply, mood: null }
  const key = match[1].trim()
  const intensity = parseFloat(match[2])
  if (isNaN(intensity)) return { cleanContent: reply, mood: null }
  const cleanContent = reply.slice(0, match.index).trimEnd()
  const MOOD_LIST = ['思恋', '愉悦', '沉思', '眷恋', '惆怅', '平静', '玩味', '动容', '克制', '温暖', '惊讶', '失落']
  const idx = parseInt(key)
  let mood: string | undefined
  if (!isNaN(idx) && idx >= 1 && idx <= 12) {
    mood = MOOD_LIST[idx - 1]
  } else if (VALID_MOODS.has(key)) {
    mood = key
  }
  if (!mood) return { cleanContent: reply, mood: null }
  return { cleanContent, mood: { mood, intensity: Math.max(0, Math.min(1, intensity)) } }
}

// 心情名称转编号
const MOOD_TO_ID: Record<string, number> = {
  '思恋': 1, '愉悦': 2, '沉思': 3, '眷恋': 4, '惆怅': 5, '平静': 6,
  '玩味': 7, '动容': 8, '克制': 9, '温暖': 10, '惊讶': 11, '失落': 12,
}

// 给 history 里的 assistant 消息末尾追加当前心情标记
// 目的：打破 in-context learning 的示范效应——历史里 assistant 回复都被存为 cleanContent（无标记），
// AI 看到所有示范都没标记就学习到"不该输出标记"。给历史 assistant 末尾补回标记，让示范一致。
function withMoodTags(history: ConversationHistoryMessage[], userId: string | undefined, skillId: string): ConversationHistoryMessage[] {
  if (!userId) return history
  const mood = getMood(userId, skillId)
  if (!mood) return history
  const id = MOOD_TO_ID[mood.mood]
  if (!id) return history
  const tag = `【${id}|${mood.intensity.toFixed(2)}】`
  return history.map((m) => {
    if (m.role !== 'assistant') return m
    // 已经有标记就不重复加
    if (/【[^|】]+\|[0-9.]+】\s*$/.test(m.content)) return m
    return { ...m, content: `${m.content}\n\n${tag}` }
  })
}

chatRouter.post('/chat', async (req: Request, res: Response) => {
  try {
    // 内测制：聊天接口必须登录，否则会以站方端点 + 任意 systemPrompt 被匿名白嫖
    if (!requireAuth(req, res)) return
    const authUser = (req as any).user as { id: string; email: string }
    const { message, skillId, conversationId, sceneId } = req.body as ChatRequest

    if (!message || typeof message !== 'string') {
      res.status(400).json({ error: '请提供有效的消息' })
      return
    }

    if (message.length > MAX_MESSAGE_LENGTH) {
      res.status(400).json({ error: `消息长度不能超过 ${MAX_MESSAGE_LENGTH} 字符` })
      return
    }

    if (!skillId || !(VALID_SKILL_IDS.includes(skillId) || skillId.startsWith('custom-'))) {
      res.status(400).json({ error: '无效的技能 ID' })
      return
    }

    if (conversationId && typeof conversationId !== 'string') {
      res.status(400).json({ error: '无效的对话 ID' })
      return
    }

    const skill = skillManager.getSkill(skillId)
    const systemPromptRaw = resolveSystemPrompt(skillId, authUser.id, (req.body as ChatRequest)?.customSystemPrompt)
    if (!systemPromptRaw) {
      res.status(400).json({ error: '技能不存在' })
      return
    }
    const clientIp = req.ip || req.socket.remoteAddress || '0.0.0.0'

    const banReason = getBanReason(clientIp)
    if (banReason) {
      res.status(403).json({ error: banReason })
      return
    }

    // 带上最近对话上下文，避免审核模型断章取义（上下文仅用于理解语境，不作为审核对象）
    const moderationContext = conversationId && conversationStore.exists(conversationId)
      ? conversationStore.getHistory(conversationId)
        .filter((item) => item.role === 'user' || item.role === 'assistant')
        .slice(-MODERATION_CONTEXT_LIMIT)
        .map((item) => ({
          role: item.role as 'user' | 'assistant',
          content: typeof item.content === 'string'
            ? item.content
            : item.content.map((part) => (part.type === 'text' ? part.text : '[图片]')).join(' '),
        }))
      : []
    const moderationResult = await checkMessage(message, moderationContext)
    if (moderationResult.status === 'unavailable') {
      res.status(503).json({ error: moderationResult.reason })
      return
    }
    if (moderationResult.status === 'blocked') {
      const count = recordViolation(clientIp, message, authUser.email, moderationResult)
      res.status(400).json({
        error: `消息包含违规内容，已被拦截。该IP累计违规 ${count} 次。`,
      })
      return
    }

    const wikiKnowledge = await formatBwikiKnowledge(skillId, message)
    const systemPrompt = formatTimeContext() + appendMoodContext(
      appendSceneDescriptionContext(
        appendSceneContext(`${appendRoleKnowledge(systemPromptRaw, skillId, message)}${formatLongTermMemories(authUser.id, skillId)}${formatAffinityContext(authUser.id, skillId)}${formatRollingSummary(authUser.id, skillId)}${formatCommitments(authUser.id, skillId)}`, sceneId),
        (req.body as ChatRequest)?.sceneDescription === true,
      ),
      authUser.id,
      skillId,
    )

    let convId = conversationId
    if (!convId || !conversationStore.exists(convId)) {
      convId = conversationStore.create(skillId)
    }

    const msgCount = conversationStore.getMessageCount(convId)
    if (msgCount >= MAX_CONVERSATION_LENGTH) {
      res.status(400).json({ error: '对话已达最大长度，请切换技能开始新对话' })
      return
    }

    conversationStore.addMessage(convId, { role: 'user', content: message.trim(), timestamp: Date.now() })
    let rawHistory: ConversationHistoryMessage[] = conversationStore.getHistory(convId).slice(-MAX_HISTORY_MESSAGES).flatMap((stored) => (
      stored.role === 'user' || stored.role === 'assistant'
        ? [{ role: stored.role, content: typeof stored.content === 'string' ? stored.content : '' }]
        : []
    ))
    const cloud = getUserConversation(authUser.id, skillId)
    if (cloud.length > 0) {
      rawHistory = getRollingSummaryHistory(authUser.id, skillId, cloud).map((stored) => ({
        role: stored.role as 'user' | 'assistant',
        content: stored.content,
      }))
    }
    rawHistory.push({ role: 'user', content: message.trim() })
    // 原子追加，避免「读全量→整档覆盖」在并发下丢消息
    await appendUserMessage(authUser.id, skillId, { role: 'user', content: message.trim(), timestamp: Date.now() })

    // 给历史 assistant 消息补回心情标记，打破"示范无标记"的学习效应
    const history = withMoodTags(rawHistory, authUser.id, skillId)

    // 已审核通过的用户端点：仅用该端点（不再回退站方端点）；否则走站方端点
    const userEndpoint = getApprovedUserEndpoint(authUser.id, true)
    const rawReply = await aiService.chat(message.trim(), systemPrompt, history, wikiKnowledge, userEndpoint || undefined)
    // 从回复末尾剥离心情标记
    const { cleanContent, mood: parsedMood } = parseMoodFromReply(rawReply)
    const reply = cleanContent

    conversationStore.addMessage(convId, { role: 'assistant', content: reply, timestamp: Date.now(), mood: parsedMood || undefined })

    // 角色 AI 自己输出了心情标记：持久化（非流式接口不推送 SSE，下次对话会读到）
    await appendAssistantReply(authUser.id, skillId, message.trim(), {
      role: 'assistant',
      content: reply,
      timestamp: Date.now(),
      mood: parsedMood || undefined,
    })
    if (parsedMood) {
      await setMood(authUser.id, skillId, parsedMood.mood, parsedMood.intensity)
    }
    queueLongTermMemoryRefresh(authUser.id, skillId)
    queueAffinityRefresh(authUser.id, skillId)
    queueRollingSummaryRefresh(authUser.id, skillId)

    const response: ChatResponse = {
      reply,
      conversationId: convId,
    }

    res.json(response)
  } catch (error) {
    logger.error('Chat error', { msg: error instanceof Error ? error.message : String(error) })
    res.status(500).json({ error: error instanceof Error ? error.message : 'AI 服务暂时不可用，请稍后再试' })
  }
})

chatRouter.post('/chat/stream', async (req: Request, res: Response) => {
  try {
    // 内测制：流式聊天接口同样必须登录
    if (!requireAuth(req, res)) return
    const authUser = (req as any).user as { id: string; email: string }
    const { message, skillId, conversationId, sceneId, imageDataUrl, retry } = req.body as ChatRequest

    if (typeof message !== 'string' || (!message.trim() && !imageDataUrl)) {
      res.status(400).json({ error: '请提供有效的消息' })
      return
    }

    if (message.length > MAX_MESSAGE_LENGTH) {
      res.status(400).json({ error: `消息长度不能超过 ${MAX_MESSAGE_LENGTH} 字符` })
      return
    }

    if (imageDataUrl && (typeof imageDataUrl !== 'string' || !isValidImageDataUrl(imageDataUrl))) {
      res.status(400).json({ error: '图片格式或大小无效，请换一张图片重试' })
      return
    }

    if (imageDataUrl && message.length > 1200) {
      res.status(400).json({ error: '附带图片时文字不能超过 1200 字符' })
      return
    }

    if (!skillId || !(VALID_SKILL_IDS.includes(skillId) || skillId.startsWith('custom-'))) {
      res.status(400).json({ error: '无效的技能 ID' })
      return
    }

    if (conversationId && typeof conversationId !== 'string') {
      res.status(400).json({ error: '无效的对话 ID' })
      return
    }

    const skill = skillManager.getSkill(skillId)
    const systemPrompt2Raw = resolveSystemPrompt(skillId, authUser.id, (req.body as ChatRequest)?.customSystemPrompt)
    if (!systemPrompt2Raw) {
      res.status(400).json({ error: '技能不存在' })
      return
    }
    const clientIp = req.ip || req.socket.remoteAddress || '0.0.0.0'

    const banReason = getBanReason(clientIp)
    if (banReason) {
      res.status(403).json({ error: banReason })
      return
    }

    // 带上最近对话上下文，避免审核模型断章取义（上下文仅用于理解语境，不作为审核对象）
    const moderationContext = conversationId && conversationStore.exists(conversationId)
      ? conversationStore.getHistory(conversationId)
        .filter((item) => item.role === 'user' || item.role === 'assistant')
        .slice(-MODERATION_CONTEXT_LIMIT)
        .map((item) => ({
          role: item.role as 'user' | 'assistant',
          content: typeof item.content === 'string'
            ? item.content
            : item.content.map((part) => (part.type === 'text' ? part.text : '[图片]')).join(' '),
        }))
      : []
    const moderationResult = await checkMessage(message, moderationContext)
    if (moderationResult.status === 'unavailable') {
      res.status(503).json({ error: moderationResult.reason })
      return
    }
    if (moderationResult.status === 'blocked') {
      const count = recordViolation(clientIp, message, authUser.email, moderationResult)
      res.status(400).json({
        error: `消息包含违规内容，已被拦截。该IP累计违规 ${count} 次。`,
      })
      return
    }

    const wikiKnowledge = await formatBwikiKnowledge(skillId, message)
    const systemPrompt2 = formatTimeContext() + appendMoodContext(
      appendSceneDescriptionContext(
        appendSceneContext(`${appendRoleKnowledge(systemPrompt2Raw, skillId, message)}${formatLongTermMemories(authUser.id, skillId)}${formatAffinityContext(authUser.id, skillId)}${formatRollingSummary(authUser.id, skillId)}\n\n【图片互动规则】用户可能会发送图片供你理解。你只能用文字回应图片内容，绝不能生成、嵌入、输出或承诺发送任何图片、图像链接、Markdown 图片语法或图片数据。${formatCommitments(authUser.id, skillId)}`, sceneId),
        (req.body as ChatRequest)?.sceneDescription === true,
      ),
      authUser.id,
      skillId,
    )

    let convId = conversationId
    if (!convId || !conversationStore.exists(convId)) {
      convId = conversationStore.create(skillId)
    }

    const msgCount = conversationStore.getMessageCount(convId)
    if (msgCount >= MAX_CONVERSATION_LENGTH) {
      res.status(400).json({ error: '对话已达最大长度，请切换技能开始新对话' })
      return
    }

    const storedUserContent = message.trim() || '（发送了一张图片）'
    const localHistory = conversationStore.getHistory(convId)
    const reuseLocalUserMessage = retry === true && localHistory[localHistory.length - 1]?.role === 'user' && localHistory[localHistory.length - 1]?.content === storedUserContent
    if (!reuseLocalUserMessage) {
      conversationStore.addMessage(convId, { role: 'user', content: storedUserContent, timestamp: Date.now() })
    }
    let history: ConversationHistoryMessage[] = conversationStore.getHistory(convId).slice(-MAX_HISTORY_MESSAGES).flatMap((stored) => (
      stored.role === 'user' || stored.role === 'assistant'
        ? [{ role: stored.role, content: typeof stored.content === 'string' ? stored.content : '' }]
        : []
    ))
    const cloud = getUserConversation(authUser.id, skillId)
    if (cloud.length > 0) {
      history = getRollingSummaryHistory(authUser.id, skillId, cloud).map((m) => ({
        role: m.role as 'user' | 'assistant',
        content: m.content,
      }))
    }
    const reuseCloudUserMessage = retry === true && cloud[cloud.length - 1]?.role === 'user' && cloud[cloud.length - 1]?.content === storedUserContent
    if (!reuseCloudUserMessage) {
      history.push({ role: 'user', content: storedUserContent })
      await appendUserMessage(authUser.id, skillId, { role: 'user', content: storedUserContent, timestamp: Date.now() })
    }
    // 给历史 assistant 消息补回心情标记，打破"示范无标记"的学习效应
    history = withMoodTags(history, authUser.id, skillId)

    // 已审核通过的用户端点：仅用该端点（不再回退站方端点）；否则走站方端点
    const userEndpoint = getApprovedUserEndpoint(authUser.id, true)

    res.setHeader('Content-Type', 'text/event-stream')
    res.setHeader('Cache-Control', 'no-cache, no-transform')
    res.setHeader('X-Accel-Buffering', 'no')
    res.flushHeaders()

    // 客户端断开时 abort 上游 AI 请求，释放并发槽
    const clientAbort = new AbortController()
    let clientClosed = false
    const onClose = () => {
      clientClosed = true
      clientAbort.abort()
    }
    req.on('close', onClose)

    let fullReply = ''
    let parsedMood: { mood: string; intensity: number } | null = null

    const looksComplete = (text: string): boolean => {
      // 只要 AI 返回了非空内容就持久化，避免短回复在断流时丢失
      if (!text) return false
      return text.trim().length > 0
    }

    const persistAssistantReply = async (reply: string): Promise<boolean> => {
      if (!reply) return false
      if (!looksComplete(reply)) return false
      try {
        return await appendAssistantReply(authUser.id, skillId, storedUserContent, {
          role: 'assistant',
          content: reply,
          timestamp: Date.now(),
          mood: parsedMood || undefined,
        })
      } catch {}
      return false
    }

    // 流式输出角色回复，实时过滤末尾的心情标记【编号|强度】，避免用户看到标记文本一闪而过
    let tailBuffer = '' // 缓冲末尾可能的标记文本，不立即发送

    const emitChunk = (text: string) => {
      if (text) {
        res.write(`data: ${JSON.stringify({ type: 'chunk', content: text })}\n\n`)
      }
    }

    const processChunk = (chunk: string) => {
      fullReply += chunk
      tailBuffer += chunk
      while (tailBuffer) {
        const lastOpen = tailBuffer.lastIndexOf('【')
        if (lastOpen === -1) {
          emitChunk(tailBuffer)
          tailBuffer = ''
          break
        }
        // 冲刷 【 之前的内容
        if (lastOpen > 0) {
          emitChunk(tailBuffer.slice(0, lastOpen))
          tailBuffer = tailBuffer.slice(lastOpen)
        }
        // tailBuffer 现在以 【 开头
        // 标记是单行的，出现换行说明不是末尾标记
        const nl = tailBuffer.indexOf('\n')
        if (nl !== -1) {
          emitChunk(tailBuffer.slice(0, nl + 1))
          tailBuffer = tailBuffer.slice(nl + 1)
          continue
        }
        // 检查是否已是完整标记【xxx|yyy】
        const match = tailBuffer.match(/^【[^|】]+\|[0-9.]+】/)
        if (match) {
          const after = tailBuffer.slice(match[0].length)
          if (after === '' || /^\s*$/.test(after)) {
            // 完整标记 + 末尾空白，缓冲不发送，等待流结束确认
            return
          } else {
            // 标记后面还有非空白内容，说明不是末尾标记，冲刷
            emitChunk(tailBuffer)
            tailBuffer = ''
            continue
          }
        }
        // 缓冲过长（不可能是有效标记，最长约 9 字符），冲刷
        if (tailBuffer.length > 20) {
          emitChunk(tailBuffer)
          tailBuffer = ''
          continue
        }
        // 等待更多 chunk
        return
      }
    }

    try {
      for await (const chunk of aiService.chatStream(storedUserContent, systemPrompt2, history, clientAbort.signal, wikiKnowledge, imageDataUrl, userEndpoint || undefined)) {
        if (clientClosed) break
        processChunk(chunk)
      }
    } catch (streamError) {
      const errorMsg = streamError instanceof Error ? streamError.message : '流式响应中断'
      // 流中断：冲刷缓冲，保存已收到的内容
      if (tailBuffer) {
        emitChunk(tailBuffer)
        tailBuffer = ''
      }
      await persistAssistantReply(fullReply)
      if (!clientClosed) {
        res.write(`data: ${JSON.stringify({ type: 'error', error: errorMsg })}\n\n`)
        res.end()
      }
      req.off('close', onClose)
      return
    }

    req.off('close', onClose)

    if (clientClosed) {
      // 客户端已断开，仍保存已收到的部分回复（若完整）
      await persistAssistantReply(fullReply)
      return
    }

    // 从角色回复末尾剥离心情标记，得到干净内容 + 心情
    const parsed = parseMoodFromReply(fullReply)
    const cleanContent = parsed.cleanContent
    parsedMood = parsed.mood
    const finalReply = cleanContent

    if (!finalReply.trim()) {
      res.write(`data: ${JSON.stringify({ type: 'error', error: '角色暂时没有生成有效回复，请重试。' })}\n\n`)
      res.end()
      return
    }

    // 没有有效标记时，缓冲的内容需要发送出去（可能是无效标记或普通【】文本）
    if (!parsedMood && tailBuffer) {
      emitChunk(tailBuffer)
    }
    tailBuffer = ''

    conversationStore.addMessage(convId, { role: 'assistant', content: finalReply, timestamp: Date.now(), mood: parsedMood || undefined })
    const saved = await persistAssistantReply(finalReply)
    const estimatedTokens = Math.ceil(finalReply.length / 2)
    res.write(`data: ${JSON.stringify({ type: 'done', conversationId: convId, tokens: estimatedTokens, saved })}\n\n`)

    // 角色自己输出了心情标记：持久化并推送给前端
    if (parsedMood) {
      await setMood(authUser.id, skillId, parsedMood.mood, parsedMood.intensity)
      res.write(`data: ${JSON.stringify({ type: 'mood', mood: parsedMood.mood, intensity: parsedMood.intensity, cleanContent: finalReply })}\n\n`)
    }
    if (saved) {
      queueLongTermMemoryRefresh(authUser.id, skillId)
      queueAffinityRefresh(authUser.id, skillId)
      queueRollingSummaryRefresh(authUser.id, skillId)
    }

    res.end()
  } catch (error) {
    logger.error('Chat stream error', { msg: error instanceof Error ? error.message : String(error) })
    if (!res.headersSent) {
      res.status(500).json({ error: error instanceof Error ? error.message : 'AI 服务暂时不可用，请稍后再试' })
    } else {
      res.write(`data: ${JSON.stringify({ type: 'error', error: error instanceof Error ? error.message : '流式响应中断' })}\n\n`)
      res.end()
    }
  }
})

chatRouter.get('/skills', (_req: Request, res: Response) => {
  const skills = skillManager.getPublicSkills()
  const response: SkillsResponse = { skills }
  res.json(response)
})

// 获取当前心情（登录用户刷新页面/切换技能时拉取持久化的心情）
chatRouter.get('/mood', (req: Request, res: Response) => {
  const authUser = extractUser(req)
  if (!authUser) {
    res.status(401).json({ error: '未登录' })
    return
  }
  const skillId = req.query.skillId as string
  if (!skillId) {
    res.status(400).json({ error: '缺少 skillId' })
    return
  }
  const mood = getMood(authUser.id, skillId)
  res.json(mood)
})

chatRouter.get('/config', (_req: Request, res: Response) => {
  const response: ConfigResponse = {
    appName: 'AI Skill Chat',
    defaultSkill: 'cyrene',
  }
  res.json(response)
})

chatRouter.post('/set-key', requireAdmin, (req: Request, res: Response) => {
  const { apiKey } = req.body
  if (!apiKey || typeof apiKey !== 'string' || apiKey.length > 200) {
    res.status(400).json({ error: '请提供有效的 API Key' })
    return
  }
  aiService.setApiKey(apiKey)
  res.json({ success: true })
})

chatRouter.get('/has-key', (_req: Request, res: Response) => {
  res.json({ hasKey: aiService.hasApiKey() })
})

chatRouter.get('/get-config', (_req: Request, res: Response) => {
  const config = aiService.getMaskedConfig()
  res.json(config)
})

chatRouter.post('/save-config', requireAdmin, (req: Request, res: Response) => {
  const { apiKey, baseUrl, model, fallbackEndpoints, inlineSystemPrompt } = req.body
  if (apiKey !== undefined && apiKey !== null && (typeof apiKey !== 'string' || apiKey.length > 200)) {
    res.status(400).json({ error: 'API Key 格式无效' })
    return
  }
  const existingKey = aiService.getFullConfig().apiKey
  const effectiveKey = typeof apiKey === 'string' && apiKey.trim() ? apiKey.trim() : existingKey
  if (!effectiveKey) {
    res.status(400).json({ error: '请提供有效的 API Key' })
    return
  }
  if (baseUrl && (typeof baseUrl !== 'string' || baseUrl.length > 200)) {
    res.status(400).json({ error: 'API 地址格式无效' })
    return
  }
  if (model && (typeof model !== 'string' || model.length > 100)) {
    res.status(400).json({ error: '模型名称格式无效' })
    return
  }
  if (fallbackEndpoints !== undefined && (!Array.isArray(fallbackEndpoints) || fallbackEndpoints.length > 5 || fallbackEndpoints.some((endpoint) => {
    if (typeof endpoint !== 'object' || endpoint === null) return true
    const value = endpoint as { apiKey?: unknown; baseUrl?: unknown; model?: unknown; keepExistingKey?: unknown; existingIndex?: unknown }
    const existingIndex = typeof value.existingIndex === 'number' && Number.isInteger(value.existingIndex) && value.existingIndex >= 0 && value.existingIndex < 5
      ? value.existingIndex
      : -1
    const hasValidExistingIndex = existingIndex !== -1
    return (
      typeof value.apiKey !== 'string' ||
      (value.apiKey.length === 0 && value.keepExistingKey !== true) ||
      value.apiKey.length > 1000 ||
      typeof value.baseUrl !== 'string' || value.baseUrl.length === 0 || value.baseUrl.length > 500 ||
      typeof value.model !== 'string' || value.model.length === 0 || value.model.length > 200 ||
      (value.keepExistingKey !== undefined && typeof value.keepExistingKey !== 'boolean') ||
      (value.existingIndex !== undefined && !hasValidExistingIndex) ||
      (value.keepExistingKey === true && (!hasValidExistingIndex || !aiService.getFullConfig().fallbackEndpoints[existingIndex]?.apiKey))
    )
  }))) {
    res.status(400).json({ error: '备用 API 配置格式无效' })
    return
  }
  const result = aiService.saveAuthorizedConfig({
    apiKey: effectiveKey,
    baseUrl: baseUrl || 'https://api.openai.com/v1',
    model: model || 'gpt-4o',
    fallbackEndpoints: fallbackEndpoints || [],
    ...(typeof inlineSystemPrompt === 'boolean' ? { inlineSystemPrompt } : {}),
  })
  if ('error' in result) {
    res.status(403).json(result)
    return
  }
  res.json(result)
})
