import { create } from 'zustand'
import type { Skill } from '@shared/types'
import { getAuthToken, useAuthStore } from './authStore'

// 内联读取 localStorage 自定义技能，避免循环依赖（CustomCharacterModal 反向依赖 chatStore）
const CUSTOM_SKILLS_KEY = 'custom-skills-v1'
function readLocalCustomSkills(): Array<{ id: string; systemPrompt: string }> {
  try {
    const raw = localStorage.getItem(CUSTOM_SKILLS_KEY)
    if (!raw) return []
    const arr = JSON.parse(raw)
    return Array.isArray(arr) ? arr.map((s: any) => ({ id: s.id, systemPrompt: s.systemPrompt })) : []
  } catch {
    return []
  }
}

interface Message {
  id: string
  role: 'user' | 'assistant'
  content: string
  timestamp: number
  imageDataUrl?: string
  mood?: { mood: string; intensity: number }
  proactive?: boolean
}

interface Conversation {
  messages: Message[]
  conversationId: string | null
  hasStarted: boolean
}

interface LastError {
  message: string
  retryContent?: string
}

interface ChatState {
  messages: Message[]
  skills: Omit<Skill, 'systemPrompt'>[]
  activeSkillId: string
  conversationId: string | null
  isLoading: boolean
  isHistoryLoading: boolean
  historyLoadError: string | null
  hasStarted: boolean
  hasRequestedGreeting: boolean
  totalTokens: number
  lastError: LastError | null
  currentMood: { mood: string; intensity: number } | null
  sceneId: string | null
  // 演出描写开关：开启后角色回复穿插（动作/场景）括号描写（localStorage 持久化）
  sceneDescriptionEnabled: boolean

  setSkills: (skills: Omit<Skill, 'systemPrompt'>[]) => void
  setActiveSkill: (skillId: string) => void
  sendMessage: (content: string, imageDataUrl?: string, retry?: boolean) => Promise<void>
  regenerate: () => Promise<void>
  clearMessages: () => void
  loadCloudConversation: (skillId: string, replaceExisting?: boolean) => Promise<void>
  clearCloudConversation: (skillId: string) => Promise<void>
  clearError: () => void
  retryLastMessage: () => Promise<void>
  requestProactive: () => Promise<void>
  requestGreeting: () => Promise<void>
  setSceneId: (sceneId: string | null) => void
  setSceneDescription: (enabled: boolean) => void
}

let messageIdCounter = 0
function nextId() {
  return `msg-${Date.now()}-${++messageIdCounter}`
}

async function callApi(endpoint: string, body?: unknown) {
  const res = await fetch(endpoint, {
    method: body ? 'POST' : 'GET',
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  })
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: '请求失败' }))
    throw new Error(err.error || '请求失败')
  }
  return res.json()
}

// LRU 缓存：限制大小避免内存无限增长
const CACHE_MAX = 8
const conversationCache = new Map<string, Conversation>()
const conversationLoads = new Map<string, Promise<void>>()

function conversationCacheKey(skillId: string): string {
  const userId = useAuthStore.getState().user?.id || 'guest'
  return `${userId}:${skillId}`
}

function cacheGet(key: string): Conversation | undefined {
  const v = conversationCache.get(key)
  if (v) {
    // 移到末尾（最近使用）
    conversationCache.delete(key)
    conversationCache.set(key, v)
  }
  return v
}
function cacheSet(key: string, value: Conversation) {
  conversationCache.delete(key)
  if (conversationCache.size >= CACHE_MAX) {
    // 删除最久未使用的（Map 第一个）
    const firstKey = conversationCache.keys().next().value
    if (firstKey) conversationCache.delete(firstKey)
  }
  conversationCache.set(key, value)
}
function cacheDelete(key: string) {
  conversationCache.delete(key)
}

