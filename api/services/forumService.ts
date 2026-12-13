import crypto from 'crypto'
import { executeDatabase, queryDatabase } from './databaseService.js'
import { findUserById, findUsersByIds } from './dataStore.js'
import { checkMessage, type ModerationResult } from './moderationService.js'
import type { PromptLicense } from '../../shared/types.js'

export type ForumPostStatus = 'pending' | 'published' | 'rejected' | 'hidden' | 'deleted'
export type ForumPostCategory = 'character' | 'assistant' | 'story' | 'other'
export type ForumSort = 'latest' | 'likes' | 'imports' | 'hot'

export interface ForumPostSnapshot {
  id: string
  shareCode?: string
  authorId: string
  authorEmail: string
  authorNickname?: string
  authorAvatar?: string
  authorAvatarUrl?: string
  title: string
  description: string
  category: ForumPostCategory
  promptLicense?: PromptLicense
  systemPrompt: string
  personality?: string
  background?: string
  speakingStyle?: string
  relationship?: string
  status: ForumPostStatus
  rejectReason?: string
  likeCount: number
  commentCount: number
  importCount: number
  viewCount?: number
  liked: boolean
  createdAt: number
  updatedAt: number
  reviewedAt?: number
}

export interface ForumCommentView {
  id: string
  postId: string
  authorId: string
  authorEmail: string
  content: string
  createdAt: number
  updatedAt: number
}

export interface ForumReportView {
  id: string
  postId: string
  reporterId: string
  reporterEmail: string
  reason: string
  status: 'pending' | 'resolved' | 'dismissed'
  resolutionNote?: string
  createdAt: number
  reviewedAt?: number
  postTitle: string
  postAuthorEmail: string
  postCategory: string
}

const MAX_TITLE = 80
const MAX_DESCRIPTION = 240
const MAX_PROMPT = 4000
const MAX_COMMENT = 500
const MAX_POSTS = 100
const MAX_COMMENTS = 100

function normalizeOptional(value: unknown, max: number): string | undefined {
  if (typeof value !== 'string') return undefined
  const text = value.trim()
  return text ? text.slice(0, max) : undefined
}

function makeShareCode(): string {
  return `AI-${crypto.randomBytes(5).toString('hex').toUpperCase().slice(0, 10)}`
}

/**
 * 邮箱脱敏：论坛是公开页面，不能把作者完整邮箱暴露给其他用户。
 *   alice@example.com → a***e@example.com
 *   ab@example.com    → a***@example.com
 *   a@example.com     → a***@example.com
 * 只用于「对外可见」的帖子/评论视图；管理后台接口保持原样，便于审核与联系。
 */
export function maskEmail(email: string): string {
  if (!email) return ''
  const at = email.lastIndexOf('@')
  // 非标准邮箱（如「已注销用户」这类占位文案）原样返回
  if (at <= 0) return email
  const local = email.slice(0, at)
  const domain = email.slice(at)
  if (local.length <= 2) return `${local[0]}***${domain}`
  return `${local[0]}***${local[local.length - 1]}${domain}`
}

function rowToPost(
  row: Record<string, unknown>,
  liked = false,
  includePrompt = true,
  /** 仅管理后台传 true：审核需要能定位/联系作者，普通用户一律看脱敏邮箱 */
  includeFullEmail = false,
  /** 列表场景传 true：不返回完整提示词，只返回长度，减小响应体并降低被批量抓取的风险 */
  forList = false,
): ForumPostSnapshot {
  const authorId = String(row.authorId || row.author_id || '')
  const user = findUserById(authorId)
  const license = row.promptLicense || row.prompt_license
  const fullPrompt = String(row.systemPrompt || row.system_prompt || '')
  return {
    id: String(row.id),
    ...(row.shareCode || row.share_code ? { shareCode: String(row.shareCode || row.share_code) } : {}),
    authorId,
    authorEmail: user?.email ? (includeFullEmail ? user.email : maskEmail(user.email)) : '已注销用户',
    authorNickname: user?.nickname || '',
    authorAvatar: user?.avatarEmoji || '',
    authorAvatarUrl: user?.avatarExt ? `/api/avatar/${authorId}?v=${user.avatarUpdatedAt || 0}` : '',
    title: String(row.title),
    description: String(row.description),
    category: String(row.category) as ForumPostCategory,
    ...(row.promptLicense || row.prompt_license ? { promptLicense: String(row.promptLicense || row.prompt_license) as PromptLicense } : {}),
    systemPrompt: forList || !(includePrompt || license !== 'EPK216use') ? '' : fullPrompt,
    ...(forList ? { promptLength: fullPrompt.length } : {}),
    ...(!forList && row.personality ? { personality: String(row.personality) } : {}),
    ...(!forList && row.background ? { background: String(row.background) } : {}),
    ...(!forList && (row.speakingStyle || row.speaking_style) ? { speakingStyle: String(row.speakingStyle || row.speaking_style) } : {}),
    ...(!forList && row.relationship ? { relationship: String(row.relationship) } : {}),
    status: String(row.status) as ForumPostStatus,
    ...(row.rejectReason || row.reject_reason ? { rejectReason: String(row.rejectReason || row.reject_reason) } : {}),
    likeCount: Number(row.likeCount || row.like_count || 0),
    commentCount: Number(row.commentCount || row.comment_count || 0),
    importCount: Number(row.importCount || row.import_count || 0),
    viewCount: Number(row.viewCount || row.view_count || 0),
    liked,
    createdAt: Number(row.createdAt || row.created_at),
    updatedAt: Number(row.updatedAt || row.updated_at),
    ...(row.reviewedAt || row.reviewed_at ? { reviewedAt: Number(row.reviewedAt || row.reviewed_at) } : {}),
  }
}

