import { useState, useEffect } from 'react'
import { Key, Eye, EyeOff, X, Check, Globe, Cpu, Shield, Lock, Plus, Trash2, User, Loader2 } from 'lucide-react'
import { useAuthStore, getAuthToken } from '../store/authStore'
import type { UserEndpointInfo } from '@shared/types'

interface FallbackEndpoint {
  apiKey: string
  baseUrl: string
  model: string
  maskedKey?: string
  keepExistingKey?: boolean
  existingIndex?: number
}

interface Props {
  isOpen: boolean
  onClose: () => void
}

const ENDPOINT_STATUS_LABEL: Record<UserEndpointInfo['status'], string> = {
  none: '未提交',
  pending: '待审核',
  approved: '已通过',
  rejected: '被拒绝',
  disabled: '已停用',
}

const ENDPOINT_STATUS_COLOR: Record<UserEndpointInfo['status'], string> = {
  none: 'text-white/40 bg-white/5',
  pending: 'text-amber-soft bg-amber-glow/10',
  approved: 'text-emerald-400 bg-emerald-500/10',
  rejected: 'text-red-400 bg-red-400/10',
  disabled: 'text-white/40 bg-white/5',
}

export function SettingsModal({ isOpen, onClose }: Props) {
  const [apiKey, setApiKey] = useState('')
  const [baseUrl, setBaseUrl] = useState('')
  const [model, setModel] = useState('')
  const [showKey, setShowKey] = useState(false)
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState('')
  const [adminPassword, setAdminPassword] = useState('')
  const [hasPassword, setHasPassword] = useState(false)
  const [maskedKey, setMaskedKey] = useState('')
  const [fallbackEndpoints, setFallbackEndpoints] = useState<FallbackEndpoint[]>([])
  // ===== 用户自带 API 端点（登录用户，管理员审核） =====
  const user = useAuthStore((s) => s.user)
  const [userEndpoint, setUserEndpoint] = useState<UserEndpointInfo | null>(null)
  const [ueBaseUrl, setUeBaseUrl] = useState('')
  const [ueModel, setUeModel] = useState('')
  const [ueApiKey, setUeApiKey] = useState('')
  const [ueNote, setUeNote] = useState('')
  const [ueSaving, setUeSaving] = useState(false)
  const [ueSaved, setUeSaved] = useState(false)
  const [ueError, setUeError] = useState('')
  const [ueOutputMode, setUeOutputMode] = useState<'standard' | 'extended'>('standard')

  useEffect(() => {
    if (isOpen) {
      fetch('/api/get-config')
        .then((res) => res.json())
        .then((data) => {
          setBaseUrl(data.baseUrl || '')
          setModel(data.model || '')
          setApiKey('')
          setHasPassword(!!data.hasPassword)
          setMaskedKey(data.maskedKey || '')
          setFallbackEndpoints(Array.isArray(data.fallbackEndpoints) ? data.fallbackEndpoints.map((endpoint: FallbackEndpoint, index: number) => ({
            apiKey: '', baseUrl: endpoint.baseUrl || '', model: endpoint.model || '', maskedKey: endpoint.maskedKey || '', keepExistingKey: true, existingIndex: index,
          })) : [])
        })
        .catch(() => {})
    }
  }, [isOpen])

  // 加载用户自己的端点配置
  useEffect(() => {
    if (!isOpen || !user) return
    let cancelled = false
    fetch('/api/user-endpoint', { headers: { Authorization: `Bearer ${getAuthToken()}` } })
      .then((res) => res.ok ? res.json() : null)
      .then((data: UserEndpointInfo | null) => {
        if (cancelled || !data) return
        setUserEndpoint(data)
        setUeBaseUrl(data.active?.baseUrl || data.pending?.baseUrl || '')
        setUeModel(data.active?.model || data.pending?.model || '')
        setUeApiKey('')
        setUeNote(data.pending?.note || '')
        setUeOutputMode(data.status === 'approved' ? (data.outputMode === 'extended' ? 'extended' : 'standard') : 'standard')
      })
      .catch(() => {})
    return () => { cancelled = true }
  }, [isOpen, user])

  if (!isOpen) return null

  const handleSave = async () => {
    const trimmedKey = apiKey.trim()
    if (!trimmedKey) {
      setError('请输入 API Key')
      return
    }
    if (hasPassword && !adminPassword.trim()) {
      setError('请输入管理员密码')
      return
    }
    setSaving(true)
    setError('')
    try {
      let adminToken = sessionStorage.getItem('admin-token') || ''
      if (!adminToken) {
        const login = await fetch('/api/admin/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ password: adminPassword.trim() }),
        })
        const loginData = await login.json().catch(() => ({}))
        if (!login.ok || typeof loginData.token !== 'string') throw new Error(loginData.error || '管理员密码错误')
        adminToken = loginData.token
        sessionStorage.setItem('admin-token', adminToken)
      }
      const res = await fetch('/api/save-config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({
          apiKey: trimmedKey,
          baseUrl: baseUrl.trim(),
          model: model.trim(),
          fallbackEndpoints: fallbackEndpoints.map(({ apiKey: fallbackKey, baseUrl: fallbackBaseUrl, model: fallbackModel, keepExistingKey, existingIndex }) => ({
            apiKey: fallbackKey.trim(), baseUrl: fallbackBaseUrl.trim(), model: fallbackModel.trim(), keepExistingKey: !fallbackKey.trim() && keepExistingKey === true, existingIndex,
          })),
        }),
      })
      const result = await res.json()
      if (!res.ok) {
        throw new Error(result.error || '保存失败')
      }
      setSaved(true)
      setTimeout(() => {
        setSaved(false)
        onClose()
      }, 1500)
    } catch (e) {
      setError(e instanceof Error ? e.message : '保存失败')
    } finally {
      setSaving(false)
    }
  }

  // 提交/修改用户自己的端点配置
  const handleUserEndpointSave = async () => {
    const token = getAuthToken()
    if (!token) return
    if (!ueBaseUrl.trim() || !ueModel.trim()) {
      setUeError('请填写 API 地址和模型名称')
      return
    }
    if (!userEndpoint && !ueApiKey.trim()) {
      setUeError('首次提交请填写 API Key')
      return
    }
    setUeSaving(true)
    setUeError('')
    try {
      const res = await fetch('/api/user-endpoint', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          baseUrl: ueBaseUrl.trim(),
          model: ueModel.trim(),
          apiKey: ueApiKey.trim() || undefined,
          note: ueNote.trim() || undefined,
          outputMode: ueOutputMode,
        }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || '提交失败')
      setUserEndpoint(data)
      setUeApiKey('')
      setUeSaved(true)
      setTimeout(() => setUeSaved(false), 2000)
    } catch (e) {
      setUeError(e instanceof Error ? e.message : '提交失败')
    } finally {
      setUeSaving(false)
    }
  }

  const handleOutputModeToggle = async () => {
    const token = getAuthToken()
    if (!token || userEndpoint?.status !== 'approved') return
    const previousMode = ueOutputMode
    const nextMode = previousMode === 'extended' ? 'standard' : 'extended'
    setUeOutputMode(nextMode)
    setUeError('')
    try {
      const res = await fetch('/api/user-endpoint', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ outputMode: nextMode }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || '输出模式保存失败')
      setUserEndpoint(data)
    } catch (error) {
      setUeOutputMode(previousMode)
      setUeError(error instanceof Error ? error.message : '输出模式保存失败')
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center">
      <div className="absolute inset-0 bg-black/70 backdrop-blur-xl" onClick={onClose} />
      <div className="relative bg-surface-700/90 backdrop-blur-md border border-white/[0.06] rounded-2xl w-full max-w-md mx-3 md:mx-4 p-5 md:p-6 shadow-2xl shadow-black/40 animate-fade-slide-in max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between mb-5">
          <div className="flex items-center gap-2.5">
            <div className="p-1.5 rounded-xl bg-amber-glow/10 ring-1 ring-amber-glow/20">
              <Key size={16} className="text-amber-glow/80" />
            </div>
            <h2 className="font-display text-lg text-white/85">API 设置</h2>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-white/10 transition-colors"
          >
            <X size={16} className="text-white/40" />
          </button>
        </div>

        <p className="text-white/35 text-xs mb-5 leading-relaxed">
          仅管理员可修改配置。密钥加密存储于本地，访客无法查看。
        </p>

        {maskedKey && (
          <div className="mb-4 p-3 bg-surface-800/60 border border-white/5 rounded-xl flex items-center gap-3">
            <Shield size={14} className="text-amber-glow/60 shrink-0" />
            <span className="text-white/30 text-xs">当前 Key: </span>
            <code className="text-amber-soft/60 text-xs font-mono">{maskedKey}</code>
          </div>
        )}

        <div className="space-y-4">
          <div>
            <label className="text-white/50 text-xs mb-1.5 flex items-center gap-1.5">
              <Key size={12} /> API Key
            </label>
            <div className="relative">
              <input
                type={showKey ? 'text' : 'password'}
                value={apiKey}
                onChange={(e) => { setApiKey(e.target.value); setError('') }}
                placeholder="sk-..."
                className="w-full bg-surface-800 border border-white/10 rounded-xl px-3 md:px-4 py-2.5 pr-10 text-white/85 text-sm placeholder-white/20 outline-none focus:border-amber-glow/40 focus:shadow-[0_0_15px_rgb(var(--color-glow)_/_0.06)] transition-all font-body"
              />
              <button
                onClick={() => setShowKey(!showKey)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-white/30 hover:text-white/60 transition-colors"
              >
                {showKey ? <EyeOff size={14} /> : <Eye size={14} />}
              </button>
            </div>
          </div>

          <div className="border-t border-white/5 pt-4 space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-white/50 text-xs">备用 API 端点</p>
                <p className="text-white/20 text-[10px] mt-1">主端点超时、网络异常、限流或服务异常时按顺序自动尝试，最多 5 个。</p>
              </div>
              <button
                type="button"
                onClick={() => setFallbackEndpoints((items) => items.length >= 5 ? items : [...items, { apiKey: '', baseUrl: baseUrl || 'https://api.openai.com/v1', model: model || 'gpt-4o' }])}
                disabled={fallbackEndpoints.length >= 5}
                className="shrink-0 p-2 rounded-lg text-amber-soft/70 hover:bg-amber-glow/10 disabled:opacity-30"
                aria-label="添加备用端点"
              >
                <Plus size={15} />
              </button>
            </div>
            {fallbackEndpoints.map((endpoint, index) => (
              <div key={index} className="rounded-xl border border-white/5 bg-surface-800/40 p-3 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-white/35 text-[11px]">备用 {index + 1}</span>
                  <button type="button" onClick={() => setFallbackEndpoints((items) => items.filter((_, itemIndex) => itemIndex !== index))} className="text-white/25 hover:text-red-400" aria-label={`删除备用端点 ${index + 1}`}><Trash2 size={13} /></button>
                </div>
                {endpoint.maskedKey && <p className="text-amber-soft/50 text-[10px]">已保存：{endpoint.maskedKey}。留空会继续使用此密钥。</p>}
                <input type="password" value={endpoint.apiKey} onChange={(e) => setFallbackEndpoints((items) => items.map((item, itemIndex) => itemIndex === index ? { ...item, apiKey: e.target.value, keepExistingKey: false } : item))} placeholder="备用 API Key" className="w-full bg-surface-800 border border-white/10 rounded-lg px-3 py-2 text-white/85 text-xs placeholder-white/20 outline-none focus:border-amber-glow/40" />
                <input value={endpoint.baseUrl} onChange={(e) => setFallbackEndpoints((items) => items.map((item, itemIndex) => itemIndex === index ? { ...item, baseUrl: e.target.value } : item))} placeholder="API 地址" className="w-full bg-surface-800 border border-white/10 rounded-lg px-3 py-2 text-white/85 text-xs placeholder-white/20 outline-none focus:border-amber-glow/40" />
                <input value={endpoint.model} onChange={(e) => setFallbackEndpoints((items) => items.map((item, itemIndex) => itemIndex === index ? { ...item, model: e.target.value } : item))} placeholder="模型名称" className="w-full bg-surface-800 border border-white/10 rounded-lg px-3 py-2 text-white/85 text-xs placeholder-white/20 outline-none focus:border-amber-glow/40" />
              </div>
            ))}
          </div>

          <div>
            <label className="text-white/50 text-xs mb-1.5 flex items-center gap-1.5">
              <Globe size={12} /> API 地址
            </label>
            <input
              type="text"
              value={baseUrl}
              onChange={(e) => setBaseUrl(e.target.value)}
              placeholder="https://api.openai.com/v1"
              className="w-full bg-surface-800 border border-white/10 rounded-xl px-3 md:px-4 py-2.5 text-white/85 text-sm placeholder-white/20 outline-none focus:border-amber-glow/40 focus:shadow-[0_0_15px_rgb(var(--color-glow)_/_0.06)] transition-all font-body"
            />
          </div>

          <div>
            <label className="text-white/50 text-xs mb-1.5 flex items-center gap-1.5">
              <Cpu size={12} /> 模型名称
            </label>
            <input
              type="text"
              value={model}
              onChange={(e) => setModel(e.target.value)}
              placeholder="gpt-4o"
              className="w-full bg-surface-800 border border-white/10 rounded-xl px-3 md:px-4 py-2.5 text-white/85 text-sm placeholder-white/20 outline-none focus:border-amber-glow/40 focus:shadow-[0_0_15px_rgb(var(--color-glow)_/_0.06)] transition-all font-body"
            />
          </div>

          <div className="border-t border-white/5 pt-4">
            <label className="text-white/50 text-xs mb-1.5 flex items-center gap-1.5">
              <Lock size={12} />
              {hasPassword ? '管理员密码' : '设置管理员密码（首次）'}
            </label>
            <input
              type="password"
              value={adminPassword}
              onChange={(e) => setAdminPassword(e.target.value)}
              placeholder={hasPassword ? '输入密码以确认修改' : '创建密码以保护配置'}
              className="w-full bg-surface-800 border border-white/10 rounded-xl px-3 md:px-4 py-2.5 text-white/85 text-sm placeholder-white/20 outline-none focus:border-amber-glow/40 focus:shadow-[0_0_15px_rgb(var(--color-glow)_/_0.06)] transition-all font-body"
            />
            <p className="text-white/20 text-[10px] mt-1">
              {hasPassword 
                ? '输入正确的管理员密码后才能修改配置'
                : '设置后，每次修改配置都需要输入此密码'}
            </p>
          </div>

          {error && (
            <p className="text-red-400/80 text-xs bg-red-400/5 border border-red-400/15 rounded-lg px-3 py-2">{error}</p>
          )}

          <button
            onClick={handleSave}
            disabled={saving || saved}
            className={`w-full py-2.5 rounded-xl font-medium text-sm transition-all duration-300 flex items-center justify-center gap-2 ${
              saved
                ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                : 'bg-amber-glow/20 hover:bg-amber-glow/30 text-amber-soft border border-amber-glow/30 hover:border-amber-glow/50'
            } disabled:opacity-50`}
          >
            {saved ? (
              <>
                <Check size={16} />
                已保存
              </>
            ) : saving ? (
              '保存中...'
            ) : (
              '保存配置'
            )}
          </button>
        </div>

        <p className="text-white/15 text-[10px] mt-4 text-center">
          管理员密码保护 API 配置不被他人修改
        </p>

        {/* ===== 用户自带 API 端点（登录用户专属，管理员审核） ===== */}
        {user && (
          <>
            <div className="my-5 border-t border-white/5" />
            <div className="flex items-center gap-2.5 mb-3">
              <div className="p-1.5 rounded-xl bg-sky-500/10 ring-1 ring-sky-500/20">
                <User size={16} className="text-sky-400/80" />
              </div>
              <div className="flex-1 min-w-0">
                <h3 className="text-sm text-white/85">我的 API 端点</h3>
                <p className="text-white/25 text-[10px] mt-0.5">使用自己的 API Key 聊天，费用由你承担；端点需管理员审核通过后生效</p>
              </div>
              {userEndpoint && (
                <span className={`shrink-0 rounded-md px-2 py-0.5 text-[10px] ${ENDPOINT_STATUS_COLOR[userEndpoint.status]}`}>
                  {ENDPOINT_STATUS_LABEL[userEndpoint.status]}
                </span>
              )}
            </div>

            {userEndpoint?.status === 'rejected' && userEndpoint.pending?.rejectedReason && (
              <div className="mb-3 p-3 bg-red-400/5 border border-red-400/15 rounded-xl">
                <p className="text-red-400/80 text-[11px] leading-relaxed">审核被拒绝：{userEndpoint.pending.rejectedReason}。修改后重新提交即可再次审核。</p>
              </div>
            )}
            {userEndpoint?.status === 'approved' && userEndpoint.active && (
              <div className="mb-3 p-3 bg-emerald-500/5 border border-emerald-500/15 rounded-xl space-y-1">
                <p className="text-emerald-400/80 text-[11px]">当前生效端点：{userEndpoint.active.baseUrl}</p>
                <p className="text-white/30 text-[10px]">修改 API Key 或模型立即生效；修改 API 地址需重新审核，审核期间全部 AI 功能暂用站方端点。</p>
              </div>
            )}
            {userEndpoint?.status === 'approved' && userEndpoint.active && (
              <div className="mb-3 rounded-xl border border-sky-500/15 bg-sky-500/5 p-3">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p className="text-[11px] text-sky-300/85">扩展输出</p>
                    <p className="mt-1 text-[10px] leading-relaxed text-white/35">仅提高生成长度上限，不修改角色提示词，也不影响内容审核。</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => { void handleOutputModeToggle() }}
                    aria-pressed={ueOutputMode === 'extended'}
                    className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${ueOutputMode === 'extended' ? 'bg-sky-500/70' : 'bg-white/15'}`}
                  >
                    <span className={`absolute top-1 h-4 w-4 rounded-full bg-white shadow transition-transform ${ueOutputMode === 'extended' ? 'translate-x-6' : 'translate-x-1'}`} />
                  </button>
                </div>
                <p className="mt-2 text-[10px] text-white/30">{ueOutputMode === 'extended' ? '已开启：单聊和群聊允许更长回复（最多约 4096 tokens）' : '已关闭：使用标准输出上限'}</p>
              </div>
            )}
            {userEndpoint?.status === 'pending' && (
              <div className="mb-3 p-3 bg-amber-glow/5 border border-amber-glow/15 rounded-xl">
                <p className="text-amber-soft/70 text-[11px] leading-relaxed">端点审核中，聊天暂用站方端点。审核通过后自动切换为你的端点。</p>
              </div>
            )}

            <div className="space-y-3">
              <div>
                <label className="text-white/50 text-xs mb-1.5 flex items-center gap-1.5">
                  <Globe size={12} /> API 地址（需审核）
                </label>
                <input
                  type="text"
                  value={ueBaseUrl}
                  onChange={(e) => { setUeBaseUrl(e.target.value); setUeError('') }}
                  placeholder="https://api.openai.com/v1"
                  className="w-full bg-surface-800 border border-white/10 rounded-xl px-3 md:px-4 py-2.5 text-white/85 text-sm placeholder-white/20 outline-none focus:border-sky-400/40 transition-all font-body"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-white/50 text-xs mb-1.5 flex items-center gap-1.5">
                    <Cpu size={12} /> 模型名称
                  </label>
                  <input
                    type="text"
                    value={ueModel}
                    onChange={(e) => { setUeModel(e.target.value); setUeError('') }}
                    placeholder="gpt-4o"
                    className="w-full bg-surface-800 border border-white/10 rounded-xl px-3 py-2.5 text-white/85 text-sm placeholder-white/20 outline-none focus:border-sky-400/40 transition-all font-body"
                  />
                </div>
                <div>
                  <label className="text-white/50 text-xs mb-1.5 flex items-center gap-1.5">
                    <Key size={12} /> API Key{userEndpoint?.maskedKey ? '（留空保留）' : ''}
                  </label>
                  <input
                    type="password"
                    value={ueApiKey}
                    onChange={(e) => { setUeApiKey(e.target.value); setUeError('') }}
                    placeholder={userEndpoint?.maskedKey ? `已保存 ${userEndpoint.maskedKey}` : 'sk-...'}
                    className="w-full bg-surface-800 border border-white/10 rounded-xl px-3 py-2.5 text-white/85 text-sm placeholder-white/20 outline-none focus:border-sky-400/40 transition-all font-body"
                  />
                </div>
              </div>
              <div>
                <label className="text-white/50 text-xs mb-1.5">备注（可选，管理员可见）</label>
                <input
                  type="text"
                  value={ueNote}
                  onChange={(e) => { setUeNote(e.target.value); setUeError('') }}
                  placeholder="例如：备用中转站，用于聊天"
                  className="w-full bg-surface-800 border border-white/10 rounded-xl px-3 md:px-4 py-2.5 text-white/85 text-sm placeholder-white/20 outline-none focus:border-sky-400/40 transition-all font-body"
                />
              </div>
              {ueError && <p className="text-red-400/80 text-xs bg-red-400/5 border border-red-400/15 rounded-lg px-3 py-2">{ueError}</p>}
              <button
                onClick={handleUserEndpointSave}
                disabled={ueSaving || ueSaved}
                className={`w-full py-2.5 rounded-xl font-medium text-sm transition-all duration-300 flex items-center justify-center gap-2 ${
                  ueSaved
                    ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                    : 'bg-sky-500/15 hover:bg-sky-500/25 text-sky-300 border border-sky-500/25 hover:border-sky-500/40'
                } disabled:opacity-50`}
              >
                {ueSaved ? (<><Check size={16} />已提交</>) : ueSaving ? (<><Loader2 size={16} className="animate-spin" />提交中...</>) : ('提交 / 更新端点配置')}
              </button>
            </div>
          </>
        )}

      </div>
    </div>
  )
}
