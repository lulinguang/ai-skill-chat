import { useEffect, useRef, useState } from 'react'
import { Mail, KeyRound, Loader2, ArrowLeft, ShieldCheck, Ticket, ArrowRight, Eye, EyeOff, UserRound, Shield } from 'lucide-react'
import { useAuthStore, getAuthToken } from '../store/authStore'
import { hasAcceptedTerms, setTermsAccepted } from '../utils/consent'
import { adminLogin, getStoredAdminEmail } from '../utils/adminAuth'

/** 邮箱状态决定走哪条路 */
type Mode =
  | { kind: 'email' }                    // 等待输入邮箱
  | { kind: 'password'; email: string }  // 已注册且有密码 → 密码登录
  | { kind: 'code'; email: string }      // 已注册无密码 → 验证码登录
  | { kind: 'register'; email: string }  // 未注册 → 邀请码 + 验证码
  | { kind: 'admin' }                    // 管理员登录

/** 归一化邀请码输入：自动大写、去掉多余分隔符 */
function normalizeInviteInput(value: string): string {
  return value.toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 40)
}

const STEP_TITLE: Record<Mode['kind'], string> = {
  email: '登录 / 注册',
  password: '密码登录',
  code: '验证码登录',
  register: '注册新账号',
  admin: '管理员登录',
}

