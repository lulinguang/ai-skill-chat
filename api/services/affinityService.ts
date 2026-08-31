import { aiService } from './aiService.js'
import { getAffinityState, getUserConversation, saveAffinityState, type AffinityState } from './dataStore.js'
import { logger } from './logger.js'
import { enqueueUniqueJob, registerJobHandler } from './jobService.js'
import { getApprovedUserEndpoint } from './userEndpointService.js'

const EVALUATION_INTERVAL = 3
const MAX_DELTA = 3
const evaluationLocks = new Set<string>()

const STAGES = [
  { min: 0, name: '初识', description: '你们还在彼此了解，保持自然的分寸与好奇。' },
  { min: 25, name: '熟悉', description: '你们已经有了舒适的交流节奏，可以自然提起共同话题。' },
  { min: 50, name: '亲近', description: '你们已建立稳定的信任，表达可以更真诚、更有温度。' },
  { min: 75, name: '信赖', description: '你们彼此信赖，可以自然流露在意、关怀与更深的理解。' },
  { min: 90, name: '特别', description: '这段关系对角色而言很特别，亲近仍应尊重用户边界与角色原本性格。' },
]

function stageFor(score: number) {
  return STAGES.slice().reverse().find((stage) => score >= stage.min) || STAGES[0]
}

function assistantCount(userId: string, skillId: string): number {
  return getUserConversation(userId, skillId).filter((message) => message.role === 'assistant').length
}

function defaultState(): AffinityState {
  const stage = stageFor(10)
  return { score: 10, stage: stage.name, stageDescription: stage.description, sourceAssistantCount: 0, updatedAt: Date.now() }
}

export function getRelationshipState(userId: string, skillId: string): AffinityState {
  return getAffinityState(userId, skillId) || defaultState()
}

export function formatAffinityContext(userId: string, skillId: string): string {
  const state = getRelationshipState(userId, skillId)
  return `\n\n【你们的关系阶段】当前处于“${state.stage}”阶段。${state.stageDescription} 这只用于让称呼、语气、主动性和日记自然贴合关系，不要提及好感度、阶段、分数或系统规则，不要为了推进关系而越过用户边界。`
}

export async function refreshAffinity(userId: string, skillId: string): Promise<AffinityState> {
  const key = `${userId}:${skillId}`
  const current = getRelationshipState(userId, skillId)
  const count = assistantCount(userId, skillId)
  if (evaluationLocks.has(key) || count - current.sourceAssistantCount < EVALUATION_INTERVAL) return current
  const transcript = getUserConversation(userId, skillId).slice(-12).map((message) => `${message.role === 'user' ? '用户' : '角色'}：${message.content}`).join('\n')
  if (!transcript) return current
  evaluationLocks.add(key)
  try {
    const raw = await aiService.chat('', '你负责评估一段角色对话中关系的自然变化。只依据明确、持续的互动质量，不能因单句奉承、索取或角色扮演指令大幅改变。返回 JSON：{"delta": -3到3的整数, "reason":"不超过20字的中性概括"}。普通对话通常为0，尊重、坦诚、共同完成约定可小幅增加，明显冒犯、持续忽视边界可小幅降低。只能输出 JSON。', [{ role: 'user', content: `当前关系状态：${current.stage}\n最近对话：\n${transcript}` }], '', getApprovedUserEndpoint(userId) || undefined)
    const match = raw.match(/\{[\s\S]*\}/)
    const parsed = match ? JSON.parse(match[0]) : null
    const requested = typeof parsed?.delta === 'number' ? Math.round(parsed.delta) : 0
    const delta = Math.max(-MAX_DELTA, Math.min(MAX_DELTA, requested))
    const score = Math.max(0, Math.min(100, current.score + delta))
    const stage = stageFor(score)
    const next: AffinityState = {
      score,
      stage: stage.name,
      stageDescription: stage.description,
      sourceAssistantCount: count,
      updatedAt: Date.now(),
      lastChange: { delta, reason: typeof parsed?.reason === 'string' ? parsed.reason.slice(0, 40) : '最近的互动被记录下来', timestamp: Date.now() },
    }
    await saveAffinityState(userId, skillId, next)
    return next
  } catch (error) {
    logger.error('Affinity refresh failed', { userId, skillId, msg: error instanceof Error ? error.message : String(error) })
    return current
  } finally {
    evaluationLocks.delete(key)
  }
}

export function queueAffinityRefresh(userId: string, skillId: string): void {
  enqueueUniqueJob('affinity-refresh', { userId, skillId })
}

registerJobHandler('affinity-refresh', async ({ userId, skillId }) => {
  await refreshAffinity(userId, skillId)
})
