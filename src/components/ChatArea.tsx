import { useChatStore } from '../store/chatStore'
import { getAuthToken } from '../store/authStore'
import { Fragment, lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { ChatInput } from './ChatInput'
import { WelcomeScreen } from './WelcomeScreen'
import { AnnouncementBanner } from './AnnouncementBanner'
import { MemoryModal } from './MemoryModal'
import { getMoodConfig } from '../utils/moodConfig'
import { Menu, RefreshCw, AlertCircle, RotateCw, X, BookHeart, House, Loader2, AlignJustify } from 'lucide-react'
import { SharedRoomModal } from './SharedRoomModal'
import { skillAvatars } from '../utils/skillAvatars'

// 按需加载：MessageBubble 引入了 ReactMarkdown（markdown chunk 约 36KB gzip）
// 改为 lazy 后，首屏进入时不会立即下载，等到首次有消息需要渲染时才加载
const MessageBubble = lazy(() =>
  import('./MessageBubble').then((m) => ({ default: m.MessageBubble })),
)

interface Props {
  onMenuClick: () => void
}

const accentMap: Record<string, string> = {
  cyrene: 'bg-pink-400',
  xiadie: 'bg-purple-400',
  firefly: 'bg-orange-400',
  march7th: 'bg-cyan-400',
  kafuka: 'bg-violet-400',
  sunday: 'bg-amber-400',
  baie: 'bg-amber-400',
  danheng: 'bg-emerald-400',
  anaxa: 'bg-teal-400',
  himeko: 'bg-red-400',
}

const typingMessages: Record<string, string> = {
  cyrene: '昔涟正在轻轻回想……',
  xiadie: '遐蝶正在整理思绪……',
  firefly: '流萤正认真地望着你……',
  march7th: '三月七正在翻找合适的回答……',
  kafuka: '卡芙卡正在斟酌措辞……',
  sunday: '星期日正在思考该如何回应……',
  baie: '白厄正在沉思……',
  danheng: '丹恒正在查阅记录……',
  anaxa: '那刻夏正在整理证据与推演……',
  himeko: '姬子正在从容地思考……',
}

function shouldShowTimeDivider(previousTimestamp: number | undefined, timestamp: number): boolean {
  if (!previousTimestamp) return true
  const previous = new Date(previousTimestamp)
  const current = new Date(timestamp)
  return previous.toDateString() !== current.toDateString() || timestamp - previousTimestamp >= 4 * 60 * 60 * 1000
}

function formatTimeDivider(timestamp: number): string {
  const date = new Date(timestamp)
  const today = new Date()
  const isToday = date.toDateString() === today.toDateString()
  const time = date.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false })
  return isToday ? `今天 ${time}` : `${date.toLocaleDateString('zh-CN', { month: 'long', day: 'numeric', weekday: 'short' })} ${time}`
}

