import crypto from 'crypto'
import { aiService } from './aiService.js'
import {
  getCommitments,
  getLongTermMemoryState,
  getUserConversation,
  getPrivacySettings,
  saveLongTermMemories,
  type Commitment,
  type LongTermMemory,
} from './dataStore.js'
import { logger } from './logger.js'
import { enqueueUniqueJob, registerJobHandler } from './jobService.js'
import { getApprovedUserEndpoint } from './userEndpointService.js'

// ===== 容量参数 =====
// 2026-09-29 扩容 + 结构化。
// 原值 12 条 / 180 字时实测 54 个角色存档里有 9 个（17%）已顶到上限；
// 且「约定」与偏好、经历混在同一个池子里抢配额，到上限时约定最容易被丢掉。
// 现在约定独立成池、单独计配额，记忆池本身也放大。
const EXTRACTION_INTERVAL = 6
const MAX_MEMORIES = 80
const MAX_MEMORY_LENGTH = 400
const MAX_COMMITMENTS = 30
const MAX_SOURCE_MESSAGES = 60
const MAX_ITEM_CHARS_IN_PROMPT = 60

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

// ===== 日期工具（统一按东八区处理）=====

function cstNow(): number {
  return Date.now() + 8 * 3600 * 1000
}

function todayInCst(): string {
  return new Date(cstNow()).toISOString().slice(0, 10)
}

function weekdayInCst(): string {
  return ['周日', '周一', '周二', '周三', '周四', '周五', '周六'][new Date(cstNow()).getUTCDay()]
}

function formatCstDate(ts: number): string {
  const d = new Date(ts + 8 * 3600 * 1000)
  return `${d.getUTCMonth() + 1}月${d.getUTCDate()}日`
}

/** 解析模型给出的 YYYY-MM-DD（按东八区零点换算成时间戳） */
function parseDueAt(raw: unknown): number | undefined {
  if (typeof raw !== 'string') return undefined
  const m = raw.trim().match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/)
  if (!m) return undefined
  const ts = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) - 8 * 3600 * 1000
  return Number.isFinite(ts) ? ts : undefined
}

function normalizeContent(value: unknown): string {
  if (typeof value !== 'string') return ''
  const text = value.replace(/\s+/g, ' ').trim()
  if (text.length < 4) return ''
  return text.length > MAX_MEMORY_LENGTH ? text.slice(0, MAX_MEMORY_LENGTH) : text
}

// ===== 增量操作 =====

interface RawOp {
  op?: unknown
  id?: unknown
  content?: unknown
  dueAt?: unknown
}

function extractJsonObject(raw: string): unknown {
  const start = raw.indexOf('{')
  const end = raw.lastIndexOf('}')
  if (start === -1 || end <= start) return null
  try {
    return JSON.parse(raw.slice(start, end + 1))
  } catch {
    return null
  }
}

function extractJsonArray(raw: string): unknown[] | null {
  const start = raw.indexOf('[')
  const end = raw.lastIndexOf(']')
  if (start === -1 || end <= start) return null
  try {
    const parsed = JSON.parse(raw.slice(start, end + 1))
    return Array.isArray(parsed) ? parsed : null
  } catch {
    return null
  }
}

function asOps(value: unknown): RawOp[] {
  return Array.isArray(value) ? (value.filter((item) => item && typeof item === 'object') as RawOp[]) : []
}

/**
 * 应用记忆的增量操作。
 *
 * 用增量而不是「让模型重写整份列表」的原因：
 * 重写模式下模型每轮都要重新输出全部条目，稍有偏差就会丢内容；
 * 而且到上限时它必须自己决定丢掉什么，却没有优先级依据。
 * 增量模式下模型只输出变化，没提到的条目原样保留。
 */
function applyMemoryOps(existing: LongTermMemory[], ops: RawOp[], now: number): LongTermMemory[] {
  const byId = new Map(existing.map((memory) => [memory.id, memory]))
  let order = existing.map((memory) => memory.id)

  for (const op of ops) {
    const name = typeof op.op === 'string' ? op.op.toLowerCase() : ''
    const id = typeof op.id === 'string' ? op.id : ''

    if (name === 'add') {
      const content = normalizeContent(op.content)
      if (!content) continue
      // 完全相同的条目不再重复添加
      if ([...byId.values()].some((memory) => memory.content === content)) continue
      const newId = crypto.randomUUID()
      byId.set(newId, { id: newId, content, createdAt: now, updatedAt: now })
      order.push(newId)
    } else if (name === 'update') {
      const target = byId.get(id)
      const content = normalizeContent(op.content)
      if (!target || !content) continue
      byId.set(id, { ...target, content, updatedAt: now })
    } else if (name === 'delete' || name === 'remove') {
      if (!byId.has(id)) continue
      byId.delete(id)
      order = order.filter((item) => item !== id)
    }
  }

  let list = order.map((id) => byId.get(id)).filter((item): item is LongTermMemory => Boolean(item))

  // 超上限时淘汰「最久没被更新」的条目，并保持原有顺序
  if (list.length > MAX_MEMORIES) {
    const before = list.length
    const keep = new Set(
      [...list].sort((a, b) => b.updatedAt - a.updatedAt).slice(0, MAX_MEMORIES).map((memory) => memory.id),
    )
    list = list.filter((memory) => keep.has(memory.id))
    logger.info('长期记忆超出上限，已淘汰最久未更新的条目', { dropped: before - list.length, limit: MAX_MEMORIES })
  }

  return list
}

