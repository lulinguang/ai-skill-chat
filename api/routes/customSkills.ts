import { Router, Request, Response } from 'express'
import { requireAuth } from './auth.js'
import { withLock } from '../services/dataStore.js'
import { logger } from '../services/logger.js'
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const customDir = path.join(__dirname, '..', '..', 'data', 'custom-skills')
if (!fs.existsSync(customDir)) {
  fs.mkdirSync(customDir, { recursive: true })
}

export const customSkillsRouter = Router()

export interface CustomSkill {
  id: string
  name: string
  description: string
  icon: string
  systemPrompt: string
  sourceLicense?: 'EPK216open' | 'EPK216use'
  sourcePostId?: string
  personality?: string
  background?: string
  speakingStyle?: string
  relationship?: string
}

const MAX_SKILLS = 20
const MAX_NAME = 50
const MAX_DESC = 100
const MAX_PROMPT = 4000

function userPath(userId: string): string {
  return path.join(customDir, `${userId}.json`)
}

// 读取自定义角色（公开，供 chat 路由校验 systemPrompt 用）
export function readCustomSkills(userId: string): CustomSkill[] {
  try {
    const raw = fs.readFileSync(userPath(userId), 'utf-8')
    const arr = JSON.parse(raw)
    return Array.isArray(arr) ? arr : []
  } catch {
    return []
  }
}

function writeSkills(userId: string, skills: CustomSkill[]): void {
  const tmp = userPath(userId) + '.tmp'
  fs.writeFileSync(tmp, JSON.stringify(skills, null, 2), 'utf-8')
  fs.renameSync(tmp, userPath(userId))
}

function editableFields(skill: CustomSkill): string {
  return JSON.stringify({ name: skill.name, description: skill.description, icon: skill.icon, systemPrompt: skill.systemPrompt, personality: skill.personality, background: skill.background, speakingStyle: skill.speakingStyle, relationship: skill.relationship })
}

function isValidSkill(s: any): s is CustomSkill {
  return (
    s &&
    typeof s === 'object' &&
    typeof s.id === 'string' && s.id.length <= 50 && /^[a-zA-Z0-9_-]+$/.test(s.id) &&
    typeof s.name === 'string' && s.name.length > 0 && s.name.length <= MAX_NAME &&
    typeof s.description === 'string' && s.description.length > 0 && s.description.length <= MAX_DESC &&
    typeof s.icon === 'string' && s.icon.length <= 30 &&
    typeof s.systemPrompt === 'string' && s.systemPrompt.length > 0 && s.systemPrompt.length <= MAX_PROMPT &&
    (!s.sourceLicense || s.sourceLicense === 'EPK216open' || s.sourceLicense === 'EPK216use') &&
    (!s.sourcePostId || typeof s.sourcePostId === 'string' && /^[a-f0-9-]{36}$/i.test(s.sourcePostId)) &&
    (!s.personality || typeof s.personality === 'string') &&
    (!s.background || typeof s.background === 'string') &&
    (!s.speakingStyle || typeof s.speakingStyle === 'string') &&
    (!s.relationship || typeof s.relationship === 'string')
  )
}

// 调试用：返回第一个校验失败的字段
function validateSkillError(s: any): string | null {
  if (!s || typeof s !== 'object') return 'not object'
  if (typeof s.id !== 'string') return `id not string: ${typeof s.id}`
  if (s.id.length > 50) return `id too long: ${s.id.length}`
  if (!/^[a-zA-Z0-9_-]+$/.test(s.id)) return `id invalid chars: ${s.id}`
  if (typeof s.name !== 'string') return `name not string: ${typeof s.name}`
  if (s.name.length === 0) return 'name empty'
  if (s.name.length > MAX_NAME) return `name too long: ${s.name.length}`
  if (typeof s.description !== 'string') return `description not string: ${typeof s.description}`
  if (s.description.length === 0) return 'description empty'
  if (s.description.length > MAX_DESC) return `description too long: ${s.description.length}`
  if (typeof s.icon !== 'string') return `icon not string: ${typeof s.icon}`
  if (s.icon.length > 30) return `icon too long: ${s.icon.length}`
  if (typeof s.systemPrompt !== 'string') return `systemPrompt not string: ${typeof s.systemPrompt}`
  if (s.systemPrompt.length === 0) return 'systemPrompt empty'
  if (s.systemPrompt.length > MAX_PROMPT) return `systemPrompt too long: ${s.systemPrompt.length}`
  return null
}