export const useChatStore = create<ChatState>((set, get) => ({
  messages: [],
  skills: [],
  activeSkillId: '',
  conversationId: null,
  isLoading: false,
  isHistoryLoading: false,
  historyLoadError: null,
  hasStarted: false,
  hasRequestedGreeting: false,
  totalTokens: 0,
  lastError: null,
  currentMood: null,
  sceneId: null,
  sceneDescriptionEnabled: localStorage.getItem('scene-description-enabled') === 'true',

  setSkills: (skills) => set({ skills }),

  setActiveSkill: (skillId) => {
    if (!skillId) return
    const state = get()
    const isSameSkill = state.activeSkillId === skillId
    if (state.activeSkillId && !isSameSkill) {
      cacheSet(conversationCacheKey(state.activeSkillId), {
        messages: state.messages,
        conversationId: state.conversationId,
        hasStarted: state.hasStarted,
      })
    }

    const cached = isSameSkill ? undefined : cacheGet(conversationCacheKey(skillId))
    const token = getAuthToken()
    if (cached) {
      set({
        activeSkillId: skillId,
        messages: cached.messages,
        conversationId: cached.conversationId,
        isHistoryLoading: false,
        historyLoadError: null,
        hasStarted: cached.hasStarted,
        hasRequestedGreeting: cached.hasStarted,
        lastError: null,
        currentMood: null,
      })
    } else {
      set({
        activeSkillId: skillId,
        conversationId: null,
        messages: [],
        isHistoryLoading: Boolean(token),
        historyLoadError: null,
        hasStarted: false,
        hasRequestedGreeting: false,
        lastError: null,
        currentMood: null,
      })
      if (token) get().loadCloudConversation(skillId)
    }

    // 统一拉取该角色的持久化心情（不管缓存命中还是未命中、对话历史是否为空都拉）
    if (token) {
      fetch(`/api/mood?skillId=${encodeURIComponent(skillId)}`, {
        headers: { Authorization: `Bearer ${token}` },
      }).then(r => r.ok ? r.json() : null).then(moodData => {
        // 切走了就丢弃
        if (!moodData || get().activeSkillId !== skillId) return
        // 默认心情（平静|≤0.35）不显示
        if (moodData.mood !== '平静' || moodData.intensity > 0.35) {
          set({ currentMood: moodData })
        } else {
          set({ currentMood: null })
        }
      }).catch(() => {})
    }
  },

  sendMessage: async (content, imageDataUrl, retry = false) => {
    const { activeSkillId, conversationId, sceneId, sceneDescriptionEnabled } = get()

    if (!imageDataUrl && content.trim().toLowerCase() === '/clear') {
      get().clearMessages()
      set({
        messages: [{
          id: nextId(),
          role: 'assistant',
          content: '上下文已清除。AI 将忘记此前的对话，可以开始新的话题。',
          timestamp: Date.now(),
        }],
        hasStarted: true,
      })
      return
    }

    const userMsg: Message = {
      id: nextId(),
      role: 'user',
      content,
      timestamp: Date.now(),
      imageDataUrl,
    }

    const assistantId = nextId()
    const assistantMsg: Message = {
      id: assistantId,
      role: 'assistant',
      content: '',
      timestamp: Date.now(),
    }

    set((s) => ({
      messages: [...s.messages, userMsg, assistantMsg],
      isLoading: true,
      hasStarted: true,
      lastError: null,
    }))

    try {
      const body: any = {
        message: content,
        skillId: activeSkillId,
        conversationId: conversationId || undefined,
        sceneId: sceneId || undefined,
        sceneDescription: sceneDescriptionEnabled,
        imageDataUrl,
        retry,
      }
      // 未登录用户使用自定义角色时，从 localStorage 读取 systemPrompt 传给后端
      // 登录用户后端会从云端读取，忽略此字段
      if (activeSkillId.startsWith('custom-') && !getAuthToken()) {
        const customSkill = readLocalCustomSkills().find((s) => s.id === activeSkillId)
        if (customSkill?.systemPrompt) {
          body.customSystemPrompt = customSkill.systemPrompt
        }
      }

      const response = await fetch('/api/chat/stream', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(getAuthToken() ? { Authorization: `Bearer ${getAuthToken()}` } : {}),
        },
        body: JSON.stringify(body),
      })

      if (!response.ok) {
        const err = await response.json().catch(() => ({ error: '请求失败' }))
        const errMsg = (err && err.error) || '请求失败'
        // 登录态过期/被踢：清空 partial、弹登录窗
        if (response.status === 401 && err?.code === 'AUTH_EXPIRED') {
          set((s) => ({
            messages: s.messages.filter((m) => m.id !== assistantId),
            isLoading: false,
          }))
          useAuthStore.getState().notifyAuthError(errMsg)
          return
        }
        // 其他错误：删除空助手气泡（partial 有内容则保留），错误条提示重试
        set((s) => ({
          messages: s.messages.filter((m) => !(m.id === assistantId && !m.content.trim())),
          isLoading: false,
          lastError: { message: errMsg, retryContent: content },
        }))
        return
      }

      if (!response.body) {
        throw new Error('响应体为空')
      }

      const reader = response.body.getReader()
      const decoder = new TextDecoder()
      let buffer = ''
      let newConversationId = conversationId
      let fullText = ''
      let receivedDone = false
      // 节流刷新：每 30ms 最多更新一次 UI，避免逐字符导致 O(n²) 渲染
      let pendingFlush = false
      let lastFlushTime = 0
      const FLUSH_INTERVAL_MS = 30

      function flushText() {
        pendingFlush = false
        lastFlushTime = Date.now()
        set((s) => ({
          messages: s.messages.map((m) =>
            m.id === assistantId ? { ...m, content: fullText } : m,
          ),
        }))
      }

      function scheduleFlush() {
        if (pendingFlush) return
        const now = Date.now()
        const elapsed = now - lastFlushTime
        if (elapsed >= FLUSH_INTERVAL_MS) {
          flushText()
        } else {
          pendingFlush = true
          setTimeout(flushText, FLUSH_INTERVAL_MS - elapsed)
        }
      }

      try {
        while (true) {
          const { done, value } = await reader.read()
          if (done) break

          buffer += decoder.decode(value, { stream: true })
          const lines = buffer.split('\n')
          buffer = lines.pop() || ''

          for (const line of lines) {
            const trimmed = line.trim()
            if (!trimmed || !trimmed.startsWith('data: ')) continue

            const data = trimmed.slice(6)
            let parsed
            try {
              parsed = JSON.parse(data)
            } catch {
              continue
            }

            if (parsed.type === 'chunk') {
              fullText += parsed.content
              scheduleFlush()
            } else if (parsed.type === 'done') {
              if (!fullText.trim()) {
                throw new Error('角色暂时没有生成有效回复，请重试。')
              }
              receivedDone = true
              newConversationId = parsed.conversationId
              if (parsed.tokens) {
                set((s) => ({ totalTokens: s.totalTokens + (parsed.tokens || 0) }))
              }
              // done 事件表示角色回复已完整，立即结束 loading（光标消失）
              // 后端可能还会发 mood 事件（独立推断心情，晚 1-3 秒），流保持打开继续等
              flushText()
              set((s) => ({ isLoading: false, conversationId: newConversationId }))
            } else if (parsed.type === 'mood') {
              // 后端剥离心情标记后的干净内容，覆盖最后一条消息
              if (parsed.cleanContent !== undefined) {
                fullText = parsed.cleanContent
                flushText()
              }
              const mood = { mood: parsed.mood, intensity: parsed.intensity }
              set((s) => ({
                currentMood: mood,
                messages: s.messages.map((m) =>
                  m.id === assistantId ? { ...m, content: parsed.cleanContent ?? m.content, mood } : m,
                ),
              }))
            } else if (parsed.type === 'error') {
              throw new Error(parsed.error)
            }
          }
        }
        // 流结束后确保最终文本已刷新
        flushText()
        if (!receivedDone) {
          throw new Error('回复连接已结束，请重试。')
        }
      } finally {
        reader.releaseLock()
      }
    } catch (error) {
      const errMsg = error instanceof Error ? error.message : '未知错误'
      // 删除空助手气泡（partial 有内容则保留），错误条提示重试
      set((s) => ({
        messages: s.messages.filter((m) => !(m.id === assistantId && !m.content.trim())),
        isLoading: false,
        lastError: { message: errMsg, retryContent: content },
      }))
    }
  },

  regenerate: async () => {
    const { messages, isLoading } = get()
    if (isLoading || messages.length < 2) return

    const lastTwo = messages.slice(-2)
    if (lastTwo[0].role !== 'user' || lastTwo[1].role !== 'assistant') return

    set((s) => ({
      messages: s.messages.slice(0, -1),
    }))

    get().sendMessage(lastTwo[0].content)
  },

  clearMessages: () => {
    const sid = get().activeSkillId
    cacheDelete(conversationCacheKey(sid))
    set({ messages: [], conversationId: null, hasStarted: false, hasRequestedGreeting: false, totalTokens: 0, lastError: null, currentMood: null })
    get().clearCloudConversation(sid)
  },

  loadCloudConversation: async (skillId, replaceExisting = false) => {
    const token = getAuthToken()
    if (!token) return
    const key = conversationCacheKey(skillId)
    const existingLoad = conversationLoads.get(key)
    if (existingLoad) return existingLoad

    if (replaceExisting && get().activeSkillId === skillId) {
      set({ messages: [], conversationId: null, hasStarted: false, hasRequestedGreeting: false, isHistoryLoading: true, historyLoadError: null })
    } else if (get().activeSkillId === skillId) {
      set({ isHistoryLoading: true, historyLoadError: null })
    }

    const load = (async () => {
      try {
        const res = await fetch(`/api/conversations/${encodeURIComponent(skillId)}`, {
          headers: { Authorization: `Bearer ${token}` },
        })
        if (!res.ok) throw new Error(`HTTP ${res.status}`)
        const data = await res.json()
        if (!Array.isArray(data.messages)) throw new Error('响应格式无效')
        const messages = data.messages.map((m: any) => ({
          id: nextId(),
          role: m.role,
          content: m.content,
          timestamp: typeof m.timestamp === 'number' ? m.timestamp : Date.now(),
          mood: m.mood,
        }))
        const conversation = {
          messages,
          conversationId: null,
          hasStarted: messages.length > 0,
        }
        if (get().activeSkillId !== skillId) {
          cacheSet(key, conversation)
          return
        }
        if (!replaceExisting && get().messages.length > 0) return
        cacheSet(key, conversation)
        set({ messages, hasStarted: conversation.hasStarted, hasRequestedGreeting: conversation.hasStarted, historyLoadError: null })
      } catch {
        if (get().activeSkillId === skillId) {
          set({ historyLoadError: '历史记录暂时未能加载，请检查网络后重试。' })
        }
      } finally {
        if (get().activeSkillId === skillId) {
          set({ isHistoryLoading: false })
        }
      }
    })()

    conversationLoads.set(key, load)
    try {
      await load
    } finally {
      if (conversationLoads.get(key) === load) {
        conversationLoads.delete(key)
      }
    }
  },

  clearCloudConversation: async (skillId) => {
    const token = getAuthToken()
    if (!token) return
    try {
      await fetch(`/api/conversations/${encodeURIComponent(skillId)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      })
    } catch {}
  },

  clearError: () => set({ lastError: null }),

  retryLastMessage: async () => {
    const { lastError, messages } = get()
    if (!lastError) return
    const retryContent = lastError.retryContent
    set({ lastError: null })
    if (!retryContent) return
    // 删除最后的 partial 助手气泡
    const last = messages[messages.length - 1]
    if (last && last.role === 'assistant') {
      set((s) => ({ messages: s.messages.slice(0, -1) }))
    }
    // 如果最后一条 user 消息内容就是 retryContent，删除避免重复
    const newMessages = get().messages
    const lastUser = newMessages[newMessages.length - 1]
    if (lastUser && lastUser.role === 'user' && lastUser.content === retryContent) {
      set((s) => ({ messages: s.messages.slice(0, -1) }))
    }
    get().sendMessage(retryContent, undefined, true)
  },

  // AI 主动搭话：登录用户在某角色对话中停留且最后一条是 user 时，由前端计时器触发
  // 后端限频每用户每角色每小时 1 次，失败静默忽略不打扰用户
  requestProactive: async () => {
    const { activeSkillId, isLoading, messages, sceneId, sceneDescriptionEnabled } = get()
    if (isLoading) return
    const token = getAuthToken()
    if (!token) return
    if (messages.length === 0) return
    const last = messages[messages.length - 1]
    if (!last || last.role !== 'assistant' || last.proactive) return
    const expectedLastId = last.id

    try {
      const res = await fetch('/api/proactive', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ skillId: activeSkillId, sceneId: sceneId || undefined, sceneDescription: sceneDescriptionEnabled }),
      })
      if (!res.ok) return // 静默失败（限频/无历史等）
      const data = await res.json()
      // 切换技能或用户已发新消息时，丢弃过期的主动消息
      if (get().activeSkillId !== activeSkillId) return
      const current = get().messages
      const cur = current[current.length - 1]
      if (!cur || cur.id !== expectedLastId || cur.role !== 'assistant') return
      const msg: Message = {
        id: nextId(),
        role: 'assistant',
        content: data.content,
        timestamp: Date.now(),
        proactive: true,
        mood: data.mood || undefined,
      }
      set((s) => ({
        messages: [...s.messages, msg],
        currentMood: data.mood || s.currentMood,
      }))
    } catch {
      // 静默失败
    }
  },

  requestGreeting: async () => {
    const { activeSkillId, isLoading, isHistoryLoading, historyLoadError, hasRequestedGreeting, messages, sceneId, sceneDescriptionEnabled } = get()
    if (isLoading || isHistoryLoading || historyLoadError || hasRequestedGreeting || messages.length > 0) return
    const token = getAuthToken()
    const body: any = { skillId: activeSkillId, sceneId: sceneId || undefined, sceneDescription: sceneDescriptionEnabled }
    if (activeSkillId.startsWith('custom-') && !token) {
      const customSkill = readLocalCustomSkills().find((skill) => skill.id === activeSkillId)
      if (customSkill?.systemPrompt) body.customSystemPrompt = customSkill.systemPrompt
    }
    set({ isLoading: true, hasRequestedGreeting: true })
    try {
      const response = await fetch('/api/greeting', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify(body),
      })
      if (!response.ok || get().activeSkillId !== activeSkillId || get().messages.length > 0) return
      const data = await response.json()
      if (!data.content) return
      const message: Message = { id: nextId(), role: 'assistant', content: data.content, timestamp: Date.now() }
      set({ messages: [message], hasStarted: true })
    } catch {
    } finally {
      set({ isLoading: false })
    }
  },

  setSceneId: (sceneId) => set({ sceneId }),

  setSceneDescription: (enabled) => {
    try {
      localStorage.setItem('scene-description-enabled', String(enabled))
    } catch { /* ignore */ }
    set({ sceneDescriptionEnabled: enabled })
  },
}))