function getPostRow(postIdOrCode: string) {
  return queryDatabase<Record<string, unknown>>(
    'SELECT id, share_code AS shareCode, author_id AS authorId, title, description, category, prompt_license AS promptLicense, system_prompt AS systemPrompt, personality, background, speaking_style AS speakingStyle, relationship, status, reject_reason AS rejectReason, like_count AS likeCount, view_count AS viewCount, comment_count AS commentCount, import_count AS importCount, created_at AS createdAt, updated_at AS updatedAt, reviewed_at AS reviewedAt FROM forum_posts WHERE id = ? OR share_code = ? LIMIT 1',
    [postIdOrCode, postIdOrCode],
  )[0]
}

function moderationText(input: { title: string; description: string; systemPrompt: string; personality?: string; background?: string; speakingStyle?: string; relationship?: string }): string {
  return [input.title, input.description, input.systemPrompt, input.personality, input.background, input.speakingStyle, input.relationship].filter(Boolean).join('\n')
}

async function assertAllowed(text: string): Promise<ModerationResult> {
  return checkMessage(text)
}

function isCharacterCardLicenseRequired(category: ForumPostCategory): boolean {
  return category === 'character'
}

export async function createForumPost(authorId: string, input: {
  title: string
  description: string
  category: ForumPostCategory
  promptLicense?: PromptLicense
  systemPrompt: string
  personality?: string
  background?: string
  speakingStyle?: string
  relationship?: string
}): Promise<{ post?: ForumPostSnapshot; error?: string }> {
  if (isCharacterCardLicenseRequired(input.category) && input.promptLicense !== 'EPK216open' && input.promptLicense !== 'EPK216use') {
    return { error: '新角色卡必须选择 EPK216open 或 EPK216use 协议' }
  }
  const moderation = await assertAllowed(moderationText(input))
  if (moderation.status === 'unavailable') return { error: moderation.reason }
  if (moderation.status === 'blocked') return { error: '分享内容未通过安全审核，请修改后重试' }

  const now = Date.now()
  const isCharacterCard = input.category === 'character'
  const attempts = isCharacterCard ? 3 : 1
  for (let attempt = 0; attempt < attempts; attempt++) {
    const id = crypto.randomUUID()
    // 普通帖子没有分享码；角色卡才需要可导入的唯一角色码。
    const shareCode = isCharacterCard ? makeShareCode() : null
    const status: ForumPostStatus = isCharacterCard ? 'pending' : 'published'
    try {
      executeDatabase(
        'INSERT INTO forum_posts (id, share_code, author_id, title, description, category, prompt_license, system_prompt, personality, background, speaking_style, relationship, status, like_count, comment_count, import_count, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        [id, shareCode, authorId, input.title, input.description, input.category, input.promptLicense || null, input.systemPrompt, input.personality || null, input.background || null, input.speakingStyle || null, input.relationship || null, status, 0, 0, 0, now, now],
      )
      const row = getPostRow(id)
      return row ? { post: rowToPost(row, false) } : { error: '发帖保存失败' }
    } catch (error) {
      if (attempt === attempts - 1) return { error: '发帖保存失败，请稍后重试' }
      if (!(error instanceof Error && error.message.toLowerCase().includes('unique'))) return { error: '发帖保存失败，请稍后重试' }
    }
  }
  return { error: '发帖保存失败，请稍后重试' }
}

