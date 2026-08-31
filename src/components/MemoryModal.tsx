import { useEffect, useState } from 'react'
import { BookHeart, CalendarDays, HeartHandshake, Loader2, RefreshCw, ScrollText, Trash2, X } from 'lucide-react'
import { getAuthToken } from '../store/authStore'

interface Memory {
  id: string
  content: string
  createdAt: number
  updatedAt: number
}

interface Props {
  isOpen: boolean
  skillId: string
  skillName: string
  onClose: () => void
}

interface RelationshipState {
  stage: string
  stageDescription: string
  updatedAt: number
  lastChange?: { reason: string; timestamp: number }
}

export function MemoryModal({ isOpen, skillId, skillName, onClose }: Props) {
  const [memories, setMemories] = useState<Memory[]>([])
  const [loading, setLoading] = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState('')
  const [tab, setTab] = useState<'relationship' | 'memories' | 'timeline' | 'diaries'>('relationship')
  const [timeline, setTimeline] = useState<any[]>([])
  const [diaries, setDiaries] = useState<any[]>([])
  const [writingDiary, setWritingDiary] = useState(false)
  const [relationship, setRelationship] = useState<RelationshipState | null>(null)

  useEffect(() => {
    if (!isOpen) return
    const token = getAuthToken()
    if (!token) return
    let cancelled = false
    setLoading(true)
    setError('')
    fetch(`/api/memories/${encodeURIComponent(skillId)}`, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then(async (res) => {
        if (!res.ok) throw new Error('读取回忆失败')
        return res.json()
      })
      .then((data) => {
        if (!cancelled) setMemories(Array.isArray(data.memories) ? data.memories : [])
      })
      .catch(() => {
        if (!cancelled) setError('暂时无法读取回忆')
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => { cancelled = true }
  }, [isOpen, skillId])

  useEffect(() => {
    if (!isOpen || tab === 'memories') return
    const token = getAuthToken()
    if (!token) return
    const endpoint = tab === 'relationship' ? '' : tab === 'timeline' ? '/timeline' : '/diaries'
    fetch(`/api/relationship/${encodeURIComponent(skillId)}${endpoint}`, { headers: { Authorization: `Bearer ${token}` } })
      .then((res) => res.ok ? res.json() : Promise.reject())
      .then((data) => tab === 'relationship' ? setRelationship(data.relationship || null) : tab === 'timeline' ? setTimeline(data.events || []) : setDiaries(data.entries || []))
      .catch(() => setError('暂时无法读取内容'))
  }, [isOpen, skillId, tab])

  if (!isOpen) return null

  const refresh = async () => {
    const token = getAuthToken()
    if (!token || refreshing) return
    setRefreshing(true)
    setError('')
    try {
      const res = await fetch(`/api/memories/${encodeURIComponent(skillId)}/refresh`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || '整理回忆失败')
      setMemories(Array.isArray(data.memories) ? data.memories : [])
    } catch (err) {
      setError(err instanceof Error ? err.message : '整理回忆失败')
    } finally {
      setRefreshing(false)
    }
  }

  const remove = async (memoryId: string) => {
    const token = getAuthToken()
    if (!token) return
    try {
      const res = await fetch(`/api/memories/${encodeURIComponent(skillId)}/${encodeURIComponent(memoryId)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      })
      if (!res.ok) throw new Error('删除失败')
      setMemories((items) => items.filter((memory) => memory.id !== memoryId))
    } catch {
      setError('删除失败，请稍后重试')
    }
  }

  const writeDiary = async () => {
    const token = getAuthToken()
    if (!token || writingDiary) return
    setWritingDiary(true)
    setError('')
    try {
      const res = await fetch(`/api/relationship/${encodeURIComponent(skillId)}/diaries`, { method: 'POST', headers: { Authorization: `Bearer ${token}` } })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || '写日记失败')
      setDiaries((items) => [data.entry, ...items])
    } catch (err) {
      setError(err instanceof Error ? err.message : '写日记失败')
    } finally {
      setWritingDiary(false)
    }
  }

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center px-3">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={onClose} />
      <section className="relative w-full max-w-lg max-h-[80vh] overflow-hidden rounded-xl border border-gray-200 dark:border-white/[0.08] bg-white dark:bg-surface-800 shadow-2xl">
        <header className="flex items-center justify-between border-b border-gray-200 dark:border-white/[0.06] px-5 py-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <BookHeart size={17} className="text-amber-soft" />
            <div className="min-w-0">
              <h2 className="text-sm font-medium text-gray-800 dark:text-white/85">你们之间</h2>
              <p className="truncate text-[11px] text-gray-400 dark:text-white/30">{skillName} 会在合适的时候记得这些事</p>
            </div>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-md text-gray-400 hover:bg-gray-100 hover:text-gray-600 dark:text-white/30 dark:hover:bg-white/[0.06] dark:hover:text-white/70">
            <X size={16} />
          </button>
        </header>
        <div className="flex gap-1 border-b border-gray-200 dark:border-white/[0.06] px-4 pt-2">
          {([['relationship', '关系', HeartHandshake], ['memories', '回忆', BookHeart], ['timeline', '时间线', CalendarDays], ['diaries', '日记', ScrollText]] as const).map(([id, label, Icon]) => (
            <button key={id} onClick={() => setTab(id)} className={`inline-flex items-center gap-1.5 px-2.5 py-2 text-[11px] ${tab === id ? 'border-b border-amber-glow text-amber-600 dark:text-amber-soft' : 'text-gray-400 dark:text-white/30'}`}><Icon size={12} />{label}</button>
          ))}
        </div>
        <div className="max-h-[calc(80vh-136px)] overflow-y-auto p-4 space-y-2">
          {tab === 'relationship' ? relationship ? (
            <div className="py-8 text-center">
              <HeartHandshake size={28} className="mx-auto mb-4 text-rose-400" />
              <p className="text-lg font-medium text-gray-800 dark:text-white/85">{relationship.stage}</p>
              <p className="mx-auto mt-3 max-w-xs text-[13px] leading-relaxed text-gray-500 dark:text-white/45">{relationship.stageDescription}</p>
              {relationship.lastChange?.reason && <p className="mt-6 text-[11px] text-gray-400 dark:text-white/25">最近的变化：{relationship.lastChange.reason}</p>}
              <p className="mt-2 text-[10px] text-gray-300 dark:text-white/15">关系会随着真实互动慢慢改变</p>
            </div>
          ) : <div className="flex justify-center py-12"><Loader2 size={20} className="animate-spin text-rose-400" /></div> : tab === 'memories' && loading ? (
            <div className="flex justify-center py-12"><Loader2 size={20} className="animate-spin text-amber-soft" /></div>
          ) : tab === 'memories' && memories.length > 0 ? memories.map((memory) => (
            <article key={memory.id} className="group flex items-start gap-3 rounded-lg border border-gray-200 dark:border-white/[0.05] bg-gray-50 dark:bg-white/[0.025] px-3.5 py-3">
              <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-amber-glow/70" />
              <p className="flex-1 text-[13px] leading-relaxed text-gray-600 dark:text-white/65">{memory.content}</p>
              <button onClick={() => remove(memory.id)} title="忘记这条回忆" className="shrink-0 p-1 text-gray-300 opacity-100 hover:text-red-400 dark:text-white/20 md:opacity-0 md:group-hover:opacity-100">
                <Trash2 size={13} />
              </button>
            </article>
          )) : tab === 'memories' ? (
            <div className="py-10 text-center">
              <BookHeart size={24} className="mx-auto mb-3 text-gray-300 dark:text-white/15" />
              <p className="text-[13px] text-gray-500 dark:text-white/40">还没有可保存的共同回忆</p>
              <p className="mt-1 text-[11px] text-gray-400 dark:text-white/25">继续聊几轮，或手动整理最近的对话</p>
            </div>
          ) : tab === 'timeline' ? timeline.length > 0 ? timeline.map((event) => (
            <article key={event.id} className="flex gap-3 border-l border-amber-glow/30 pl-3 py-2"><div><p className="text-[12px] text-gray-600 dark:text-white/65">{event.content}</p><p className="mt-1 text-[10px] text-gray-400 dark:text-white/25">{new Date(event.timestamp).toLocaleDateString()}</p></div></article>
          )) : <p className="py-10 text-center text-[12px] text-gray-400 dark:text-white/30">还没有关系事件</p> : diaries.length > 0 ? diaries.map((entry) => (
            <article key={entry.id} className="rounded-lg border border-gray-200 dark:border-white/[0.05] p-3"><p className="whitespace-pre-wrap text-[13px] leading-relaxed text-gray-600 dark:text-white/65">{entry.content}</p><p className="mt-2 text-[10px] text-gray-400 dark:text-white/25">{new Date(entry.createdAt).toLocaleString()}</p></article>
          )) : <p className="py-10 text-center text-[12px] text-gray-400 dark:text-white/30">还没有角色日记</p>}
          {error && <p className="px-1 text-[11px] text-red-500">{error}</p>}
        </div>
        <footer className="flex justify-end border-t border-gray-200 dark:border-white/[0.06] px-4 py-3">
          {tab === 'memories' ? <button onClick={refresh} disabled={loading || refreshing} className="inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-[11px] text-amber-600 hover:bg-amber-500/10 disabled:opacity-50 dark:text-amber-soft">{refreshing ? <Loader2 size={13} className="animate-spin" /> : <RefreshCw size={13} />}整理最近对话</button> : tab === 'diaries' ? <button onClick={writeDiary} disabled={writingDiary} className="inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-[11px] text-amber-600 hover:bg-amber-500/10 disabled:opacity-50 dark:text-amber-soft">{writingDiary ? <Loader2 size={13} className="animate-spin" /> : <ScrollText size={13} />}写一篇日记</button> : null}
        </footer>
      </section>
    </div>
  )
}
