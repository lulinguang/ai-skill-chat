import { Router } from 'express'
import { createFeedback, isFeedbackCategory } from '../services/feedbackService.js'
import { requireAuth } from './auth.js'

export const feedbackRouter = Router()

feedbackRouter.post('/feedback', (req, res) => {
  if (!requireAuth(req, res)) return
  const { category, content } = req.body
  if (!isFeedbackCategory(category)) {
    res.status(400).json({ error: '反馈分类无效' })
    return
  }
  if (typeof content !== 'string' || content.trim().length < 20 || content.trim().length > 2000) {
    res.status(400).json({ error: '反馈内容需为 20-2000 个字符' })
    return
  }
  const user = (req as any).user as { id: string; email: string }
  const feedback = createFeedback(user.id, user.email, category, content.trim())
  res.status(201).json({ feedback: { id: feedback.id, createdAt: feedback.createdAt } })
})