export function LoginPage() {
  const { lookupEmail, loginWithPassword, sendCode, verifyCode, checkInvite, sendCodeLoading, loading, authError, clearAuthError } = useAuthStore()

  const [mode, setMode] = useState<Mode>({ kind: 'email' })
  const [email, setEmail] = useState('')
  const [code, setCode] = useState('')
  const [inviteCode, setInviteCode] = useState('')
  const [inviteOk, setInviteOk] = useState<boolean | null>(null)
  const [registerPassword, setRegisterPassword] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [countdown, setCountdown] = useState(0)
  const [agreed, setAgreed] = useState(hasAcceptedTerms)
  const [checking, setChecking] = useState(false)

  // 管理员登录
  const [adminEmail, setAdminEmail] = useState(() => getStoredAdminEmail())
  const [adminPassword, setAdminPassword] = useState('')
  const [adminError, setAdminError] = useState('')
  const [adminLoading, setAdminLoading] = useState(false)

  const emailInputRef = useRef<HTMLInputElement>(null)

  // 已登录用户直接回应用；清除遗留的登录错误提示
  useEffect(() => {
    if (getAuthToken()) {
      window.location.replace('/chat')
      return
    }
    if (authError) clearAuthError()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    if (countdown <= 0) return
    const t = setTimeout(() => setCountdown((c) => c - 1), 1000)
    return () => clearTimeout(t)
  }, [countdown])

  // 邀请码预检：只做提示，不消耗邀请码
  useEffect(() => {
    if (mode.kind !== 'register') return
    if (normalizeInviteInput(inviteCode).replace(/-/g, '').length < 12) {
      setInviteOk(null)
      return
    }
    let cancelled = false
    const timer = setTimeout(async () => {
      const result = await checkInvite(inviteCode)
      if (cancelled) return
      setInviteOk(result.valid)
      if (!result.valid && result.error) setError(result.error)
      else setError('')
    }, 450)
    return () => { cancelled = true; clearTimeout(timer) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inviteCode, mode.kind])

  const resetFeedback = () => { setError(''); setNotice('') }

  const backToEmail = () => {
    setMode({ kind: 'email' })
    setCode('')
    setPassword('')
    setInviteCode('')
    setInviteOk(null)
    setRegisterPassword('')
    resetFeedback()
  }

  /** 第一步：提交邮箱 → 查状态 → 自动分流 */
  const handleEmailSubmit = async () => {
    const trimmed = email.trim().toLowerCase()
    if (!trimmed) return
    resetFeedback()
    setChecking(true)
    const state = await lookupEmail(trimmed)
    setChecking(false)

    if (!state) {
      setError('网络错误，请稍后重试')
      return
    }
    if (state.banned) {
      setError('该账号已被封禁')
      return
    }
    setEmail(trimmed)

    if (!state.registered) {
      // 未注册 → 注册流程（邀请码 + 验证码）
      setMode({ kind: 'register', email: trimmed })
      setCode('')
      return
    }
    if (state.hasPassword) {
      // 已注册且有密码 → 密码登录（页面上另有验证码登录入口）
      setMode({ kind: 'password', email: trimmed })
      setPassword('')
      return
    }
    // 已注册但未设过密码 → 只能验证码登录，直接发码
    setMode({ kind: 'code', email: trimmed })
    setCode('')
    const result = await sendCode(trimmed, undefined, 'login')
    if (result.success) setCountdown(60)
    else setError(result.error || '发送失败')
  }

  const handlePasswordLogin = async () => {
    if (mode.kind !== 'password') return
    resetFeedback()
    const result = await loginWithPassword(mode.email, password)
    if (result.success) {
      window.location.href = '/chat'
      return
    }
    // 后端发现该账号其实没设密码 → 自动切到验证码登录
    if (result.code === 'PASSWORD_NOT_SET') {
      setMode({ kind: 'code', email: mode.email })
      setNotice('该账号还未设置密码，已切换为验证码登录')
      const sent = await sendCode(mode.email, undefined, 'login')
      if (sent.success) setCountdown(60)
      return
    }
    setError(result.error || '登录失败')
  }

  const handleSendCode = async () => {
    if (mode.kind !== 'code' && mode.kind !== 'register') return
    resetFeedback()
    if (!agreed) {
      setError('请先勾选同意《用户协议》和《隐私政策》')
      return
    }
    const result = await sendCode(mode.email, mode.kind === 'register' ? inviteCode : undefined, 'login')
    if (result.success) setCountdown(60)
    else setError(result.error || '发送失败')
  }

  const handleVerify = async () => {
    if (mode.kind !== 'code' && mode.kind !== 'register') return
    resetFeedback()
    if (!agreed) {
      setError('请先勾选同意《用户协议》和《隐私政策》')
      return
    }
    if (mode.kind === 'register' && registerPassword && registerPassword.length < 8) {
      setError('密码至少需要 8 位')
      return
    }
    const result = await verifyCode(
      mode.email,
      code,
      mode.kind === 'register' ? inviteCode : undefined,
      mode.kind === 'register' && registerPassword ? registerPassword : undefined,
    )
    if (result.success) window.location.href = '/chat'
    else setError(result.error || '验证失败')
  }

  const handleAdminLogin = async () => {
    setAdminError('')
    setAdminLoading(true)
    const result = await adminLogin(adminEmail, adminPassword)
    setAdminLoading(false)
    if (!result.token) {
      setAdminError(result.error || '登录失败')
      return
    }
    setAdminPassword('')
    window.location.href = '/admin'
  }

  const inputCls = 'w-full px-3 py-2.5 rounded-[4px] bg-game-canvas/40 border border-game-line text-sm text-game-ink placeholder-game-faint focus:outline-none focus:border-game-edge transition-colors'
  const btnCls = 'w-full py-2.5 rounded-[4px] bg-game-self border border-game-selfEdge text-game-ink text-sm font-medium hover:brightness-105 transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2'
  const linkBtnCls = 'text-xs text-game-mute hover:text-game-ink transition-colors'

  return (
    <div className="min-h-screen bg-game-canvas flex items-center justify-center p-4">
      <div className="w-full max-w-sm">
        <div className="rounded-[6px] border border-game-line bg-game-shell shadow-[0_0_20px_5px_rgba(0,0,0,0.12)] overflow-hidden">
          <div className="flex items-center gap-2.5 px-5 py-4 border-b-2 border-game-line">
            {mode.kind === 'admin' ? <Shield size={16} className="text-game-mute" /> : <Mail size={16} className="text-game-mute" />}
            <h1 className="text-game-ink font-semibold text-sm">{STEP_TITLE[mode.kind]}</h1>
            {mode.kind !== 'email' && (
              <button onClick={backToEmail} className="ml-auto inline-flex items-center gap-1 text-[11px] text-game-mute hover:text-game-ink transition-colors">
                <ArrowLeft size={12} /> 换个邮箱
              </button>
            )}
          </div>

          <div className="p-5 space-y-4">
            {/* ===== 步骤 1：邮箱 ===== */}
            {mode.kind === 'email' && (
              <>
                <div>
                  <label className="block text-xs text-game-mute mb-1.5">邮箱地址</label>
                  <input
                    ref={emailInputRef}
                    type="email"
                    value={email}
                    onChange={(e) => { setEmail(e.target.value); resetFeedback() }}
                    onKeyDown={(e) => e.key === 'Enter' && email && handleEmailSubmit()}
                    placeholder="you@example.com"
                    className={inputCls}
                    autoFocus
                  />
                </div>
                {(error || authError) && <p className="text-red-500 text-xs leading-relaxed">{error || authError}</p>}
                <button onClick={handleEmailSubmit} disabled={checking || !email.trim()} className={btnCls}>
                  {checking ? <Loader2 size={14} className="animate-spin" /> : <ArrowRight size={14} />}
                  继续
                </button>
                <button onClick={() => { setMode({ kind: 'admin' }); resetFeedback() }} className={`${linkBtnCls} w-full text-center`}>
                  管理员登录
                </button>
              </>
            )}

            {/* ===== 已注册 + 有密码：密码登录 ===== */}
            {mode.kind === 'password' && (
              <>
                <p className="text-[12px] leading-relaxed text-game-mute">
                  <span className="text-game-ink/80">{mode.email}</span> 已注册。
                </p>
                {notice && <p className="text-[12px] text-game-mute">{notice}</p>}
                <div>
                  <label className="block text-xs text-game-mute mb-1.5">密码</label>
                  <div className="relative">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      value={password}
                      onChange={(e) => { setPassword(e.target.value); resetFeedback() }}
                      onKeyDown={(e) => e.key === 'Enter' && password && handlePasswordLogin()}
                      placeholder="请输入密码"
                      className={`${inputCls} pr-10`}
                      autoFocus
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-game-faint hover:text-game-ink transition-colors"
                    >
                      {showPassword ? <EyeOff size={14} /> : <Eye size={14} />}
                    </button>
                  </div>
                </div>
                {error && <p className="text-red-500 text-xs leading-relaxed">{error}</p>}
                <button onClick={handlePasswordLogin} disabled={loading || !password} className={btnCls}>
                  {loading ? <Loader2 size={14} className="animate-spin" /> : <KeyRound size={14} />}
                  登录
                </button>
                <button
                  onClick={async () => {
                    setMode({ kind: 'code', email: mode.email })
                    setCode('')
                    resetFeedback()
                    const result = await sendCode(mode.email, undefined, 'login')
                    if (result.success) setCountdown(60)
                    else setError(result.error || '发送失败')
                  }}
                  className={`${linkBtnCls} w-full text-center`}
                >
                  忘记密码？用邮箱验证码登录
                </button>
              </>
            )}

            {/* ===== 已注册无密码：验证码登录 ===== */}
            {mode.kind === 'code' && (
              <>
                <p className="text-[12px] leading-relaxed text-game-mute">
                  验证码已发送至 <span className="text-game-ink/80">{mode.email}</span>
                  <br />该账号尚未设置密码，可登录后在「设置」里设置。
                </p>
                {notice && <p className="text-[12px] text-game-mute">{notice}</p>}
                <div>
                  <label className="block text-xs text-game-mute mb-1.5">6 位验证码</label>
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    value={code}
                    onChange={(e) => { setCode(e.target.value.replace(/\D/g, '')); resetFeedback() }}
                    onKeyDown={(e) => e.key === 'Enter' && code.length === 6 && handleVerify()}
                    placeholder="000000"
                    className={`${inputCls} tracking-widest text-center font-mono`}
                    autoFocus
                  />
                </div>
                {error && <p className="text-red-500 text-xs leading-relaxed">{error}</p>}
                <button onClick={handleVerify} disabled={loading || code.length !== 6} className={btnCls}>
                  {loading ? <Loader2 size={14} className="animate-spin" /> : <KeyRound size={14} />}
                  登录
                </button>
                <button onClick={handleSendCode} disabled={countdown > 0 || sendCodeLoading} className={`${linkBtnCls} w-full text-center`}>
                  {countdown > 0 ? `重新发送 (${countdown}s)` : '重新发送验证码'}
                </button>
              </>
            )}

            {/* ===== 未注册：邀请码 + 验证码注册 ===== */}
            {mode.kind === 'register' && (
              <>
                <p className="text-[12px] leading-relaxed text-game-mute">
                  <span className="text-game-ink/80">{mode.email}</span> 尚未注册。本站内测中，需要一个管理员发放的邀请码（一码仅限一个账号）。
                </p>
                <div>
                  <label className="block text-xs text-game-mute mb-1.5">邀请码</label>
                  <div className="relative">
                    <Ticket size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-game-faint" />
                    <input
                      type="text"
                      value={inviteCode}
                      onChange={(e) => { setInviteCode(normalizeInviteInput(e.target.value)); resetFeedback() }}
                      placeholder="XXXX-XXXX-XXXX"
                      className={`${inputCls} pl-9 tracking-wider font-mono uppercase ${
                        inviteOk === true ? 'border-emerald-500/60' : inviteOk === false ? 'border-red-500/60' : ''
                      }`}
                      autoFocus
                    />
                  </div>
                  {inviteOk === true && <p className="mt-1.5 text-[11px] text-emerald-600">邀请码可用</p>}
                </div>
                <div>
                  <label className="block text-xs text-game-mute mb-1.5">设置密码（可选）</label>
                  <input
                    type="password"
                    value={registerPassword}
                    onChange={(e) => { setRegisterPassword(e.target.value); resetFeedback() }}
                    placeholder="至少 8 位；留空则以后只能用验证码登录"
                    className={inputCls}
                  />
                </div>
                <label className="flex items-start gap-2.5 rounded-[4px] border border-game-line bg-game-canvas/40 p-3 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={agreed}
                    onChange={(e) => { setTermsAccepted(e.target.checked); setAgreed(e.target.checked); if (e.target.checked) setError('') }}
                    className="mt-0.5 h-4 w-4 shrink-0 accent-game-accent cursor-pointer"
                  />
                  <span className="text-[11px] leading-relaxed text-game-mute">
                    我已阅读并同意{' '}
                    <a href="/tos" target="_blank" rel="noreferrer" className="text-game-ink underline">《用户协议》</a>
                    {' '}和{' '}
                    <a href="/privacy" target="_blank" rel="noreferrer" className="text-game-ink underline">《隐私政策》</a>
                    ，包括数据处理方式、内容审核及可选的自有 API 端点相关条款。
                  </span>
                </label>
                {error && <p className="text-red-500 text-xs leading-relaxed">{error}</p>}
                {countdown === 0 ? (
                  <button onClick={handleSendCode} disabled={sendCodeLoading || !agreed || inviteOk !== true} className={btnCls}>
                    {sendCodeLoading && <Loader2 size={14} className="animate-spin" />}
                    发送验证码
                  </button>
                ) : (
                  <>
                    <div>
                      <label className="block text-xs text-game-mute mb-1.5">6 位验证码</label>
                      <input
                        type="text"
                        inputMode="numeric"
                        maxLength={6}
                        value={code}
                        onChange={(e) => { setCode(e.target.value.replace(/\D/g, '')); resetFeedback() }}
                        onKeyDown={(e) => e.key === 'Enter' && code.length === 6 && handleVerify()}
                        placeholder="000000"
                        className={`${inputCls} tracking-widest text-center font-mono`}
                        autoFocus
                      />
                    </div>
                    <button onClick={handleVerify} disabled={loading || code.length !== 6 || !agreed} className={btnCls}>
                      {loading ? <Loader2 size={14} className="animate-spin" /> : <UserRound size={14} />}
                      注册并登录
                    </button>
                    <button onClick={handleSendCode} disabled={countdown > 0 || sendCodeLoading || !agreed} className={`${linkBtnCls} w-full text-center`}>
                      重新发送 ({countdown}s)
                    </button>
                  </>
                )}
              </>
            )}

            {/* ===== 管理员 ===== */}
            {mode.kind === 'admin' && (
              <>
                <p className="text-[12px] leading-relaxed text-game-mute">
                  管理员使用邮箱与管理员密码登录，用于发放邀请码、内容审核与账号管理。
                </p>
                <div>
                  <label className="block text-xs text-game-mute mb-1.5">管理员邮箱</label>
                  <input
                    type="email"
                    value={adminEmail}
                    onChange={(e) => { setAdminEmail(e.target.value); setAdminError('') }}
                    onKeyDown={(e) => e.key === 'Enter' && adminEmail && adminPassword && handleAdminLogin()}
                    placeholder="admin@example.com"
                    className={inputCls}
                    autoFocus
                  />
                </div>
                <div>
                  <label className="block text-xs text-game-mute mb-1.5">管理员密码</label>
                  <div className="relative">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      value={adminPassword}
                      onChange={(e) => { setAdminPassword(e.target.value); setAdminError('') }}
                      onKeyDown={(e) => e.key === 'Enter' && adminEmail && adminPassword && handleAdminLogin()}
                      placeholder="请输入管理员密码"
                      className={`${inputCls} pr-10`}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-game-faint hover:text-game-ink transition-colors"
                    >
                      {showPassword ? <EyeOff size={14} /> : <Eye size={14} />}
                    </button>
                  </div>
                </div>
                {adminError && <p className="text-red-500 text-xs leading-relaxed">{adminError}</p>}
                <button onClick={handleAdminLogin} disabled={adminLoading || !adminEmail || !adminPassword} className={btnCls}>
                  {adminLoading ? <Loader2 size={14} className="animate-spin" /> : <Shield size={14} />}
                  进入控制台
                </button>
              </>
            )}
          </div>

          <div className="px-5 py-3.5 border-t border-game-line/60 flex items-center justify-between">
            <a href="/" className="inline-flex items-center gap-1.5 text-xs text-game-mute hover:text-game-ink transition-colors">
              <ArrowLeft size={13} /> 返回介绍页
            </a>
            <span className="inline-flex items-center gap-1 text-[10px] text-game-faint">
              <ShieldCheck size={11} /> 内测中 · 邀请码 + 邮箱
            </span>
          </div>
        </div>
      </div>
    </div>
  )
}
