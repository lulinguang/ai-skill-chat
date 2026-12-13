import { Router, Request, Response } from 'express'
import { requireAdmin } from '../middleware/adminAuth.js'
import { requireAuth } from './auth.js'
import {
  addForumComment,
  createForumPost,
  createForumReport,
  deleteOwnForumPost,
  deleteForumComment,
  getForumPost,
  importForumPost,
  listForumComments,
  listForumPosts,
  listForumAdminPosts,
  listForumReports,
  listMyForumPosts,
  moderateForumPost,
  resolveForumReport,
  toggleForumLike,
  type ForumPostCategory,
  type ForumPostStatus,
  type ForumSort,
} from '../services/forumService.js'

export const forumRouter = Router()

const categories = new Set<ForumPostCategory>(['character', 'assistant', 'story', 'other'])
const statuses = new Set<ForumPostStatus>(['pending', 'published', 'rejected', 'hidden', 'deleted'])
const sorts = new Set<ForumSort>(['latest', 'likes', 'imports', 'hot'])
const idPattern = /^[a-f0-9-]{36}$/i
const codePattern = /^AI-[A-F0-9]{10}$/

function validId(value: unknown): value is string {
  return typeof value === 'string' && idPattern.test(value)
}

function validatePostInput(body: any): { title: string; description: string; category: ForumPostCategory; promptLicense?: 'EPK216open' | 'EPK216use'; systemPrompt: string; personality?: string; background?: string; speakingStyle?: string; relationship?: string } | { error: string } {
  const title = typeof body?.title === 'string' ? body.title.trim() : ''
  const description = typeof body?.description === 'string' ? body.description.trim() : ''
  const systemPrompt = typeof body?.systemPrompt === 'string' ? body.systemPrompt.trim() : ''
  const category = body?.category
  const promptLicense = body?.promptLicense as 'EPK216open' | 'EPK216use' | undefined
  if (!title || title.length > 80) return { error: '标题应为 1 到 80 个字符' }
  if (!description || description.length > 240) return { error: '简介应为 1 到 240 个字符' }
  if (!categories.has(category)) return { error: '帖子分类无效' }
  if (systemPrompt.length > 4000) return { error: '角色提示词不能超过 4000 个字符' }
  if (category === 'character' && !systemPrompt) return { error: '角色卡投稿必须填写 System Prompt' }
  if (category === 'character' && promptLicense !== 'EPK216open' && promptLicense !== 'EPK216use') return { error: '请为新角色卡选择 EPK216open 或 EPK216use 协议' }
  const optional = (value: unknown, max: number) => typeof value === 'string' && value.trim() ? value.trim().slice(0, max) : undefined
  return {
    title,
    description,
    category,
    ...(category === 'character' ? { promptLicense } : {}),
    systemPrompt,
    personality: optional(body?.personality, 500),
    background: optional(body?.background, 1000),
    speakingStyle: optional(body?.speakingStyle, 500),
    relationship: optional(body?.relationship, 500),
  }
}

// 已发布帖子可公开浏览；发帖、点赞、评论和导入需要登录。
// scope=roles 只看角色卡；scope=discussion 只看讨论帖；不传则全部。
forumRouter.get('/forum/posts', (req: Request, res: Response) => {
  const sort = sorts.has(req.query.sort as ForumSort) ? req.query.sort as ForumSort : 'latest'
  const category = categories.has(req.query.category as ForumPostCategory) ? req.query.category as ForumPostCategory : undefined
  const onlyCharacters = req.query.scope === 'roles' ? true : req.query.scope === 'discussion' ? false : undefined
  const user = req.headers.authorization ? (requireAuth(req, res) ? (req as any).user : null) : null
  if (res.headersSent) return
  const limitParam = Number.parseInt(String(req.query.limit || ''), 10)
  const limit = Number.isFinite(limitParam) && limitParam > 0 ? limitParam : undefined
  res.json({ posts: listForumPosts(user?.id, sort, typeof req.query.q === 'string' ? req.query.q : '', category, onlyCharacters, limit) })
})

forumRouter.get('/forum/posts/:postId', (req: Request, res: Response) => {
  const user = req.headers.authorization ? (requireAuth(req, res) ? (req as any).user : null) : null
  if (res.headersSent) return
  const post = getForumPost(req.params.postId, user?.id)
  if (!post) { res.status(404).json({ error: '帖子不存在或尚未公开' }); return }
  res.json({ post })
})

forumRouter.get('/forum/posts/:postId/comments', (req: Request, res: Response) => {
  const post = getForumPost(req.params.postId)
  if (!post) { res.status(404).json({ error: '帖子不存在或尚未公开' }); return }
  res.json({ comments: listForumComments(post.id) })
})

forumRouter.post('/forum/posts', async (req: Request, res: Response) => {
  if (!requireAuth(req, res)) return
  const input = validatePostInput(req.body)
  if ('error' in input) { res.status(400).json(input); return }
  const result = await createForumPost((req as any).user.id, input)
  if (result.error) { res.status(400).json({ error: result.error }); return }
  res.status(201).json({
    ...result,
    message: input.category === 'character' ? '角色卡已提交审核' : '帖子已发布',
  })
})