export function listForumPosts(
  userId: string | undefined,
  sort: ForumSort,
  query = '',
  category?: ForumPostCategory,
  /** true = 只看角色卡；false = 排除角色卡（讨论区）；不传 = 全部 */
  onlyCharacters?: boolean,
  limit?: number,
): ForumPostSnapshot[] {
  const where: string[] = ["p.status = 'published'"]
  const params: Array<string | number> = []
  const text = query.trim().slice(0, 100)
  if (text) {
    where.push('(p.title LIKE ? OR p.description LIKE ? OR p.system_prompt LIKE ?)')
    const pattern = `%${text}%`
    params.push(pattern, pattern, pattern)
  }
  if (category) {
    where.push('p.category = ?')
    params.push(category)
  } else if (onlyCharacters === true) {
    where.push("p.category = 'character'")
  } else if (onlyCharacters === false) {
    // 讨论区：角色卡有独立的角色广场，这里不再混排
    where.push("p.category != 'character'")
  }
  let order = 'p.created_at DESC'
  if (sort === 'likes') order = 'p.like_count DESC, p.created_at DESC'
  if (sort === 'imports') order = 'p.import_count DESC, p.created_at DESC'
  if (sort === 'hot') order = '(p.like_count * 2 + p.import_count * 5 + p.comment_count) DESC, p.created_at DESC'
  const rows = queryDatabase<Record<string, unknown>>(
    `SELECT p.id, p.share_code AS shareCode, p.author_id AS authorId, p.title, p.description, p.category, p.prompt_license AS promptLicense, p.system_prompt AS systemPrompt, p.personality, p.background, p.speaking_style AS speakingStyle, p.relationship, p.status, p.reject_reason AS rejectReason, p.like_count AS likeCount, view_count AS viewCount, p.comment_count AS commentCount, p.import_count AS importCount, p.created_at AS createdAt, p.updated_at AS updatedAt, p.reviewed_at AS reviewedAt FROM forum_posts p WHERE ${where.join(' AND ')} ORDER BY ${order} LIMIT ${Math.max(1, Math.min(limit ?? MAX_POSTS, MAX_POSTS))}`,
    params,
  )
  const likedIds = new Set<string>()
  if (userId && rows.length) {
    const ids = rows.map((row) => String(row.id))
    const marks = ids.map(() => '?').join(',')
    queryDatabase<{ post_id: string }>(`SELECT post_id FROM forum_likes WHERE user_id = ? AND post_id IN (${marks})`, [userId, ...ids]).forEach((row) => likedIds.add(row.post_id))
  }
  return rows.map((row) => rowToPost(row, likedIds.has(String(row.id)), false, false, true))
}

export function getForumPost(postIdOrCode: string, userId?: string, includeUnpublished = false): ForumPostSnapshot | null {
  const row = getPostRow(postIdOrCode)
  if (!row || (!includeUnpublished && row.status !== 'published')) return null
  executeDatabase('UPDATE forum_posts SET view_count = view_count + 1 WHERE id = ?', [String(row.id)])
  let liked = false
  if (userId) liked = queryDatabase<{ count: number }>('SELECT COUNT(*) AS count FROM forum_likes WHERE post_id = ? AND user_id = ?', [String(row.id), userId])[0]?.count === 1
  return rowToPost(row, liked, false)
}

export function listMyForumPosts(userId: string, onlyCharacters?: boolean): ForumPostSnapshot[] {
  const where = ['author_id = ?', 'status != ?']
  const params: Array<string | number> = [userId, 'deleted']
  if (onlyCharacters === true) where.push("category = 'character'")
  else if (onlyCharacters === false) where.push("category != 'character'")
  const rows = queryDatabase<Record<string, unknown>>(
    `SELECT id, share_code AS shareCode, author_id AS authorId, title, description, category, prompt_license AS promptLicense, system_prompt AS systemPrompt, personality, background, speaking_style AS speakingStyle, relationship, status, reject_reason AS rejectReason, like_count AS likeCount, view_count AS viewCount, comment_count AS commentCount, import_count AS importCount, created_at AS createdAt, updated_at AS updatedAt, reviewed_at AS reviewedAt FROM forum_posts WHERE ${where.join(' AND ')} ORDER BY created_at DESC LIMIT ?`,
    [...params, MAX_POSTS],
  )
  // 「我的帖子」也是列表：只回提示词长度，完整内容在详情接口取
  return rows.map((row) => rowToPost(row, false, true, false, true))
}

