import { useEffect, useState } from 'react'
import { Check, Loader2, Shield, X } from 'lucide-react'
import { authHeaders } from '../store/authStore'

interface Props { onClose: () => void }
type Settings = { longTermMemoryEnabled: boolean; autoExtractionEnabled: boolean; rollingSummaryEnabled: boolean; groupMemoryEnabled: boolean; diaryEnabled: boolean; proactiveMessagingEnabled: boolean }

export function PrivacyCenterModal({ onClose }: Props) {
  const [settings, setSettings] = useState<Settings | null>(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState('')

  useEffect(() => {
    fetch('/api/privacy/settings', { headers: authHeaders() })
      .then((response) => response.json())
      .then((data) => setSettings(data))
      .catch(() => setMessage('隐私设置加载失败'))
      .finally(() => setLoading(false))
  }, [])

  const update = async (key: keyof Settings, value: boolean) => {
    if (!settings || saving) return
    const next = { ...settings, [key]: value }
    setSettings(next)
    setSaving(true)
    setMessage('')
    try {
      const response = await fetch('/api/privacy/settings', { method: 'PUT', headers: { ...authHeaders(), 'Content-Type': 'application/json' }, body: JSON.stringify({ [key]: value }) })
      if (!response.ok) throw new Error('保存失败')
      window.dispatchEvent(new CustomEvent('privacy-settings-changed'))
      setMessage('设置已保存')
    } catch { setSettings(settings); setMessage('保存失败，请稍后再试') } finally { setSaving(false) }
  }

  return <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
    <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={onClose} />
    <section className="relative w-full max-w-lg rounded-xl border border-gray-200 bg-white shadow-2xl dark:border-white/[0.08] dark:bg-surface-800">
      <header className="flex items-center justify-between border-b border-gray-200 px-5 py-4 dark:border-white/[0.06]"><div className="flex items-center gap-2"><Shield size={17} className="text-amber-soft" /><h2 className="text-sm font-medium text-gray-800 dark:text-white/85">隐私与记忆</h2></div><button onClick={onClose} className="rounded-md p-1.5 text-gray-400 hover:bg-gray-100 dark:hover:bg-white/[0.06]"><X size={16} /></button></header>
      <div className="space-y-3 p-5">
        {loading ? <div className="flex justify-center py-8"><Loader2 size={18} className="animate-spin text-amber-soft" /></div> : settings && (Object.entries({ longTermMemoryEnabled: '长期记忆', autoExtractionEnabled: '自动整理记忆', rollingSummaryEnabled: '滚动对话摘要', groupMemoryEnabled: '群聊记忆', diaryEnabled: '角色日记', proactiveMessagingEnabled: '主动搭话' }) as Array<[keyof Settings, string]>).map(([key, label]) => <label key={key} className="flex items-center justify-between rounded-lg border border-gray-200 p-3 dark:border-white/[0.06]"><span className="text-xs text-gray-700 dark:text-white/70">{label}</span><button type="button" onClick={() => update(key, !settings[key])} className={`flex h-6 w-11 items-center rounded-full p-1 transition-colors ${settings[key] ? 'justify-end bg-amber-glow' : 'justify-start bg-gray-300 dark:bg-white/15'}`}><span className="h-4 w-4 rounded-full bg-white shadow-sm" /></button></label>)}
        {message && <p className="flex items-center gap-1 text-xs text-amber-600"><Check size={13} />{message}</p>}
        <p className="pt-2 text-[11px] leading-relaxed text-gray-400 dark:text-white/35">关闭主动搭话后，角色不会在你暂时沉默时主动发送消息；关闭长期记忆后，新的对话不会继续自动提取长期信息；关闭滚动对话摘要会删除已有摘要。其他已有数据不会自动删除。</p>
      </div>
    </section>
  </div>
}
