import { FormEvent, useState } from 'react'
import { Activity, AlertTriangle, Archive, ArrowLeft, Ban, Brain, CheckCircle2, Clock3, Cpu, Copy, Database, Globe, HardDrive, Key, Lightbulb, Lock, Plug, Power, RefreshCw, RotateCcw, Search, Shield, Sparkles, Ticket, Trash2, UserRound, Users, Volume2, XCircle, Zap } from 'lucide-react'
import { adminLogin, getStoredAdminEmail } from '../utils/adminAuth'
import { GenerationFields } from '../components/GenerationFields'
import type { GenerationOptions } from '@shared/types'
import type { UserEndpointAdminInfo, UserEndpointAudit } from '@shared/types'

// 管理后台中的用户端点行 = 用户视图 + 用户信息
type UserEndpointRow = UserEndpointAdminInfo

interface ManagedUser {
  id: string
  email: string
  createdAt: number
  lastLoginAt: number
  bannedAt?: number
  bannedReason?: string
}

interface ViolationRecord {
  ip: string
  accountEmail?: string
  count: number
  firstSeen: number
  lastSeen: number
  recentMessage: string
  history: ViolationDetail[]
}

interface ViolationDetail {
  message: string
  occurredAt: number
  accountEmail?: string
  reason?: string
  category?: string
}

interface BanRecord {
  ip: string
  bannedAt: number
  until: number
  reason: string
}

interface ModerationState {
  enabled: boolean
  violations: ViolationRecord[]
  bannedIps: BanRecord[]
}

interface ModerationAiConfig {
  hasKey: boolean
  maskedKey: string
  baseUrl: string
  model: string
}

interface RuntimeMetrics {
  requests: number
  failures: number
  averageLatencyMs: number
  chats: number
  rollingSummaryFailures: number
  users: { total: number; active24h: number }
  jobs: { queued: number; failed: number }
  database: DatabaseBackupStatus
  uptime: number
  recentErrors: number
}

interface SecurityEvent {
  id: number
  eventKind: 'security' | 'request_error'
  occurredAt: number
  category: 'authentication' | 'rate_limit' | 'invalid_request' | 'sensitive_path' | 'server_error'
  method: string
  path: string
  statusCode: number
  source: string
  sourceIp: string | null
}

interface SecurityMonitoringSnapshot {
  securityLast24Hours: number
  requestErrorsLast24Hours: number
  byCategory: Record<SecurityEvent['category'], number>
  securityRecent: SecurityEvent[]
  requestErrorsRecent: SecurityEvent[]
}

interface DatabaseBackupStatus {
  lastBackupAt: number | null
  backupCount: number
  databaseBytes: number
}

interface TtsConfig {
  enabled: boolean
  hasCredentials: boolean
  secretId: string
  appId?: number
  region: string
  cyreneFastVoiceType: string
  xiadieFastVoiceType: string
  baieFastVoiceType: string
  fireflyFastVoiceType: string
  kafukaFastVoiceType: string
}

type FeedbackStatus = 'new' | 'in_progress' | 'resolved' | 'closed'

interface FeedbackRecord {
  id: string
  userId: string
  userEmail: string
  category: 'bug' | 'suggestion' | 'character' | 'other'
  content: string
  status: FeedbackStatus
  createdAt: number
  updatedAt: number
}

interface ForumAdminPost {
  id: string
  shareCode?: string
  authorEmail: string
  title: string
  description: string
  category: string
  promptLicense?: 'EPK216open' | 'EPK216use'
  systemPrompt: string
  status: 'pending' | 'published' | 'rejected' | 'hidden' | 'deleted'
  rejectReason?: string
  likeCount: number
  commentCount: number
  importCount: number
  createdAt: number
}

interface ForumReport {
  id: string
  postId: string
  reporterEmail: string
  reason: string
  status: 'pending' | 'resolved' | 'dismissed'
  resolutionNote?: string
  createdAt: number
  postTitle: string
  postAuthorEmail: string
  postCategory: string
}

type InviteCodeStatus = 'unused' | 'used' | 'revoked'

interface InviteCodeRecord {
  code: string
  createdAt: number
  createdBy: string
  note?: string
  usedAt?: number
  usedByEmail?: string
  usedByUserId?: string
  revokedAt?: number
  status: InviteCodeStatus
}

interface InviteCodeStats {
  total: number
  unused: number
  used: number
  revoked: number
}

interface AdminLoginAuditRow {
  id: number
  event: 'success' | 'failure' | 'locked' | string
  email: string | null
  sourceIp: string | null
  source: string | null
  createdAt: number
}

const adminAuditLabels: Record<string, string> = { success: '登录成功', failure: '密码错误', locked: '触发锁定' }

const inviteStatusLabels: Record<InviteCodeStatus, string> = { unused: '未使用', used: '已使用', revoked: '已作废' }

const feedbackStatusLabels: Record<FeedbackStatus, string> = { new: '待处理', in_progress: '处理中', resolved: '已解决', closed: '已关闭' }
const feedbackCategoryLabels: Record<FeedbackRecord['category'], string> = { bug: '问题反馈', suggestion: '功能建议', character: '角色反馈', other: '其他' }
const userEndpointAuditLabels: Record<UserEndpointAudit['action'], string> = {
  submit: '提交审核',
  update: '更新 Key/模型',
  approve: '审核通过',
  reject: '审核拒绝',
  test: '测试端点',
  disable: '停用端点',
  enable: '恢复端点',
}
const securityCategoryLabels: Record<SecurityEvent['category'], string> = {
  authentication: '认证拦截',
  rate_limit: '限流触发',
  invalid_request: '异常请求',
  sensitive_path: '敏感路径',
  server_error: '服务错误',
}

function SecurityEventTable({ events, emptyText, formatTime }: { events: SecurityEvent[]; emptyText: string; formatTime: (value: number) => string }) {
  return (
    <div className="max-h-72 overflow-y-auto">
      {events.length ? <table className="w-full min-w-[820px] text-xs"><thead className="sticky top-0 bg-surface-800/95 text-left text-white/35"><tr><th className="px-4 py-3 font-medium">时间</th><th className="px-4 py-3 font-medium">类型</th><th className="px-4 py-3 font-medium">请求</th><th className="px-4 py-3 font-medium">状态</th><th className="px-4 py-3 font-medium">来源 IP</th><th className="px-4 py-3 font-medium">匿名来源</th></tr></thead><tbody>{events.map((event) => <tr key={event.id} className="border-t border-white/[0.05]"><td className="px-4 py-3 text-white/45">{formatTime(event.occurredAt)}</td><td className="px-4 py-3 text-amber-200/85">{securityCategoryLabels[event.category]}</td><td className="max-w-[330px] truncate px-4 py-3 text-white/65">{event.method} {event.path}</td><td className="px-4 py-3 text-white/65">{event.statusCode}</td><td className="px-4 py-3 font-mono text-white/65">{event.sourceIp || '历史记录未保存'}</td><td className="px-4 py-3 font-mono text-white/45">{event.source}</td></tr>)}</tbody></table> : <p className="p-5 text-center text-xs text-white/35">{emptyText}</p>}
    </div>
  )
}