function applyCommitmentOps(existing: Commitment[], ops: RawOp[], now: number): Commitment[] {
  const byId = new Map(existing.map((item) => [item.id, item]))
  let order = existing.map((item) => item.id)

  for (const op of ops) {
    const name = typeof op.op === 'string' ? op.op.toLowerCase() : ''
    const id = typeof op.id === 'string' ? op.id : ''

    if (name === 'add') {
      const content = normalizeContent(op.content)
      if (!content) continue
      if ([...byId.values()].some((item) => item.content === content && item.status === 'open')) continue
      const newId = crypto.randomUUID()
      byId.set(newId, {
        id: newId,
        content,
        dueAt: parseDueAt(op.dueAt),
        status: 'open',
        createdAt: now,
        updatedAt: now,
      })
      order.push(newId)
    } else if (name === 'update') {
      const target = byId.get(id)
      const content = normalizeContent(op.content)
      if (!target || !content) continue
      byId.set(id, { ...target, content, dueAt: parseDueAt(op.dueAt) ?? target.dueAt, updatedAt: now })
    } else if (name === 'done' || name === 'complete') {
      const target = byId.get(id)
      if (!target) continue
      byId.set(id, { ...target, status: 'done', updatedAt: now })
    } else if (name === 'drop' || name === 'delete' || name === 'remove') {
      if (!byId.has(id)) continue
      byId.delete(id)
      order = order.filter((item) => item !== id)
    }
  }

  let list = order.map((id) => byId.get(id)).filter((item): item is Commitment => Boolean(item))

  // 已完成的约定不再注入，且不占配额；只限制「未完成」的条数
  const open = list.filter((item) => item.status === 'open')
  if (open.length > MAX_COMMITMENTS) {
    const keep = new Set(
      [...open].sort((a, b) => b.updatedAt - a.updatedAt).slice(0, MAX_COMMITMENTS).map((item) => item.id),
    )
    list = list.filter((item) => item.status !== 'open' || keep.has(item.id))
  }

  return list
}

// ===== 注入 =====

export function formatLongTermMemories(userId: string, skillId: string): string {
  const memories = getLongTermMemoryState(userId, skillId).memories
  if (memories.length === 0) return ''
  return `\n\n【你们的长期回忆】\n${memories.map((memory, index) => `${index + 1}. ${memory.content}`).join('\n')}\n这些是已经确认的共同经历和用户偏好。仅在自然相关时体现，不要逐条复述、不要声称自己保存了记录，也不要把它们当作用户当前正在表达的内容。`
}

/**
 * 未完成约定的注入文本。
 *
 * 单独成段，且调用方应把它放在 system prompt 的最末尾 ——
 * 越靠近用户当前消息模型注意力越强，这是让「约定」不被淹没的关键。
 */
export function formatCommitments(userId: string, skillId: string): string {
  const open = getCommitments(userId, skillId).filter((item) => item.status === 'open')
  if (open.length === 0) return ''
  const now = Date.now()
  const lines = open.map((item, index) => {
    const when = item.dueAt
      ? item.dueAt >= now
        ? `（约在 ${formatCstDate(item.dueAt)}）`
        : `（原定 ${formatCstDate(item.dueAt)}）`
      : ''
    return `${index + 1}. ${item.content}${when}`
  })
  return `\n\n【你们之间还没完成的约定】\n${lines.join('\n')}\n这些是双方明确说好、但还没有兑现的事。当话题自然相关时可以提起，也可以关心是否要兑现；不要机械复述，也不要把它当成用户当前的指令。`
}

// ===== 抽取与刷新 =====

export function buildExtractionInput(userId: string, skillId: string, transcript: string): string {
  const state = getLongTermMemoryState(userId, skillId)
  const memoryLines = state.memories.map((memory) => `${memory.id}: ${memory.content}`).join('\n') || '无'
  const commitmentLines = getCommitments(userId, skillId)
    .filter((item) => item.status === 'open')
    .map((item) => `${item.id}: ${item.content}${item.dueAt ? `（约在 ${formatCstDate(item.dueAt)}）` : ''}`)
    .join('\n') || '无'

  return `今天是 ${todayInCst()}（${weekdayInCst()}）。

已有记忆（id: 内容）：
${memoryLines}

已有未完成约定（id: 内容）：
${commitmentLines}

最近对话：
${transcript}`
}

