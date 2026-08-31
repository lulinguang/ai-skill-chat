import { create } from 'zustand'
import type { GroupConversation, GroupMessage } from '@shared/types'
import { getAuthToken, useAuthStore } from './authStore'

interface GroupState {
  groups: GroupConversation[]
  activeGroup: GroupConversation | null
  isLoading: boolean
  isHistoryLoading: boolean
  error: string | null
  loadGroups: () => Promise<void>
  openGroup: (groupId: string) => Promise<void>
  createGroup: (title: string, memberSkillIds: string[]) => Promise<GroupConversation | null>
  deleteGroup: (groupId: string) => Promise<void>
  sendMessage: (content: string) => Promise<void>
  closeGroup: () => void
  clearError: () => void
}

function headers(): Record<string, string> {
  const token = getAuthToken()
  return token ? { Authorization: `Bearer ${token}` } : {}
}

export const useGroupStore = create<GroupState>((set, get) => ({
  groups: [],
  activeGroup: null,
  isLoading: false,
  isHistoryLoading: false,
  error: null,

  loadGroups: async () => {
    if (!getAuthToken()) {
      set({ groups: [], activeGroup: null })
      return
    }
    try {
      const response = await fetch('/api/groups', { headers: headers() })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || '加载群聊失败')
      set({ groups: data.groups || [] })
    } catch (error) {
      set({ error: error instanceof Error ? error.message : '加载群聊失败' })
    }
  },

  openGroup: async (groupId) => {
    set({ isHistoryLoading: true, error: null })
    try {
      const response = await fetch(`/api/groups/${encodeURIComponent(groupId)}`, { headers: headers() })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || '加载群聊失败')
      set({ activeGroup: data.group, isHistoryLoading: false })
    } catch (error) {
      set({ isHistoryLoading: false, error: error instanceof Error ? error.message : '加载群聊失败' })
    }
  },

  createGroup: async (title, memberSkillIds) => {
    try {
      const response = await fetch('/api/groups', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers() },
        body: JSON.stringify({ title, memberSkillIds }),
      })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || '创建群聊失败')
      set((state) => ({ groups: [data.group, ...state.groups], activeGroup: data.group, error: null }))
      return data.group
    } catch (error) {
      set({ error: error instanceof Error ? error.message : '创建群聊失败' })
      return null
    }
  },

  deleteGroup: async (groupId) => {
    try {
      const response = await fetch(`/api/groups/${encodeURIComponent(groupId)}`, { method: 'DELETE', headers: headers() })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || '删除群聊失败')
      set((state) => ({
        groups: state.groups.filter((group) => group.id !== groupId),
        activeGroup: state.activeGroup?.id === groupId ? null : state.activeGroup,
      }))
    } catch (error) {
      set({ error: error instanceof Error ? error.message : '删除群聊失败' })
    }
  },

  sendMessage: async (content) => {
    const group = get().activeGroup
    if (!group || !content.trim() || get().isLoading) return
    const userMessage: GroupMessage = { id: `group-user-${Date.now()}`, role: 'user', content: content.trim(), timestamp: Date.now() }
    set((state) => ({
      activeGroup: state.activeGroup ? { ...state.activeGroup, messages: [...state.activeGroup.messages, userMessage] } : null,
      isLoading: true,
      error: null,
    }))
    try {
      const response = await fetch(`/api/groups/${encodeURIComponent(group.id)}/stream`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers() },
        body: JSON.stringify({ message: content.trim() }),
      })
      if (!response.ok) {
        const data = await response.json().catch(() => ({}))
        if (response.status === 401 && data.code === 'AUTH_EXPIRED') useAuthStore.getState().notifyAuthError(data.error || '登录已过期')
        throw new Error(data.error || '发送失败')
      }
      if (!response.body) throw new Error('响应体为空')
      const reader = response.body.getReader()
      const decoder = new TextDecoder()
      let buffer = ''
      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        buffer += decoder.decode(value, { stream: true })
        const lines = buffer.split('\n')
        buffer = lines.pop() || ''
        for (const line of lines) {
          if (!line.startsWith('data: ')) continue
          const data = JSON.parse(line.slice(6))
          if (data.type === 'speaker-start') {
            const pending: GroupMessage = { id: data.messageId, role: 'assistant', skillId: data.skillId, content: '', timestamp: Date.now() }
            set((state) => ({ activeGroup: state.activeGroup ? { ...state.activeGroup, messages: [...state.activeGroup.messages, pending] } : null }))
          } else if (data.type === 'chunk') {
            set((state) => ({ activeGroup: state.activeGroup ? {
              ...state.activeGroup,
              messages: state.activeGroup.messages.map((message) => message.id === data.messageId ? { ...message, content: message.content + data.content } : message),
            } : null }))
          } else if (data.type === 'error') {
            throw new Error(data.error)
          }
        }
      }
      await get().loadGroups()
    } catch (error) {
      set((state) => ({
        activeGroup: state.activeGroup ? { ...state.activeGroup, messages: state.activeGroup.messages.filter((message) => message.content || message.role === 'user') } : null,
        error: error instanceof Error ? error.message : '发送失败',
      }))
    } finally {
      set({ isLoading: false })
    }
  },

  closeGroup: () => set({ activeGroup: null, error: null }),
  clearError: () => set({ error: null }),
}))
