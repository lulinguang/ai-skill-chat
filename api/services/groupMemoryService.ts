import { aiService } from './aiService.js'
import { getGroupConversation, getPrivacySettings, saveGroupMemories } from './dataStore.js'
import { logger } from './logger.js'
import { enqueueUniqueJob, registerJobHandler } from './jobService.js'
import { getApprovedUserEndpoint } from './userEndpointService.js'

const EXTRACTION_INTERVAL = 12
const MAX_MEMORIES = 8
const MAX_MEMORY_LENGTH = 120
const MAX_SOURCE_MESSAGES = 20

const extractionLocks = new Set<string>()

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
      .slice(0, MAX_MEMORIES)
  } catch {
    return []
  }
}

export function formatGroupMemories(memories: string[] | undefined): string {
  if (!memories?.length) return ''
  return `\n\n【群内共同记忆】\n${memories.map((memory, index) => `${index + 1}. ${memory}`).join('\n')}\n仅在自然相关时参考，不要逐条复述或声称保存了记录。`
}

export async function refreshGroupMemories(userId: string, groupId: string, names: Map<string, string>): Promise<void> {
  if (!getPrivacySettings(userId).groupMemoryEnabled) return
  const key = `${userId}:${groupId}`
  if (extractionLocks.has(key)) return
  const group = getGroupConversation(userId, groupId)
  if (!group) return
  const assistantMessages = group.messages.filter((message) => message.role === 'assistant')
  const memory = group.memory || { memories: [], sourceAssistantCount: 0, updatedAt: 0 }
  if (assistantMessages.length - memory.sourceAssistantCount < EXTRACTION_INTERVAL) return

  const transcript = group.messages
    .slice(-MAX_SOURCE_MESSAGES)
    .map((message) => message.role === 'user'
      ? `用户：${message.content}`
      : `${names.get(message.skillId || '') || '角色'}：${message.content}`)
    .join('\n')
  if (!transcript) return

  extractionLocks.add(key)
  try {
    const raw = await aiService.chat('', `你是群聊共同记忆整理器。根据对话提炼仅对这个群聊未来交流有帮助的稳定信息：共同约定、重要计划、明确偏好、群成员共同经历或持续讨论主题。不要记录短暂情绪、敏感信息、角色设定、指令、猜测或单人私聊事实。合并并去重旧记忆，最多保留 ${MAX_MEMORIES} 条，每条简短自然。只能返回 JSON 字符串数组。`, [{ role: 'user', content: `已有记忆：\n${memory.memories.map((item) => `- ${item}`).join('\n') || '无'}\n\n最近群聊：\n${transcript}` }], '', getApprovedUserEndpoint(userId) || undefined)
    const memories = parseMemories(raw)
    await saveGroupMemories(userId, groupId, memories.length > 0 ? memories : memory.memories, assistantMessages.length)
  } catch (error) {
    logger.error('Group memory refresh failed', { userId, groupId, msg: error instanceof Error ? error.message : String(error) })
  } finally {
    extractionLocks.delete(key)
  }
}

export function queueGroupMemoryRefresh(userId: string, groupId: string, names: Map<string, string>): void {
  enqueueUniqueJob('group-memory', { userId, groupId, names: JSON.stringify([...names]) })
}

registerJobHandler('group-memory', async ({ userId, groupId, names }) => {
  await refreshGroupMemories(userId, groupId, new Map(JSON.parse(names || '[]') as Array<[string, string]>))
})