export function toggleForumLike(postId: string, userId: string): { liked: boolean; count: number } | null {
  const row = getPostRow(postId)
  if (!row || row.status !== 'published') return null
  const existing = queryDatabase<{ count: number }>('SELECT COUNT(*) AS count FROM forum_likes WHERE post_id = ? AND user_id = ?', [postId, userId])[0]?.count === 1
  if (existing) {
    executeDatabase('DELETE FROM forum_likes WHERE post_id = ? AND user_id = ?', [postId, userId])
    executeDatabase('UPDATE forum_posts SET like_count = MAX(0, like_count - 1), updated_at = ? WHERE id = ?', [Date.now(), postId])
  } else {
    executeDatabase('INSERT INTO forum_likes (post_id, user_id, created_at) VALUES (?, ?, ?)', [postId, userId, Date.now()])
    executeDatabase('UPDATE forum_posts SET like_count = like_count + 1, updated_at = ? WHERE id = ?', [Date.now(), postId])
  }
  const count = Number(queryDatabase<{ like_count: number }>('SELECT like_count FROM forum_posts WHERE id = ?', [postId])[0]?.like_count || 0)
  return { liked: !existing, count }
}

export function listForumComments(postId: string): ForumCommentView[] {
  const rows = queryDatabase<Record<string, unknown>>(
    "SELECT id, post_id AS postId, author_id AS authorId, content, created_at AS createdAt, updated_at AS updatedAt FROM forum_comments WHERE post_id = ? AND status = 'published' ORDER BY created_at ASC LIMIT ?",
    [postId, MAX_COMMENTS],
  )
  // 批量取作者信息，避免每条评论读一次用户表
  const authorIds = [...new Set(rows.map((row) => String(row.authorId)))]
  const users = findUsersByIds(authorIds)
  return rows.map((row) => {
    const user = users.get(String(row.authorId))
    return { id: String(row.id), postId: String(row.postId), authorId: String(row.authorId), authorEmail: user?.email ? maskEmail(user.email) : '已注销用户', content: String(row.content), createdAt: Number(row.createdAt), updatedAt: Number(row.updatedAt) }
  })
}

export async function addForumComment(postId: string, authorId: string, content: string): Promise<{ comment?: ForumCommentView; error?: string }> {
  const post = getPostRow(postId)
  if (!post || post.status !== 'published') return { error: '帖子不存在或不可评论' }
  const moderation = await assertAllowed(content)
  if (moderation.status === 'unavailable') return { error: moderation.reason }
  if (moderation.status === 'blocked') return { error: '评论未通过安全审核，请修改后重试' }
  const now = Date.now()
  const id = crypto.randomUUID()
  executeDatabase('INSERT INTO forum_comments (id, post_id, author_id, content, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)', [id, postId, authorId, content, 'published', now, now])
  executeDatabase('UPDATE forum_posts SET comment_count = comment_count + 1, updated_at = ? WHERE id = ?', [now, postId])
  const user = findUserById(authorId)
  return { comment: { id, postId, authorId, authorEmail: user?.email ? maskEmail(user.email) : '已注销用户', content, createdAt: now, updatedAt: now } }
}

export function importForumPost(shareCode: string, userId: string): ForumPostSnapshot | null {
  const row = getPostRow(shareCode)
  if (!row || row.category !== 'character' || row.status !== 'published') return null
  const post = rowToPost(row, false, true)
  const existing = queryDatabase<{ count: number }>('SELECT COUNT(*) AS count FROM forum_imports WHERE post_id = ? AND user_id = ?', [post.id, userId])[0]?.count === 1
  if (!existing) {
    executeDatabase('INSERT INTO forum_imports (post_id, user_id, created_at) VALUES (?, ?, ?)', [post.id, userId, Date.now()])
    executeDatabase('UPDATE forum_posts SET import_count = import_count + 1 WHERE id = ?', [post.id])
    post.importCount += 1
  }
  return post
}

export function deleteOwnForumPost(postId: string, authorId: string): boolean {
  const row = getPostRow(postId)
  if (!row || row.authorId !== authorId || row.status === 'deleted') return false
  // 软删除：帖子不再公开、分享码立即失效，同时保留最小记录便于管理员排查。
  executeDatabase("UPDATE forum_posts SET status = 'deleted', share_code = NULL, updated_at = ? WHERE id = ?", [Date.now(), postId])
  return true
}

