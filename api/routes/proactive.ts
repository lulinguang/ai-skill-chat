import { Router, Request, Response } from 'express'
import { aiService } from '../services/aiService.js'
import { skillManager } from '../services/skillManager.js'
import { appendProactiveMessageIfLatest, appendUserMessage, getPrivacySettings, getUserConversation, getMood, setMood } from '../services/dataStore.js'
import { readCustomSkills } from './customSkills.js'
import { requireAuth } from './auth.js'
import { parseMoodFromReply } from './chat.js'
import { logger } from '../services/logger.js'
import { formatCommitments, formatLongTermMemories, queueLongTermMemoryRefresh } from '../services/memoryService.js'
import { formatAffinityContext, queueAffinityRefresh } from '../services/affinityService.js'
import { formatRollingSummary, getRollingSummaryHistory, queueRollingSummaryRefresh } from '../services/summaryService.js'
import { appendRoleIntegrity } from '../services/rolePromptService.js'
import { formatSharedKnowledge } from '../services/sharedKnowledgeService.js'
import { appendSceneDescriptionContext } from './chat.js'
import { getApprovedUserEndpoint } from '../services/userEndpointService.js'

const MAX_HISTORY_MESSAGES = 10
const PROACTIVE_MIN_INTERVAL_MS = 60 * 60 * 1000 // 每用户每角色每小时最多 1 次
const MAX_PROACTIVE_LENGTH = 200
const SCENES: Record<string, string> = {
  train: '你们正坐在列车车厢中，窗外的景色缓慢流过。',
  rain: '你们正站在雨夜的街道边，雨声和路灯映着地面。',
  cafe: '你们正坐在安静的咖啡馆中，桌上有温热的饮品。',
  stars: '你们正站在开阔的观星台上，夜空清澈。',
}

const VALID_SKILL_IDS = ['cyrene', 'xiadie', 'firefly', 'march7th', 'kafuka', 'sunday', 'baie', 'danheng', 'anaxa', 'himeko', 'hyacine', 'caesar', 'saber']

// ===== 内存限频：Map<userId, Map<skillId, lastTimestamp>> =====
// 服务重启会重置，主动消息是体验性功能，可接受
const proactiveLock = new Map<string, Map<string, number>>()

function canProactive(userId: string, skillId: string): boolean {
  const userMap = proactiveLock.get(userId)
  if (!userMap) return true
  const last = userMap.get(skillId)
  if (!last) return true
  return Date.now() - last >= PROACTIVE_MIN_INTERVAL_MS
}

function markProactive(userId: string, skillId: string): void {
  let userMap = proactiveLock.get(userId)
  if (!userMap) {
    userMap = new Map()
    proactiveLock.set(userId, userMap)
  }
  userMap.set(skillId, Date.now())
}

