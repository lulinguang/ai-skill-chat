import { useState, useEffect } from 'react'
import { Shield, Power, X, Ban, RotateCcw, Lock, AlertTriangle, Cpu, Globe, Key, Brain } from 'lucide-react'
import { adminLogin, getStoredAdminEmail } from '../utils/adminAuth'

interface ViolationRecord {
  ip: string
  count: number
  firstSeen: number
  lastSeen: number
  recentMessage: string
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

interface Props {
  isOpen: boolean
  onClose: () => void
}

export function ModerationPanel({ isOpen, onClose }: Props) {
  const [state, setState] = useState<ModerationState | null>(null)
  const [password, setPassword] = useState('')
  const [adminEmail, setAdminEmail] = useState(() => getStoredAdminEmail())
  const [adminToken, setAdminToken] = useState(() => sessionStorage.getItem('admin-token') || '')
  const [authenticated, setAuthenticated] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [banDays, setBanDays] = useState<Record<string, number>>({})
  const [actionMsg, setActionMsg] = useState('')
  const [aiConfig, setAiConfig] = useState<{ hasKey: boolean; maskedKey: string; baseUrl: string; model: string } | null>(null)
  const [aiKey, setAiKey] = useState('')
  const [aiBaseUrl, setAiBaseUrl] = useState('')
  const [aiModel, setAiModel] = useState('')
  const [showAiConfig, setShowAiConfig] = useState(false)

  const headers = (token = adminToken) => ({ 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) })

  const fetchState = async (token = adminToken) => {
    setLoading(true)
    try {
      const res = await fetch('/api/moderation/status', {
        method: 'POST',
        headers: headers(token),
        body: JSON.stringify({}),
      })
      if (!res.ok) {
        setError('密码错误')
        setAuthenticated(false)
        return
      }
      const data = await res.json()
      setState(data)
      setAuthenticated(true)
      setError('')
    } catch {
      setError('网络错误')
    } finally {
      setLoading(false)
    }
  }

  const fetchAiConfig = async (token = adminToken) => {
    try {
      const res = await fetch('/api/moderation/ai-config', {
        method: 'POST',
        headers: headers(token),
        body: JSON.stringify({}),
      })
      if (res.ok) {
        const data = await res.json()
        setAiConfig(data)
        setAiBaseUrl(data.baseUrl || '')
        setAiModel(data.model || '')
      }
    } catch { /* ignore */ }
  }

  useEffect(() => {
    if (isOpen) {
      setAuthenticated(false)
      setPassword('')
      setError('')
      setActionMsg('')
      setState(null)
    }
  }, [isOpen])

  const handleLogin = async () => {
    if (!password.trim() || !adminEmail.trim()) return
    const result = await adminLogin(adminEmail, password.trim())
    if (!result.token) {
      setError(result.error || '登录失败')
      return
    }
    setAdminToken(result.token)
    setPassword('')
    setError('')
    await fetchState(result.token)
    void fetchAiConfig(result.token)
  }