export function createForumReport(postId: string, reporterId: string, reason: string): { ok: boolean; error?: string } {
  const post = getPostRow(postId)
  if (!post || post.status !== 'published') return { ok: false, error: '帖子不存在或不可举报' }
  if (post.category === 'character') return { ok: false, error: '角色卡由发布前审核处理，不支持发布后举报' }
  if (post.authorId === reporterId) return { ok: false, error: '不能举报自己的帖子' }
  try {
    executeDatabase('INSERT INTO forum_reports (id, post_id, reporter_id, reason, status, created_at) VALUES (?, ?, ?, ?, ?, ?)', [crypto.randomUUID(), postId, reporterId, reason, 'pending', Date.now()])
    return { ok: true }
  } catch (error) {
    if (error instanceof Error && error.message.toLowerCase().includes('unique')) return { ok: false, error: '你已经举报过该帖子，请等待管理员处理' }
    return { ok: false, error: '举报提交失败，请稍后重试' }
  }
}

export function listForumReports(status: 'pending' | 'resolved' | 'dismissed' = 'pending'): ForumReportView[] {
  const rows = queryDatabase<Record<string, unknown>>(
    'SELECT r.id, r.post_id AS postId, r.reporter_id AS reporterId, r.reason, r.status, r.resolution_note AS resolutionNote, r.created_at AS createdAt, r.reviewed_at AS reviewedAt, p.title AS postTitle, p.author_id AS postAuthorId, p.category AS postCategory FROM forum_reports r LEFT JOIN forum_posts p ON p.id = r.post_id WHERE r.status = ? ORDER BY r.created_at DESC LIMIT ?',
    [status, MAX_POSTS],
  )
  return rows.map((row) => {
    const reporter = findUserById(String(row.reporterId))
    const author = findUserById(String(row.postAuthorId || ''))
    return {
      id: String(row.id),
      postId: String(row.postId),
      reporterId: String(row.reporterId),
      reporterEmail: reporter?.email || '已注销用户',
      reason: String(row.reason),
      status: String(row.status) as 'pending' | 'resolved' | 'dismissed',
      ...(row.resolutionNote ? { resolutionNote: String(row.resolutionNote) } : {}),
      createdAt: Number(row.createdAt),
      ...(row.reviewedAt ? { reviewedAt: Number(row.reviewedAt) } : {}),
      postTitle: row.postTitle ? String(row.postTitle) : '已删除帖子',
      postAuthorEmail: author?.email || '已注销用户',
      postCategory: String(row.postCategory || 'other'),
    }
  })
}

export function resolveForumReport(reportId: string, status: 'resolved' | 'dismissed', note?: string): boolean {
  const report = queryDatabase<{ post_id: string }>('SELECT post_id FROM forum_reports WHERE id = ? AND status = ?', [reportId, 'pending'])[0]
  if (!report) return false
  executeDatabase('UPDATE forum_reports SET status = ?, resolution_note = ?, reviewed_at = ? WHERE id = ?', [status, note?.slice(0, 300) || null, Date.now(), reportId])
  return true
}

export function moderateForumPost(postId: string, status: Exclude<ForumPostStatus, 'pending'>, reason?: string): boolean {
  const row = getPostRow(postId)
  if (!row) return false
  executeDatabase('UPDATE forum_posts SET status = ?, reject_reason = ?, reviewed_at = ?, updated_at = ? WHERE id = ?', [status, reason?.slice(0, 300) || null, Date.now(), Date.now(), postId])
  return true
}

export function deleteForumComment(commentId: string): boolean {
  const row = queryDatabase<{ post_id: string; status: string }>('SELECT post_id, status FROM forum_comments WHERE id = ?', [commentId])[0]
  if (!row || row.status === 'deleted') return false
  executeDatabase("UPDATE forum_comments SET status = 'deleted', updated_at = ? WHERE id = ?", [Date.now(), commentId])
  if (row.status === 'published') executeDatabase('UPDATE forum_posts SET comment_count = MAX(0, comment_count - 1), updated_at = ? WHERE id = ?', [Date.now(), row.post_id])
  return true
}

export function listForumAdminPosts(status?: ForumPostStatus): ForumPostSnapshot[] {
  const rows = queryDatabase<Record<string, unknown>>(
    'SELECT id, share_code AS shareCode, author_id AS authorId, title, description, category, prompt_license AS promptLicense, system_prompt AS systemPrompt, personality, background, speaking_style AS speakingStyle, relationship, status, reject_reason AS rejectReason, like_count AS likeCount, view_count AS viewCount, comment_count AS commentCount, import_count AS importCount, created_at AS createdAt, updated_at AS updatedAt, reviewed_at AS reviewedAt FROM forum_posts WHERE (? IS NULL OR status = ?) ORDER BY CASE WHEN status = \'pending\' THEN 0 ELSE 1 END, created_at DESC LIMIT ?',
    [status || null, status || null, MAX_POSTS],
  )
  // 管理后台保留完整邮箱：审核与违规处理需要能定位到具体账号
  return rows.map((row) => rowToPost(row, false, true, true))
}
