import { Router, Request, Response } from 'express'
import { requireAdmin } from '../middleware/adminAuth.js'
import { getTtsConfigMasked, hasVoiceForSkill, isSupportedVoiceSkill, setTtsEnabled, synthesizeSpeech, updateTtsConfig } from '../services/ttsService.js'
import { requireAuth } from './auth.js'

export const ttsRouter = Router()

ttsRouter.post('/tts/config', requireAdmin, (_req, res) => {
  res.json(getTtsConfigMasked())
})

ttsRouter.get('/tts/status', (_req, res) => {
  const config = getTtsConfigMasked()
  res.json({ enabled: config.enabled })
})

ttsRouter.post('/tts/toggle', requireAdmin, (req, res) => {
  if (typeof req.body?.enabled !== 'boolean') {
    res.status(400).json({ error: '语音开关状态无效' })
    return
  }
  setTtsEnabled(req.body.enabled)
  res.json({ enabled: req.body.enabled })
})

ttsRouter.post('/tts/save-config', requireAdmin, (req, res) => {
  const { secretId, secretKey, appId, region, cyreneFastVoiceType, xiadieFastVoiceType, baieFastVoiceType, fireflyFastVoiceType, kafukaFastVoiceType } = req.body
  if (secretId !== undefined && (typeof secretId !== 'string' || secretId.length > 200)) {
    res.status(400).json({ error: 'SecretId 格式无效' })
    return
  }
  if (secretKey !== undefined && (typeof secretKey !== 'string' || secretKey.length > 300)) {
    res.status(400).json({ error: 'SecretKey 格式无效' })
    return
  }
  if (appId && (!Number.isInteger(Number(appId)) || Number(appId) <= 0)) {
    res.status(400).json({ error: 'AppId 必须是正整数' })
    return
  }
  if (region && (typeof region !== 'string' || !/^[a-z0-9-]{2,50}$/.test(region))) {
    res.status(400).json({ error: '地域格式无效，例如 ap-guangzhou' })
    return
  }
  for (const [label, voiceId] of [['昔涟', cyreneFastVoiceType], ['遐蝶', xiadieFastVoiceType], ['白厄', baieFastVoiceType], ['流萤', fireflyFastVoiceType], ['卡芙卡', kafukaFastVoiceType]] as const) {
    if (voiceId && (typeof voiceId !== 'string' || !/^WCHN-[a-f0-9]{16,64}$/i.test(voiceId))) {
      res.status(400).json({ error: `${label}复刻音色 ID 格式无效，应类似 WCHN-xxxxxxxx` })
      return
    }
  }
  if (!updateTtsConfig({ secretId, secretKey, appId: appId ? Number(appId) : undefined, region, cyreneFastVoiceType, xiadieFastVoiceType, baieFastVoiceType, fireflyFastVoiceType, kafukaFastVoiceType })) {
    res.status(400).json({ error: '请完整填写腾讯云凭证、AppId 与昔涟复刻音色 ID' })
    return
  }
  res.json({ success: true })
})

ttsRouter.post('/tts/speak', async (req, res) => {
  if (!requireAuth(req, res)) return
  const { skillId, text } = req.body
  if (typeof skillId !== 'string' || !isSupportedVoiceSkill(skillId)) {
    res.status(400).json({ error: '该角色暂不支持语音播放' })
    return
  }
  if (!hasVoiceForSkill(skillId)) {
    res.status(400).json({ error: '该角色尚未配置复刻音色' })
    return
  }
  if (typeof text !== 'string' || !text.trim() || text.length > 500) {
    res.status(400).json({ error: '语音文本长度无效' })
    return
  }
  try {
    const audio = await synthesizeSpeech(skillId, text)
    res.setHeader('Content-Type', 'audio/mpeg')
    res.setHeader('Cache-Control', 'private, max-age=300')
    res.send(audio)
  } catch (error) {
    res.status(502).json({ error: error instanceof Error ? error.message : '语音生成失败' })
  }
})
