import { useState, useEffect } from 'react'
import { X, Mail, KeyRound, Loader2 } from 'lucide-react'
import { useAuthStore } from '../store/authStore'

interface Props {
  isOpen: boolean
  onClose: () => void
}

export function LoginModal({ isOpen, onClose }: Props) {
  const { sendCode, verifyCode, sendCodeLoading, loading, authError, clearAuthError } = useAuthStore()
  const [email, setEmail] = useState('')
  const [code, setCode] = useState('')
  const [step, setStep] = useState<'email' | 'code'>('email')
  const [error, setError] = useState('')
  const [countdown, setCountdown] = useState(0)

  useEffect(() => {
    if (!isOpen) {
      setEmail('')
      setCode('')
      setStep('email')
      setError('')
      setCountdown(0)
      if (authError) clearAuthError()
    }
  }, [isOpen])

  useEffect(() => {
    if (countdown <= 0) return
    const t = setTimeout(() => setCountdown((c) => c - 1), 1000)
    return () => clearTimeout(t)
  }, [countdown])

  if (!isOpen) return null

  const handleSendCode = async () => {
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
    setError('')
    const result = await verifyCode(email, code)
    if (result.success) {
      onClose()
    } else {
      setError(result.error || '验证失败')
    }
  }

  // 登录态过期等系统提示优先于本地输入错误
  const emailStepError = authError || error

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={onClose} />
      <div className="relative bg-white dark:bg-surface-800 rounded-2xl border border-gray-200 dark:border-white/[0.06] shadow-2xl w-full max-w-sm flex flex-col">
        <div className="flex items-center justify-between p-5 border-b border-gray-200 dark:border-white/[0.04]">
          <div className="flex items-center gap-2">
            <Mail size={16} className="text-amber-glow" />
            <h2 className="text-gray-800 dark:text-white/85 font-semibold text-sm">
              {step === 'email' ? '邮箱登录' : '输入验证码'}
            </h2>
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded-lg hover:bg-gray-100 dark:hover:bg-white/[0.06] text-gray-400 dark:text-white/25 transition-colors"
          >
            <X size={16} />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {step === 'email' ? (
            <>
              <p className="text-gray-500 dark:text-white/40 text-xs leading-relaxed">
                登录后对话将云端保存，支持跨设备同步
              </p>
              <div>
                <label className="block text-xs text-gray-500 dark:text-white/40 mb-1.5">邮箱地址</label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && email && handleSendCode()}
                  placeholder="you@example.com"
                  className="w-full px-3 py-2 rounded-lg bg-gray-50 dark:bg-white/[0.03] border border-gray-200 dark:border-white/[0.06] text-sm text-gray-800 dark:text-white/85 placeholder-gray-400 dark:placeholder-white/20 focus:outline-none focus:border-amber-glow/40 transition-colors"
                  autoFocus
                />
              </div>
              {emailStepError && (
                <p className="text-red-500 text-xs leading-relaxed">{emailStepError}</p>
              )}
              <button
                onClick={handleSendCode}
                disabled={sendCodeLoading || !email}
                className="w-full py-2 rounded-lg bg-amber-glow/15 border border-amber-glow/30 text-amber-soft text-sm font-medium hover:bg-amber-glow/25 transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
              >
                {sendCodeLoading && <Loader2 size={14} className="animate-spin" />}
                发送验证码
              </button>
            </>
          ) : (
            <>
              <p className="text-gray-500 dark:text-white/40 text-xs leading-relaxed">
                验证码已发送至 <span className="text-gray-700 dark:text-white/60">{email}</span>
              </p>
              <div>
                <label className="block text-xs text-gray-500 dark:text-white/40 mb-1.5">6 位验证码</label>
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  value={code}
                  onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
                  onKeyDown={(e) => e.key === 'Enter' && code.length === 6 && handleVerify()}
                  placeholder="000000"
                  className="w-full px-3 py-2 rounded-lg bg-gray-50 dark:bg-white/[0.03] border border-gray-200 dark:border-white/[0.06] text-sm text-gray-800 dark:text-white/85 placeholder-gray-400 dark:placeholder-white/20 focus:outline-none focus:border-amber-glow/40 tracking-widest text-center font-mono transition-colors"
                  autoFocus
                />
              </div>
              {error && <p className="text-red-500 text-xs">{error}</p>}
              <button
                onClick={handleVerify}
                disabled={loading || code.length !== 6}
                className="w-full py-2 rounded-lg bg-amber-glow/15 border border-amber-glow/30 text-amber-soft text-sm font-medium hover:bg-amber-glow/25 transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
              >
                {loading ? <Loader2 size={14} className="animate-spin" /> : <KeyRound size={14} />}
                登录
              </button>
              <button
                onClick={handleSendCode}
                disabled={countdown > 0 || sendCodeLoading}
                className="w-full text-xs text-gray-400 dark:text-white/30 hover:text-gray-600 dark:hover:text-white/50 transition-colors disabled:opacity-50"
              >
                {countdown > 0 ? `重新发送 (${countdown}s)` : '重新发送验证码'}
              </button>
              <button
                onClick={() => {
                  setStep('email')
                  setError('')
                }}
                className="w-full text-xs text-gray-400 dark:text-white/30 hover:text-gray-600 dark:hover:text-white/50 transition-colors"
              >
                ← 换个邮箱
              </button>
            </>
          )}
        </div>

        <div className="p-4 border-t border-gray-200 dark:border-white/[0.04] text-center">
          <p className="text-gray-400 dark:text-white/15 text-[10px]">
            登录即同意将对话保存到云端 · 可随时退出登录
          </p>
        </div>
      </div>
    </div>
  )
}
