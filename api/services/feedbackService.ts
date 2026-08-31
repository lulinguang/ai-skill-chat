import crypto from 'crypto'
import { executeDatabase, queryDatabase } from './databaseService.js'

export const FEEDBACK_CATEGORIES = ['bug', 'suggestion', 'character', 'other'] as const
export const FEEDBACK_STATUSES = ['new', 'in_progress', 'resolved', 'closed'] as const

type FeedbackCategory = typeof FEEDBACK_CATEGORIES[number]
type FeedbackStatus = typeof FEEDBACK_STATUSES[number]

export interface FeedbackRecord {
  id: string
  userId: string
  userEmail: string
  category: FeedbackCategory
  content: string
  status: FeedbackStatus
  createdAt: number
  updatedAt: number
}

export function isFeedbackCategory(value: unknown): value is FeedbackCategory {
  return typeof value === 'string' && FEEDBACK_CATEGORIES.includes(value as FeedbackCategory)
}

export function isFeedbackStatus(value: unknown): value is FeedbackStatus {
  return typeof value === 'string' && FEEDBACK_STATUSES.includes(value as FeedbackStatus)
}

export function createFeedback(userId: string, userEmail: string, category: FeedbackCategory, content: string): FeedbackRecord {
  const now = Date.now()
  const feedback: FeedbackRecord = {
    id: crypto.randomUUID(),
    userId,
    userEmail,
    category,
    content,
    status: 'new',
    createdAt: now,
    updatedAt: now,
  }
  executeDatabase(
    'INSERT INTO feedback (id, user_id, user_email, category, content, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    [feedback.id, feedback.userId, feedback.userEmail, feedback.category, feedback.content, feedback.status, feedback.createdAt, feedback.updatedAt],
  )
  return feedback
}

export function listFeedback(status?: FeedbackStatus): FeedbackRecord[] {
  const rows = status
    ? queryDatabase<Record<string, unknown>>('SELECT id, user_id, user_email, category, content, status, created_at, updated_at FROM feedback WHERE status = ? ORDER BY created_at DESC LIMIT 200', [status])
    : queryDatabase<Record<string, unknown>>('SELECT id, user_id, user_email, category, content, status, created_at, updated_at FROM feedback ORDER BY created_at DESC LIMIT 200')
  return rows.map((row) => ({
    id: String(row.id),
    userId: String(row.user_id),
    userEmail: String(row.user_email),
    category: row.category as FeedbackCategory,
    content: String(row.content),
    status: row.status as FeedbackStatus,
    createdAt: Number(row.created_at),
    updatedAt: Number(row.updated_at),
  }))
}

export function updateFeedbackStatus(id: string, status: FeedbackStatus): boolean {
  const existing = queryDatabase<{ id: string }>('SELECT id FROM feedback WHERE id = ?', [id])[0]
  if (!existing) return false
  executeDatabase('UPDATE feedback SET status = ?, updated_at = ? WHERE id = ?', [status, Date.now(), id])
  return true
}
