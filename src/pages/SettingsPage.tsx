import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  ArrowLeft, Check, Eye, EyeOff, KeyRound, Loader2, LogOut, Mail,
  MessageSquarePlus, Shield, Trash2, AlertTriangle, X, Lightbulb, Send, Plug,
} from 'lucide-react'
import { useAuthStore, getAuthToken, authHeaders } from '../store/authStore'
import { Upload } from 'lucide-react'
import { useChatStore } from '../store/chatStore'
import { GenerationFields } from '../components/GenerationFields'
import type { GenerationOptions, UserEndpointInfo } from '@shared/types'

type Settings = {
  longTermMemoryEnabled: boolean
  autoExtractionEnabled: boolean
  rollingSummaryEnabled: boolean
  groupMemoryEnabled: boolean
  diaryEnabled: boolean
  proactiveMessagingEnabled: boolean
}

const PRIVACY_LABELS: Record<keyof Settings, string> = {
  longTermMemoryEnabled: '长期记忆',
  autoExtractionEnabled: '自动整理记忆',
  rollingSummaryEnabled: '滚动对话摘要',
  groupMemoryEnabled: '群聊记忆',
  diaryEnabled: '角色日记',
  proactiveMessagingEnabled: '主动搭话',
}

const FEEDBACK_CATEGORIES = [
  { value: 'bug', label: '问题反馈' },
  { value: 'suggestion', label: '功能建议' },
  { value: 'character', label: '角色反馈' },
  { value: 'other', label: '其他' },
]

const inputCls = 'w-full px-3 py-2.5 rounded-[4px] bg-game-canvas/40 border border-game-line text-sm text-game-ink placeholder-game-faint focus:outline-none focus:border-game-edge transition-colors'
const cardCls = 'rounded-[6px] border border-game-line bg-game-shell overflow-hidden'
const primaryBtnCls = 'inline-flex items-center justify-center gap-2 rounded-[4px] bg-game-self border border-game-selfEdge px-4 py-2.5 text-sm font-medium text-game-ink transition-colors hover:brightness-105 disabled:opacity-50 disabled:cursor-not-allowed'
const ghostBtnCls = 'inline-flex items-center justify-center gap-2 rounded-[4px] border border-game-line px-3.5 py-2 text-xs text-game-mute transition-colors hover:border-game-edge hover:text-game-ink disabled:opacity-50'
const sectionHeadCls = 'flex items-center gap-2 border-b border-game-line/60 px-5 py-4'
const sectionTitleCls = 'text-sm font-semibold text-game-ink'

