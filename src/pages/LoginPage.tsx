import { useEffect, useState } from 'react'
import { Mail, KeyRound, Loader2, ArrowLeft, ShieldCheck } from 'lucide-react'
import { useAuthStore, getAuthToken } from '../store/authStore'
import { hasAcceptedTerms, setTermsAccepted } from '../utils/consent'

export function LoginPage() {
  const { sendCode, verifyCode, sendCodeLoading, loading, authError, clearAuthError } = useAuthStore()
  const [email, setEmail] = useState('')
  const [code, setCode] = useState('')
  const [step, setStep] = useState<'email' | 'code'>('email')
  const [error, setError] = useState('')
  const [countdown, setCountdown] = useState(0)
  const [agreed, setAgreed] = useState(hasAcceptedTerms)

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

  const handleAgreeToggle = (checked: boolean) => {
    setTermsAccepted(checked)
    setAgreed(checked)
    if (checked) setError('')
  }

  const handleSendCode = async () => {
    if (!agreed) {
      setError('请先勾选同意《用户协议》和《隐私政策》')
      return
    }
    setError('')
    const result = await sendCode(email)
    if (result.success) {
      setStep('code')
      setCountdown(60)
    } else {
      setError(result.error || '发送失败')
    }
  }

  const handleVerify = async () => {
    if (!agreed) {
      setError('请先勾选同意《用户协议》和《隐私政策》')
      return
    }
    setError('')
    const result = await verifyCode(email, code)
    if (result.success) {
      window.location.href = '/chat'
    } else {
      setError(result.error || '验证失败')
    }
  }

  const inputCls = 'w-full px-3 py-2.5 rounded-xl bg-white/[0.03] border border-white/10 text-sm text-white/85 placeholder-white/20 focus:outline-none focus:border-amber-glow/40 transition-colors'
  const btnCls = 'w-full py-2.5 rounded-xl bg-amber-glow/15 border border-amber-glow/30 text-amber-soft text-sm font-medium hover:bg-amber-glow/25 transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2'

  return (
    <div className="min-h-screen bg-surface-900 bg-theme-radial flex items-center justify-center p-4">
      <div className="w-full max-w-sm">
        <div className="rounded-2xl border border-white/[0.06] bg-surface-800/80 backdrop-blur-md shadow-2xl shadow-black/40 overflow-hidden">
          <div className="flex items-center gap-2.5 px-5 py-4 border-b border-white/[0.05]">
            <Mail size={16} className="text-amber-glow" />
            <h1 className="text-white/85 font-semibold text-sm">
              {step === 'email' ? '邮箱登录' : '输入验证码'}
            </h1>
          </div>

          <div className="p-5 space-y-4">
            {step === 'email' ? (
              <>
                <p className="text-white/40 text-xs leading-relaxed">
                  登录后对话将云端保存，支持跨设备同步；可随时退出登录或注销账号。
                </p>
                <div>
                  <label className="block text-xs text-white/40 mb-1.5">邮箱地址</label>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => { setEmail(e.target.value); setError('') }}
                    onKeyDown={(e) => e.key === 'Enter' && email && handleSendCode()}
                    placeholder="you@example.com"
                    className={`${inputCls} ${authError ? 'border-red-400/40' : ''}`}
                    autoFocus
                  />
                </div>
                {(authError || error) && (
                  <p className="text-red-400 text-xs leading-relaxed">{authError || error}</p>
                )}
              </>
            ) : (
              <>
                <p className="text-white/40 text-xs leading-relaxed">
                  验证码已发送至 <span className="text-white/60">{email}</span>
                </p>
                <div>
                  <label className="block text-xs text-white/40 mb-1.5">6 位验证码</label>
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    value={code}
                    onChange={(e) => { setCode(e.target.value.replace(/\D/g, '')); setError('') }}
                    onKeyDown={(e) => e.key === 'Enter' && code.length === 6 && handleVerify()}
                    placeholder="000000"
                    className={`${inputCls} tracking-widest text-center font-mono`}
                    autoFocus
                  />
                </div>
                {error && <p className="text-red-400 text-xs leading-relaxed">{error}</p>}
                <button onClick={handleVerify} disabled={loading || code.length !== 6 || !agreed} className={btnCls}>
                  {loading ? <Loader2 size={14} className="animate-spin" /> : <KeyRound size={14} />}
                  登录
                </button>
                <div className="flex items-center justify-between gap-2">
                  <button
                    onClick={handleSendCode}
                    disabled={countdown > 0 || sendCodeLoading || !agreed}
                    className="text-xs text-white/30 hover:text-white/50 transition-colors disabled:opacity-50"
                  >
                    {countdown > 0 ? `重新发送 (${countdown}s)` : '重新发送验证码'}
                  </button>
                  <button
                    onClick={() => { setStep('email'); setError('') }}
                    className="text-xs text-white/30 hover:text-white/50 transition-colors"
                  >
                    ← 换个邮箱
                  </button>
                </div>
              </>
            )}

            {/* 协议同意勾选：不勾选不能发送验证码/登录 */}
            <label className="flex items-start gap-2.5 rounded-xl border border-white/[0.06] bg-white/[0.02] p-3 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={agreed}
                onChange={(e) => handleAgreeToggle(e.target.checked)}
                className="mt-0.5 h-4 w-4 shrink-0 accent-amber-glow cursor-pointer"
              />
              <span className="text-[11px] leading-relaxed text-white/45">
                我已阅读并同意{' '}
                <a href="/tos" target="_blank" rel="noreferrer" className="text-amber-soft hover:underline">《用户协议》</a>
                {' '}和{' '}
                <a href="/privacy" target="_blank" rel="noreferrer" className="text-amber-soft hover:underline">《隐私政策》</a>
                ，包括数据存储、内容审核及可选的自有 API 端点相关条款。
              </span>
            </label>

            {step === 'email' && (
              <button
                onClick={handleSendCode}
                disabled={sendCodeLoading || !email || !agreed}
                className={btnCls}
              >
                {sendCodeLoading && <Loader2 size={14} className="animate-spin" />}
                发送验证码
              </button>
            )}
          </div>

          <div className="px-5 py-3.5 border-t border-white/[0.05] flex items-center justify-between">
            <a href="/" className="inline-flex items-center gap-1.5 text-xs text-white/30 hover:text-white/60 transition-colors">
              <ArrowLeft size={13} /> 返回首页
            </a>
            <span className="inline-flex items-center gap-1 text-[10px] text-white/20">
              <ShieldCheck size={11} /> 验证码登录 · 无密码
            </span>
          </div>
        </div>
      </div>
    </div>
  )
}
