export interface Skill {
  id: string
  name: string
  description: string
  icon: string
  systemPrompt: string
}

export interface ChatRequest {
  message: string
  skillId: string
  conversationId?: string
  // 仅 custom- 角色未登录场景使用：前端从 localStorage 传 systemPrompt
  // 登录用户后端优先从云端读取，忽略此字段
  customSystemPrompt?: string
  sceneId?: string
  // 演出描写开关：开启后角色回复除第一人称台词外，穿插（动作/场景）括号描写
  sceneDescription?: boolean
  imageDataUrl?: string
  retry?: boolean
}

export interface ChatResponse {
  reply: string
  conversationId: string
}

export interface SkillsResponse {
  skills: Omit<Skill, 'systemPrompt'>[]
}

export interface ConfigResponse {
  appName: string
  defaultSkill: string
}

export interface Conversation {
  id: string
  skillId: string
  messages: Message[]
  createdAt: number
}

export interface Message {
  role: 'user' | 'assistant' | 'system'
  content: string
  timestamp: number
  mood?: { mood: string; intensity: number }
}

export interface AIMessage {
  role: 'user' | 'assistant' | 'system'
  content: string | Array<{ type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string } }>
}

export interface GroupMessage {
  id: string
  role: 'user' | 'assistant'
  content: string
  skillId?: string
  timestamp: number
}

export interface GroupConversation {
  id: string
  title: string
  memberSkillIds: string[]
  messages: GroupMessage[]
  createdAt: number
  updatedAt: number
}

// ===== 用户自带 API 端点（需管理员审核） =====
export interface UserEndpointActive {
  baseUrl: string
  model: string
  approvedAt: number
}

export interface UserEndpointPending {
  baseUrl: string
  model: string
  submittedAt: number
  note?: string
  rejectedReason?: string
  rejectedAt?: number
}

export interface UserEndpointAudit {
  id: number
  userId: string
  action: 'submit' | 'update' | 'approve' | 'reject' | 'test' | 'disable' | 'enable'
  baseUrl: string
  maskedKey: string
  reason?: string
  result?: string
  createdAt: number
}

export interface UserEndpointInfo {
  status: 'none' | 'pending' | 'approved' | 'rejected' | 'disabled'
  maskedKey: string
  active: UserEndpointActive | null
  pending: UserEndpointPending | null
  disabled: boolean
  apiKeyUpdatedAt: number
  createdAt: number
  updatedAt: number
  outputMode: 'standard' | 'extended'
}

export interface UserEndpointAdminInfo extends UserEndpointInfo {
  userId: string
  email: string
  audits: UserEndpointAudit[]
}