export function SettingsPage() {
  const navigate = useNavigate()
  const { user, logout, deleteAccount } = useAuthStore()

  // ---- 个人资料（昵称 + 表情头像）----
  const [profileNickname, setProfileNickname] = useState('')
  const [profileAvatar, setProfileAvatar] = useState('')
  const [profileSaving, setProfileSaving] = useState(false)
  const [profileMsg, setProfileMsg] = useState('')

  useEffect(() => {
    void (async () => {
      try {
        const res = await fetch('/api/auth/profile', { headers: authHeaders() })
        if (!res.ok) return
        const data = await res.json() as { profile?: { nickname?: string; avatarEmoji?: string } }
        setProfileNickname(data.profile?.nickname || '')
        setProfileAvatar(data.profile?.avatarEmoji || '')
      } catch { /* 读取失败时留空，不影响其他设置 */ }
    })()
  }, [])

  const [avatarPreview, setAvatarPreview] = useState('')
  const [avatarUploading, setAvatarUploading] = useState(false)

  const onPickAvatar = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    if (file.size > 1024 * 1024) { setProfileMsg('图片不能超过 1MB'); return }
    const preview = URL.createObjectURL(file)
    setAvatarPreview(preview)
    setAvatarUploading(true)
    setProfileMsg('')
    try {
      const res = await fetch('/api/auth/avatar', {
        method: 'POST',
        headers: { 'Content-Type': file.type, ...authHeaders() },
        body: file,
      })
      const data = await res.json().catch(() => ({})) as { error?: string; avatarUrl?: string }
      if (!res.ok) throw new Error(data.error || '上传失败')
      useAuthStore.getState().updateUser({ avatarUrl: data.avatarUrl || '' })
      setProfileMsg('头像已更新')
    } catch (e) {
      setProfileMsg(e instanceof Error ? e.message : '上传失败')
    } finally {
      setAvatarUploading(false)
      URL.revokeObjectURL(preview)
      setAvatarPreview('')
    }
  }

  const removeAvatar = async () => {
    setProfileMsg('')
    try {
      const res = await fetch('/api/auth/avatar', { method: 'DELETE', headers: authHeaders() })
      if (!res.ok) throw new Error('移除失败')
      useAuthStore.getState().updateUser({ avatarUrl: '' })
      setProfileMsg('头像已移除')
    } catch (e) {
      setProfileMsg(e instanceof Error ? e.message : '移除失败')
    }
  }

  const saveProfile = async () => {
    setProfileSaving(true)
    setProfileMsg('')
    try {
      const res = await fetch('/api/auth/profile', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', ...authHeaders() },
        body: JSON.stringify({ nickname: profileNickname.trim(), avatarEmoji: profileAvatar }),
      })
      const data = await res.json().catch(() => ({})) as { error?: string; profile?: { nickname?: string; avatarEmoji?: string } }
      if (!res.ok) throw new Error(data.error || '保存失败')
      useAuthStore.getState().updateUser({ nickname: data.profile?.nickname || '', avatarEmoji: data.profile?.avatarEmoji || '' })
      setProfileMsg('已保存')
    } catch (e) {
      setProfileMsg(e instanceof Error ? e.message : '保存失败')
    } finally {
      setProfileSaving(false)
    }
  }

  // ===== 账号安全：密码 =====
  const [hasPassword, setHasPassword] = useState<boolean | null>(null)
  const [passwordUpdatedAt, setPasswordUpdatedAt] = useState<number | null>(null)
  const [newPassword, setNewPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [pwCode, setPwCode] = useState('')
  const [pwCountdown, setPwCountdown] = useState(0)
  const [pwSending, setPwSending] = useState(false)
  const [pwSaving, setPwSaving] = useState(false)
  const [pwMessage, setPwMessage] = useState('')
  const [pwError, setPwError] = useState('')

  // ===== 隐私与记忆 =====
  const [privacy, setPrivacy] = useState<Settings | null>(null)
  const [privacySaving, setPrivacySaving] = useState(false)
  const [privacyMessage, setPrivacyMessage] = useState('')

  // ===== 我的 API 端点（自带端点，原侧边栏设置里的「用户」部分）=====
  const [userEndpoint, setUserEndpoint] = useState<UserEndpointInfo | null>(null)
  const [ueBaseUrl, setUeBaseUrl] = useState('')
  const [ueModel, setUeModel] = useState('')
  const [ueApiKey, setUeApiKey] = useState('')
  const [ueNote, setUeNote] = useState('')
  const [ueSaving, setUeSaving] = useState(false)
  const [ueMessage, setUeMessage] = useState('')
  const [ueError, setUeError] = useState('')
  const [ueGeneration, setUeGeneration] = useState<GenerationOptions>({})
  const [ueGenerationSaving, setUeGenerationSaving] = useState(false)
  const [ueGenerationMessage, setUeGenerationMessage] = useState('')

  // ===== 反馈 =====
  const [feedbackCategory, setFeedbackCategory] = useState('bug')
  const [feedbackContent, setFeedbackContent] = useState('')
  const [feedbackSending, setFeedbackSending] = useState(false)
  const [feedbackMessage, setFeedbackMessage] = useState('')

  // ===== 注销 =====
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [deleteConfirmText, setDeleteConfirmText] = useState('')
  const [deleteLoading, setDeleteLoading] = useState(false)
  const [deleteError, setDeleteError] = useState('')

  const loadPasswordStatus = () => {
    fetch('/api/auth/password-status', { headers: authHeaders() })
      .then((response) => response.ok ? response.json() : null)
      .then((data) => {
        if (!data) return
        setHasPassword(Boolean(data.hasPassword))
        setPasswordUpdatedAt(data.updatedAt ?? null)
      })
      .catch(() => {})
  }

  useEffect(() => {
    if (!getAuthToken()) {
      navigate('/login', { replace: true })
      return
    }
    loadPasswordStatus()
    fetch('/api/privacy/settings', { headers: authHeaders() })
      .then((response) => response.ok ? response.json() : null)
      .then((data) => { if (data) setPrivacy(data) })
      .catch(() => {})
    fetch('/api/user-endpoint', { headers: authHeaders() })
      .then((response) => response.ok ? response.json() : null)
      .then((data: UserEndpointInfo | null) => {
        if (!data) return
        setUserEndpoint(data)
        setUeBaseUrl(data.active?.baseUrl || data.pending?.baseUrl || '')
        setUeModel(data.active?.model || data.pending?.model || '')
        setUeNote(data.pending?.note || '')
        setUeGeneration(data.generation || {})
      })
      .catch(() => {})
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    if (pwCountdown <= 0) return
    const timer = setTimeout(() => setPwCountdown((c) => c - 1), 1000)
    return () => clearTimeout(timer)
  }, [pwCountdown])

  const sendPasswordCode = async () => {
    setPwError('')
    setPwMessage('')
    setPwSending(true)
    try {
      const response = await fetch('/api/auth/send-code', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: user?.email, purpose: 'password' }),
      })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) {
        setPwError(data.error || '验证码发送失败')
        return
      }
      setPwCountdown(60)
      setPwMessage('验证码已发送到你的邮箱')
    } catch {
      setPwError('网络错误，请稍后再试')
    } finally {
      setPwSending(false)
    }
  }

  const savePassword = async (clear = false) => {
    setPwError('')
    setPwMessage('')
    if (!/^\d{6}$/.test(pwCode)) {
      setPwError('请输入 6 位邮箱验证码')
      return
    }
    if (!clear && newPassword.length < 8) {
      setPwError('密码至少需要 8 位')
      return
    }
    setPwSaving(true)
    try {
      const response = await fetch('/api/auth/password', {
        method: 'POST',
        headers: { ...authHeaders(), 'Content-Type': 'application/json' },
        body: JSON.stringify(clear ? { code: pwCode, clear: true } : { code: pwCode, password: newPassword }),
      })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) {
        setPwError(data.error || '保存失败')
        return
      }
      setPwMessage(clear ? '密码已清除，之后只能用验证码登录' : (hasPassword ? '密码已更新' : '密码已设置，以后可以直接用密码登录'))
      setNewPassword('')
      setPwCode('')
      loadPasswordStatus()
    } catch {
      setPwError('网络错误，请稍后再试')
    } finally {
      setPwSaving(false)
    }
  }

  /** 提交端点（baseUrl 变更会进入待审核；Key 与模型立即生效） */
  const saveUserEndpoint = async () => {
    setUeError('')
    setUeMessage('')
    if (!ueBaseUrl.trim() || !ueModel.trim()) {
      setUeError('请填写 API 地址与模型名称')
      return
    }
    setUeSaving(true)
    try {
      const response = await fetch('/api/user-endpoint', {
        method: 'PUT',
        headers: { ...authHeaders(), 'Content-Type': 'application/json' },
        body: JSON.stringify({
          baseUrl: ueBaseUrl.trim(),
          model: ueModel.trim(),
          ...(ueApiKey.trim() ? { apiKey: ueApiKey.trim() } : {}),
          note: ueNote.trim(),
        }),
      })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) {
        setUeError(data.error || '保存失败')
        return
      }
      setUserEndpoint(data)
      setUeApiKey('')
      setUeGeneration(data.generation || {})
      setUeMessage('已保存。API 地址有变更时需管理员审核通过后生效；API Key 与模型立即生效。')
    } catch {
      setUeError('网络错误，请稍后再试')
    } finally {
      setUeSaving(false)
    }
  }

  /** 只保存生成参数：不影响端点安全性，因此不触发重新审核 */
  const saveUserGeneration = async (next: GenerationOptions, outputMode?: 'standard' | 'extended') => {
    setUeError('')
    setUeMessage('')
    setUeGenerationSaving(true)
    setUeGeneration(next)
    try {
      const response = await fetch('/api/user-endpoint/generation', {
        method: 'PUT',
        headers: { ...authHeaders(), 'Content-Type': 'application/json' },
        body: JSON.stringify({ generation: next, ...(outputMode ? { outputMode } : {}) }),
      })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) {
        setUeGenerationMessage(data.error || '生成参数保存失败')
        return
      }
      setUserEndpoint(data)
      setUeGenerationMessage('生成参数已保存')
    } catch {
      setUeGenerationMessage('网络错误，请稍后再试')
    } finally {
      setUeGenerationSaving(false)
    }
  }

  const updatePrivacy = async (key: keyof Settings, value: boolean) => {    if (!privacy || privacySaving) return
    const previous = privacy
    setPrivacy({ ...privacy, [key]: value })
    setPrivacySaving(true)
    setPrivacyMessage('')
    try {
      const response = await fetch('/api/privacy/settings', {
        method: 'PUT',
        headers: { ...authHeaders(), 'Content-Type': 'application/json' },
        body: JSON.stringify({ [key]: value }),
      })
      if (!response.ok) throw new Error('保存失败')
      window.dispatchEvent(new CustomEvent('privacy-settings-changed'))
      setPrivacyMessage('设置已保存')
    } catch {
      setPrivacy(previous)
      setPrivacyMessage('保存失败，请稍后再试')
    } finally {
      setPrivacySaving(false)
    }
  }

  const submitFeedback = async () => {
    if (feedbackSending || feedbackContent.trim().length < 20) return
    setFeedbackSending(true)
    setFeedbackMessage('')
    try {
      const response = await fetch('/api/feedback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${getAuthToken()}` },
        body: JSON.stringify({ category: feedbackCategory, content: feedbackContent.trim() }),
      })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(data.error || '提交失败')
      setFeedbackContent('')
      setFeedbackMessage('反馈已提交，感谢你的帮助。')
    } catch (error) {
      setFeedbackMessage(error instanceof Error ? error.message : '提交失败，请稍后再试')
    } finally {
      setFeedbackSending(false)
    }
  }

  return (
    <div className="min-h-screen bg-game-canvas text-game-ink overflow-y-auto game-scrollbar" style={{ height: 'var(--app-height)' }}>
      <header className="sticky top-0 z-10 border-b-2 border-game-line bg-game-chrome">
        <div className="mx-auto flex h-14 max-w-2xl items-center gap-3 px-4">
          <button
            onClick={() => navigate('/chat')}
            className="inline-flex items-center gap-1.5 rounded-[3px] px-2 py-1.5 text-xs text-game-mute transition-colors hover:bg-game-edge/30 hover:text-game-ink"
          >
            <ArrowLeft size={14} /> 返回
          </button>
          <h1 className="text-[15px] font-semibold">账号设置</h1>
        </div>
      </header>

      <main className="mx-auto max-w-2xl space-y-4 px-4 py-5" style={{ paddingBottom: 'calc(env(safe-area-inset-bottom, 0px) + 2rem)' }}>

        {/* ===== 账号信息 ===== */}
        <section className={cardCls}>
          <div className={sectionHeadCls}>
            <Mail size={16} className="text-game-mute" />
            <h2 className={sectionTitleCls}>账号信息</h2>
          </div>
          <div className="px-5 py-4">
            <p className="text-[11px] text-game-mute">登录邮箱</p>
            <p className="mt-1 break-all text-sm text-game-ink">{user?.email || '—'}</p>
          </div>
        </section>

        {/* ===== 个人资料 ===== */}
        <section className={cardCls}>
          <div className={sectionHeadCls}>
            <span className="text-game-mute">👤</span>
            <h2 className={sectionTitleCls}>个人资料</h2>
          </div>
          <div className="space-y-4 px-5 py-4">
            <label className="block">
              <span className="mb-1 block text-[11px] text-game-mute">昵称（留空则使用系统生成的代号）</span>
              <input
                value={profileNickname}
                maxLength={12}
                onChange={(event) => setProfileNickname(event.target.value)}
                placeholder="例如：巡星旅人"
                className={inputCls}
              />
            </label>

            <div>
              <span className="mb-1.5 block text-[11px] text-game-mute">头像（PNG / JPG / WebP，不超过 1MB）</span>
              <div className="flex items-center gap-3">
                <span className="flex h-14 w-14 items-center justify-center overflow-hidden rounded-full border border-game-line bg-game-canvas/40 text-lg text-game-mute">
                  {avatarPreview || user?.avatarUrl
                    ? <img src={avatarPreview || user?.avatarUrl} alt="头像预览" className="h-full w-full object-cover" />
                    : '👤'}
                </span>
                <div className="flex flex-col gap-1.5">
                  <label className={`${ghostBtnCls} cursor-pointer`}>
                    <Upload size={14} />
                    {avatarUploading ? '上传中…' : '选择图片'}
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      className="hidden"
                      disabled={avatarUploading}
                      onChange={(event) => { void onPickAvatar(event) }}
                    />
                  </label>
                  {(user?.avatarUrl || avatarPreview) && (
                    <button type="button" onClick={() => void removeAvatar()} className="text-[11px] text-game-mute transition-colors hover:text-red-500">
                      移除头像
                    </button>
                  )}
                  {profileMsg && <span className="text-[11px] text-game-mute">{profileMsg}</span>}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-3">
              <button onClick={() => void saveProfile()} disabled={profileSaving} className={primaryBtnCls}>
                {profileSaving ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />}
                保存资料
              </button>
            </div>
          </div>
        </section>

        {/* ===== 登录密码 ===== */}
        <section className={cardCls}>
          <div className={sectionHeadCls}>
            <KeyRound size={16} className="text-game-mute" />
            <h2 className={sectionTitleCls}>{hasPassword ? '修改密码' : '设置密码'}</h2>
            {hasPassword !== null && (
              <span className={`ml-auto rounded-[3px] px-2 py-0.5 text-[10px] ${hasPassword ? 'bg-emerald-500/10 text-emerald-600' : 'bg-game-edge/40 text-game-mute'}`}>
                {hasPassword ? '已设置' : '未设置'}
              </span>
            )}
          </div>
          <div className="space-y-3.5 px-5 py-4">
            <p className="text-[12px] leading-relaxed text-game-mute">
              {hasPassword
                ? '修改密码需要先通过邮箱验证码验证身份。修改后其他设备的登录状态会失效。'
                : '设置密码后可以直接用密码登录，也可以继续用邮箱验证码登录。需要先通过邮箱验证码验证身份。'}
              {passwordUpdatedAt ? `（上次修改：${new Date(passwordUpdatedAt).toLocaleString('zh-CN')}）` : ''}
            </p>

            <div>
              <label className="mb-1.5 block text-xs text-game-mute">邮箱验证码</label>
              <div className="flex gap-2">
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  value={pwCode}
                  onChange={(e) => { setPwCode(e.target.value.replace(/\D/g, '')); setPwError('') }}
                  placeholder="6 位验证码"
                  className={`${inputCls} flex-1 tracking-widest font-mono`}
                />
                <button onClick={sendPasswordCode} disabled={pwSending || pwCountdown > 0} className={ghostBtnCls}>
                  {pwSending ? <Loader2 size={13} className="animate-spin" /> : null}
                  {pwCountdown > 0 ? `${pwCountdown}s` : '发送验证码'}
                </button>
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs text-game-mute">新密码</label>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={newPassword}
                  onChange={(e) => { setNewPassword(e.target.value); setPwError('') }}
                  placeholder="至少 8 位"
                  className={`${inputCls} pr-10`}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-game-faint transition-colors hover:text-game-ink"
                >
                  {showPassword ? <EyeOff size={14} /> : <Eye size={14} />}
                </button>
              </div>
            </div>

            {(pwError || pwMessage) && (
              <p className={`flex items-center gap-1 text-xs ${pwError ? 'text-red-500' : 'text-emerald-600'}`}>
                {!pwError && <Check size={13} />}{pwError || pwMessage}
              </p>
            )}

            <div className="flex flex-wrap items-center gap-2">
              <button onClick={() => savePassword(false)} disabled={pwSaving || !pwCode || newPassword.length < 8} className={primaryBtnCls}>
                {pwSaving ? <Loader2 size={14} className="animate-spin" /> : <KeyRound size={14} />}
                {hasPassword ? '更新密码' : '设置密码'}
              </button>
              {hasPassword && (
                <button onClick={() => savePassword(true)} disabled={pwSaving || !pwCode} className={ghostBtnCls}>
                  清除密码（改为仅验证码登录）
                </button>
              )}
            </div>
          </div>
        </section>

        {/* ===== 我的 API 端点 ===== */}
        <section className={cardCls}>
          <div className={sectionHeadCls}>
            <Plug size={16} className="text-game-mute" />
            <h2 className={sectionTitleCls}>我的 API 端点</h2>
            {userEndpoint && (
              <span className={`ml-auto rounded-[3px] px-2 py-0.5 text-[10px] ${
                userEndpoint.status === 'approved' ? 'bg-emerald-500/10 text-emerald-600'
                  : userEndpoint.status === 'pending' ? 'bg-amber-500/10 text-amber-600'
                    : userEndpoint.status === 'rejected' ? 'bg-red-500/10 text-red-500'
                      : 'bg-game-edge/40 text-game-mute'
              }`}>
                {userEndpoint.status === 'approved' ? '已通过'
                  : userEndpoint.status === 'pending' ? '待审核'
                    : userEndpoint.status === 'rejected' ? '被拒绝'
                      : userEndpoint.status === 'disabled' ? '已停用' : '未提交'}
              </span>
            )}
          </div>

          <div className="space-y-3.5 px-5 py-4">
            <p className="text-[12px] leading-relaxed text-game-mute">
              可选：使用你自己的 API Key 聊天，费用由你承担。提交后由管理员审核 API 地址，通过后你的对话会走这个端点；
              未提交或未通过时使用站方端点。
            </p>

            {userEndpoint?.pending && (
              <p className="rounded-[3px] border border-amber-500/30 bg-amber-500/[0.07] px-3 py-2 text-[11px] leading-relaxed text-amber-700">
                新地址 <span className="font-mono">{userEndpoint.pending.baseUrl}</span> 正在等待审核，
                审核通过前仍使用站方端点。
                {userEndpoint.pending.rejectedReason && <><br />上次拒绝原因：{userEndpoint.pending.rejectedReason}</>}
              </p>
            )}
            {userEndpoint?.disabled && (
              <p className="rounded-[3px] border border-red-500/30 bg-red-500/[0.07] px-3 py-2 text-[11px] text-red-500">
                该端点已被管理员停用，暂时回退到站方端点。
              </p>
            )}

            <div>
              <label className="mb-1.5 block text-xs text-game-mute">API 地址（HTTPS）</label>
              <input
                type="text"
                value={ueBaseUrl}
                onChange={(e) => { setUeBaseUrl(e.target.value); setUeError('') }}
                placeholder="https://api.openai.com/v1"
                className={inputCls}
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs text-game-mute">模型名称</label>
              <input
                type="text"
                value={ueModel}
                onChange={(e) => { setUeModel(e.target.value); setUeError('') }}
                placeholder="gpt-4o"
                className={inputCls}
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs text-game-mute">
                API Key {userEndpoint?.maskedKey ? <span className="text-game-faint">（当前：{userEndpoint.maskedKey}）</span> : ''}
              </label>
              <input
                type="password"
                value={ueApiKey}
                onChange={(e) => { setUeApiKey(e.target.value); setUeError('') }}
                placeholder={userEndpoint?.maskedKey ? '留空则保持现有 Key 不变' : '首次提交必须填写'}
                className={inputCls}
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs text-game-mute">备注（可选，管理员可见）</label>
              <input
                type="text"
                value={ueNote}
                onChange={(e) => setUeNote(e.target.value)}
                maxLength={200}
                placeholder="例如：自建代理"
                className={inputCls}
              />
            </div>

            {(ueError || ueMessage) && (
              <p className={`text-xs leading-relaxed ${ueError ? 'text-red-500' : 'text-emerald-600'}`}>{ueError || ueMessage}</p>
            )}

            <button
              onClick={saveUserEndpoint}
              disabled={ueSaving || !ueBaseUrl.trim() || !ueModel.trim()}
              className={primaryBtnCls}
            >
              {ueSaving ? <Loader2 size={14} className="animate-spin" /> : <Plug size={14} />}
              保存端点配置
            </button>
          </div>

          {/* 生成参数：仅在端点已通过时可调 */}
          <div className="border-t border-game-line/60 px-5 py-4">
            <div className="mb-3 flex items-center gap-2">
              <h3 className="text-xs font-semibold text-game-ink">生成参数</h3>
              {userEndpoint?.status !== 'approved' && (
                <span className="text-[10px] text-game-faint">（端点通过审核后可调整）</span>
              )}
            </div>
            <div className={userEndpoint?.status === 'approved' ? '' : 'pointer-events-none opacity-50'}>
              <GenerationFields
                value={ueGeneration}
                onChange={(next) => { void saveUserGeneration(next) }}
                outputMode={userEndpoint?.outputMode || 'standard'}
                showOutputMode
                onOutputModeChange={(mode) => { void saveUserGeneration(ueGeneration, mode) }}
                disabled={ueGenerationSaving || userEndpoint?.status !== 'approved'}
              />
            </div>
            {ueGenerationMessage && (
              <p className="mt-3 flex items-center gap-1 text-xs text-emerald-600"><Check size={13} />{ueGenerationMessage}</p>
            )}
          </div>
        </section>

        {/* ===== 隐私与记忆 ===== */}
        <section className={cardCls}>
          <div className={sectionHeadCls}>
            <Shield size={16} className="text-game-mute" />
            <h2 className={sectionTitleCls}>隐私与记忆</h2>
          </div>
          <div className="space-y-2.5 px-5 py-4">
            {!privacy ? (
              <div className="flex justify-center py-6"><Loader2 size={18} className="animate-spin text-game-mute" /></div>
            ) : (
              (Object.keys(PRIVACY_LABELS) as Array<keyof Settings>).map((key) => (
                <label key={key} className="flex items-center justify-between rounded-[4px] border border-game-line px-3.5 py-3">
                  <span className="text-xs text-game-ink/85">{PRIVACY_LABELS[key]}</span>
                  <button
                    type="button"
                    onClick={() => updatePrivacy(key, !privacy[key])}
                    className={`flex h-6 w-11 items-center rounded-full p-1 transition-colors ${privacy[key] ? 'justify-end bg-game-self' : 'justify-start bg-game-edge'}`}
                  >
                    <span className="h-4 w-4 rounded-full bg-white shadow-sm" />
                  </button>
                </label>
              ))
            )}
            {privacyMessage && <p className="flex items-center gap-1 text-xs text-emerald-600"><Check size={13} />{privacyMessage}</p>}
            <p className="pt-1 text-[11px] leading-relaxed text-game-faint">
              关闭主动搭话后，角色不会在你沉默时主动发消息；关闭长期记忆后，新对话不再自动提取长期信息；关闭滚动摘要会删除已有摘要。其他已有数据不会自动删除。
            </p>
          </div>
        </section>

        {/* ===== 意见反馈 ===== */}
        <section className={cardCls}>
          <div className={sectionHeadCls}>
            <Lightbulb size={16} className="text-game-mute" />
            <h2 className={sectionTitleCls}>意见反馈</h2>
            <span className="ml-auto inline-flex items-center gap-1 text-[11px] text-game-faint">
              <MessageSquarePlus size={12} /> 直达管理员控制台
            </span>
          </div>
          <div className="space-y-3.5 px-5 py-4">
            <div>
              <label className="mb-1.5 block text-xs text-game-mute">反馈分类</label>
              <select value={feedbackCategory} onChange={(e) => setFeedbackCategory(e.target.value)} className={inputCls}>
                {FEEDBACK_CATEGORIES.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
              </select>
            </div>
            <div>
              <label className="mb-1.5 block text-xs text-game-mute">具体说明</label>
              <textarea
                value={feedbackContent}
                onChange={(e) => { setFeedbackContent(e.target.value); setFeedbackMessage('') }}
                minLength={20}
                maxLength={2000}
                rows={5}
                placeholder="请尽量描述发生了什么、你的期待或复现步骤…"
                className={`${inputCls} resize-none leading-relaxed`}
              />
              <span className="mt-1 block text-right text-[10px] text-game-faint">{feedbackContent.trim().length}/2000，至少 20 字</span>
            </div>
            {feedbackMessage && (
              <p className={`text-xs ${feedbackMessage.startsWith('反馈已') ? 'text-emerald-600' : 'text-red-500'}`}>{feedbackMessage}</p>
            )}
            <button onClick={submitFeedback} disabled={feedbackSending || feedbackContent.trim().length < 20} className={primaryBtnCls}>
              {feedbackSending ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
              提交反馈
            </button>
          </div>
        </section>

        {/* ===== 账号操作 ===== */}
        <section className={cardCls}>
          <div className={sectionHeadCls}>
            <LogOut size={16} className="text-game-mute" />
            <h2 className={sectionTitleCls}>账号操作</h2>
          </div>
          <div className="space-y-3 px-5 py-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-xs text-game-ink/85">退出登录</p>
                <p className="mt-0.5 text-[11px] text-game-faint">仅清除本机登录状态，云端数据保留</p>
              </div>
              <button
                onClick={() => { logout(); navigate('/login', { replace: true }) }}
                className={ghostBtnCls}
              >
                <LogOut size={13} /> 退出登录
              </button>
            </div>
            <div className="h-px bg-game-line/50" />
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-xs text-red-500">注销账号</p>
                <p className="mt-0.5 text-[11px] text-game-faint">永久删除账号、全部云端对话与自定义角色，不可恢复</p>
              </div>
              <button
                onClick={() => setDeleteOpen(true)}
                className="inline-flex items-center justify-center gap-2 rounded-[4px] border border-red-500/30 bg-red-500/10 px-3.5 py-2 text-xs text-red-500 transition-colors hover:bg-red-500/20"
              >
                <Trash2 size={13} /> 注销账号
              </button>
            </div>
          </div>
        </section>
      </main>

      {/* 注销确认弹窗 */}
      {deleteOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={() => !deleteLoading && setDeleteOpen(false)} />
          <div className="relative flex w-full max-w-sm flex-col rounded-[6px] border border-game-line bg-game-shell shadow-2xl">
            <div className="flex items-center justify-between border-b border-game-line/60 p-5">
              <div className="flex items-center gap-2">
                <AlertTriangle size={16} className="text-red-500" />
                <h2 className="text-sm font-semibold text-game-ink">注销账号</h2>
              </div>
              {!deleteLoading && (
                <button onClick={() => setDeleteOpen(false)} className="rounded-[3px] p-1 text-game-mute transition-colors hover:bg-game-edge/30">
                  <X size={16} />
                </button>
              )}
            </div>
            <div className="space-y-4 p-5">
              <p className="text-xs leading-relaxed text-game-mute">注销后将永久删除：</p>
              <ul className="list-disc space-y-1 pl-4 text-xs text-game-mute">
                <li>账号信息与邮箱</li>
                <li>全部云端对话记录</li>
                <li>全部云端自定义角色</li>
              </ul>
              <p className="text-xs leading-relaxed text-game-mute">
                此操作<strong className="text-red-500">不可恢复</strong>。如确认注销，请在下方输入{' '}
                <code className="rounded bg-game-edge/40 px-1 py-0.5 font-mono text-red-500">删除我的账号</code> 以确认。
              </p>
              <input
                type="text"
                value={deleteConfirmText}
                onChange={(e) => { setDeleteConfirmText(e.target.value); setDeleteError('') }}
                placeholder="删除我的账号"
                disabled={deleteLoading}
                className={`${inputCls} focus:border-red-400/60`}
                autoFocus
              />
              {deleteError && <p className="text-xs text-red-500">{deleteError}</p>}
              <button
                onClick={async () => {
                  setDeleteError('')
                  if (deleteConfirmText.trim() !== '删除我的账号') {
                    setDeleteError('请输入正确的确认文字')
                    return
                  }
                  setDeleteLoading(true)
                  const result = await deleteAccount()
                  setDeleteLoading(false)
                  if (result.success) {
                    setDeleteOpen(false)
                    useChatStore.getState().clearMessages()
                    navigate('/login', { replace: true })
                  } else {
                    setDeleteError(result.error || '注销失败')
                  }
                }}
                disabled={deleteLoading || deleteConfirmText.trim() !== '删除我的账号'}
                className="flex w-full items-center justify-center gap-2 rounded-[4px] border border-red-500/30 bg-red-500/10 py-2 text-sm font-medium text-red-500 transition-colors hover:bg-red-500/20 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {deleteLoading ? <Loader2 size={14} className="animate-spin" /> : <Trash2 size={14} />}
                确认注销账号
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
