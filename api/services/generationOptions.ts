/**
 * AI 生成的三个可调参数：思考强度 / 温度 / 输出上限。
 * 站方端点与用户自带端点共用同一套结构与取值范围，避免两边行为不一致。
 *
 * 设计取舍：
 * - 全部可选。未设置时保持原行为（temperature 0.7 / max_tokens 1024），
 *   这样老配置不需要迁移，也不会因为上线这个功能而改变现有用户的实际体验。
 * - 「思考强度」映射为 OpenAI 兼容的 reasoning_effort。
 *   注意它不是所有模型都支持：不支持时上游可能报 400 或直接忽略，
 *   因此默认关闭（off = 不发送该字段），由使用者按自己的模型自行开启。
 */

export type ReasoningEffort = 'off' | 'low' | 'medium' | 'high'

export interface GenerationOptions {
  reasoningEffort?: ReasoningEffort
  temperature?: number
  maxTokens?: number
}

/** 未配置时的兜底值（与本次改动前的硬编码值保持一致） */
export const DEFAULT_TEMPERATURE = 0.7
export const DEFAULT_MAX_TOKENS = 1024
/** 扩展输出模式的默认上限 */
export const EXTENDED_MAX_TOKENS = 4096

export const TEMPERATURE_MIN = 0
export const TEMPERATURE_MAX = 2
export const MAX_TOKENS_MIN = 256
export const MAX_TOKENS_MAX = 8192

export const REASONING_EFFORTS: ReasoningEffort[] = ['off', 'low', 'medium', 'high']

export const REASONING_EFFORT_LABELS: Record<ReasoningEffort, string> = {
  off: '关闭（不发送该参数）',
  low: '低',
  medium: '中',
  high: '高',
}

function isReasoningEffort(value: unknown): value is ReasoningEffort {
  return typeof value === 'string' && (REASONING_EFFORTS as string[]).includes(value)
}

/** 清洗并校验来自请求体的参数；任一字段非法则返回错误，避免静默忽略用户设置 */
export function sanitizeGenerationOptions(input: unknown): { ok: true; value: GenerationOptions } | { ok: false; error: string } {
  if (input === undefined || input === null) return { ok: true, value: {} }
  if (typeof input !== 'object') return { ok: false, error: '生成参数格式无效' }
  const raw = input as Record<string, unknown>
  const value: GenerationOptions = {}

  if (raw.reasoningEffort !== undefined && raw.reasoningEffort !== '') {
    if (!isReasoningEffort(raw.reasoningEffort)) return { ok: false, error: '思考强度取值无效' }
    value.reasoningEffort = raw.reasoningEffort
  }

  if (raw.temperature !== undefined && raw.temperature !== '') {
    const temperature = Number(raw.temperature)
    if (!Number.isFinite(temperature) || temperature < TEMPERATURE_MIN || temperature > TEMPERATURE_MAX) {
      return { ok: false, error: `温度需在 ${TEMPERATURE_MIN} 到 ${TEMPERATURE_MAX} 之间` }
    }
    value.temperature = Math.round(temperature * 100) / 100
  }

  if (raw.maxTokens !== undefined && raw.maxTokens !== '') {
    const maxTokens = Number(raw.maxTokens)
    if (!Number.isInteger(maxTokens) || maxTokens < MAX_TOKENS_MIN || maxTokens > MAX_TOKENS_MAX) {
      return { ok: false, error: `输出上限需在 ${MAX_TOKENS_MIN} 到 ${MAX_TOKENS_MAX} 之间` }
    }
    value.maxTokens = maxTokens
  }

  return { ok: true, value }
}

/** 解析出真正要发给上游的请求参数 */
export function resolveRequestParams(
  generation: GenerationOptions | undefined,
  /** 站点/端点声明的输出模式：extended 时把未自定义的上限提到 4096 */
  outputMode: 'standard' | 'extended' = 'standard',
): { temperature: number; max_tokens: number; reasoning_effort?: ReasoningEffort } {
  const temperature = typeof generation?.temperature === 'number' ? generation.temperature : DEFAULT_TEMPERATURE
  const fallbackMaxTokens = outputMode === 'extended' ? EXTENDED_MAX_TOKENS : DEFAULT_MAX_TOKENS
  const max_tokens = typeof generation?.maxTokens === 'number' ? generation.maxTokens : fallbackMaxTokens
  const effort = generation?.reasoningEffort
  return {
    temperature,
    max_tokens,
    // off / 未设置 → 不发送该字段，避免不支持 reasoning_effort 的模型直接报错
    ...(effort && effort !== 'off' ? { reasoning_effort: effort } : {}),
  }
}