export function AdminPage() {
  const [password, setPassword] = useState('')
  const [adminEmail, setAdminEmail] = useState(() => getStoredAdminEmail())
  const [adminToken, setAdminToken] = useState('')
  const [authenticated, setAuthenticated] = useState(false)
  const [users, setUsers] = useState<ManagedUser[]>([])
  const [query, setQuery] = useState('')
  const [reason, setReason] = useState<Record<string, string>>({})
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [moderation, setModeration] = useState<ModerationState | null>(null)
  const [banDays, setBanDays] = useState<Record<string, number>>({})
  const [expandedViolations, setExpandedViolations] = useState<Record<string, boolean>>({})
  const [moderationAiConfig, setModerationAiConfig] = useState<ModerationAiConfig | null>(null)
  const [moderationAiKey, setModerationAiKey] = useState('')
  const [moderationAiBaseUrl, setModerationAiBaseUrl] = useState('')
  const [moderationAiModel, setModerationAiModel] = useState('')
  const [runtimeMetrics, setRuntimeMetrics] = useState<RuntimeMetrics | null>(null)
  const [securityMonitoring, setSecurityMonitoring] = useState<SecurityMonitoringSnapshot | null>(null)
  const [backupMessage, setBackupMessage] = useState('')
  const [ttsConfig, setTtsConfig] = useState<TtsConfig | null>(null)
  const [ttsSecretId, setTtsSecretId] = useState('')
  const [ttsSecretKey, setTtsSecretKey] = useState('')
  const [ttsAppId, setTtsAppId] = useState('')
  const [ttsRegion, setTtsRegion] = useState('ap-guangzhou')
  const [cyreneFastVoiceType, setCyreneFastVoiceType] = useState('')
  const [xiadieFastVoiceType, setXiadieFastVoiceType] = useState('')
  const [baieFastVoiceType, setBaieFastVoiceType] = useState('')
  const [fireflyFastVoiceType, setFireflyFastVoiceType] = useState('')
  const [kafukaFastVoiceType, setKafukaFastVoiceType] = useState('')
  const [ttsMessage, setTtsMessage] = useState('')
  // ===== 站方 AI 端点配置（原「侧边栏设置」的站方部分）=====
  const [siteAiConfig, setSiteAiConfig] = useState<any>(null)
  const [siteFallbacks, setSiteFallbacks] = useState<Array<{ baseUrl: string; model: string; apiKey: string; existingIndex?: number; maskedKey?: string }>>([])
  const [siteApiKey, setSiteApiKey] = useState('')
  const [siteBaseUrl, setSiteBaseUrl] = useState('')
  const [siteModel, setSiteModel] = useState('')
  const [siteGeneration, setSiteGeneration] = useState<GenerationOptions>({})
  const [siteMessage, setSiteMessage] = useState('')
  const [feedback, setFeedback] = useState<FeedbackRecord[]>([])
  const [feedbackStatus, setFeedbackStatus] = useState<'all' | FeedbackStatus>('all')
  const [feedbackMessage, setFeedbackMessage] = useState('')
  // ===== 用户端点审核 =====
  const [userEndpoints, setUserEndpoints] = useState<UserEndpointRow[]>([])
  const [ueRejectReasons, setUeRejectReasons] = useState<Record<string, string>>({})
  const [ueMessage, setUeMessage] = useState('')
  const [ueBusy, setUeBusy] = useState('')
  const [ueTestResult, setUeTestResult] = useState<Record<string, string>>({})
  const [forumPosts, setForumPosts] = useState<ForumAdminPost[]>([])
  const [forumStatus, setForumStatus] = useState<'pending' | 'published' | 'rejected' | 'hidden' | 'deleted'>('pending')
  const [forumReports, setForumReports] = useState<ForumReport[]>([])
  // ===== 内测邀请码 =====
  const [inviteCodes, setInviteCodes] = useState<InviteCodeRecord[]>([])
  const [inviteStats, setInviteStats] = useState<InviteCodeStats>({ total: 0, unused: 0, used: 0, revoked: 0 })
  const [inviteCount, setInviteCount] = useState(5)
  const [inviteNote, setInviteNote] = useState('')
  const [inviteMessage, setInviteMessage] = useState('')
  const [inviteFilter, setInviteFilter] = useState<'all' | InviteCodeStatus>('all')
  const [inviteGenerated, setInviteGenerated] = useState<string[]>([])
  const [inviteBusy, setInviteBusy] = useState(false)
  // ===== 管理员登录审计 =====
  const [adminAudits, setAdminAudits] = useState<AdminLoginAuditRow[]>([])
  const [adminLockout, setAdminLockout] = useState<{ maxAttempts: number; lockoutMinutes: number } | null>(null)

  const adminHeaders = (token = adminToken || sessionStorage.getItem('admin-token') || '') => ({ 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) })

  const adminRequest = async (endpoint: string, body: Record<string, unknown> = {}, token = adminToken || sessionStorage.getItem('admin-token') || '') => fetch(endpoint, {
    method: 'POST',
    headers: adminHeaders(token),
    body: JSON.stringify(body),
  })

  const loadUsers = async (search = '', token = adminToken) => {
    setLoading(true)
    try {
      const response = await adminRequest('/api/users/list', { query: search }, token)
      const data = await response.json().catch(() => ({}))
      if (!response.ok) {
        setAuthenticated(false)
        setError(data.error || '管理员密码错误')
        return
      }
      setUsers(data.users || [])
      setAuthenticated(true)
      setError('')
      await loadModeration()
      await loadModerationAiConfig()
      await loadRuntimeMetrics()
      await loadSecurityMonitoring()
      await loadTtsConfig()
      await loadFeedback()
      await loadUserEndpoints()
      await loadForumPosts()
      await loadForumReports()
      await loadInviteCodes()
      await loadAdminAudits()
      await loadSiteAiConfig()
    } catch {
      setError('网络错误，请稍后再试')
    } finally {
      setLoading(false)
    }
  }

  // ===== 用户端点审核 =====
  const loadUserEndpoints = async () => {
    try {
      const response = await adminRequest('/api/admin/user-endpoints')
      const data = await response.json().catch(() => ({}))
      if (response.ok) setUserEndpoints(data.endpoints || [])
    } catch {}
  }

  const loadForumPosts = async (status = forumStatus) => {
    try {
      const response = await adminRequest('/api/admin/forum/posts', { status })
      const data = await response.json().catch(() => ({}))
      if (response.ok) setForumPosts(data.posts || [])
    } catch {}
  }

  const loadForumReports = async () => {
    try {
      const response = await adminRequest('/api/admin/forum/reports', { status: 'pending' })
      const data = await response.json().catch(() => ({}))
      if (response.ok) setForumReports(data.reports || [])
    } catch {}
  }

  // ===== 管理员登录审计 =====
  const loadAdminAudits = async () => {
    try {
      const response = await adminRequest('/api/admin/login-audits', { limit: 30 })
      const data = await response.json().catch(() => ({}))
      if (response.ok) {
        setAdminAudits(data.audits || [])
        if (data.lockout) setAdminLockout(data.lockout)
      }
    } catch {}
  }

  // ===== 内测邀请码 =====
  const loadInviteCodes = async () => {
    try {
      const response = await adminRequest('/api/admin/invite-codes')
      const data = await response.json().catch(() => ({}))
      if (response.ok) {
        setInviteCodes(data.codes || [])
        if (data.stats) setInviteStats(data.stats)
      }
    } catch {}
  }

  const generateInviteCodes = async () => {
    setInviteBusy(true)
    setInviteMessage('')
    try {
      const response = await adminRequest('/api/admin/invite-codes/generate', { count: inviteCount, note: inviteNote.trim() || undefined })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) {
        setInviteMessage(data.error || '生成失败')
        return
      }
      const created: InviteCodeRecord[] = data.created || []
      setInviteGenerated(created.map((item) => item.code))
      if (data.stats) setInviteStats(data.stats)
      setInviteMessage(`已生成 ${created.length} 个邀请码`)
      setInviteNote('')
      await loadInviteCodes()
    } catch {
      setInviteMessage('网络错误，请稍后再试')
    } finally {
      setInviteBusy(false)
    }
  }

  const copyText = async (text: string, okMessage = '已复制') => {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text)
      } else {
        const area = document.createElement('textarea')
        area.value = text
        area.style.position = 'fixed'
        area.style.opacity = '0'
        document.body.appendChild(area)
        area.select()
        document.execCommand('copy')
        document.body.removeChild(area)
      }
      setInviteMessage(okMessage)
    } catch {
      window.prompt('请手动复制：', text)
    }
  }

  const inviteAction = async (endpoint: string, body: Record<string, unknown>, successMessage: string) => {
    setInviteBusy(true)
    setInviteMessage('')
    try {
      const response = await adminRequest(endpoint, body)
      const data = await response.json().catch(() => ({}))
      if (!response.ok) {
        setInviteMessage(data.error || '操作失败')
        return
      }
      setInviteMessage(successMessage)
      await loadInviteCodes()
    } catch {
      setInviteMessage('网络错误，请稍后再试')
    } finally {
      setInviteBusy(false)
    }
  }

  const resolveForumReport = async (report: ForumReport, status: 'resolved' | 'dismissed', hidePost = false) => {
    const note = window.prompt('处理说明（可选）') || undefined
    setLoading(true)
    try {
      if (hidePost) await adminRequest(`/api/admin/forum/posts/${report.postId}/moderate`, { status: 'hidden', reason: note || '举报处理' })
      const response = await adminRequest(`/api/admin/forum/reports/${report.id}/resolve`, { status, note })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) setMessage(data.error || '举报处理失败')
      else { setMessage(hidePost ? '帖子已隐藏，举报已处理' : '举报已处理'); await loadForumReports(); await loadForumPosts() }
    } catch { setMessage('网络错误，请稍后再试') }
    finally { setLoading(false) }
  }

  const moderateForum = async (post: ForumAdminPost, status: 'published' | 'rejected' | 'hidden') => {
    const reason = status === 'published' ? undefined : window.prompt('请输入处理原因（可选）') || undefined
    setLoading(true)
    try {
      const response = await adminRequest(`/api/admin/forum/posts/${post.id}/moderate`, { status, reason })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) setMessage(data.error || '论坛帖子处理失败')
      else { setMessage(status === 'published' ? '帖子已通过' : status === 'hidden' ? '帖子已隐藏' : '帖子已拒绝'); await loadForumPosts() }
    } catch { setMessage('网络错误，请稍后再试') }
    finally { setLoading(false) }
  }

  const ueAction = async (endpoint: string, body: Record<string, unknown>, successMessage: string, userId: string) => {
    setUeBusy(userId)
    setUeMessage('')
    try {
      const response = await adminRequest(endpoint, body)
      const data = await response.json().catch(() => ({}))
      if (!response.ok) {
        setUeMessage(data.error || '操作失败')
        return
      }
      setUeMessage(successMessage)
      await loadUserEndpoints()
    } catch {
      setUeMessage('网络错误，请稍后再试')
    } finally {
      setUeBusy('')
    }
  }

  const testUserEndpoint = async (item: UserEndpointRow) => {
    setUeBusy(item.userId)
    setUeMessage('')
    try {
      const response = await adminRequest(`/api/admin/user-endpoints/${item.userId}/test`)
      const data = await response.json().catch(() => ({}))
      setUeTestResult((state) => ({ ...state, [item.userId]: data.message || (data.ok ? '测试通过' : '测试失败') }))
      if (!response.ok) setUeMessage(data.error || '测试失败')
    } catch {
      setUeMessage('网络错误，请稍后再试')
    } finally {
      setUeBusy('')
    }
  }

  const loadFeedback = async (status = feedbackStatus) => {
    try {
      const response = await adminRequest('/api/feedback/list', { status: status === 'all' ? undefined : status })
      const data = await response.json().catch(() => ({}))
      if (response.ok) setFeedback(data.feedback || [])
    } catch {}
  }

  const changeFeedbackStatus = async (id: string, status: FeedbackStatus) => {
    setLoading(true)
    setFeedbackMessage('')
    try {
      const response = await adminRequest('/api/feedback/status', { id, status })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) {
        setFeedbackMessage(data.error || '更新反馈状态失败')
        return
      }
      setFeedbackMessage('反馈状态已更新')
      await loadFeedback()
    } catch {
      setFeedbackMessage('网络错误，请稍后再试')
    } finally {
      setLoading(false)
    }
  }

  const loadTtsConfig = async () => {
    try {
      const response = await adminRequest('/api/tts/config')
      if (!response.ok) return
      const data = await response.json() as TtsConfig
      setTtsConfig(data)
      setTtsRegion(data.region || 'ap-guangzhou')
      setTtsAppId(data.appId ? String(data.appId) : '')
      setCyreneFastVoiceType('')
      setXiadieFastVoiceType('')
      setBaieFastVoiceType('')
      setFireflyFastVoiceType('')
      setKafukaFastVoiceType('')
    } catch {}
  }

  // ===== 站方 AI 端点配置 =====
  const loadSiteAiConfig = async () => {
    try {
      const response = await adminRequest('/api/admin/site-ai-config')
      if (!response.ok) return
      const data = await response.json().catch(() => null)
      if (!data) return
      setSiteAiConfig(data)
      setSiteBaseUrl(data.baseUrl || '')
      setSiteModel(data.model || '')
      setSiteApiKey('')
      setSiteGeneration(data.generation || {})
      setSiteFallbacks((Array.isArray(data.fallbackEndpoints) ? data.fallbackEndpoints : []).map((item: any, index: number) => ({
        baseUrl: item?.baseUrl || '',
        model: item?.model || '',
        apiKey: '',
        existingIndex: index,
        maskedKey: item?.maskedKey || '',
      })))
    } catch {}
  }

  const saveSiteAiGeneration = async (next: GenerationOptions) => {
    setSiteGeneration(next)
    setSiteMessage('')
    try {
      const response = await adminRequest('/api/admin/site-ai-generation', { generation: next })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) {
        setSiteMessage(data.error || '生成参数保存失败')
        return
      }
      setSiteMessage('站方生成参数已保存')
    } catch {
      setSiteMessage('网络错误，请稍后再试')
    }
  }

  const addSiteFallback = () => {
    if (siteFallbacks.length >= 5) return
    setSiteFallbacks([...siteFallbacks, { baseUrl: '', model: '', apiKey: '' }])
  }

  const removeSiteFallback = (index: number) => {
    setSiteFallbacks(siteFallbacks.filter((_, i) => i !== index))
  }

  const updateSiteFallback = (index: number, patch: Partial<{ baseUrl: string; model: string; apiKey: string }>) => {
    setSiteFallbacks(siteFallbacks.map((item, i) => (i === index ? { ...item, ...patch } : item)))
  }

  const saveSiteAiConfig = async () => {
    setSiteMessage('')
    setLoading(true)
    try {
      const fallbackEndpoints = siteFallbacks.map((item) => ({
        baseUrl: item.baseUrl.trim(),
        model: item.model.trim(),
        apiKey: item.apiKey.trim(),
        ...(item.apiKey.trim() ? {} : { keepExistingKey: true }),
        ...(item.existingIndex !== undefined ? { existingIndex: item.existingIndex } : {}),
      }))
      if (fallbackEndpoints.some((item) => !item.baseUrl || !item.model || (!item.apiKey && item.existingIndex === undefined))) {
        setSiteFallbacks(siteFallbacks)
        setSiteMessage('备用端点需要填写地址、模型和 Key')
        setLoading(false)
        return
      }
      const response = await adminRequest('/api/save-config', {
        apiKey: siteApiKey.trim(),
        baseUrl: siteBaseUrl.trim(),
        model: siteModel.trim(),
        fallbackEndpoints,
        inlineSystemPrompt: siteAiConfig?.inlineSystemPrompt === true,
      })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) {
        setSiteMessage(data.error || '保存失败')
        return
      }
      setSiteApiKey('')
      setSiteMessage('站方端点配置已保存')
      await loadSiteAiConfig()
    } catch {
      setSiteMessage('网络错误，请稍后再试')
    } finally {
      setLoading(false)
    }
  }

  const loadRuntimeMetrics = async () => {
    try {
      const response = await adminRequest('/api/runtime-metrics')
      if (response.ok) setRuntimeMetrics(await response.json() as RuntimeMetrics)
    } catch {}
  }

  const loadSecurityMonitoring = async () => {
    try {
      const response = await adminRequest('/api/security-monitoring')
      if (response.ok) setSecurityMonitoring(await response.json() as SecurityMonitoringSnapshot)
    } catch {}
  }

  const createBackup = async () => {
    setLoading(true)
    setBackupMessage('')
    try {
      const response = await adminRequest('/api/backup/create')
      const data = await response.json().catch(() => ({}))
      if (!response.ok) {
        setBackupMessage(data.error || '数据库备份失败')
        return
      }
      setBackupMessage('数据库备份已创建')
      await loadRuntimeMetrics()
    } catch {
      setBackupMessage('网络错误，请稍后再试')
    } finally {
      setLoading(false)
    }
  }

  const loadModeration = async () => {
    try {
      const response = await adminRequest('/api/moderation/status')
      if (response.ok) setModeration(await response.json())
    } catch {}
  }

  const loadModerationAiConfig = async () => {
    try {
      const response = await adminRequest('/api/moderation/ai-config')
      if (!response.ok) return
      const data = await response.json() as ModerationAiConfig
      setModerationAiConfig(data)
      setModerationAiBaseUrl(data.baseUrl || '')
      setModerationAiModel(data.model || '')
    } catch {}
  }

  const handleLogin = (event: FormEvent) => {
    event.preventDefault()
    if (!password.trim() || !adminEmail.trim()) return
    setLoading(true)
    adminLogin(adminEmail, password)
      .then(async (result) => {
        if (!result.token) throw new Error(result.error || '管理员邮箱或密码错误')
        setAdminToken(result.token)
        setPassword('')
        setAuthenticated(true)
        await loadUsers('', result.token)
      })
      .catch((error) => { setAuthenticated(false); setError(error instanceof Error ? error.message : '登录失败') })
      .finally(() => setLoading(false))
  }

  const handleSearch = (event: FormEvent) => {
    event.preventDefault()
    loadUsers(query)
  }

  const updateBan = async (user: ManagedUser, banned: boolean) => {
    setLoading(true)
    setMessage('')
    try {
      const response = await adminRequest(banned ? '/api/users/ban' : '/api/users/unban', {
        userId: user.id,
        reason: reason[user.id]?.trim(),
      })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) {
        setMessage(data.error || '操作失败')
        return
      }
      setMessage(banned ? `已封禁 ${user.email}` : `已解封 ${user.email}`)
      await loadUsers(query)
    } catch {
      setMessage('网络错误，请稍后再试')
    } finally {
      setLoading(false)
    }
  }

  const moderationAction = async (endpoint: string, body: Record<string, unknown>, successMessage: string) => {
    setLoading(true)
    setMessage('')
    try {
      const response = await adminRequest(endpoint, body)
      const data = await response.json().catch(() => ({}))
      if (!response.ok) {
        setMessage(data.error || '操作失败')
        return
      }
      setMessage(successMessage)
      await loadModeration()
    } catch {
      setMessage('网络错误，请稍后再试')
    } finally {
      setLoading(false)
    }
  }

  const saveModerationAiConfig = async () => {
    setLoading(true)
    setMessage('')
    try {
      const response = await adminRequest('/api/moderation/save-ai-config', {
          apiKey: moderationAiKey.trim(),
          baseUrl: moderationAiBaseUrl.trim(),
          model: moderationAiModel.trim(),
      })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) {
        setMessage(data.error || '保存审核 AI 配置失败')
        return
      }
      setModerationAiKey('')
      setMessage('审核 AI 配置已保存')
      await loadModerationAiConfig()
    } catch {
      setMessage('网络错误，请稍后再试')
    } finally {
      setLoading(false)
    }
  }

  const saveTtsConfig = async () => {
    const missingFields = [
      !ttsSecretId.trim() ? 'SecretId' : '',
      !ttsSecretKey.trim() ? 'SecretKey' : '',
      !ttsAppId.trim() ? 'AppId' : '',
      !cyreneFastVoiceType.trim() ? '昔涟复刻音色 ID' : '',
    ].filter(Boolean)
    if (!ttsConfig?.hasCredentials && missingFields.length) {
      setTtsMessage(`请先填写：${missingFields.join('、')}`)
      return
    }
    setLoading(true)
    setTtsMessage('')
    try {
      const response = await adminRequest('/api/tts/save-config', {
          secretId: ttsSecretId.trim() || undefined,
          secretKey: ttsSecretKey.trim() || undefined,
          appId: ttsAppId.trim() || undefined,
          region: ttsRegion.trim() || undefined,
          cyreneFastVoiceType: cyreneFastVoiceType.trim() || undefined,
          xiadieFastVoiceType: xiadieFastVoiceType.trim() || undefined,
          baieFastVoiceType: baieFastVoiceType.trim() || undefined,
          fireflyFastVoiceType: fireflyFastVoiceType.trim() || undefined,
          kafukaFastVoiceType: kafukaFastVoiceType.trim() || undefined,
      })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) {
        setTtsMessage(data.error || '保存腾讯云语音配置失败')
        return
      }
      setTtsSecretId('')
      setTtsSecretKey('')
      setTtsMessage('腾讯云语音配置已保存')
      await loadTtsConfig()
    } catch {
      setTtsMessage('网络错误，请稍后再试')
    } finally {
      setLoading(false)
    }
  }

  const toggleTts = async () => {
    if (!ttsConfig) return
    setLoading(true)
    setTtsMessage('')
    try {
      const response = await adminRequest('/api/tts/toggle', { enabled: !ttsConfig.enabled })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) {
        setTtsMessage(data.error || '语音开关保存失败')
        return
      }
      setTtsMessage(data.enabled ? '已开启所有语音功能' : '已关闭所有语音功能')
      await loadTtsConfig()
    } catch {
      setTtsMessage('网络错误，请稍后再试')
    } finally {
      setLoading(false)
    }
  }

  const formatTime = (value: number) => new Date(value).toLocaleString('zh-CN')
  const formatBytes = (value: number) => value < 1024 * 1024 ? `${Math.max(1, Math.ceil(value / 1024))} KB` : `${(value / 1024 / 1024).toFixed(1)} MB`
  const formatDuration = (value: number) => {
    const hours = Math.floor(value / 3600)
    const minutes = Math.floor((value % 3600) / 60)
    return hours > 0 ? `${hours} 小时 ${minutes} 分钟` : `${minutes} 分钟`
  }

  if (!authenticated) {
    return (
      <main className="min-h-screen bg-surface-900 bg-theme-radial text-white flex items-center justify-center p-4">
        <form onSubmit={handleLogin} className="w-full max-w-sm border border-white/[0.08] bg-surface-800/80 backdrop-blur-xl p-6 shadow-2xl rounded-xl">
          <div className="w-10 h-10 flex items-center justify-center bg-red-500/15 text-red-400 rounded-lg mb-5">
            <Shield size={20} />
          </div>
          <h1 className="text-xl font-semibold text-white/90">管理员控制台</h1>
          <p className="text-sm text-white/40 mt-2 leading-relaxed">使用管理员邮箱与密码登录，管理邀请码、账号状态与内容审核。</p>
          <label className="block text-xs text-white/50 mt-6 mb-2">管理员邮箱</label>
          <input
            type="email"
            value={adminEmail}
            onChange={(event) => { setAdminEmail(event.target.value); setError('') }}
            className="w-full rounded-lg border border-white/10 bg-surface-900 px-3 py-2.5 text-sm outline-none focus:border-amber-glow/50"
            placeholder="admin@example.com"
            autoFocus
          />
          <label className="block text-xs text-white/50 mt-4 mb-2">管理员密码</label>
          <input
            type="password"
            value={password}
            onChange={(event) => { setPassword(event.target.value); setError('') }}
            className="w-full rounded-lg border border-white/10 bg-surface-900 px-3 py-2.5 text-sm outline-none focus:border-amber-glow/50"
            placeholder="请输入密码"
          />
          {error && <p className="mt-3 text-xs text-red-400">{error}</p>}
          <button disabled={loading || !password.trim() || !adminEmail.trim()} className="mt-5 w-full rounded-lg bg-amber-glow/20 border border-amber-glow/30 py-2.5 text-sm text-amber-soft hover:bg-amber-glow/30 disabled:opacity-50">
            {loading ? '验证中...' : '进入控制台'}
          </button>
          <button type="button" onClick={() => window.location.assign('/login')} className="mt-3 w-full text-xs text-white/35 hover:text-white/60">返回登录页</button>
        </form>
      </main>
    )
  }

  return (
    <main className="h-screen overflow-y-auto bg-surface-900 bg-theme-radial text-white">
      <header className="sticky top-0 z-10 border-b border-white/[0.06] bg-surface-900/85 backdrop-blur-xl">
        <div className="max-w-6xl mx-auto h-16 px-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 flex items-center justify-center bg-red-500/15 text-red-400 rounded-lg"><Shield size={18} /></div>
            <div><h1 className="text-base font-semibold text-white/90">管理员控制台</h1><p className="text-[11px] text-white/35">邀请码、账号状态与内容审核</p></div>
          </div>
          <button onClick={() => window.location.assign('/chat')} className="flex items-center gap-1.5 text-xs text-white/45 hover:text-white/80"><ArrowLeft size={14} />返回聊天</button>
        </div>
      </header>
      <section className="max-w-6xl mx-auto px-4 py-8">
        <nav className="sticky top-16 z-10 -mx-4 mb-6 flex gap-1 overflow-x-auto border-b border-white/[0.06] bg-surface-900/85 backdrop-blur-xl px-4 py-2.5">
          {[['overview','概览'],['invites','内测邀请码'],['security','安全监测'],['accounts','账号管理'],['feedback','用户反馈'],['endpoints','端点审核'],['site-ai','站方AI'],['forum','角色广场'],['moderation','内容审核']].map(([id, label]) => (
            <a key={id} href={'#' + id} onClick={(event) => { event.preventDefault(); document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' }) }} className="shrink-0 rounded-lg px-3 py-1.5 text-xs text-white/45 transition-colors hover:bg-white/[0.06] hover:text-white/80">{label}</a>
          ))}
        </nav>
        <div id="overview" className="grid gap-4 sm:grid-cols-3 lg:grid-cols-6 mb-7 scroll-mt-28">
          <div className="border border-white/[0.06] bg-surface-800/60 p-4 rounded-lg"><Users size={17} className="text-sky-400 mb-3" /><p className="text-2xl font-semibold">{users.length}</p><p className="mt-1 text-xs text-white/35">当前结果</p></div>
          <div className="border border-white/[0.06] bg-surface-800/60 p-4 rounded-lg"><Ban size={17} className="text-red-400 mb-3" /><p className="text-2xl font-semibold">{users.filter((user) => user.bannedAt).length}</p><p className="mt-1 text-xs text-white/35">结果中的已封禁账号</p></div>
          <div className="border border-white/[0.06] bg-surface-800/60 p-4 rounded-lg"><UserRound size={17} className="text-emerald-400 mb-3" /><p className="text-sm font-medium mt-2">封禁即时生效</p><p className="mt-2 text-xs text-white/35">现有登录令牌会立即失效</p></div>
          <div className="border border-white/[0.06] bg-surface-800/60 p-4 rounded-lg"><Activity size={17} className="text-violet-400 mb-3" /><p className="text-2xl font-semibold">{runtimeMetrics?.requests || 0}</p><p className="mt-1 text-xs text-white/35">24 小时 API 请求</p></div>
          <div className="border border-white/[0.06] bg-surface-800/60 p-4 rounded-lg"><Clock3 size={17} className="text-sky-400 mb-3" /><p className="text-2xl font-semibold">{runtimeMetrics?.averageLatencyMs || 0}ms</p><p className="mt-1 text-xs text-white/35">平均响应耗时</p></div>
          <div className="border border-white/[0.06] bg-surface-800/60 p-4 rounded-lg"><AlertTriangle size={17} className="text-amber-400 mb-3" /><p className="text-2xl font-semibold">{runtimeMetrics?.failures || 0}</p><p className="mt-1 text-xs text-white/35">24 小时失败请求</p></div>
        </div>
        <div className="mb-7 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-white/40"><span>24 小时聊天请求：{runtimeMetrics?.chats || 0}</span><span>24 小时活跃账号：{runtimeMetrics?.users.active24h || 0}</span><span>后台任务：待执行 {runtimeMetrics?.jobs.queued || 0}，失败 {runtimeMetrics?.jobs.failed || 0}</span><span className={runtimeMetrics?.rollingSummaryFailures ? 'text-amber-400' : ''}>滚动摘要失败：{runtimeMetrics?.rollingSummaryFailures || 0}</span><button onClick={() => { loadRuntimeMetrics(); loadSecurityMonitoring() }} className="text-amber-soft hover:text-amber-glow">刷新指标</button></div>
        <div className="mb-7 grid gap-4 lg:grid-cols-2">
          <div className="border border-white/[0.06] bg-surface-800/60 rounded-lg p-4">
            <div className="flex items-center justify-between gap-3"><div className="flex items-center gap-2"><Activity size={16} className="text-emerald-400" /><h2 className="text-sm font-medium text-white/85">服务健康</h2></div><span className="text-[11px] text-emerald-400">运行中</span></div>
            <div className="mt-4 grid grid-cols-2 gap-x-5 gap-y-3 text-xs"><div><p className="text-white/35">服务运行时长</p><p className="mt-1 text-white/75">{formatDuration(runtimeMetrics?.uptime || 0)}</p></div><div><p className="text-white/35">今日日志错误</p><p className={runtimeMetrics?.recentErrors ? 'mt-1 text-amber-400' : 'mt-1 text-emerald-400'}>{runtimeMetrics?.recentErrors || 0}</p></div><div><p className="text-white/35">任务队列</p><p className="mt-1 text-white/75">待执行 {runtimeMetrics?.jobs.queued || 0} / 失败 {runtimeMetrics?.jobs.failed || 0}</p></div><div><p className="text-white/35">数据请求失败</p><p className={runtimeMetrics?.failures ? 'mt-1 text-amber-400' : 'mt-1 text-emerald-400'}>{runtimeMetrics?.failures || 0}</p></div></div>
          </div>
          <div className="border border-white/[0.06] bg-surface-800/60 rounded-lg p-4">
            <div className="flex items-center justify-between gap-3"><div className="flex items-center gap-2"><Archive size={16} className="text-sky-400" /><h2 className="text-sm font-medium text-white/85">数据库备份</h2></div><button onClick={createBackup} disabled={loading} className="inline-flex items-center gap-1.5 rounded-lg border border-sky-400/30 bg-sky-400/10 px-3 py-1.5 text-xs text-sky-300 hover:bg-sky-400/20 disabled:opacity-50"><Database size={13} />立即备份</button></div>
            <div className="mt-4 grid grid-cols-2 gap-x-5 gap-y-3 text-xs"><div><p className="text-white/35">最近备份</p><p className="mt-1 text-white/75">{runtimeMetrics?.database.lastBackupAt ? formatTime(runtimeMetrics.database.lastBackupAt) : '尚未创建'}</p></div><div><p className="text-white/35">保留备份</p><p className="mt-1 text-white/75">{runtimeMetrics?.database.backupCount || 0} / 14 份</p></div><div><p className="text-white/35">数据库大小</p><p className="mt-1 text-white/75">{formatBytes(runtimeMetrics?.database.databaseBytes || 0)}</p></div><div><p className="text-white/35">自动备份</p><p className="mt-1 text-emerald-400">每日一次</p></div></div>
            {backupMessage && <p className="mt-3 text-xs text-sky-200/80">{backupMessage}</p>}
          </div>
        </div>
        <div id="invites" className="mb-7 overflow-hidden rounded-lg border border-white/[0.06] bg-surface-800/60 scroll-mt-28">
          <div className="flex flex-col gap-3 border-b border-white/[0.06] p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-2">
              <Ticket size={16} className="text-emerald-400" />
              <div>
                <h2 className="text-sm font-medium text-white/85">内测邀请码</h2>
                <p className="mt-1 text-xs text-white/35">一个邀请码只能注册一个账号；已注册邮箱再次登录无需邀请码。</p>
              </div>
            </div>
            <button onClick={loadInviteCodes} disabled={inviteBusy} className="rounded-lg border border-white/10 px-3 py-2 text-xs text-white/50 hover:text-white/80 disabled:opacity-50"><RefreshCw size={12} className="mr-1 inline" />刷新</button>
          </div>

          <div className="grid grid-cols-2 gap-px border-b border-white/[0.06] bg-white/[0.06] sm:grid-cols-4">
            <div className="bg-surface-800/60 p-3"><p className="text-[11px] text-white/35">已生成</p><p className="mt-1 text-lg font-medium text-white/80">{inviteStats.total}</p></div>
            <div className="bg-surface-800/60 p-3"><p className="text-[11px] text-white/35">未使用</p><p className="mt-1 text-lg font-medium text-emerald-400">{inviteStats.unused}</p></div>
            <div className="bg-surface-800/60 p-3"><p className="text-[11px] text-white/35">已使用</p><p className="mt-1 text-lg font-medium text-sky-400">{inviteStats.used}</p></div>
            <div className="bg-surface-800/60 p-3"><p className="text-[11px] text-white/35">已作废</p><p className="mt-1 text-lg font-medium text-white/40">{inviteStats.revoked}</p></div>
          </div>

          <div className="flex flex-col gap-3 border-b border-white/[0.06] p-4 lg:flex-row lg:items-end lg:justify-between">
            <div className="flex flex-wrap items-end gap-3">
              <div>
                <label className="mb-1.5 block text-[11px] text-white/40">生成数量</label>
                <select value={inviteCount} onChange={(event) => setInviteCount(Number(event.target.value))} className="rounded-lg border border-white/10 bg-surface-900 px-2.5 py-2 text-xs text-white/65 outline-none">
                  {[1, 3, 5, 10, 20, 50].map((n) => <option key={n} value={n}>{n} 个</option>)}
                </select>
              </div>
              <div>
                <label className="mb-1.5 block text-[11px] text-white/40">备注（可选）</label>
                <input value={inviteNote} onChange={(event) => setInviteNote(event.target.value)} maxLength={100} placeholder="例如：第一批内测" className="w-52 rounded-lg border border-white/10 bg-surface-900 px-3 py-2 text-xs outline-none focus:border-amber-glow/50" />
              </div>
              <button onClick={generateInviteCodes} disabled={inviteBusy} className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-4 py-2 text-xs text-emerald-300 hover:bg-emerald-500/20 disabled:opacity-50">{inviteBusy ? '处理中...' : '生成邀请码'}</button>
            </div>
            <div className="flex items-center gap-2">
              <select value={inviteFilter} onChange={(event) => setInviteFilter(event.target.value as 'all' | InviteCodeStatus)} className="rounded-lg border border-white/10 bg-surface-900 px-2.5 py-2 text-xs text-white/65 outline-none">
                <option value="all">全部状态</option>
                <option value="unused">未使用</option>
                <option value="used">已使用</option>
                <option value="revoked">已作废</option>
              </select>
              <button
                onClick={() => void copyText(inviteCodes.filter((item) => item.status === 'unused').map((item) => item.code).join('\n'), '未使用邀请码已全部复制')}
                disabled={!inviteCodes.some((item) => item.status === 'unused')}
                className="rounded-lg border border-white/10 px-3 py-2 text-xs text-white/50 hover:text-white/80 disabled:opacity-40"
              ><Copy size={12} className="mr-1 inline" />复制未使用</button>
            </div>
          </div>

          {inviteMessage && <p className="mx-4 mt-4 rounded-lg border border-white/[0.06] bg-white/[0.03] px-3 py-2 text-xs text-amber-soft">{inviteMessage}</p>}

          {inviteGenerated.length > 0 && (
            <div className="mx-4 mt-4 rounded-lg border border-emerald-500/20 bg-emerald-500/[0.06] p-3">
              <div className="flex items-center justify-between gap-3">
                <p className="text-xs text-emerald-300">刚生成的邀请码（请及时发放给内测用户）</p>
                <div className="flex items-center gap-2">
                  <button onClick={() => void copyText(inviteGenerated.join('\n'), '本次生成的邀请码已复制')} className="rounded-lg border border-emerald-500/30 px-3 py-1.5 text-[11px] text-emerald-300 hover:bg-emerald-500/10"><Copy size={11} className="mr-1 inline" />复制全部</button>
                  <button onClick={() => setInviteGenerated([])} className="text-[11px] text-white/35 hover:text-white/60">收起</button>
                </div>
              </div>
              <div className="mt-2 flex flex-wrap gap-2">
                {inviteGenerated.map((code) => (
                  <button key={code} onClick={() => void copyText(code, `已复制 ${code}`)} className="rounded-lg border border-white/[0.08] bg-surface-900/70 px-3 py-1.5 font-mono text-xs text-white/80 hover:border-emerald-500/30">{code}</button>
                ))}
              </div>
            </div>
          )}

          {(() => {
            const rows = inviteFilter === 'all' ? inviteCodes : inviteCodes.filter((item) => item.status === inviteFilter)
            if (!rows.length) return <div className="py-10 text-center text-xs text-white/25">暂无邀请码，点击“生成邀请码”开始发放</div>
            return (
              <div className="max-h-[520px] overflow-auto">
                <table className="w-full min-w-[860px] text-xs">
                  <thead className="sticky top-0 bg-surface-800/95 text-left text-white/35">
                    <tr>
                      <th className="px-4 py-3 font-medium">邀请码</th>
                      <th className="px-4 py-3 font-medium">状态</th>
                      <th className="px-4 py-3 font-medium">使用者</th>
                      <th className="px-4 py-3 font-medium">生成时间</th>
                      <th className="px-4 py-3 font-medium">使用时间</th>
                      <th className="px-4 py-3 font-medium">备注</th>
                      <th className="px-4 py-3 text-right font-medium">操作</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((item) => (
                      <tr key={item.code} className="border-t border-white/[0.05]">
                        <td className="px-4 py-3">
                          <button onClick={() => void copyText(item.code, `已复制 ${item.code}`)} className="font-mono text-white/80 hover:text-amber-soft" title="点击复制">{item.code}</button>
                        </td>
                        <td className="px-4 py-3">
                          <span className={
                            item.status === 'unused' ? 'rounded-md bg-emerald-500/10 px-2 py-1 text-emerald-400'
                              : item.status === 'used' ? 'rounded-md bg-sky-500/10 px-2 py-1 text-sky-400'
                                : 'rounded-md bg-white/5 px-2 py-1 text-white/40'
                          }>{inviteStatusLabels[item.status]}</span>
                        </td>
                        <td className="px-4 py-3 text-white/55">{item.usedByEmail || '—'}</td>
                        <td className="px-4 py-3 text-white/40">{formatTime(item.createdAt)}</td>
                        <td className="px-4 py-3 text-white/40">{item.usedAt ? formatTime(item.usedAt) : '—'}</td>
                        <td className="max-w-[180px] truncate px-4 py-3 text-white/35">{item.note || '—'}</td>
                        <td className="px-4 py-3 text-right">
                          {item.status === 'unused' ? (
                            <div className="flex items-center justify-end gap-2">
                              <button disabled={inviteBusy} onClick={() => void inviteAction('/api/admin/invite-codes/revoke', { code: item.code }, `已作废 ${item.code}`)} className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-1.5 text-amber-300 disabled:opacity-50">作废</button>
                              <button disabled={inviteBusy} onClick={() => void inviteAction('/api/admin/invite-codes/delete', { code: item.code }, `已删除 ${item.code}`)} className="rounded-lg border border-red-500/30 bg-red-500/10 px-2 py-1.5 text-red-400 disabled:opacity-50"><Trash2 size={12} /></button>
                            </div>
                          ) : item.status === 'revoked' ? (
                            <button disabled={inviteBusy} onClick={() => void inviteAction('/api/admin/invite-codes/delete', { code: item.code }, `已删除 ${item.code}`)} className="rounded-lg border border-white/10 px-2 py-1.5 text-white/40 disabled:opacity-50"><Trash2 size={12} /></button>
                          ) : (
                            <span className="text-white/25">—</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )
          })()}
        </div>

        <div id="security" className="mb-7 overflow-hidden rounded-lg border border-white/[0.06] bg-surface-800/60 scroll-mt-28">
          <div className="flex flex-col gap-3 border-b border-white/[0.06] p-4 sm:flex-row sm:items-center sm:justify-between">
            <div><div className="flex items-center gap-2"><Shield size={16} className="text-amber-400" /><h2 className="text-sm font-medium text-white/85">安全监测</h2></div><p className="mt-1 text-xs text-white/35">仅保留异常类型、路径、状态码与匿名来源标识；不记录消息、令牌或账号。</p></div>
            <span className="text-xs text-amber-300">24 小时 {securityMonitoring?.securityLast24Hours || 0} 条安全事件</span>
          </div>
          <div className="grid grid-cols-2 gap-px border-b border-white/[0.06] bg-white/[0.06] sm:grid-cols-5">
            {(Object.keys(securityCategoryLabels) as SecurityEvent['category'][]).map((category) => <div key={category} className="bg-surface-800/60 p-3"><p className="text-[11px] text-white/35">{securityCategoryLabels[category]}</p><p className="mt-1 text-lg font-medium text-white/80">{securityMonitoring?.byCategory[category] || 0}</p></div>)}
          </div>
          <SecurityEventTable events={securityMonitoring?.securityRecent || []} emptyText="暂无已记录的安全事件" formatTime={formatTime} />
        </div>

        <div className="mb-7 overflow-hidden rounded-lg border border-white/[0.06] bg-surface-800/60">
          <div className="flex flex-col gap-3 border-b border-white/[0.06] p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-2">
              <Lock size={16} className="text-red-400" />
              <div>
                <h2 className="text-sm font-medium text-white/85">管理员登录审计</h2>
                <p className="mt-1 text-xs text-white/35">
                  记录登录成功、密码错误与锁定事件（不含密码）。
                  {adminLockout ? ` 连续失败 ${adminLockout.maxAttempts} 次锁定 ${adminLockout.lockoutMinutes} 分钟。` : ''}
                </p>
              </div>
            </div>
            <button onClick={loadAdminAudits} disabled={loading} className="rounded-lg border border-white/10 px-3 py-2 text-xs text-white/50 hover:text-white/80 disabled:opacity-50"><RefreshCw size={12} className="mr-1 inline" />刷新</button>
          </div>
          {adminAudits.length === 0 ? (
            <div className="py-10 text-center text-xs text-white/25">暂无管理员登录记录</div>
          ) : (
            <div className="max-h-80 overflow-auto">
              <table className="w-full min-w-[640px] text-xs">
                <thead className="sticky top-0 bg-surface-800/95 text-left text-white/35">
                  <tr>
                    <th className="px-4 py-3 font-medium">时间</th>
                    <th className="px-4 py-3 font-medium">事件</th>
                    <th className="px-4 py-3 font-medium">邮箱</th>
                    <th className="px-4 py-3 font-medium">来源 IP</th>
                  </tr>
                </thead>
                <tbody>
                  {adminAudits.map((row) => (
                    <tr key={row.id} className="border-t border-white/[0.05]">
                      <td className="px-4 py-3 text-white/45">{formatTime(row.createdAt)}</td>
                      <td className="px-4 py-3">
                        <span className={
                          row.event === 'success' ? 'rounded-md bg-emerald-500/10 px-2 py-1 text-emerald-400'
                            : row.event === 'locked' ? 'rounded-md bg-red-500/10 px-2 py-1 text-red-400'
                              : 'rounded-md bg-amber-500/10 px-2 py-1 text-amber-300'
                        }>{adminAuditLabels[row.event] || row.event}</span>
                      </td>
                      <td className="px-4 py-3 text-white/55">{row.email || '—'}</td>
                      <td className="px-4 py-3 font-mono text-white/45">{row.sourceIp || '未记录'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
        <div className="mb-7 overflow-hidden rounded-lg border border-white/[0.06] bg-surface-800/60">
          <div className="flex items-center justify-between border-b border-white/[0.06] p-4"><div><h2 className="text-sm font-medium text-white/85">网站请求错误</h2><p className="mt-1 text-xs text-white/35">用于定位前端调用、参数格式、路由和服务故障，不等同于攻击。</p></div><span className="text-xs text-sky-300">24 小时 {securityMonitoring?.requestErrorsLast24Hours || 0} 条</span></div>
          <SecurityEventTable events={securityMonitoring?.requestErrorsRecent || []} emptyText="暂无网站请求错误" formatTime={formatTime} />
        </div>
        <div id="accounts" className="border border-white/[0.06] bg-surface-800/60 rounded-lg overflow-hidden scroll-mt-28">
          <div className="p-4 border-b border-white/[0.06] flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div><h2 className="font-medium text-white/85">账号管理</h2><p className="text-xs text-white/35 mt-1">按邮箱查询，封禁需填写原因。</p></div>
            <form onSubmit={handleSearch} className="flex gap-2">
              <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="搜索邮箱" className="w-52 rounded-lg border border-white/10 bg-surface-900 px-3 py-2 text-xs outline-none focus:border-amber-glow/50" />
              <button disabled={loading} className="p-2 rounded-lg border border-white/10 text-white/50 hover:text-white/80"><Search size={15} /></button>
            </form>
          </div>
          {message && <p className="mx-4 mt-4 rounded-lg border border-white/[0.06] bg-white/[0.03] px-3 py-2 text-xs text-white/60">{message}</p>}
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-xs">
              <thead className="text-left text-white/35 border-b border-white/[0.06]"><tr><th className="px-4 py-3 font-medium">账号</th><th className="px-4 py-3 font-medium">状态</th><th className="px-4 py-3 font-medium">最近登录</th><th className="px-4 py-3 font-medium">封禁原因</th><th className="px-4 py-3 font-medium text-right">操作</th></tr></thead>
              <tbody>
                {users.map((user) => (
                  <tr key={user.id} className="border-b border-white/[0.05] last:border-0">
                    <td className="px-4 py-3"><p className="text-white/75">{user.email}</p><p className="text-white/25 mt-1">注册于 {formatTime(user.createdAt)}</p></td>
                    <td className="px-4 py-3">{user.bannedAt ? <span className="inline-flex items-center gap-1 text-red-400"><Ban size={12} />已封禁</span> : <span className="inline-flex items-center gap-1 text-emerald-400"><CheckCircle2 size={12} />正常</span>}</td>
                    <td className="px-4 py-3 text-white/40">{formatTime(user.lastLoginAt)}</td>
                    <td className="px-4 py-3">{user.bannedAt ? <span className="text-white/45">{user.bannedReason || '未填写'}</span> : <input value={reason[user.id] || ''} onChange={(event) => setReason({ ...reason, [user.id]: event.target.value })} placeholder="填写封禁原因" maxLength={200} className="w-44 rounded border border-white/10 bg-surface-900 px-2 py-1.5 text-xs outline-none focus:border-amber-glow/50" />}</td>
                    <td className="px-4 py-3 text-right"><button disabled={loading} onClick={() => updateBan(user, !user.bannedAt)} className={user.bannedAt ? 'rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5 text-emerald-400 disabled:opacity-50' : 'rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-1.5 text-red-400 disabled:opacity-50'}>{user.bannedAt ? '解封' : '封禁'}</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {users.length === 0 && <div className="py-12 text-center text-sm text-white/30">没有匹配的账号</div>}
        </div>
        <div id="feedback" className="mt-7 border border-white/[0.06] bg-surface-800/60 rounded-lg overflow-hidden scroll-mt-28">
          <div className="p-4 border-b border-white/[0.06] flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-2"><Lightbulb size={16} className="text-amber-soft" /><div><h2 className="font-medium text-white/85">用户反馈</h2><p className="text-xs text-white/35 mt-1">查看问题、功能建议与角色体验反馈。</p></div></div>
            <div className="flex items-center gap-2"><select value={feedbackStatus} onChange={(event) => { const status = event.target.value as 'all' | FeedbackStatus; setFeedbackStatus(status); void loadFeedback(status) }} className="rounded-lg border border-white/10 bg-surface-900 px-2.5 py-2 text-xs text-white/65 outline-none"><option value="all">全部状态</option><option value="new">待处理</option><option value="in_progress">处理中</option><option value="resolved">已解决</option><option value="closed">已关闭</option></select><button onClick={() => loadFeedback()} disabled={loading} className="rounded-lg border border-white/10 px-3 py-2 text-xs text-white/50 hover:text-white/80 disabled:opacity-50">刷新</button></div>
          </div>
          {feedbackMessage && <p className="mx-4 mt-4 text-xs text-amber-soft">{feedbackMessage}</p>}
          {feedback.length ? <div className="overflow-x-auto"><table className="w-full min-w-[850px] text-xs"><thead className="text-left text-white/35 border-b border-white/[0.06]"><tr><th className="px-4 py-3 font-medium">分类</th><th className="px-4 py-3 font-medium">账号</th><th className="px-4 py-3 font-medium">反馈内容</th><th className="px-4 py-3 font-medium">提交时间</th><th className="px-4 py-3 font-medium">状态</th></tr></thead><tbody>{feedback.map((item) => <tr key={item.id} className="align-top border-b border-white/[0.05] last:border-0"><td className="px-4 py-3 text-amber-soft">{feedbackCategoryLabels[item.category]}</td><td className="px-4 py-3 text-white/50">{item.userEmail}</td><td className="max-w-[360px] whitespace-pre-wrap break-words px-4 py-3 leading-relaxed text-white/70">{item.content}</td><td className="px-4 py-3 text-white/35">{formatTime(item.createdAt)}</td><td className="px-4 py-3"><select value={item.status} disabled={loading} onChange={(event) => { void changeFeedbackStatus(item.id, event.target.value as FeedbackStatus) }} className="rounded border border-white/10 bg-surface-900 px-2 py-1.5 text-[11px] text-white/65 outline-none disabled:opacity-50">{(Object.keys(feedbackStatusLabels) as FeedbackStatus[]).map((status) => <option key={status} value={status}>{feedbackStatusLabels[status]}</option>)}</select></td></tr>)}</tbody></table></div> : <div className="py-10 text-center text-xs text-white/25">暂无匹配的反馈</div>}
        </div>
        <div id="endpoints" className="mt-7 border border-white/[0.06] bg-surface-800/60 rounded-lg overflow-hidden scroll-mt-28">
          <div className="p-4 border-b border-white/[0.06] flex items-center justify-between">
            <div className="flex items-center gap-2"><Plug size={16} className="text-sky-400" /><div><h2 className="font-medium text-white/85">用户端点审核</h2><p className="text-xs text-white/35 mt-1">审核用户自带的 API 端点（API Key 仅显示脱敏值，可在线测试）；审核通过后该用户聊天走自己的端点。</p></div></div>
            <button onClick={loadUserEndpoints} disabled={loading} className="rounded-lg border border-white/10 px-3 py-2 text-xs text-white/50 hover:text-white/80 disabled:opacity-50"><RefreshCw size={12} className="mr-1 inline" />刷新</button>
          </div>
          {ueMessage && <p className="mx-4 mt-4 text-xs text-amber-soft">{ueMessage}</p>}
          {userEndpoints.length === 0 ? (
            <div className="py-10 text-center text-xs text-white/25">暂无用户提交的端点配置</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[920px] text-xs">
                <thead className="text-left text-white/35 border-b border-white/[0.06]"><tr><th className="px-4 py-3 font-medium">状态</th><th className="px-4 py-3 font-medium">账号</th><th className="px-4 py-3 font-medium">端点</th><th className="px-4 py-3 font-medium">模型</th><th className="px-4 py-3 font-medium">API Key</th><th className="px-4 py-3 font-medium">提交时间</th><th className="px-4 py-3 font-medium text-right">操作</th></tr></thead>
                <tbody>
                  {userEndpoints.map((item) => {
                    const status = item.status
                    const baseUrl = item.pending?.baseUrl || item.active?.baseUrl || '—'
                    const model = item.pending?.model || item.active?.model || '—'
                    const badge = status === 'pending' ? 'text-amber-soft bg-amber-glow/10' : status === 'approved' ? 'text-emerald-400 bg-emerald-500/10' : status === 'rejected' ? 'text-red-400 bg-red-400/10' : 'text-white/40 bg-white/5'
                    const badgeText = status === 'pending' ? '待审核' : status === 'approved' ? '已通过' : status === 'rejected' ? '被拒绝' : status === 'disabled' ? '已停用' : '—'
                    return (
                      <tr key={item.userId} className="border-b border-white/[0.05] align-top last:border-0">
                        <td className="px-4 py-3"><span className={`inline-block rounded-md px-2 py-0.5 text-[10px] ${badge}`}>{badgeText}</span></td>
                        <td className="px-4 py-3 text-white/75">{item.email}</td>
                        <td className="px-4 py-3 max-w-[260px]">
                          <p className="break-all text-white/65">{baseUrl}</p>
                          {item.pending && status !== 'approved' && <p className="mt-1 text-[10px] text-amber-soft/70">{status === 'rejected' ? '修改后待重新审核' : '待审核的新端点'}</p>}
                          {item.pending?.note && <p className="mt-1 text-[10px] text-white/35">备注：{item.pending.note}</p>}
                          {item.pending?.rejectedReason && <p className="mt-1 text-[10px] text-red-400/70">拒绝原因：{item.pending.rejectedReason}</p>}
                        </td>
                        <td className="px-4 py-3 text-white/65">{model}</td>
                        <td className="px-4 py-3"><code className="font-mono text-amber-soft/60">{item.maskedKey || '—'}</code></td>
                        <td className="px-4 py-3 text-white/40">{formatTime(item.pending?.submittedAt || item.active?.approvedAt || 0)}</td>
                        <td className="px-4 py-3">
                          <div className="flex flex-col items-end gap-1.5">
                            <div className="flex flex-wrap justify-end gap-1.5">
                              <button disabled={loading || !!ueBusy} onClick={() => testUserEndpoint(item)} className="rounded border border-sky-500/30 bg-sky-500/10 px-2 py-1 text-sky-300 disabled:opacity-50"><Zap size={11} className="mr-1 inline" />测试</button>
                              {item.pending && (
                                <>
                                  <button disabled={loading || !!ueBusy} onClick={() => ueAction(`/api/admin/user-endpoints/${item.userId}/approve`, {}, '已通过该用户端点', item.userId)} className="rounded border border-emerald-500/30 bg-emerald-500/10 px-2 py-1 text-emerald-400 disabled:opacity-50"><CheckCircle2 size={11} className="mr-1 inline" />通过</button>
                                  <button disabled={loading || !!ueBusy || !(ueRejectReasons[item.userId] || '').trim()} onClick={() => ueAction(`/api/admin/user-endpoints/${item.userId}/reject`, { reason: ueRejectReasons[item.userId] }, '已拒绝该端点', item.userId)} className="rounded border border-red-500/30 bg-red-500/10 px-2 py-1 text-red-400 disabled:opacity-50"><XCircle size={11} className="mr-1 inline" />拒绝</button>
                                </>
                              )}
                              {item.active && (
                                <button disabled={loading || !!ueBusy} onClick={() => ueAction(`/api/admin/user-endpoints/${item.userId}/disable`, { disabled: !item.disabled }, item.disabled ? '已恢复该用户端点' : '已停用该用户端点', item.userId)} className={`rounded border px-2 py-1 disabled:opacity-50 ${item.disabled ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-400' : 'border-white/10 bg-white/5 text-white/50 hover:text-white/80'}`}><Power size={11} className="mr-1 inline" />{item.disabled ? '恢复' : '停用'}</button>
                              )}
                            </div>
                            {item.pending && (
                              <input value={ueRejectReasons[item.userId] || ''} onChange={(event) => setUeRejectReasons({ ...ueRejectReasons, [item.userId]: event.target.value })} placeholder="拒绝原因（必填）" maxLength={200} className="w-44 rounded border border-white/10 bg-surface-900 px-2 py-1 text-[11px] outline-none focus:border-amber-glow/50" />
                            )}
                            {ueTestResult[item.userId] && <p className={`text-right text-[10px] ${ueTestResult[item.userId].startsWith('连接成功') ? 'text-emerald-400/80' : 'text-red-400/80'}`}>{ueTestResult[item.userId]}</p>}
                            {item.audits.length > 0 && (
                              <details className="w-full max-w-[260px] text-left">
                                <summary className="cursor-pointer text-[10px] text-white/35 hover:text-white/60">查看最近 {item.audits.length} 条审计记录</summary>
                                <div className="mt-1 space-y-1 rounded border border-white/[0.06] bg-surface-900/70 p-2">
                                  {item.audits.map((audit) => (
                                    <p key={audit.id} className="text-[10px] leading-relaxed text-white/45">
                                      <span className="text-white/65">{userEndpointAuditLabels[audit.action]}</span> · {formatTime(audit.createdAt)} · {audit.result || audit.reason || '—'}
                                    </p>
                                  ))}
                                </div>
                              </details>
                            )}
                          </div>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
        {/* ===== 站方 AI 端点配置（原侧边栏设置里的站方部分）===== */}
        <div id="site-ai" className="mt-7 overflow-hidden rounded-lg border border-white/[0.06] bg-surface-800/60 scroll-mt-28">
          <div className="flex flex-col gap-3 border-b border-white/[0.06] p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-2">
              <Cpu size={16} className="text-emerald-400" />
              <div>
                <h2 className="text-sm font-medium text-white/85">站方 AI 端点</h2>
                <p className="mt-1 text-xs text-white/35">
                  未提交自有端点的用户走这里。API Key 仅显示脱敏值。
                </p>
              </div>
            </div>
            <button onClick={loadSiteAiConfig} disabled={loading} className="rounded-lg border border-white/10 px-3 py-2 text-xs text-white/50 hover:text-white/80 disabled:opacity-50">
              <RefreshCw size={12} className="mr-1 inline" />刷新
            </button>
          </div>

          <div className="grid gap-4 p-4 lg:grid-cols-2">
            <div className="space-y-3">
              <div>
                <label className="mb-1.5 block text-[11px] text-white/40">
                  API Key {siteAiConfig?.maskedKey ? <span className="text-white/25">（当前：{siteAiConfig.maskedKey}）</span> : ''}
                </label>
                <input
                  type="password"
                  value={siteApiKey}
                  onChange={(event) => { setSiteApiKey(event.target.value); setSiteMessage('') }}
                  placeholder={siteAiConfig?.maskedKey ? '留空则保持现有 Key 不变' : '请输入主 API Key'}
                  className="w-full rounded-lg border border-white/10 bg-surface-900 px-3 py-2 text-xs text-white/85 outline-none focus:border-amber-glow/50"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-[11px] text-white/40">API 地址</label>
                <input
                  type="text"
                  value={siteBaseUrl}
                  onChange={(event) => setSiteBaseUrl(event.target.value)}
                  placeholder="https://api.openai.com/v1"
                  className="w-full rounded-lg border border-white/10 bg-surface-900 px-3 py-2 text-xs text-white/85 outline-none focus:border-amber-glow/50"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-[11px] text-white/40">模型名称</label>
                <input
                  type="text"
                  value={siteModel}
                  onChange={(event) => setSiteModel(event.target.value)}
                  placeholder="gpt-4o"
                  className="w-full rounded-lg border border-white/10 bg-surface-900 px-3 py-2 text-xs text-white/85 outline-none focus:border-amber-glow/50"
                />
              </div>
              <label className="flex items-start gap-2 rounded-lg border border-white/[0.06] bg-surface-900/40 p-3 text-[11px] leading-relaxed text-white/50">
                <input
                  type="checkbox"
                  checked={siteAiConfig?.inlineSystemPrompt === true}
                  onChange={(event) => setSiteAiConfig((prev: any) => ({ ...(prev || {}), inlineSystemPrompt: event.target.checked }))}
                  className="mt-0.5 accent-emerald-500"
                />
                <span>
                  把系统提示词合并进首条用户消息
                  <span className="block text-white/25">部分 Google / 第三方代理会丢弃 system 角色，导致角色设定不生效；勾选后改用内联方式。保存时一并提交。</span>
                </span>
              </label>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <p className="text-[11px] text-white/40">备用端点（主端点失败时依次尝试，最多 5 个）</p>
                  <button
                    type="button"
                    onClick={addSiteFallback}
                    disabled={siteFallbacks.length >= 5}
                    className="rounded-lg border border-white/10 px-2.5 py-1 text-[11px] text-white/50 hover:text-white/80 disabled:opacity-40"
                  >
                    + 添加
                  </button>
                </div>
                {siteFallbacks.length === 0 && (
                  <p className="text-[11px] text-white/25">还没有备用端点，主端点不可用时没有兜底。</p>
                )}
                {siteFallbacks.map((item, index) => (
                  <div key={index} className="space-y-2 rounded-lg border border-white/10 bg-surface-900/60 p-2.5">
                    <div className="flex items-center gap-2 text-[11px] text-white/40">
                      <span>备用 {index + 1}</span>
                      {item.maskedKey && <span className="text-white/25">Key {item.maskedKey}</span>}
                      <button type="button" onClick={() => removeSiteFallback(index)} className="ml-auto text-white/35 hover:text-red-400">删除</button>
                    </div>
                    <input
                      type="text"
                      value={item.baseUrl}
                      onChange={(event) => updateSiteFallback(index, { baseUrl: event.target.value })}
                      placeholder="备用 API 地址，例如 https://api.deepseek.com/v1"
                      className="w-full rounded-lg border border-white/10 bg-surface-900 px-3 py-2 text-xs text-white/85 outline-none focus:border-amber-glow/50"
                    />
                    <input
                      type="text"
                      value={item.model}
                      onChange={(event) => updateSiteFallback(index, { model: event.target.value })}
                      placeholder="模型名称，例如 deepseek-chat"
                      className="w-full rounded-lg border border-white/10 bg-surface-900 px-3 py-2 text-xs text-white/85 outline-none focus:border-amber-glow/50"
                    />
                    <input
                      type="password"
                      value={item.apiKey}
                      onChange={(event) => updateSiteFallback(index, { apiKey: event.target.value })}
                      placeholder={item.existingIndex !== undefined ? '留空沿用现有 Key' : '请输入备用 API Key'}
                      className="w-full rounded-lg border border-white/10 bg-surface-900 px-3 py-2 text-xs text-white/85 outline-none focus:border-amber-glow/50"
                    />
                  </div>
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <button
                  disabled={loading}
                  onClick={saveSiteAiConfig}
                  className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-300 hover:bg-emerald-500/20 disabled:opacity-50"
                >
                  {loading ? '保存中...' : '保存端点配置'}
                </button>
                {siteMessage && <p className="text-xs text-amber-soft">{siteMessage}</p>}
              </div>
            </div>

            {/* 生成参数：与用户端点共用同一套控件 */}
            <div className="rounded-lg border border-white/[0.06] bg-surface-900/40 p-4">
              <h3 className="mb-3 text-xs font-medium text-white/75">生成参数</h3>
              <div className="admin-generation">
                <GenerationFields
                  value={siteGeneration}
                  onChange={(next) => { void saveSiteAiGeneration(next) }}
                />
              </div>
              <p className="mt-3 text-[11px] leading-relaxed text-white/30">
                这三项对站方端点全局生效。用户使用自有端点时，以用户自己的设置为准。
              </p>
            </div>
          </div>
        </div>

        <div id="forum" className="mt-7 border border-white/[0.06] bg-surface-800/60 rounded-lg overflow-hidden scroll-mt-28">
          <div className="flex flex-col gap-3 border-b border-white/[0.06] p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-2"><Sparkles size={16} className="text-amber-soft" /><div><h2 className="font-medium text-white/85">角色广场审核</h2><p className="mt-1 text-xs text-white/35">审核用户分享的角色快照，公开前请确认提示词内容安全。</p></div></div>
            <div className="flex items-center gap-2"><select value={forumStatus} onChange={(event) => { const status = event.target.value as typeof forumStatus; setForumStatus(status); void loadForumPosts(status) }} className="rounded-lg border border-white/10 bg-surface-900 px-2.5 py-2 text-xs text-white/65 outline-none"><option value="pending">待审核</option><option value="published">已发布</option><option value="rejected">已拒绝</option><option value="hidden">已隐藏</option><option value="deleted">已删除</option></select><button onClick={() => loadForumPosts()} disabled={loading} className="rounded-lg border border-white/10 px-3 py-2 text-xs text-white/50 hover:text-white/80 disabled:opacity-50"><RefreshCw size={12} className="mr-1 inline" />刷新</button></div>
          </div>
          {forumPosts.length === 0 ? <div className="py-10 text-center text-xs text-white/25">当前状态没有帖子</div> : <div className="divide-y divide-white/[0.05]">{forumPosts.map((post) => <details key={post.id} className="group p-4"><summary className="cursor-pointer list-none"><div className="flex flex-wrap items-center gap-2"><span className="font-medium text-white/80">{post.title}</span>{post.category === 'character' && <span className="rounded bg-amber-glow/10 px-2 py-0.5 text-[10px] text-amber-soft">{post.promptLicense || '未声明（旧帖）'}</span>}{post.shareCode && <span className="rounded bg-white/[0.05] px-2 py-0.5 text-[10px] text-white/40">{post.shareCode}</span>}<span className="text-[10px] text-white/30">{post.authorEmail} · {formatTime(post.createdAt)}</span><span className="ml-auto text-[10px] text-white/35">赞 {post.likeCount}{post.category === 'character' ? ` · 导入 ${post.importCount}` : ''} · 评论 {post.commentCount}</span></div></summary><div className="mt-3 rounded-xl border border-white/[0.06] bg-surface-900/50 p-3"><p className="text-xs leading-relaxed text-white/55">{post.description}</p>{post.category === 'character' && <pre className="mt-3 max-h-56 overflow-y-auto whitespace-pre-wrap text-[11px] leading-relaxed text-white/45">{post.systemPrompt}</pre>}{post.rejectReason && <p className="mt-2 text-xs text-red-300/70">处理原因：{post.rejectReason}</p>}<div className="mt-3 flex flex-wrap gap-2"><button onClick={() => void moderateForum(post, 'published')} disabled={loading} className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5 text-xs text-emerald-400 disabled:opacity-50">通过发布</button><button onClick={() => void moderateForum(post, 'rejected')} disabled={loading} className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-1.5 text-xs text-red-400 disabled:opacity-50">拒绝</button><button onClick={() => void moderateForum(post, 'hidden')} disabled={loading} className="rounded-lg border border-white/10 bg-white/[0.04] px-3 py-1.5 text-xs text-white/50 disabled:opacity-50">隐藏</button></div></div></details>)}</div>}
          <div className="border-t border-white/[0.06] p-4"><div className="mb-3 flex items-center justify-between"><h3 className="text-sm font-medium text-white/70">普通帖子举报</h3><button onClick={() => loadForumReports()} disabled={loading} className="text-xs text-white/35 hover:text-white/65">刷新举报</button></div>{forumReports.length === 0 ? <p className="text-xs text-white/25">暂无待处理举报</p> : <div className="space-y-2">{forumReports.map((report) => <div key={report.id} className="rounded-lg border border-red-400/15 bg-red-400/[0.03] p-3"><p className="text-xs text-white/65">「{report.postTitle}」 · 作者 {report.postAuthorEmail}</p><p className="mt-1 text-xs text-red-200/70">举报人 {report.reporterEmail}：{report.reason}</p><div className="mt-2 flex gap-2"><button onClick={() => void resolveForumReport(report, 'dismissed')} disabled={loading} className="rounded border border-white/10 px-2 py-1 text-[11px] text-white/45">忽略</button><button onClick={() => void resolveForumReport(report, 'resolved', true)} disabled={loading} className="rounded border border-red-500/30 bg-red-500/10 px-2 py-1 text-[11px] text-red-300">隐藏帖子并结案</button></div></div>)}</div>}</div>
        </div>
        <div id="moderation" className="mt-7 border border-white/[0.06] bg-surface-800/60 rounded-lg overflow-hidden scroll-mt-28">
          <div className="p-4 border-b border-white/[0.06] flex items-center justify-between">
            <div><h2 className="font-medium text-white/85">内容审核与违规封禁</h2><p className="text-xs text-white/35 mt-1">管理违规记录和 IP 封禁。</p></div>
            <button disabled={loading || !moderation} onClick={() => moderationAction('/api/moderation/toggle', { enabled: !moderation?.enabled }, moderation?.enabled ? '已关闭内容审核' : '已开启内容审核')} className={moderation?.enabled ? 'inline-flex items-center gap-1.5 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-400 disabled:opacity-50' : 'inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-400 disabled:opacity-50'}><Power size={13} />{moderation?.enabled ? '关闭审核' : '开启审核'}</button>
          </div>
          <div className="p-4 border-b border-white/[0.06] text-xs text-white/45">审核状态：<span className={moderation?.enabled ? 'text-emerald-400' : 'text-white/35'}>{moderation?.enabled ? '已开启' : '已关闭'}</span></div>
          <div className="p-4 border-b border-white/[0.06]">
            <div className="flex items-center gap-2 mb-3">
              <Brain size={14} className={moderationAiConfig?.hasKey ? 'text-emerald-400' : 'text-white/35'} />
              <h3 className="text-sm font-medium text-white/75">审核 AI 配置</h3>
              <span className="text-[10px] text-white/30">{moderationAiConfig?.hasKey ? `已配置 ${moderationAiConfig.maskedKey}` : '未配置'}</span>
            </div>
            <p className="mb-3 text-xs text-white/35">审核模型根据完整语境判定内容。留空 API Key 可保留当前 Key，仅更新地址或模型。</p>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block sm:col-span-2"><span className="mb-1.5 flex items-center gap-1 text-[11px] text-white/45"><Key size={11} />审核 API Key</span><input type="password" value={moderationAiKey} onChange={(event) => setModerationAiKey(event.target.value)} placeholder={moderationAiConfig?.hasKey ? '留空以保留当前 Key' : 'sk-...'} className="w-full rounded-lg border border-white/10 bg-surface-900 px-3 py-2 text-xs outline-none focus:border-amber-glow/50" /></label>
              <label className="block"><span className="mb-1.5 flex items-center gap-1 text-[11px] text-white/45"><Globe size={11} />API 地址</span><input value={moderationAiBaseUrl} onChange={(event) => setModerationAiBaseUrl(event.target.value)} placeholder="https://api.openai.com/v1" className="w-full rounded-lg border border-white/10 bg-surface-900 px-3 py-2 text-xs outline-none focus:border-amber-glow/50" /></label>
              <label className="block"><span className="mb-1.5 flex items-center gap-1 text-[11px] text-white/45"><Cpu size={11} />审核模型</span><input value={moderationAiModel} onChange={(event) => setModerationAiModel(event.target.value)} placeholder="gpt-4o" className="w-full rounded-lg border border-white/10 bg-surface-900 px-3 py-2 text-xs outline-none focus:border-amber-glow/50" /></label>
            </div>
            <button disabled={loading || (!moderationAiConfig?.hasKey && !moderationAiKey.trim())} onClick={saveModerationAiConfig} className="mt-3 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-400 hover:bg-emerald-500/20 disabled:opacity-50">保存审核 AI 配置</button>
          </div>
          <div className="p-4 border-b border-white/[0.06]">
            <div className="flex flex-wrap items-center gap-2 mb-3"><Volume2 size={14} className={ttsConfig?.enabled && ttsConfig.hasCredentials ? 'text-pink-400' : 'text-white/35'} /><h3 className="text-sm font-medium text-white/75">腾讯云复刻语音</h3><span className="text-[10px] text-white/30">{ttsConfig?.hasCredentials ? `已配置 ${ttsConfig.secretId}` : '未配置'}</span><button disabled={loading || !ttsConfig} onClick={toggleTts} className={ttsConfig?.enabled ? 'ml-auto inline-flex items-center gap-1.5 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-1.5 text-xs text-red-400 disabled:opacity-50' : 'ml-auto inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5 text-xs text-emerald-400 disabled:opacity-50'}><Power size={13} />{ttsConfig?.enabled ? '关闭所有语音' : '开启所有语音'}</button></div>
            <p className="mb-3 text-xs text-white/35">凭证仅保存在服务端。已配置后，留空 SecretId 与 SecretKey 可保留原值；每个角色填写各自 WCHN- 开头的复刻音色 ID。</p>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block"><span className="mb-1.5 flex items-center gap-1 text-[11px] text-white/45"><Key size={11} />SecretId</span><input value={ttsSecretId} onChange={(event) => { setTtsSecretId(event.target.value); setTtsMessage('') }} placeholder={ttsConfig?.hasCredentials ? '留空以保留原值' : 'AKID...'} className="w-full rounded-lg border border-white/10 bg-surface-900 px-3 py-2 text-xs outline-none focus:border-pink-400/50" /></label>
              <label className="block"><span className="mb-1.5 flex items-center gap-1 text-[11px] text-white/45"><Key size={11} />SecretKey</span><input type="password" value={ttsSecretKey} onChange={(event) => { setTtsSecretKey(event.target.value); setTtsMessage('') }} placeholder={ttsConfig?.hasCredentials ? '留空以保留原值' : '请输入 SecretKey'} className="w-full rounded-lg border border-white/10 bg-surface-900 px-3 py-2 text-xs outline-none focus:border-pink-400/50" /></label>
              <label className="block"><span className="mb-1.5 text-[11px] text-white/45">AppId</span><input inputMode="numeric" value={ttsAppId} onChange={(event) => { setTtsAppId(event.target.value); setTtsMessage('') }} placeholder="腾讯云 AppId" className="w-full rounded-lg border border-white/10 bg-surface-900 px-3 py-2 text-xs outline-none focus:border-pink-400/50" /></label>
              <label className="block"><span className="mb-1.5 text-[11px] text-white/45">地域</span><input value={ttsRegion} onChange={(event) => { setTtsRegion(event.target.value); setTtsMessage('') }} placeholder="ap-guangzhou" className="w-full rounded-lg border border-white/10 bg-surface-900 px-3 py-2 text-xs outline-none focus:border-pink-400/50" /></label>
              <label className="block sm:col-span-2"><span className="mb-1.5 text-[11px] text-white/45">昔涟复刻音色 ID</span><input value={cyreneFastVoiceType} onChange={(event) => { setCyreneFastVoiceType(event.target.value); setTtsMessage('') }} placeholder={ttsConfig?.cyreneFastVoiceType || 'WCHN-xxxxxxxx'} className="w-full rounded-lg border border-white/10 bg-surface-900 px-3 py-2 text-xs outline-none focus:border-pink-400/50" /></label>
              <label className="block sm:col-span-2"><span className="mb-1.5 text-[11px] text-white/45">遐蝶复刻音色 ID</span><input value={xiadieFastVoiceType} onChange={(event) => { setXiadieFastVoiceType(event.target.value); setTtsMessage('') }} placeholder={ttsConfig?.xiadieFastVoiceType || 'WCHN-xxxxxxxx'} className="w-full rounded-lg border border-white/10 bg-surface-900 px-3 py-2 text-xs outline-none focus:border-pink-400/50" /></label>
              <label className="block sm:col-span-2"><span className="mb-1.5 text-[11px] text-white/45">白厄复刻音色 ID</span><input value={baieFastVoiceType} onChange={(event) => { setBaieFastVoiceType(event.target.value); setTtsMessage('') }} placeholder={ttsConfig?.baieFastVoiceType || 'WCHN-xxxxxxxx'} className="w-full rounded-lg border border-white/10 bg-surface-900 px-3 py-2 text-xs outline-none focus:border-pink-400/50" /></label>
              <label className="block sm:col-span-2"><span className="mb-1.5 text-[11px] text-white/45">流萤复刻音色 ID</span><input value={fireflyFastVoiceType} onChange={(event) => { setFireflyFastVoiceType(event.target.value); setTtsMessage('') }} placeholder={ttsConfig?.fireflyFastVoiceType || 'WCHN-xxxxxxxx'} className="w-full rounded-lg border border-white/10 bg-surface-900 px-3 py-2 text-xs outline-none focus:border-pink-400/50" /></label>
              <label className="block sm:col-span-2"><span className="mb-1.5 text-[11px] text-white/45">卡芙卡复刻音色 ID</span><input value={kafukaFastVoiceType} onChange={(event) => { setKafukaFastVoiceType(event.target.value); setTtsMessage('') }} placeholder={ttsConfig?.kafukaFastVoiceType || 'WCHN-xxxxxxxx'} className="w-full rounded-lg border border-white/10 bg-surface-900 px-3 py-2 text-xs outline-none focus:border-pink-400/50" /></label>
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-3"><button disabled={loading} onClick={saveTtsConfig} className="rounded-lg border border-pink-500/30 bg-pink-500/10 px-3 py-2 text-xs text-pink-300 hover:bg-pink-500/20 disabled:opacity-50">{loading ? '保存中...' : '保存腾讯云语音配置'}</button>{ttsMessage && <p className="text-xs text-pink-200/80">{ttsMessage}</p>}</div>
          </div>
          <div className="p-4 border-b border-white/[0.06]">
            <h3 className="flex items-center gap-2 text-sm font-medium text-white/75 mb-3"><AlertTriangle size={14} className="text-yellow-400" />违规记录</h3>
            {moderation?.violations.length ? <div className="overflow-x-auto"><table className="w-full min-w-[760px] text-xs"><thead className="text-left text-white/35 border-b border-white/[0.06]"><tr><th className="px-2 py-2 font-medium">IP / 账号</th><th className="px-2 py-2 font-medium">次数</th><th className="px-2 py-2 font-medium">最近违规</th><th className="px-2 py-2 font-medium">内容</th><th className="px-2 py-2 font-medium text-right">操作</th></tr></thead><tbody>{moderation.violations.slice().sort((a, b) => b.count - a.count).map((violation) => <><tr key={violation.ip} className="border-b border-white/[0.05]"><td className="px-2 py-3"><p className="font-mono text-white/60">{violation.ip}</p>{violation.accountEmail && <p className="mt-1 text-white/35">{violation.accountEmail}</p>}</td><td className="px-2 py-3 text-red-400">{violation.count}</td><td className="px-2 py-3 text-white/35">{formatTime(violation.lastSeen)}</td><td className="px-2 py-3 max-w-[240px]"><p className="truncate text-white/35">{violation.recentMessage}</p><button onClick={() => setExpandedViolations({ ...expandedViolations, [violation.ip]: !expandedViolations[violation.ip] })} className="mt-1 text-[10px] text-amber-soft hover:text-amber-glow">{expandedViolations[violation.ip] ? '收起完整记录' : `查看全部 ${violation.history.length} 条记录`}</button></td><td className="px-2 py-3 text-right"><div className="flex justify-end gap-1.5"><select value={banDays[violation.ip] || 7} onChange={(event) => setBanDays({ ...banDays, [violation.ip]: Number(event.target.value) })} className="rounded border border-white/10 bg-surface-900 px-1.5 py-1 text-[10px] text-white/55"><option value={1}>1天</option><option value={3}>3天</option><option value={7}>7天</option><option value={30}>30天</option><option value={365}>365天</option></select><button disabled={loading} onClick={() => moderationAction('/api/moderation/ban', { ip: violation.ip, days: banDays[violation.ip] || 7, reason: '多次违规' }, `已封禁 IP ${violation.ip}`)} className="rounded border border-red-500/30 bg-red-500/10 px-2 py-1 text-red-400 disabled:opacity-50">封禁</button><button disabled={loading} onClick={() => moderationAction('/api/moderation/clear-violations', { ip: violation.ip }, `已清除 ${violation.ip} 的违规记录`)} className="rounded border border-white/10 px-2 py-1 text-white/40 hover:text-white/70 disabled:opacity-50"><RotateCcw size={12} /></button></div></td></tr>{expandedViolations[violation.ip] && <tr key={`${violation.ip}-history`} className="border-b border-white/[0.05] bg-black/10"><td colSpan={5} className="p-3"><div className="space-y-2">{violation.history.slice().reverse().map((item, index) => <div key={`${item.occurredAt}-${index}`} className="rounded border border-white/[0.06] bg-surface-900/60 p-2.5"><div className="flex flex-wrap gap-x-4 gap-y-1 text-[10px] text-white/35"><span>{formatTime(item.occurredAt)}</span>{item.accountEmail && <span>{item.accountEmail}</span>}</div>{item.category && <p className="mt-2 text-[11px] text-amber-soft">审核类别：{item.category}</p>}{item.reason && <p className="mt-1 text-[11px] leading-relaxed text-red-200/80">判定理由：{item.reason}</p>}<p className="mt-1.5 whitespace-pre-wrap break-words leading-relaxed text-white/70">{item.message}</p></div>)}</div></td></tr>}</>)}</tbody></table></div> : <p className="py-5 text-center text-xs text-white/25">暂无违规记录</p>}
          </div>
          <div className="p-4">
            <h3 className="flex items-center gap-2 text-sm font-medium text-white/75 mb-3"><Ban size={14} className="text-red-400" />已封禁 IP</h3>
            {moderation?.bannedIps.length ? <div className="overflow-x-auto"><table className="w-full min-w-[620px] text-xs"><thead className="text-left text-white/35 border-b border-white/[0.06]"><tr><th className="px-2 py-2 font-medium">IP</th><th className="px-2 py-2 font-medium">剩余时间</th><th className="px-2 py-2 font-medium">原因</th><th className="px-2 py-2 font-medium text-right">操作</th></tr></thead><tbody>{moderation.bannedIps.map((record) => <tr key={record.ip} className="border-b border-white/[0.05] last:border-0"><td className="px-2 py-3 font-mono text-white/60">{record.ip}</td><td className="px-2 py-3 text-red-400">{Math.max(0, Math.ceil((record.until - Date.now()) / 86400000))}天</td><td className="px-2 py-3 text-white/40">{record.reason}</td><td className="px-2 py-3 text-right"><button disabled={loading} onClick={() => moderationAction('/api/moderation/unban', { ip: record.ip }, `已解封 IP ${record.ip}`)} className="rounded border border-emerald-500/30 bg-emerald-500/10 px-2 py-1 text-emerald-400 disabled:opacity-50">解封</button></td></tr>)}</tbody></table></div> : <p className="py-5 text-center text-xs text-white/25">暂无 IP 封禁记录</p>}
          </div>
        </div>
      </section>
    </main>
  )
}