  const doAction = async (endpoint: string, body: Record<string, unknown>) => {
    setActionMsg('')
    setLoading(true)
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: headers(),
        body: JSON.stringify(body),
      })
      const data = await res.json()
      if (!res.ok) {
        setActionMsg(data.error || '操作失败')
        return
      }
      setActionMsg('操作成功')
      await fetchState()
    } catch {
      setActionMsg('网络错误')
    } finally {
      setLoading(false)
    }
  }

  const toggleModeration = () => {
    doAction('/api/moderation/toggle', { enabled: !state?.enabled })
  }

  const handleBan = (ip: string) => {
    const days = banDays[ip] || 7
    doAction('/api/moderation/ban', { ip, days, reason: '多次违规' })
  }

  const handleUnban = (ip: string) => {
    doAction('/api/moderation/unban', { ip })
  }

  const handleClear = (ip: string) => {
    doAction('/api/moderation/clear-violations', { ip })
  }

  const handleSaveAiConfig = async () => {
    if (!aiKey.trim()) {
      setActionMsg('请输入审核 API Key')
      return
    }
    setActionMsg('')
    setLoading(true)
    try {
      const res = await fetch('/api/moderation/save-ai-config', {
        method: 'POST',
        headers: headers(),
        body: JSON.stringify({ apiKey: aiKey.trim(), baseUrl: aiBaseUrl.trim(), model: aiModel.trim() }),
      })
      const data = await res.json()
      if (!res.ok) {
        setActionMsg(data.error || '保存失败')
        return
      }
      setActionMsg('审核 AI 配置已保存')
      setAiKey('')
      await fetchAiConfig()
    } catch {
      setActionMsg('网络错误')
    } finally {
      setLoading(false)
    }
  }

  if (!isOpen) return null

  const formatTime = (ts: number) => {
    return new Date(ts).toLocaleString('zh-CN')
  }

  const remainingDays = (until: number) => {
    return Math.max(0, Math.ceil((until - Date.now()) / (1000 * 60 * 60 * 24)))
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center">
      <div className="absolute inset-0 bg-black/70 backdrop-blur-xl" onClick={onClose} />
      <div className="relative bg-surface-700/90 backdrop-blur-md border border-white/[0.06] rounded-2xl w-full max-w-2xl mx-3 max-h-[90vh] overflow-y-auto p-5 md:p-6 shadow-2xl shadow-black/40 animate-fade-slide-in">
        <div className="flex items-center justify-between mb-5">
          <div className="flex items-center gap-2.5">
            <div className="p-1.5 rounded-lg bg-red-500/15">
              <Shield size={16} className="text-red-400" />
            </div>
            <h2 className="font-display text-lg text-white/85">内容审核控制台</h2>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-white/10 transition-colors"
          >
            <X size={16} className="text-white/40" />
          </button>
        </div>

        {!authenticated ? (
          <div className="flex flex-col items-center gap-4 py-8">
            <Lock size={32} className="text-white/20" />
            <p className="text-white/50 text-sm">请输入管理员邮箱与密码以访问审核控制台</p>
            <input
              type="email"
              value={adminEmail}
              onChange={(e) => { setAdminEmail(e.target.value); setError('') }}
              placeholder="管理员邮箱"
              className="w-full max-w-xs bg-surface-800 border border-white/10 rounded-xl px-4 py-2.5 text-white/85 text-sm placeholder-white/20 outline-none focus:border-amber-glow/40 transition-all"
            />
            <input
              type="password"
              value={password}
              onChange={(e) => { setPassword(e.target.value); setError('') }}
              onKeyDown={(e) => e.key === 'Enter' && handleLogin()}
              placeholder="管理员密码"
              className="w-full max-w-xs bg-surface-800 border border-white/10 rounded-xl px-4 py-2.5 text-white/85 text-sm placeholder-white/20 outline-none focus:border-amber-glow/40 transition-all"
            />
            {error && <p className="text-red-400/80 text-xs">{error}</p>}
            <button
              onClick={handleLogin}
              disabled={loading || !password.trim() || !adminEmail.trim()}
              className="px-6 py-2 rounded-xl bg-amber-glow/20 hover:bg-amber-glow/30 text-amber-soft text-sm border border-amber-glow/30 transition-all disabled:opacity-50"
            >
              {loading ? '验证中...' : '确认'}
            </button>
          </div>
        ) : state ? (
          <>
            <div className="flex items-center justify-between mb-5 p-3 bg-surface-800/60 border border-white/5 rounded-xl">
              <div className="flex items-center gap-3">
                <Power size={18} className={state.enabled ? 'text-green-400' : 'text-white/30'} />
                <span className="text-white/70 text-sm">
                  审核状态：<span className={state.enabled ? 'text-green-400' : 'text-white/40'}>
                    {state.enabled ? '已开启' : '已关闭'}
                  </span>
                </span>
              </div>
              <button
                onClick={toggleModeration}
                disabled={loading}
                className={`px-4 py-1.5 rounded-lg text-xs font-medium transition-all ${
                  state.enabled
                    ? 'bg-red-500/15 text-red-400 border border-red-500/30 hover:bg-red-500/25'
                    : 'bg-green-500/15 text-green-400 border border-green-500/30 hover:bg-green-500/25'
                }`}
              >
                {state.enabled ? '关闭审核' : '开启审核'}
              </button>
            </div>

            <div className="mb-5 p-3 bg-surface-800/60 border border-white/5 rounded-xl">
              <button
                onClick={() => setShowAiConfig(!showAiConfig)}
                className="flex items-center justify-between w-full text-left"
              >
                <div className="flex items-center gap-2.5">
                  <div className={`p-1 rounded-md ${aiConfig?.hasKey ? 'bg-green-500/15' : 'bg-white/5'}`}>
                    <Brain size={14} className={aiConfig?.hasKey ? 'text-green-400' : 'text-white/30'} />
                  </div>
                  <div>
                    <span className="text-white/60 text-xs">AI 智能审核</span>
                    <span className="text-white/25 text-[10px] ml-2">
                      {aiConfig?.hasKey ? `已配置 (${aiConfig.maskedKey})` : '未配置 - 不拦截消息'}
                    </span>
                  </div>
                </div>
                <span className="text-white/20 text-xs">{showAiConfig ? '收起' : '配置'}</span>
              </button>

              {showAiConfig && (
                <div className="mt-3 pt-3 border-t border-white/5 space-y-3">
                  <p className="text-white/35 text-[10px]">
                    使用独立的 API Key 进行语义审核。审核模型会结合完整语境判定是否违规，避免关键词误判；未配置时不会自动拦截消息。
                  </p>
                  <div>
                    <label className="text-white/40 text-[10px] mb-1 flex items-center gap-1">
                      <Key size={10} /> 审核 API Key
                    </label>
                    <input
                      type="password"
                      value={aiKey}
                      onChange={(e) => setAiKey(e.target.value)}
                      placeholder="sk-...（与主 API Key 不同）"
                      className="w-full bg-surface-800 border border-white/10 rounded-lg px-3 py-2 text-white/80 text-xs placeholder-white/15 outline-none focus:border-amber-glow/30 transition-all"
                    />
                  </div>
                  <div className="flex gap-2">
                    <div className="flex-1">
                      <label className="text-white/40 text-[10px] mb-1 flex items-center gap-1">
                        <Globe size={10} /> API 地址
                      </label>
                      <input
                        type="text"
                        value={aiBaseUrl}
                        onChange={(e) => setAiBaseUrl(e.target.value)}
                        placeholder="https://api.openai.com/v1"
                        className="w-full bg-surface-800 border border-white/10 rounded-lg px-3 py-2 text-white/80 text-xs placeholder-white/15 outline-none focus:border-amber-glow/30 transition-all"
                      />
                    </div>
                    <div className="flex-1">
                      <label className="text-white/40 text-[10px] mb-1 flex items-center gap-1">
                        <Cpu size={10} /> 模型
                      </label>
                      <input
                        type="text"
                        value={aiModel}
                        onChange={(e) => setAiModel(e.target.value)}
                        placeholder="gpt-4o"
                        className="w-full bg-surface-800 border border-white/10 rounded-lg px-3 py-2 text-white/80 text-xs placeholder-white/15 outline-none focus:border-amber-glow/30 transition-all"
                      />
                    </div>
                  </div>
                  <button
                    onClick={handleSaveAiConfig}
                    disabled={loading}
                    className="w-full py-2 rounded-lg bg-green-500/15 hover:bg-green-500/25 text-green-400 text-xs border border-green-500/30 transition-all disabled:opacity-50"
                  >
                    {loading ? '保存中...' : '保存审核 AI 配置'}
                  </button>
                </div>
              )}
            </div>

            {actionMsg && (
              <p className={`text-xs mb-3 px-3 py-2 rounded-lg ${
                actionMsg === '操作成功'
                  ? 'text-green-400/80 bg-green-400/5 border border-green-400/15'
                  : 'text-red-400/80 bg-red-400/5 border border-red-400/15'
              }`}>{actionMsg}</p>
            )}

            <div className="mb-6">
              <h3 className="text-white/60 text-sm font-medium mb-3 flex items-center gap-2">
                <AlertTriangle size={14} className="text-yellow-400" />
                违规记录
              </h3>
              {state.violations.length === 0 ? (
                <p className="text-white/25 text-xs py-4 text-center">暂无违规记录</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="text-white/30 border-b border-white/5">
                        <th className="text-left py-2 px-2 font-medium">IP</th>
                        <th className="text-left py-2 px-2 font-medium">次数</th>
                        <th className="text-left py-2 px-2 font-medium hidden sm:table-cell">最近违规</th>
                        <th className="text-left py-2 px-2 font-medium hidden sm:table-cell">内容</th>
                        <th className="text-right py-2 px-2 font-medium">操作</th>
                      </tr>
                    </thead>
                    <tbody>
                      {state.violations
                        .sort((a, b) => b.count - a.count)
                        .map((v) => (
                          <tr key={v.ip} className="border-b border-white/5 hover:bg-white/5">
                            <td className="py-2 px-2 text-white/60 font-mono">{v.ip}</td>
                            <td className="py-2 px-2">
                              <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${
                                v.count >= 5 ? 'bg-red-500/20 text-red-400' :
                                v.count >= 3 ? 'bg-yellow-500/20 text-yellow-400' :
                                'bg-white/10 text-white/50'
                              }`}>{v.count}</span>
                            </td>
                            <td className="py-2 px-2 text-white/30 hidden sm:table-cell">{formatTime(v.lastSeen)}</td>
                            <td className="py-2 px-2 text-white/25 max-w-[120px] truncate hidden sm:table-cell">{v.recentMessage}</td>
                            <td className="py-2 px-2">
                              <div className="flex items-center justify-end gap-1.5">
                                <select
                                  value={banDays[v.ip] || 7}
                                  onChange={(e) => setBanDays({ ...banDays, [v.ip]: Number(e.target.value) })}
                                  className="bg-surface-800 border border-white/10 rounded px-1.5 py-1 text-[10px] text-white/40 outline-none"
                                >
                                  <option value={1}>1天</option>
                                  <option value={3}>3天</option>
                                  <option value={7}>7天</option>
                                  <option value={30}>30天</option>
                                  <option value={365}>365天</option>
                                </select>
                                <button
                                  onClick={() => handleBan(v.ip)}
                                  disabled={loading}
                                  className="px-2 py-1 rounded bg-red-500/15 text-red-400 text-[10px] hover:bg-red-500/25 transition-colors flex items-center gap-1"
                                >
                                  <Ban size={10} />封禁
                                </button>
                                <button
                                  onClick={() => handleClear(v.ip)}
                                  disabled={loading}
                                  className="px-2 py-1 rounded bg-white/5 text-white/30 text-[10px] hover:bg-white/10 transition-colors"
                                >
                                  <RotateCcw size={10} />
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <div>
              <h3 className="text-white/60 text-sm font-medium mb-3 flex items-center gap-2">
                <Ban size={14} className="text-red-400" />
                已封禁 IP
              </h3>
              {state.bannedIps.length === 0 ? (
                <p className="text-white/25 text-xs py-4 text-center">暂无封禁记录</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="text-white/30 border-b border-white/5">
                        <th className="text-left py-2 px-2 font-medium">IP</th>
                        <th className="text-left py-2 px-2 font-medium">剩余</th>
                        <th className="text-left py-2 px-2 font-medium hidden sm:table-cell">原因</th>
                        <th className="text-right py-2 px-2 font-medium">操作</th>
                      </tr>
                    </thead>
                    <tbody>
                      {state.bannedIps.map((b) => (
                        <tr key={b.ip} className="border-b border-white/5">
                          <td className="py-2 px-2 text-white/60 font-mono">{b.ip}</td>
                          <td className="py-2 px-2 text-red-400">{remainingDays(b.until)}天</td>
                          <td className="py-2 px-2 text-white/30 hidden sm:table-cell">{b.reason}</td>
                          <td className="py-2 px-2 text-right">
                            <button
                              onClick={() => handleUnban(b.ip)}
                              disabled={loading}
                              className="px-2 py-1 rounded bg-green-500/15 text-green-400 text-[10px] hover:bg-green-500/25 transition-colors"
                            >
                              解封
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </>
        ) : null}
      </div>
    </div>
  )
}
