import { executeDatabase, readDocument, writeDocument, queryDatabase } from './databaseService.js'
import { findUserById } from './dataStore.js'
import { EndpointSafetyError, normalizeAndValidatePublicEndpoint } from './endpointSafety.js'
import type { GenerationOptions } from './generationOptions.js'

// ===== 用户自带 API 端点 =====
// 审核粒度 = 端点（baseUrl）：
// - 修改 baseUrl → 进入 pending，需管理员审核通过后才生效
// - 修改 apiKey / model → 直接生效，无需审核
// - 审核中 / 被拒绝 / 未提交 / 被停用时，聊天仍走站方端点（getApprovedUserEndpoint 返回 null）
// 存储：sql.js documents 表，key = `user-endpoint:${userId}`（明文存储，与 .api-key.json 同策略，加密后续再做）

export interface UserEndpointConfig {
  userId: string
  active: { baseUrl: string; model: string; approvedAt: number } | null
  pending: {
    baseUrl: string
    model: string
    submittedAt: number
    note?: string
    rejectedReason?: string
    rejectedAt?: number
  } | null
  apiKey: string
  apiKeyUpdatedAt: number
  disabled?: boolean
  outputMode: 'standard' | 'extended'
  /** 思考强度 / 温度 / 输出上限：与站方端点共用同一套取值范围，修改无需审核 */
  generation?: GenerationOptions
  createdAt: number
  updatedAt: number
}

const KEY_PREFIX = 'user-endpoint:'

type AuditAction = 'submit' | 'update' | 'approve' | 'reject' | 'test' | 'disable' | 'enable'

function keyFor(userId: string): string { 
  return `${KEY_PREFIX}${userId}`
}

export function recordUserEndpointAudit(userId: string, action: AuditAction, baseUrl: string, apiKey: string, reason?: string, result?: string): void {
  executeDatabase(
    'INSERT INTO user_endpoint_audits (user_id, action, base_url, masked_key, reason, result, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
    [userId, action, baseUrl.slice(0, 500), maskKey(apiKey), reason?.slice(0, 300) || null, result?.slice(0, 300) || null, Date.now()],
  )
}

function listAudits(userId: string, limit = 8) {
  return queryDatabase<{
    id: number
    user_id: string
    action: AuditAction
    base_url: string
    masked_key: string
    reason: string | null
    result: string | null
    created_at: number
  }>('SELECT id, user_id, action, base_url, masked_key, reason, result, created_at FROM user_endpoint_audits WHERE user_id = ? ORDER BY id DESC LIMIT ?', [userId, limit])
    .map((row) => ({
      id: Number(row.id),
      userId: row.user_id,
      action: row.action,
      baseUrl: row.base_url,
      maskedKey: row.masked_key,
      ...(row.reason ? { reason: row.reason } : {}),
      ...(row.result ? { result: row.result } : {}),
      createdAt: Number(row.created_at),
    }))
}

function maskKey(key: string): string {
  if (!key || key.length <= 8) return key ? '****' : ''
  return key.slice(0, 4) + '****' + key.slice(-4)
}

export function getUserEndpointConfig(userId: string): UserEndpointConfig | null {
  const config = readDocument<UserEndpointConfig | null>(keyFor(userId), null)
  if (!config) return null
  // 兼容旧配置：未设置过输出模式的用户默认使用标准输出。
  return { ...config, outputMode: config.outputMode === 'extended' ? 'extended' : 'standard' }
}

// ===== 聊天链路用：仅当没有待审核变更、当前端点已通过且未停用时返回 =====
// 一旦用户提交新地址，pending 存在，所有 AI 调用立即回退站方端点，避免未审核地址继续被使用。
export function getApprovedUserEndpoint(userId: string | undefined, allowExtended = false): { baseUrl: string; model: string; apiKey: string; outputMode: 'standard' | 'extended'; generation?: GenerationOptions } | null {
  if (!userId) return null
  const config = getUserEndpointConfig(userId)
  if (!config || config.disabled || config.pending || !config.active || !config.apiKey) return null
  return {
    baseUrl: config.active.baseUrl,
    model: config.active.model,
    apiKey: config.apiKey,
    outputMode: allowExtended ? config.outputMode : 'standard',
    ...(allowExtended && config.generation ? { generation: config.generation } : {}),
  }
}

/**
 * 只更新生成参数（思考强度/温度/输出上限）与输出模式：
 * 这三项不影响端点安全性，因此不触发重新审核，改完立即生效。
 */
