import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { Menu, Send, Trash2, Users, X } from 'lucide-react'
import { useGroupStore } from '../store/groupStore'
import { useChatStore } from '../store/chatStore'
import { skillAvatars } from '../utils/skillAvatars'

const MessageBubble = lazy(() => import('./MessageBubble').then((m) => ({ default: m.MessageBubble })))

export function GroupChatArea({ onMenuClick }: { onMenuClick: () => void }) {
  const group = useGroupStore((state) => state.activeGroup)
  const isLoading = useGroupStore((state) => state.isLoading)
  const error = useGroupStore((state) => state.error)
  const sendMessage = useGroupStore((state) => state.sendMessage)
  const deleteGroup = useGroupStore((state) => state.deleteGroup)
  const closeGroup = useGroupStore((state) => state.closeGroup)
  const clearError = useGroupStore((state) => state.clearError)
  const skills = useChatStore((state) => state.skills)
  const scrollRef = useRef<HTMLDivElement>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const [input, setInput] = useState('')
  const [voiceEnabled, setVoiceEnabled] = useState(false)
  const members = useMemo(() => group?.memberSkillIds.map((id) => skills.find((skill) => skill.id === id)).filter(Boolean) || [], [group, skills])

  useEffect(() => {
    let active = true
    const loadVoiceStatus = () => void fetch('/api/tts/status').then((response) => response.ok ? response.json() : { enabled: false }).then((data) => {
      if (active) setVoiceEnabled(data.enabled === true)
    }).catch(() => {
      if (active) setVoiceEnabled(false)
    })
    loadVoiceStatus()
    const timer = window.setInterval(loadVoiceStatus, 10_000)
    return () => { active = false; window.clearInterval(timer) }
  }, [])

  useEffect(() => {
    const el = scrollRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [group?.messages])

  useEffect(() => {
    const textarea = textareaRef.current
    if (!textarea) return
    textarea.style.height = 'auto'
    textarea.style.height = `${Math.min(textarea.scrollHeight, 100)}px`
  }, [input])

  const scrollToBottom = () => {
    requestAnimationFrame(() => {
      const el = scrollRef.current
      if (el) el.scrollTop = el.scrollHeight
    })
  }

  if (!group) return null

  return (
    <main className="flex-1 flex flex-col min-w-0 min-h-0">
      <header className="flex-shrink-0 h-12 flex items-center px-4 md:px-6 border-b border-gray-200 dark:border-white/[0.04] bg-white/70 dark:bg-surface-900/70 backdrop-blur-xl">
        <button onClick={onMenuClick} className="p-1.5 -ml-1 mr-2 rounded-lg text-gray-400 md:hidden"><Menu size={17} /></button>
        <Users size={15} className="text-amber-soft mr-2" />
        <span className="text-gray-700 dark:text-white/75 text-[13px] font-medium truncate">{group.title}</span>
        <div className="ml-3 flex -space-x-1.5">
          {members.map((member: any) => <img key={member.id} src={skillAvatars[member.id]} alt={member.name} title={member.name} className="w-5 h-5 rounded-full object-cover border border-white dark:border-surface-900" />)}
        </div>
        <div className="ml-auto flex items-center gap-1">
          <button onClick={closeGroup} title="返回私聊" className="p-1.5 rounded-lg text-gray-400 hover:bg-gray-100 dark:text-white/30 dark:hover:bg-white/[0.06]"><X size={16} /></button>
          <button onClick={() => { if (window.confirm(`删除“${group.title}”吗？`)) deleteGroup(group.id) }} title="删除群聊" className="p-1.5 rounded-lg text-gray-400 hover:text-red-500 hover:bg-red-500/10 dark:text-white/30"><Trash2 size={16} /></button>
        </div>
      </header>
      <div ref={scrollRef} className="flex-1 overflow-y-auto px-3 md:px-4 py-5">
        <div className="max-w-3xl mx-auto space-y-3 md:space-y-4">
          {group.messages.length === 0 && <div className="py-16 text-center text-sm text-gray-400 dark:text-white/25">向群里的角色说点什么吧</div>}
          <Suspense fallback={<div className="h-12" />}>
            {group.messages.map((message, index) => {
              const skill = message.skillId ? skills.find((item) => item.id === message.skillId) : undefined
              return <div key={message.id}>
                {message.role === 'assistant' && <p className="mb-1 ml-9 text-[11px] text-gray-400 dark:text-white/30">{skill?.name || '角色'}</p>}
                <MessageBubble role={message.role} content={message.content} isLast={index === group.messages.length - 1} isStreaming={isLoading && index === group.messages.length - 1 && message.role === 'assistant'} avatar={message.skillId ? skillAvatars[message.skillId] : undefined} skillId={message.skillId} autoPlay={index === group.messages.length - 1 && message.role === 'assistant'} voiceEnabled={voiceEnabled} />
              </div>
            })}
          </Suspense>
          {error && <div className="flex items-center justify-between gap-2 rounded-lg border border-red-300/60 bg-red-50 px-3 py-2 text-xs text-red-600 dark:border-red-500/30 dark:bg-red-950/30 dark:text-red-300"><span>{error}</span><button onClick={clearError}><X size={14} /></button></div>}
        </div>
      </div>
      <div className="flex-shrink-0 border-t border-gray-200 dark:border-white/[0.04] bg-white/80 dark:bg-surface-900/80 p-3 md:p-4" style={{ paddingBottom: 'calc(env(safe-area-inset-bottom, 0px) + 0.75rem)' }}>
        <div className="max-w-3xl mx-auto flex items-end gap-2 rounded-2xl border border-gray-200 bg-gray-100 p-2 dark:border-white/[0.08] dark:bg-surface-700/40">
          <textarea ref={textareaRef} value={input} onChange={(event) => setInput(event.target.value)} onFocus={scrollToBottom} onKeyDown={(event) => { if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); sendMessage(input); setInput('') } }} disabled={isLoading} placeholder="发送给群里的角色..." rows={1} className="max-h-[100px] flex-1 resize-none bg-transparent px-3 py-2 text-sm outline-none dark:text-white/90" />
          <button onClick={() => { sendMessage(input); setInput('') }} disabled={!input.trim() || isLoading} title="发送" className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-glow/15 text-amber-glow disabled:opacity-40"><Send size={16} /></button>
        </div>
      </div>
    </main>
  )
}