forumRouter.get('/forum/my-posts', (req: Request, res: Response) => {
  if (!requireAuth(req, res)) return
  const onlyCharacters = req.query.scope === 'roles' ? true : req.query.scope === 'discussion' ? false : undefined
  res.json({ posts: listMyForumPosts((req as any).user.id, onlyCharacters) })
})

forumRouter.delete('/forum/posts/:postId', (req: Request, res: Response) => {
  if (!requireAuth(req, res)) return
  if (!validId(req.params.postId)) { res.status(400).json({ error: '帖子 ID 无效' }); return }
  if (!deleteOwnForumPost(req.params.postId, (req as any).user.id)) { res.status(404).json({ error: '帖子不存在、已删除或无权删除' }); return }
  res.json({ success: true })
})

forumRouter.post('/forum/posts/:postId/report', (req: Request, res: Response) => {
  if (!requireAuth(req, res)) return
  const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim() : ''
  if (!reason || reason.length > 300) { res.status(400).json({ error: '举报原因应为 1 到 300 个字符' }); return }
  const result = createForumReport(req.params.postId, (req as any).user.id, reason)
  if (!result.ok) { res.status(400).json({ error: result.error }); return }
  res.json({ success: true })
})

forumRouter.post('/forum/posts/:postId/like', (req: Request, res: Response) => {
  if (!requireAuth(req, res)) return
  const result = toggleForumLike(req.params.postId, (req as any).user.id)
  if (!result) { res.status(404).json({ error: '帖子不存在或不可点赞' }); return }
  res.json(result)
})

forumRouter.post('/forum/posts/:postId/comments', async (req: Request, res: Response) => {
  if (!requireAuth(req, res)) return
  const content = typeof req.body?.content === 'string' ? req.body.content.trim() : ''
  if (!content || content.length > 500) { res.status(400).json({ error: '评论应为 1 到 500 个字符' }); return }
  const result = await addForumComment(req.params.postId, (req as any).user.id, content)
  if (result.error) { res.status(400).json({ error: result.error }); return }
  res.status(201).json(result)
})

forumRouter.delete('/forum/comments/:commentId', (req: Request, res: Response) => {
  if (!requireAuth(req, res)) return
  // 普通用户只能删除自己的评论；管理员走下方管理接口。
  const commentId = req.params.commentId
  if (!validId(commentId)) { res.status(400).json({ error: '评论 ID 无效' }); return }
  // 当前 MVP 由管理员删除评论，用户侧保留接口占位以避免误删他人评论。
  res.status(403).json({ error: '评论删除请联系管理员' })
})

forumRouter.post('/forum/import/:shareCode', (req: Request, res: Response) => {
  if (!requireAuth(req, res)) return
  if (!codePattern.test(req.params.shareCode)) { res.status(400).json({ error: '分享码格式无效' }); return }
  const post = importForumPost(req.params.shareCode, (req as any).user.id)
  if (!post) { res.status(404).json({ error: '分享码不存在或帖子尚未公开' }); return }
  res.json({
    skill: {
      id: `custom-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      name: post.title,
      description: post.description,
      icon: 'Bot',
      systemPrompt: post.systemPrompt,
      sourceLicense: post.promptLicense,
      sourcePostId: post.id,
      personality: post.personality,
      background: post.background,
      speakingStyle: post.speakingStyle,
      relationship: post.relationship,
    },
    post,
  })
})

// ===== 管理员审核 =====
forumRouter.post('/admin/forum/posts', requireAdmin, (req: Request, res: Response) => {
  const status = req.body?.status
  if (status !== undefined && !statuses.has(status)) { res.status(400).json({ error: '帖子状态无效' }); return }
  res.json({ posts: listForumAdminPosts(status as ForumPostStatus | undefined) })
})

forumRouter.post('/admin/forum/reports', requireAdmin, (req: Request, res: Response) => {
  const status = req.body?.status
  if (status !== undefined && !['pending', 'resolved', 'dismissed'].includes(status)) { res.status(400).json({ error: '举报状态无效' }); return }
  res.json({ reports: listForumReports(status || 'pending') })
})

forumRouter.post('/admin/forum/reports/:reportId/resolve', requireAdmin, (req: Request, res: Response) => {
  const status = req.body?.status
  const note = typeof req.body?.note === 'string' ? req.body.note.trim().slice(0, 300) : undefined
  if (status !== 'resolved' && status !== 'dismissed') { res.status(400).json({ error: '处理状态无效' }); return }
  if (!resolveForumReport(req.params.reportId, status, note)) { res.status(404).json({ error: '举报不存在或已处理' }); return }
  res.json({ success: true })
})

forumRouter.post('/admin/forum/posts/:postId/moderate', requireAdmin, (req: Request, res: Response) => {
  const status = req.body?.status
  const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim().slice(0, 300) : undefined
  if (!statuses.has(status) || status === 'pending') { res.status(400).json({ error: '审核状态无效' }); return }
  if (!moderateForumPost(req.params.postId, status, reason)) { res.status(404).json({ error: '帖子不存在' }); return }
  res.json({ success: true })
})

forumRouter.post('/admin/forum/comments/:commentId/delete', requireAdmin, (req: Request, res: Response) => {
  if (!validId(req.params.commentId) || !deleteForumComment(req.params.commentId)) { res.status(404).json({ error: '评论不存在' }); return }
  res.json({ success: true })
})