export async function updateUserEndpointGeneration(
  userId: string,
  input: { generation?: GenerationOptions; outputMode?: 'standard' | 'extended' },
): Promise<{ success: true } | { error: string }> {
  const config = getUserEndpointConfig(userId)
  if (!config) return { error: '尚未提交端点配置' }
  if (!config.active || config.pending || config.disabled) {
    return { error: '端点未处于已通过状态，暂时无法调整生成参数' }
  }
  if (input.generation !== undefined) config.generation = input.generation
  if (input.outputMode !== undefined) config.outputMode = input.outputMode
  config.updatedAt = Date.now()
  writeDocument(keyFor(userId), config)
  const auditBaseUrl = config.active.baseUrl
  recordUserEndpointAudit(userId, 'update', auditBaseUrl, config.apiKey, undefined, '生成参数已更新')
  return { success: true }
}

// ===== 用户侧提交/修改 =====
export async function upsertUserEndpoint(
  userId: string,
  input: { baseUrl?: string; model?: string; apiKey?: string; note?: string; outputMode?: 'standard' | 'extended' },
): Promise<{ success: true } | { error: string }> {
  const existing = getUserEndpointConfig(userId)
  const now = Date.now()
  const originalApiKey = existing?.apiKey || ''
  const originalModel = existing?.pending?.model || existing?.active?.model || ''
  let normalizedBaseUrl = input.baseUrl
  if (normalizedBaseUrl) {
    try {
      normalizedBaseUrl = await normalizeAndValidatePublicEndpoint(normalizedBaseUrl)
    } catch (error) {
      return { error: error instanceof EndpointSafetyError ? error.message : 'API 地址校验失败' }
    }
  }

  if (!existing && !input.apiKey) {
    return { error: '首次提交请填写 API Key' }
  }
  if (existing && input.apiKey === undefined && existing.apiKey === '') {
    return { error: '请填写 API Key' }
  }

  const config: UserEndpointConfig = existing || {
    userId,
    active: null,
    pending: null,
    apiKey: '',
    apiKeyUpdatedAt: 0,
    createdAt: now,
    updatedAt: now,
    outputMode: 'standard',
  }
  let endpointSubmitted = false

  // 输出模式只对已审核通过的用户端点生效，且不参与端点审核。
  if (input.outputMode && config.active && !config.pending && !config.disabled) {
    config.outputMode = input.outputMode
  }

  // API Key：直接替换，立即生效（不审核）
  if (input.apiKey) {
    config.apiKey = input.apiKey
    config.apiKeyUpdatedAt = now
  }

  // 模型：立即生效（已通过的直接改 active，审核中的同步改 pending）
  if (input.model) {
    if (config.pending) config.pending.model = input.model
    if (config.active) config.active = { ...config.active, model: input.model }
  }

  // 端点：baseUrl 与当前生效值不同 → 进入/覆盖 pending（需重新审核）
  if (normalizedBaseUrl) {
    const changed = !config.active || config.active.baseUrl !== normalizedBaseUrl
    if (changed) {
      config.pending = {
        baseUrl: normalizedBaseUrl,
        model: input.model || config.pending?.model || config.active?.model || 'gpt-4o',
        submittedAt: now,
        note: input.note,
      }
      endpointSubmitted = true
    }
  }

  config.updatedAt = now
  writeDocument(keyFor(userId), config)
  const auditBaseUrl = config.pending?.baseUrl || config.active?.baseUrl || normalizedBaseUrl || ''
  const changedKeyOrModel = Boolean((input.apiKey && input.apiKey !== originalApiKey) || (input.model && input.model !== originalModel))
  if (endpointSubmitted) recordUserEndpointAudit(userId, 'submit', auditBaseUrl, config.apiKey, input.note, '待审核')
  else if (changedKeyOrModel) recordUserEndpointAudit(userId, 'update', auditBaseUrl, config.apiKey, undefined, 'API Key 或模型已更新')
  return { success: true }
}

// ===== 管理员操作 =====
export function setApproved(userId: string): boolean {
  const config = getUserEndpointConfig(userId)
  if (!config || !config.pending) return false
  config.active = { baseUrl: config.pending.baseUrl, model: config.pending.model, approvedAt: Date.now() }
  config.pending = null
  config.disabled = false
  config.updatedAt = Date.now()
  writeDocument(keyFor(userId), config)
  recordUserEndpointAudit(userId, 'approve', config.active.baseUrl, config.apiKey, undefined, '审核通过')
  return true
}

export function setRejected(userId: string, reason: string): boolean {
  const config = getUserEndpointConfig(userId)
  if (!config || !config.pending) return false
  config.pending.rejectedReason = reason
  config.pending.rejectedAt = Date.now()
  config.updatedAt = Date.now()
  writeDocument(keyFor(userId), config)
  recordUserEndpointAudit(userId, 'reject', config.pending.baseUrl, config.apiKey, reason, '审核拒绝')
  return true
}

