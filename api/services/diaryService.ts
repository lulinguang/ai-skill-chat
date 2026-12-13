import crypto from 'crypto'
import { aiService } from './aiService.js'
import { addDiaryEntry, getDiaryEntries, getMood, getPrivacySettings, getUserConversation, type DiaryEntry } from './dataStore.js'
import { formatCommitments, formatLongTermMemories } from './memoryService.js'
import { formatAffinityContext } from './affinityService.js'
import { appendRoleIntegrity } from './rolePromptService.js'
import { getApprovedUserEndpoint } from './userEndpointService.js'

const DIARY_PROMPT = `你现在要写的是只会留给自己看的私密日记，不是在与用户继续聊天。

严格遵守：
- 只写一段60到120字的第一人称日记，不要标题、日期、署名或引号
- 以角色的私下观察、未说出口的感受或想珍藏的小事为核心
- 不得直接称呼或对话用户：禁止出现“你”“您”“伙伴”“开拓者”等第二人称称呼
- 禁止回应、答应、提问、邀请、安慰或等待对方回复
- 禁止动作描写、舞台提示、括号内容、台词引号和省略号开头
- 只能根据已有对话写下真实发生过或自然产生的感受，不得虚构新的事件
- 保持角色原有的语言气质，但格式必须像独处时写下的记录，而不是聊天消息

请直接输出日记正文。`

function normalizeDiaryContent(content: string): string {
  return content
    .replace(/^[（(][\s\S]*?[）)]\s*/u, '')
    .replace(/^\s*["“][\s\S]*?[”"]\s*/u, '')
    .trim()
}

export async function createDiaryEntry(userId: string, skillId: string, systemPrompt: string): Promise<DiaryEntry> {
  if (!getPrivacySettings(userId).diaryEnabled) {
    throw new Error('角色日记功能已关闭')
  }
  const history = getUserConversation(userId, skillId).slice(-12).map((message) => ({
    role: message.role as 'user' | 'assistant',
    content: message.content,
  }))
  const mood = getMood(userId, skillId)
  const content = await aiService.chat(
    DIARY_PROMPT,
    `${appendRoleIntegrity(systemPrompt)}${formatLongTermMemories(userId, skillId)}${formatAffinityContext(userId, skillId)}${formatCommitments(userId, skillId)}`,
    [...history, { role: 'user', content: DIARY_PROMPT }],
    '',
    getApprovedUserEndpoint(userId) || undefined,
  )
  const entry: DiaryEntry = { id: crypto.randomUUID(), content: normalizeDiaryContent(content), createdAt: Date.now(), mood }
  await addDiaryEntry(userId, skillId, entry)
  return entry
}

export function listDiaryEntries(userId: string, skillId: string): DiaryEntry[] {
  return getDiaryEntries(userId, skillId)
}
