import type { Message, AIMessage } from '../../shared/types.js'

const MAX_CONVERSATIONS = 50
const CONVERSATION_TTL_MS = 30 * 60 * 1000

class ConversationStore {
  private conversations = new Map<string, { skillId: string; messages: Message[]; createdAt: number }>()

  private cleanup() {
    const now = Date.now()
    for (const [id, conv] of this.conversations) {
      if (now - conv.createdAt > CONVERSATION_TTL_MS) {
        this.conversations.delete(id)
      }
    }
  }

  create(skillId: string): string {
    this.cleanup()

    if (this.conversations.size >= MAX_CONVERSATIONS) {
      let oldestId = ''
      let oldestTime = Infinity
      for (const [id, conv] of this.conversations) {
        if (conv.createdAt < oldestTime) {
          oldestTime = conv.createdAt
          oldestId = id
        }
      }
      if (oldestId) {
        this.conversations.delete(oldestId)
      }
    }

    const id = crypto.randomUUID()
    this.conversations.set(id, {
      skillId,
      messages: [],
      createdAt: Date.now(),
    })
    return id
  }

  exists(conversationId: string): boolean {
    return this.conversations.has(conversationId)
  }

  addMessage(conversationId: string, message: Message): void {
    const conv = this.conversations.get(conversationId)
    if (conv) {
      conv.messages.push(message)
      conv.createdAt = Date.now()
    }
  }

  getMessageCount(conversationId: string): number {
    const conv = this.conversations.get(conversationId)
    return conv ? conv.messages.length : 0
  }

  getHistory(conversationId: string): AIMessage[] {
    const conv = this.conversations.get(conversationId)
    if (!conv) return []
    return conv.messages.map((m) => ({
      role: m.role as 'user' | 'assistant',
      content: m.content,
    }))
  }
}

export const conversationStore = new ConversationStore()