export function setDisabled(userId: string, disabled: boolean): boolean {
  const config = getUserEndpointConfig(userId)
  if (!config) return false
  config.disabled = disabled
  config.updatedAt = Date.now()
  writeDocument(keyFor(userId), config)
  recordUserEndpointAudit(userId, disabled ? 'disable' : 'enable', config.active?.baseUrl || config.pending?.baseUrl || '', config.apiKey, undefined, disabled ? '已停用' : '已恢复')
  return true
}

// ===== 视图（对外永不返回明文 key） =====
export function getUserEndpointView(userId: string) {
  const config = getUserEndpointConfig(userId)
  if (!config) {
    return {
      status: 'none' as const,
      maskedKey: '',
      active: null,
      pending: null,
      disabled: false,
      outputMode: 'standard' as const,
      generation: {} as GenerationOptions,
      apiKeyUpdatedAt: 0,
      createdAt: 0,
      updatedAt: 0,
    }
  }
  let status: 'none' | 'pending' | 'approved' | 'rejected' | 'disabled' = 'none'
  if (config.disabled) status = 'disabled'
  else if (config.pending?.rejectedReason) status = 'rejected'
  else if (config.pending) status = 'pending'
  else if (config.active) status = 'approved'
  return {
    status,
    maskedKey: maskKey(config.apiKey),
    active: config.active,
    pending: config.pending,
    disabled: config.disabled === true,
    apiKeyUpdatedAt: config.apiKeyUpdatedAt,
    createdAt: config.createdAt,
    updatedAt: config.updatedAt,
    outputMode: config.outputMode,
    generation: config.generation || {},
  }
}

// ===== 管理员列表 =====
export function listUserEndpointRows() {
  const rows = queryDatabase<{ content: string }>("SELECT content FROM documents WHERE key LIKE 'user-endpoint:%'")
  const items: Array<ReturnType<typeof getUserEndpointView> & { userId: string; email: string; audits: ReturnType<typeof listAudits> }> = []
  for (const row of rows) {
    try {
      const config = JSON.parse(row.content) as UserEndpointConfig
      const user = findUserById(config.userId)
      items.push({
        userId: config.userId,
        email: user?.email || '未知用户',
        ...getUserEndpointView(config.userId),
        audits: listAudits(config.userId),
      })
    } catch { /* 跳过损坏记录 */ }
  }
  // 待审核优先，其次最近提交
  return items.sort((a, b) => {
    const aTime = a.pending?.submittedAt || a.updatedAt || 0
    const bTime = b.pending?.submittedAt || b.updatedAt || 0
    return bTime - aTime
  })
}

// ===== 管理员测试连接：用明文 key 验证端点可用性（/models 优先，退化为最小 chat 请求） =====
const TEST_TIMEOUT_MS = 8000

export async function testEndpointConfig(baseUrl: string, apiKey: string, model: string): Promise<{ ok: boolean; message: string }> {
  let normalized: string
  try {
    normalized = await normalizeAndValidatePublicEndpoint(baseUrl)
  } catch (error) {
    return { ok: false, message: error instanceof EndpointSafetyError ? error.message : 'API 地址校验失败' }
  }
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), TEST_TIMEOUT_MS)
  const headers = { 'Content-Type': 'application/json', 'Authorization': `Bearer ${apiKey}` }
  try {
    const modelsRes = await fetch(`${normalized}/models`, { headers, signal: controller.signal, redirect: 'manual' })
    if (modelsRes.status >= 300 && modelsRes.status < 400) {
      const result = { ok: false, message: '端点测试失败：目标地址发生重定向，请填写最终 HTTPS API 地址' }
      return result
    }
    if (modelsRes.ok) return { ok: true, message: '连接成功，API Key 有效（/models 可达）' }
    if (modelsRes.status === 401 || modelsRes.status === 403) {
      return { ok: false, message: 'API Key 无效（HTTP 401/403）' }
    }
    // /models 不可用，退化为最小 chat 请求验证
    const chatRes = await fetch(`${normalized}/chat/completions`, {
      method: 'POST',
      headers,
      signal: controller.signal,
      body: JSON.stringify({ model, messages: [{ role: 'user', content: 'ping' }], max_tokens: 1 }),
      redirect: 'manual',
    })
    if (chatRes.status >= 300 && chatRes.status < 400) return { ok: false, message: '端点测试失败：目标地址发生重定向，请填写最终 HTTPS API 地址' }
    if (chatRes.ok) return { ok: true, message: '连接成功（chat/completions 可用）' }
    const text = await chatRes.text().catch(() => '')
    return { ok: false, message: `端点测试失败（HTTP ${chatRes.status}）：${text.slice(0, 120)}` }
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') {
      return { ok: false, message: '连接超时（8 秒无响应）' }
    }
    const msg = error instanceof Error ? error.message : String(error)
    return { ok: false, message: `连接失败：${msg.slice(0, 120)}` }
  } finally {
    clearTimeout(timer)
  }
}
