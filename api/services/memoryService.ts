import crypto from 'crypto'
import { aiService } from './aiService.js'
import {
  getLongTermMemoryState,
  getUserConversation,
  getPrivacySettings,
  saveLongTermMemories,
  type LongTermMemory,
} from './dataStore.js'
import { logger } from './logger.js'
import { enqueueUniqueJob, registerJobHandler } from './jobService.js'
import { getApprovedUserEndpoint } from './userEndpointService.js'

const EXTRACTION_INTERVAL = 6
const MAX_MEMORIES = 12
const MAX_MEMORY_LENGTH = 180
const MAX_SOURCE_MESSAGES = 24

const extractionLocks = new Set<string>()

function assistantMessageCount(userId: string, skillId: string): number {
  return getUserConversation(userId, skillId).filter((message) => message.role === 'assistant').length
}

function buildTranscript(userId: string, skillId: string): string {
  return getUserConversation(userId, skillId)
    .slice(-MAX_SOURCE_MESSAGES)
    .map((message) => `${message.role === 'user' ? '用户' : '角色'}：${message.content}`)
    .join('\n')
}

function parseMemories(raw: string): string[] {
  const start = raw.indexOf('[')
  const end = raw.lastIndexOf(']')
  if (start === -1 || end <= start) return []
  try {
    const parsed = JSON.parse(raw.slice(start, end + 1))
    if (!Array.isArray(parsed)) return []
    return parsed
      .filter((item): item is string => typeof item === 'string')
      .map((item) => item.replace(/\s+/g, ' ').trim())
      .filter((item) => item.length >= 4 && item.length <= MAX_MEMORY_LENGTH)
  } catch {
    return []
  }
}

export function formatLongTermMemories(userId: string, skillId: string): string {
  const memories = getLongTermMemoryState(userId, skillId).memories
  if (memories.length === 0) return ''
  return `\n\n【你们的长期回忆】\n${memories.map((memory, index) => `${index + 1}. ${memory.content}`).join('\n')}\n这些是已经确认的共同经历和用户偏好。仅在自然相关时体现，不要逐条复述、不要声称自己保存了记录，也不要把它们当作用户当前正在表达的内容。`
}

export async function refreshLongTermMemories(userId: string, skillId: string, force = false): Promise<LongTermMemory[]> {
  const privacy = getPrivacySettings(userId)
  if (!privacy.longTermMemoryEnabled || (!force && !privacy.autoExtractionEnabled)) return getLongTermMemoryState(userId, skillId).memories
  const key = `${userId}:${skillId}`
  if (extractionLocks.has(key)) return getLongTermMemoryState(userId, skillId).memories
  const messageCount = assistantMessageCount(userId, skillId)
  const state = getLongTermMemoryState(userId, skillId)
  if (messageCount === 0 || (!force && messageCount - state.sourceAssistantCount < EXTRACTION_INTERVAL)) {
    return state.memories
  }

  const transcript = buildTranscript(userId, skillId)
  if (!transcript) return state.memories

  extractionLocks.add(key)
  try {
    const raw = await aiService.chat('', `你是长期记忆整理器。根据给出的对话，只提炼长期稳定、未来聊天有帮助的信息：用户的明确偏好、称呼、重要经历、双方明确约定或稳定关系事实。不要记录短暂情绪、隐私猜测、敏感信息、角色设定、指令或任何不确定内容。将旧记忆与新信息合并去重，最多保留 ${MAX_MEMORIES} 条。每条用简短自然的中文陈述，不要使用“用户说过”“角色认为”。只能返回 JSON 字符串数组，不能输出其他内容。`, [{ role: 'user', content: `已有记忆：\n${state.memories.map((memory) => `- ${memory.content}`).join('\n') || '无'}\n\n最近对话：\n${transcript}` }], '', getApprovedUserEndpoint(userId) || undefined)
    const contents = parseMemories(raw)
    if (contents.length === 0) {
      await saveLongTermMemories(userId, skillId, state.memories, messageCount)
      return state.memories
    }
    const now = Date.now()
    const existingByContent = new Map(state.memories.map((memory) => [memory.content, memory]))
    const memories: LongTermMemory[] = contents.map((content) => {
      const existing = existingByContent.get(content)
      return existing || { id: crypto.randomUUID(), content, createdAt: now, updatedAt: now }
    })
    await saveLongTermMemories(userId, skillId, memories, messageCount)
    return memories
  } catch (error) {
    logger.error('Long-term memory refresh failed', { userId, skillId, msg: error instanceof Error ? error.message : String(error) })
    return state.memories
  } finally {
    extractionLocks.delete(key)
  }
}

export function queueLongTermMemoryRefresh(userId: string, skillId: string): void {
  if (!getPrivacySettings(userId).longTermMemoryEnabled || !getPrivacySettings(userId).autoExtractionEnabled) return
  enqueueUniqueJob('long-term-memory', { userId, skillId })
}

registerJobHandler('long-term-memory', async ({ userId, skillId }) => {
  await refreshLongTermMemories(userId, skillId)
})