// 获取全部自定义角色
customSkillsRouter.get('/custom-skills', (req: Request, res: Response) => {
  if (!requireAuth(req, res)) return
  const userId = (req as any).user.id
  res.json({ skills: readCustomSkills(userId) })
})

// 全量替换自定义角色（前端增删改后整体上传）
customSkillsRouter.post('/custom-skills', async (req: Request, res: Response) => {
  if (!requireAuth(req, res)) return
  const userId = (req as any).user.id
  const { skills } = req.body
  logger.info('CUSTOM_SKILLS_SAVE', { userId, count: Array.isArray(skills) ? skills.length : -1, bodyLen: JSON.stringify(req.body).length })
  if (!Array.isArray(skills) || skills.length > MAX_SKILLS) {
    res.status(400).json({ error: `角色列表无效（最多 ${MAX_SKILLS} 个）` })
    return
  }
  const currentSkills = readCustomSkills(userId)
  const currentById = new Map(currentSkills.map((skill) => [skill.id, skill]))
  for (const s of skills) {
    if (!isValidSkill(s)) {
      const reason = validateSkillError(s)
      logger.info('CUSTOM_SKILLS_INVALID', { userId, reason, skill: JSON.stringify(s).slice(0, 500) })
      res.status(400).json({ error: '角色数据格式无效' })
      return
    }
  }
  await withLock(`custom:${userId}`, () => {
    for (const skill of skills as CustomSkill[]) {
      const current = currentById.get(skill.id)
      if (current?.sourceLicense === 'EPK216use' && editableFields(current) !== editableFields(skill)) {
        throw new Error('EPK216use 角色仅允许使用，不允许编辑')
      }
    }
    const safeSkills = (skills as CustomSkill[]).map((skill) => {
      const current = currentById.get(skill.id)
      return current?.sourceLicense === 'EPK216use'
        ? { ...skill, sourceLicense: current.sourceLicense, sourcePostId: current.sourcePostId }
        : skill
    })
    writeSkills(userId, safeSkills)
  })
  res.json({ success: true, count: skills.length })
})

customSkillsRouter.put('/custom-skills/:skillId', async (req: Request, res: Response) => {
  if (!requireAuth(req, res)) return
  const userId = (req as any).user.id
  const skillId = req.params.skillId
  const { skill } = req.body
  if (typeof skillId !== 'string' || !/^[a-zA-Z0-9_-]+$/.test(skillId) || skillId.length > 50 || !skill || skill.id !== skillId || !isValidSkill(skill)) {
    res.status(400).json({ error: '角色数据格式无效' })
    return
  }
  await withLock(`custom:${userId}`, () => {
    const skills = readCustomSkills(userId)
    const index = skills.findIndex((item) => item.id === skillId)
    if (index >= 0) {
      if (skills[index].sourceLicense === 'EPK216use' && editableFields(skills[index]) !== editableFields(skill)) {
        throw new Error('EPK216use 角色仅允许使用，不允许编辑')
      }
      skills[index] = { ...skill, sourceLicense: skills[index].sourceLicense, sourcePostId: skills[index].sourcePostId }
    } else {
      if (skills.length >= MAX_SKILLS) throw new Error('角色数量已达上限')
      skills.push(skill)
    }
    writeSkills(userId, skills)
  }).catch((error) => {
    res.status(400).json({ error: error instanceof Error ? error.message : '保存失败' })
  })
  if (!res.headersSent) res.json({ success: true })
})

customSkillsRouter.delete('/custom-skills/:skillId', async (req: Request, res: Response) => {
  if (!requireAuth(req, res)) return
  const userId = (req as any).user.id
  const skillId = req.params.skillId
  if (typeof skillId !== 'string' || !/^[a-zA-Z0-9_-]+$/.test(skillId) || skillId.length > 50) {
    res.status(400).json({ error: '无效的角色 ID' })
    return
  }
  await withLock(`custom:${userId}`, () => {
    writeSkills(userId, readCustomSkills(userId).filter((skill) => skill.id !== skillId))
  })
  res.json({ success: true })
})