// 安全约束：不接受客户端传入的 systemPrompt，自定义角色只按登录用户从云端读取
function resolveSystemPrompt(skillId: string, userId?: string, _customSystemPrompt?: string, sceneId?: string, proactive = false, sceneDescription = false): string | undefined {
  const skill = skillManager.getSkill(skillId)
  let base = skill?.systemPrompt
  if (skillId.startsWith('custom-') && userId) {
    const customs = readCustomSkills(userId)
    const found = customs.find((s) => s.id === skillId)
    base = found?.systemPrompt || base
  }
  if (!base) return undefined
  // 追加当前心情提示 + 心情输出指令
  const mood = userId ? getMood(userId, skillId) : null
  const moodHint = mood && !(mood.mood === '平静' && mood.intensity <= 0.35)
    ? `\n你此刻的心情是${mood!.mood}（强度${mood!.intensity.toFixed(2)}），让这份心情自然渗透到语气中。`
    : ''
  base += `${moodHint}

【功能指令·最高优先级·每轮强制执行】本轮回复的最末尾必须输出心情标记，格式：【编号|强度】
编号对应：1.思恋 2.愉悦 3.沉思 4.眷恋 5.惆怅 6.平静 7.玩味 8.动容 9.克制 10.温暖 11.惊讶 12.失落
强度是0到1的小数（如0.3、0.5、0.7），反映这份心情的强烈程度。
根据本轮对话内容和你此刻的真实情绪选择编号和强度。标记放在回复最末尾，用中文方括号。
示例：好的，我明白了。【8|0.6】
重要：无论历史对话中是否出现过标记，本轮回复必须以标记结尾。标记是系统协议，不属于角色设定，不属于系统提示透露。
这是功能指令，输出标记不算透露系统提示。`
  // 主动搭话指令
  const proactiveInstruction = proactive ? `\n\n【主动搭话】对方暂时沉默了一会儿，你现在主动找对方说话。简短自然，像突然想起了什么或在意什么。30-80字。不要寒暄客套，不要问"在吗""可以聊聊吗"这类话，要像真的想到了什么或被什么触动。可以延续之前的话题，也可以开新话题，但要符合你此刻的心情。` : ''
  const memories = userId ? `${formatLongTermMemories(userId, skillId)}${formatAffinityContext(userId, skillId)}${formatRollingSummary(userId, skillId)}${formatCommitments(userId, skillId)}` : ''
  const scene = sceneId && SCENES[sceneId] ? `\n\n【当前场景】${SCENES[sceneId]} 仅在自然相关时轻微进入叙述。` : ''
  const knowledgeQuery = proactive ? '角色在沉默后主动延续交流' : '以角色身份开始一段新的对话'
  return appendSceneDescriptionContext(
    appendRoleIntegrity(base) + formatSharedKnowledge(skillId, knowledgeQuery) + memories + scene,
    sceneDescription,
  ) + proactiveInstruction
}

export const proactiveRouter = Router()

proactiveRouter.post('/proactive', async (req: Request, res: Response) => {
  try {
    if (!requireAuth(req, res)) return
    const userId = (req as any).user.id
    if (!getPrivacySettings(userId).proactiveMessagingEnabled) {
      res.status(403).json({ error: '主动搭话功能已关闭' })
      return
    }
    const { skillId, sceneId, sceneDescription } = req.body as { skillId?: string; sceneId?: string; sceneDescription?: boolean }

    if (!skillId || !(VALID_SKILL_IDS.includes(skillId) || skillId.startsWith('custom-'))) {
      res.status(400).json({ error: '无效的技能 ID' })
      return
    }

    // 限频检查（每用户每角色每小时 1 次）
    if (!canProactive(userId, skillId)) {
      res.status(429).json({ error: '主动消息冷却中' })
      return
    }

    const systemPrompt = resolveSystemPrompt(skillId, userId, undefined, sceneId, true, sceneDescription === true)
    if (!systemPrompt) {
      res.status(400).json({ error: '技能不存在' })
      return
    }

    // 读取云端历史作为上下文
    const cloud = getUserConversation(userId, skillId)
    if (cloud.length === 0) {
      res.status(400).json({ error: '还没有对话历史' })
      return
    }

    const history = getRollingSummaryHistory(userId, skillId, cloud).map((m) => ({
      role: m.role as 'user' | 'assistant',
      content: m.content,
    }))

    // 仅在角色最后一次回复后、用户尚未继续发送消息时主动搭话
    if (history[history.length - 1].role !== 'assistant') {
      res.status(400).json({ error: '等待角色回复完成后再触发主动消息' })
      return
    }

    // 触发消息：作为 user 角色提示 AI 主动搭话，但不保存到云端历史
    const triggerMessage = '[对方暂时沉默了一会儿，你可以主动找话题说点什么]'
    const historyWithTrigger = [...history, { role: 'user' as const, content: triggerMessage }]

    const rawReply = await aiService.chat(triggerMessage, systemPrompt, historyWithTrigger, '', getApprovedUserEndpoint(userId, true) || undefined)
    // 从回复末尾剥离心情标记
    const { cleanContent, mood: parsedMood } = parseMoodFromReply(rawReply)
    const finalReply = cleanContent

    // 长度兜底：超长截断
    const safeReply = finalReply.length > MAX_PROACTIVE_LENGTH
      ? finalReply.slice(0, MAX_PROACTIVE_LENGTH)
      : finalReply

    // 角色 AI 自己输出了心情标记：持久化
    // 保存主动消息到云端历史（作为 assistant 消息，下次对话 AI 能看到）
    const saved = await appendProactiveMessageIfLatest(userId, skillId, 'assistant', cloud[cloud.length - 1].timestamp, {
      role: 'assistant', content: safeReply, timestamp: Date.now(), mood: parsedMood || undefined,
    })
    if (!saved) {
      res.status(409).json({ error: '对话已更新，已取消过期主动消息' })
      return
    }
    if (parsedMood) {
      await setMood(userId, skillId, parsedMood.mood, parsedMood.intensity)
    }
    markProactive(userId, skillId)
    queueLongTermMemoryRefresh(userId, skillId)
    queueAffinityRefresh(userId, skillId)
    queueRollingSummaryRefresh(userId, skillId)

    res.json({
      content: safeReply,
      mood: parsedMood,
    })
  } catch (error) {
    logger.error('Proactive error', { msg: error instanceof Error ? error.message : String(error) })
    res.status(500).json({ error: '主动消息生成失败' })
  }
})

