import { FormEvent, useState } from 'react'
import { Lightbulb, Loader2, Send, X } from 'lucide-react'
import { getAuthToken } from '../store/authStore'

interface Props {
  isOpen: boolean
  onClose: () => void
}

const categories = [
  { value: 'bug', label: '问题反馈' },
  { value: 'suggestion', label: '功能建议' },
  { value: 'character', label: '角色反馈' },
  { value: 'other', label: '其他' },
]

export function FeedbackModal({ isOpen, onClose }: Props) {
  const [category, setCategory] = useState('bug')
  const [content, setContent] = useState('')
  const [loading, setLoading] = useState(false)
  const [message, setMessage] = useState('')

  if (!isOpen) return null

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (loading) return
    setLoading(true)
    setMessage('')
    try {
      const response = await fetch('/api/feedback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${getAuthToken()}` },
        body: JSON.stringify({ category, content: content.trim() }),
      })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(data.error || '提交失败')
      setContent('')
      setMessage('反馈已提交，感谢你的帮助。')
    } catch (error) {
      setMessage(error instanceof Error ? error.message : '提交失败，请稍后再试')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center px-3">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={onClose} />
      <form onSubmit={submit} className="relative w-full max-w-lg overflow-hidden rounded-xl border border-gray-200 bg-white shadow-2xl dark:border-white/[0.08] dark:bg-surface-800">
        <header className="flex items-center justify-between border-b border-gray-200 px-5 py-4 dark:border-white/[0.06]">
          <div className="flex items-center gap-2.5"><Lightbulb size={17} className="text-amber-soft" /><div><h2 className="text-sm font-medium text-gray-800 dark:text-white/85">提交反馈</h2><p className="mt-0.5 text-[11px] text-gray-400 dark:text-white/30">问题、建议与角色体验都会送达管理员控制台</p></div></div>
          <button type="button" onClick={onClose} className="rounded-md p-1.5 text-gray-400 hover:bg-gray-100 hover:text-gray-600 dark:text-white/30 dark:hover:bg-white/[0.06] dark:hover:text-white/70"><X size={16} /></button>
        </header>
        <div className="space-y-4 p-5">
          <label className="block"><span className="mb-1.5 block text-[11px] text-gray-500 dark:text-white/45">反馈分类</span><select value={category} onChange={(event) => setCategory(event.target.value)} className="w-full rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-xs outline-none focus:border-amber-glow/50 dark:border-white/10 dark:bg-surface-900 dark:text-white/80">{categories.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}</select></label>
          <label className="block"><span className="mb-1.5 block text-[11px] text-gray-500 dark:text-white/45">具体说明</span><textarea value={content} onChange={(event) => { setContent(event.target.value); setMessage('') }} minLength={20} maxLength={2000} rows={7} placeholder="请尽量描述发生了什么、你的期待或复现步骤…" className="w-full resize-none rounded-lg border border-gray-200 bg-gray-50 px-3 py-2.5 text-sm leading-relaxed outline-none focus:border-amber-glow/50 dark:border-white/10 dark:bg-surface-900 dark:text-white/85" /><span className="mt-1 block text-right text-[10px] text-gray-400 dark:text-white/25">{content.trim().length}/2000，至少 20 字</span></label>
          {message && <p className={message.startsWith('反馈已') ? 'text-xs text-emerald-500' : 'text-xs text-red-500'}>{message}</p>}
        </div>
        <footer className="flex justify-end border-t border-gray-200 px-4 py-3 dark:border-white/[0.06]"><button disabled={loading || content.trim().length < 20} className="inline-flex items-center gap-1.5 rounded-lg border border-amber-glow/30 bg-amber-glow/10 px-3 py-2 text-xs text-amber-700 hover:bg-amber-glow/20 disabled:opacity-50 dark:text-amber-soft">{loading ? <Loader2 size={13} className="animate-spin" /> : <Send size={13} />}{loading ? '提交中...' : '提交反馈'}</button></footer>
      </form>
    </div>
  )
}