export function ChatArea({ onMenuClick }: Props) {
  // 拆分订阅：流式时只有 messages 频繁变化，其他字段稳定
  // 避免 isLoading/hasStarted 等稳定状态变化时连带重渲染整个树
  const messages = useChatStore((s) => s.messages)
  const isLoading = useChatStore((s) => s.isLoading)
  const isHistoryLoading = useChatStore((s) => s.isHistoryLoading)
  const historyLoadError = useChatStore((s) => s.historyLoadError)
  const hasStarted = useChatStore((s) => s.hasStarted)
  const hasRequestedGreeting = useChatStore((s) => s.hasRequestedGreeting)
  const activeSkillId = useChatStore((s) => s.activeSkillId)
  const skills = useChatStore((s) => s.skills)
  const regenerate = useChatStore((s) => s.regenerate)
  const lastError = useChatStore((s) => s.lastError)
  const retryLastMessage = useChatStore((s) => s.retryLastMessage)
  const clearError = useChatStore((s) => s.clearError)
  const currentMood = useChatStore((s) => s.currentMood)
  const requestProactive = useChatStore((s) => s.requestProactive)
  const requestGreeting = useChatStore((s) => s.requestGreeting)
  const sceneId = useChatStore((s) => s.sceneId)

  const lastMsg = messages[messages.length - 1]
  const canRegenerate = !isLoading && hasStarted && lastMsg?.role === 'assistant' && lastMsg?.content
  const scrollRef = useRef<HTMLDivElement>(null)
  const [queuePos, setQueuePos] = useState(0)
  const [memoryOpen, setMemoryOpen] = useState(false)
  const [roomOpen, setRoomOpen] = useState(false)
  const [voiceEnabled, setVoiceEnabled] = useState(false)
  const [proactiveMessagingEnabled, setProactiveMessagingEnabled] = useState(true)
  const [fullResponse, setFullResponse] = useState(() => localStorage.getItem('full-response-enabled') === 'true')
  const isNearBottomRef = useRef(true)
  const prevLenRef = useRef(0)

  useEffect(() => {
    let active = true
    const loadProactiveSetting = () => void fetch('/api/privacy/settings', { headers: { Authorization: `Bearer ${getAuthToken()}` } })
      .then((response) => response.ok ? response.json() : null)
      .then((data) => { if (active && data) setProactiveMessagingEnabled(data.proactiveMessagingEnabled !== false) })
      .catch(() => {})
    const loadVoiceStatus = () => void fetch('/api/tts/status').then((response) => response.ok ? response.json() : { enabled: false }).then((data) => {
      if (active) setVoiceEnabled(data.enabled === true)
    }).catch(() => {
      if (active) setVoiceEnabled(false)
    })
    if (getAuthToken()) loadProactiveSetting()
    loadVoiceStatus()
    const onPrivacySettingsChanged = () => { if (getAuthToken()) loadProactiveSetting() }
    window.addEventListener('privacy-settings-changed', onPrivacySettingsChanged)
    const timer = window.setInterval(loadVoiceStatus, 10_000)
    return () => { active = false; window.clearInterval(timer); window.removeEventListener('privacy-settings-changed', onPrivacySettingsChanged) }
  }, [])

  // 智能滚动：仅当用户已在底部时自动滚动，翻看历史时不强制拉回
  useEffect(() => {
    const el = scrollRef.current
    if (!el) return
    const threshold = 80
    isNearBottomRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < threshold
  }, [])

  useEffect(() => {
    const el = scrollRef.current
    if (!el) return
    const curLen = messages.length
    // 历史加载场景：messages 从 0 突变到多条（loadCloudConversation 一次性塞入历史）
    // 此时强制滚到底，并用多重 RAF 兜底 markdown 异步渲染导致的 scrollHeight 不准
    const isHistoryLoad = prevLenRef.current === 0 && curLen > 1
    const scrollToBottom = () => { el.scrollTop = el.scrollHeight }
    if (isHistoryLoad) {
      scrollToBottom()
      const raf1 = requestAnimationFrame(scrollToBottom)
      const raf2 = requestAnimationFrame(() => requestAnimationFrame(scrollToBottom))
      const timer = setTimeout(scrollToBottom, 80)
      prevLenRef.current = curLen
      return () => {
        cancelAnimationFrame(raf1)
        cancelAnimationFrame(raf2)
        clearTimeout(timer)
      }
    }
    if (isNearBottomRef.current) {
      scrollToBottom()
    }
    prevLenRef.current = curLen
  }, [messages])

  useEffect(() => {
    const scrollToBottom = () => {
      const el = scrollRef.current
      if (!el) return
      requestAnimationFrame(() => { el.scrollTop = el.scrollHeight })
    }
    window.addEventListener('chat-input-focus', scrollToBottom)
    window.visualViewport?.addEventListener('resize', scrollToBottom)
    return () => {
      window.removeEventListener('chat-input-focus', scrollToBottom)
      window.visualViewport?.removeEventListener('resize', scrollToBottom)
    }
  }, [])

  // 用户手动滚动时更新 isNearBottom
  const handleScroll = () => {
    const el = scrollRef.current
    if (!el) return
    const threshold = 80
    isNearBottomRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < threshold
  }

  useEffect(() => {
    if (!isLoading) { setQueuePos(0); return }
    const poll = setInterval(async () => {
      try {
        const res = await fetch('/api/status')
        const data = await res.json()
        setQueuePos(data.queueLength || 0)
      } catch { /* ignore */ }
    }, 3000)
    return () => clearInterval(poll)
  }, [isLoading])

  // AI 主动搭话：角色回复后，登录用户 60 秒未继续回复时触发
  // 后端限频每用户每角色每小时 1 次，前端计时器在 messages/isLoading 变化时自动重置
  useEffect(() => {
    if (!activeSkillId || !getAuthToken() || !proactiveMessagingEnabled || !hasStarted || isLoading) return
    if (messages.length === 0) return
    const last = messages[messages.length - 1]
    if (!last || last.role !== 'assistant' || last.proactive) return
    const timer = setTimeout(() => {
      requestProactive()
    }, 60_000)
    return () => clearTimeout(timer)
  }, [messages, isLoading, hasStarted, activeSkillId, requestProactive, proactiveMessagingEnabled])

  useEffect(() => {
    if (!activeSkillId || hasStarted || isLoading || isHistoryLoading || historyLoadError || hasRequestedGreeting || messages.length > 0) return
    const timer = setTimeout(() => requestGreeting(), 200)
    return () => clearTimeout(timer)
  }, [activeSkillId, hasStarted, hasRequestedGreeting, historyLoadError, isHistoryLoading, isLoading, messages.length, requestGreeting])

  const activeSkill = useMemo(
    () => skills.find((s) => s.id === activeSkillId),
    [skills, activeSkillId],
  )
  const typingMessage = typingMessages[activeSkillId] || `${activeSkill?.name || '角色'}正在组织回复……`
  const toggleFullResponse = () => {
    setFullResponse((enabled) => {
      const next = !enabled
      localStorage.setItem('full-response-enabled', String(next))
      return next
    })
  }

  return (
    <main className="flex-1 flex flex-col relative min-w-0 min-h-0">
      <header
        className="flex-shrink-0 h-12 flex items-center px-4 md:px-6 border-b border-gray-200 dark:border-white/[0.04] bg-white/70 dark:bg-surface-900/70 backdrop-blur-xl"
        style={{ paddingTop: 'env(safe-area-inset-top, 0px)' }}
      >
        <button
          onClick={onMenuClick}
          className="p-1.5 -ml-1 mr-2 rounded-lg hover:bg-gray-200 dark:hover:bg-white/10 transition-colors text-gray-400 hover:text-gray-600 dark:text-white/40 dark:hover:text-white/60 md:hidden"
        >
          <Menu size={17} />
        </button>
        <div className="flex items-center gap-2.5">
          <div className={`w-1.5 h-1.5 rounded-full ${activeSkill ? accentMap[activeSkill.id] || 'bg-gray-300 dark:bg-white/20' : 'bg-gray-300 dark:bg-white/20'} ${activeSkill ? 'animate-pulse' : ''}`} />
          <span className="text-gray-500 dark:text-white/35 text-[13px] font-body truncate">
            {activeSkill ? activeSkill.name : '选择技能'}
          </span>
          {currentMood && (
            <span className="flex items-center gap-1 ml-1 px-1.5 py-0.5 rounded-full bg-gray-100 dark:bg-white/[0.04]">
              <span
                className={`w-1 h-1 rounded-full ${getMoodConfig(currentMood.mood).dot}`}
                style={{ opacity: 0.4 + currentMood.intensity * 0.6 }}
              />
              <span className={`text-[10px] ${getMoodConfig(currentMood.mood).text}`} style={{ opacity: 0.7 + currentMood.intensity * 0.3 }}>
                {getMoodConfig(currentMood.mood).label}
              </span>
            </span>
          )}
        </div>
        <div className="ml-auto flex items-center gap-1">
          <button
            onClick={toggleFullResponse}
            title={fullResponse ? '关闭整段回复' : '开启整段回复'}
            aria-pressed={fullResponse}
            className={`p-1.5 rounded-lg transition-colors ${fullResponse ? 'text-amber-600 bg-amber-100 dark:text-amber-soft dark:bg-amber-500/10' : 'text-gray-400 hover:bg-gray-100 hover:text-gray-600 dark:text-white/30 dark:hover:bg-white/[0.06] dark:hover:text-white/60'}`}
          >
            <AlignJustify size={16} />
          </button>
          {getAuthToken() && activeSkill && (
            <>
              <button onClick={() => setRoomOpen(true)} title="记忆房间" className="p-1.5 rounded-lg text-gray-400 hover:bg-gray-100 hover:text-amber-600 dark:text-white/30 dark:hover:bg-white/[0.06] dark:hover:text-amber-soft transition-colors"><House size={16} /></button>
              <button onClick={() => setMemoryOpen(true)} title="你们之间" className="p-1.5 rounded-lg text-gray-400 hover:bg-gray-100 hover:text-amber-600 dark:text-white/30 dark:hover:bg-white/[0.06] dark:hover:text-amber-soft transition-colors"><BookHeart size={16} /></button>
            </>
          )}
        </div>
      </header>

      <div
        ref={scrollRef}
        onScroll={handleScroll}
        className="flex-1 overflow-y-auto px-3 md:px-4 py-4 md:py-6"
        style={{ paddingBottom: 'calc(env(safe-area-inset-bottom, 0px) + 1rem)' }}
      >
        <AnnouncementBanner />

        {canRegenerate && (
          <div className="max-w-3xl mx-auto mt-2 flex justify-start pl-4">
            <button
              onClick={regenerate}
              className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] text-gray-400 dark:text-white/20 hover:text-gray-600 dark:hover:text-white/45 hover:bg-gray-100 dark:hover:bg-white/[0.04] transition-colors"
            >
              <RefreshCw size={12} />
              <span>重新生成</span>
            </button>
          </div>
        )}

        {isHistoryLoading ? (
          <div className="max-w-3xl mx-auto h-full min-h-48 flex flex-col items-center justify-center gap-3 text-gray-400 dark:text-white/35">
            <Loader2 size={22} className="animate-spin text-amber-glow/70" />
            <span className="text-[13px]">正在加载对话记录……</span>
          </div>
        ) : historyLoadError ? (
          <div className="max-w-3xl mx-auto h-full min-h-48 flex flex-col items-center justify-center gap-3 text-center text-gray-500 dark:text-white/45">
            <AlertCircle size={22} className="text-amber-glow/80" />
            <span className="text-[13px]">{historyLoadError}</span>
            <button
              onClick={() => activeSkillId && useChatStore.getState().loadCloudConversation(activeSkillId, true)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[12px] text-amber-700 dark:text-amber-soft hover:bg-amber-100 dark:hover:bg-amber-500/10 transition-colors"
            >
              <RotateCw size={12} />
              <span>重新加载</span>
            </button>
          </div>
        ) : !hasStarted ? (
          <WelcomeScreen />
        ) : (
          <div className="max-w-3xl mx-auto space-y-3 md:space-y-4">
            <Suspense fallback={<div className="h-12" />}>
            {messages.map((msg, idx) => {
              const isLastMessage = idx === messages.length - 1
              const previousMessage = messages[idx - 1]
              const segments = msg.role === 'assistant' && !fullResponse
                ? msg.content.split(/\n+/).map((segment) => segment.trim()).filter(Boolean)
                : [msg.content]
              const visibleSegments = segments.length > 0 ? segments : ['']
              return (
                <Fragment key={msg.id}>
                  {shouldShowTimeDivider(previousMessage?.timestamp, msg.timestamp) && (
                    <div className="flex items-center gap-3 py-1.5 text-[11px] text-gray-400 dark:text-white/25">
                      <span className="h-px flex-1 bg-gray-200 dark:bg-white/[0.06]" />
                      <span>{formatTimeDivider(msg.timestamp)}</span>
                      <span className="h-px flex-1 bg-gray-200 dark:bg-white/[0.06]" />
                    </div>
                  )}
                  {visibleSegments.map((segment, segmentIndex) => {
                    const isLastSegment = segmentIndex === visibleSegments.length - 1
                    return (
                      <MessageBubble
                        key={`${msg.id}-${segmentIndex}`}
                        role={msg.role}
                        content={segment}
                        imageDataUrl={segmentIndex === 0 ? msg.imageDataUrl : undefined}
                        isLast={isLastMessage && isLastSegment}
                        isStreaming={isLoading && isLastMessage && isLastSegment && msg.role === 'assistant'}
                        mood={isLastSegment ? msg.mood : undefined}
                        proactive={segmentIndex === 0 ? msg.proactive : false}
                        avatar={msg.role === 'assistant' ? skillAvatars[activeSkillId] : undefined}
                        skillId={msg.role === 'assistant' ? activeSkillId : undefined}
                        autoPlay={isLastMessage && isLastSegment && msg.role === 'assistant'}
                        speechContent={isLastSegment ? msg.content : undefined}
                        voiceEnabled={voiceEnabled}
                      />
                    )
                  })}
                </Fragment>
              )
            })}
            </Suspense>
            {lastError && !isLoading && (
              <div className="flex justify-start">
                <div className="max-w-[88%] md:max-w-[80%] flex items-start gap-2.5 rounded-2xl px-4 py-3 border border-red-300/60 dark:border-red-500/30 bg-red-50/80 dark:bg-red-950/30">
                  <AlertCircle size={16} className="flex-shrink-0 mt-0.5 text-red-500 dark:text-red-400" />
                  <div className="flex-1 min-w-0">
                    <p className="text-[13px] leading-relaxed text-red-700 dark:text-red-300/90 break-words">
                      {lastError.message}
                    </p>
                    {lastError.retryContent && (
                      <button
                        onClick={() => retryLastMessage()}
                        className="mt-2 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-medium text-red-600 dark:text-red-300 hover:bg-red-100 dark:hover:bg-red-500/10 transition-colors"
                      >
                        <RotateCw size={11} />
                        <span>重试</span>
                      </button>
                    )}
                  </div>
                  <button
                    onClick={() => clearError()}
                    className="flex-shrink-0 -mr-1 -mt-1 p-1 rounded-lg text-red-400 dark:text-red-500/50 hover:text-red-600 dark:hover:text-red-300 hover:bg-red-100 dark:hover:bg-red-500/10 transition-colors"
                  >
                    <X size={13} />
                  </button>
                </div>
              </div>
            )}
            {isLoading && (!messages[messages.length - 1]?.content) && (
              <div className="flex flex-col gap-2 px-4 py-3">
                <div className="flex items-center gap-2">
                  <div className="w-1.5 h-1.5 bg-amber-glow/60 rounded-full animate-bounce" style={{ animationDelay: '0ms' }} />
                  <div className="w-1.5 h-1.5 bg-amber-glow/60 rounded-full animate-bounce" style={{ animationDelay: '150ms' }} />
                  <div className="w-1.5 h-1.5 bg-amber-glow/60 rounded-full animate-bounce" style={{ animationDelay: '300ms' }} />
                </div>
                <span className="text-[12px] text-gray-400 dark:text-white/35">{typingMessage}</span>
                {queuePos > 0 && (
                  <span className="text-white/25 text-[11px]">排队中... 前方还有 {queuePos} 位</span>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {activeSkill && <ChatInput />}
      {activeSkill && (
        <>
          <MemoryModal isOpen={memoryOpen} skillId={activeSkill.id} skillName={activeSkill.name} onClose={() => setMemoryOpen(false)} />
          <SharedRoomModal isOpen={roomOpen} skillId={activeSkill.id} skillName={activeSkill.name} sceneId={sceneId} onClose={() => setRoomOpen(false)} />
        </>
      )}
    </main>
  )
}