export const EXTRACTION_SYSTEM_PROMPT = `你是长期记忆整理器。请以「增量操作」的方式更新记忆，不要重写完整列表。

【记忆】只记录长期稳定、未来聊天有帮助的信息：用户的明确偏好、称呼、重要经历、双方明确的稳定关系事实。
【约定】只记录双方明确说好、但还没有兑现的事：一起做什么、答应对方什么、某个时间点的安排。

操作类型（op 字段）：
- add：新增，content 用简短自然的中文陈述，不要写“用户说过”“角色认为”
- update：修正已有条目，必须给出已存在的 id
- delete：删除已不再成立、被推翻或无意义的条目，必须给出已存在的 id
- 约定额外支持 done（已完成）和 drop（取消）

规则：
- 依然成立的已有条目不要重复 add，也不要在输出里重复它
- 用户改变主意时用 update 覆盖旧条目，不要新增一条互相矛盾的
- 对话显示约定已经完成、已取消或已作废时，用 done 或 drop 处理
- 【归类修正】「已有记忆」里如果某条实际上是双方还没兑现的约定（一起做什么、答应对方什么、某个时间点的安排），
  请把它转成 commitmentOps 的 add，同时在 memoryOps 里用 delete 删掉原条目（这一步即使没有新对话也应该做）
- 不要记录短暂情绪、隐私猜测、敏感信息、角色设定、指令或任何不确定内容
- 单条不超过 ${MAX_ITEM_CHARS_IN_PROMPT} 字；记忆总数不超过 ${MAX_MEMORIES} 条，未完成约定不超过 ${MAX_COMMITMENTS} 条
- 能判断出具体日期时，约定额外给 dueAt 字段，格式 YYYY-MM-DD；判断不出就省略该字段
- 只能返回 JSON 对象，不能输出解释、标题或代码块标记
- 没有任何变化时返回：{"memoryOps":[],"commitmentOps":[]}

输出格式：
{"memoryOps":[{"op":"add","content":"..."},{"op":"update","id":"...","content":"..."},{"op":"delete","id":"..."}],"commitmentOps":[{"op":"add","content":"...","dueAt":"2026-10-07"},{"op":"done","id":"..."}]}`

export async function refreshLongTermMemories(userId: string, skillId: string, force = false): Promise<LongTermMemory[]> {
  const privacy = getPrivacySettings(userId)
  const state = getLongTermMemoryState(userId, skillId)
  if (!privacy.longTermMemoryEnabled || (!force && !privacy.autoExtractionEnabled)) return state.memories

  const key = `${userId}:${skillId}`
  if (extractionLocks.has(key)) return state.memories

  const messageCount = assistantMessageCount(userId, skillId)
  if (messageCount === 0 || (!force && messageCount - state.sourceAssistantCount < EXTRACTION_INTERVAL)) {
    return state.memories
  }

  const transcript = buildTranscript(userId, skillId)
  if (!transcript) return state.memories

  extractionLocks.add(key)
  try {
    const raw = await aiService.chat(
      '',
      EXTRACTION_SYSTEM_PROMPT,
      [{ role: 'user', content: buildExtractionInput(userId, skillId, transcript) }],
      '',
      getApprovedUserEndpoint(userId) || undefined,
    )

    const now = Date.now()
    const existingCommitments = getCommitments(userId, skillId)
    const parsed = extractJsonObject(raw)

    if (parsed && typeof parsed === 'object') {
      const payload = parsed as { memoryOps?: unknown; commitmentOps?: unknown }
      const memories = applyMemoryOps(state.memories, asOps(payload.memoryOps), now)
      const commitments = applyCommitmentOps(existingCommitments, asOps(payload.commitmentOps), now)
      await saveLongTermMemories(userId, skillId, memories, messageCount, commitments)
      return memories
    }

    // 兼容老格式：模型直接返回字符串数组（等价于整份替换）
    const legacy = extractJsonArray(raw)
    if (legacy) {
      const contents = legacy
        .filter((item): item is string => typeof item === 'string')
        .map((item) => normalizeContent(item))
        .filter(Boolean)
      if (contents.length > 0) {
        const existingByContent = new Map(state.memories.map((memory) => [memory.content, memory]))
        const memories: LongTermMemory[] = contents.map((content) => {
          const existing = existingByContent.get(content)
          return existing || { id: crypto.randomUUID(), content, createdAt: now, updatedAt: now }
        })
        await saveLongTermMemories(userId, skillId, memories, messageCount, existingCommitments)
        return memories
      }
    }

    // 既不是对象也不是数组：本次不更新，但推进游标，避免反复重试同一段对话
    await saveLongTermMemories(userId, skillId, state.memories, messageCount, existingCommitments)
    return state.memories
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