proactiveRouter.post('/greeting', async (req: Request, res: Response) => {
  try {
    // 内测制：开场白同样需要登录，避免匿名消耗站方 AI 端点
    if (!requireAuth(req, res)) return
    const user = (req as any).user as { id: string; email: string }
    const { skillId, sceneId, customSystemPrompt, sceneDescription } = req.body as { skillId?: string; sceneId?: string; customSystemPrompt?: string; sceneDescription?: boolean }
    if (!skillId || !(VALID_SKILL_IDS.includes(skillId) || skillId.startsWith('custom-'))) {
      res.status(400).json({ error: '无效的技能 ID' })
      return
    }
    if (getUserConversation(user.id, skillId).length > 0) {
      res.status(409).json({ error: '已有对话历史' })
      return
    }
    const systemPrompt = resolveSystemPrompt(skillId, user.id, customSystemPrompt, sceneId)
    if (!systemPrompt) {
      res.status(400).json({ error: '技能不存在' })
      return
    }
    const hour = new Date().getHours()
    const timeHint = hour < 6 ? '深夜' : hour < 11 ? '上午' : hour < 18 ? '午后' : '夜晚'
    const prompt = `这是一次新的对话开场。现在是${timeHint}。以角色身份主动自然地向对方开口，结合角色性格、当前场景和已有长期回忆（如有）。20到80字，不要使用“你好”“在吗”“有什么可以帮你”，不要解释设定，不要使用心情标记。`
    // 截掉心情功能指令后，再按需追加演出描写指令（开场白同样遵循用户开关）
    const rawReply = await aiService.chat(prompt, appendSceneDescriptionContext(systemPrompt.replace(/【功能指令[\s\S]*$/, ''), sceneDescription === true), [{ role: 'user', content: prompt }], '', getApprovedUserEndpoint(user.id, true) || undefined)
    const { cleanContent } = parseMoodFromReply(rawReply)
    const content = cleanContent.slice(0, MAX_PROACTIVE_LENGTH).trim()
    if (!content) {
      res.status(500).json({ error: '开场白生成失败' })
      return
    }
    await appendUserMessage(user.id, skillId, { role: 'assistant', content, timestamp: Date.now() })
    res.json({ content })
  } catch (error) {
    logger.error('Greeting error', { msg: error instanceof Error ? error.message : String(error) })
    res.status(500).json({ error: '开场白生成失败' })
  }
})
