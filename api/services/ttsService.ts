import crypto from 'crypto'
import fs from 'fs'
import path from 'path'
import tencentcloud from 'tencentcloud-sdk-nodejs'
import { fileURLToPath } from 'url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const CONFIG_PATH = path.join(__dirname, '..', '..', '.tts-config.json')
const MAX_TTS_TEXT_LENGTH = 500
const MAX_TTS_REQUEST_LENGTH = 140
const SUPPORTED_VOICE_SKILLS = ['cyrene', 'xiadie', 'baie', 'firefly', 'kafuka'] as const

type VoiceSkillId = typeof SUPPORTED_VOICE_SKILLS[number]

interface TtsConfig {
  enabled: boolean
  secretId: string
  secretKey: string
  appId: number
  region: string
  cyreneFastVoiceType: string
  xiadieFastVoiceType: string
  baieFastVoiceType: string
  fireflyFastVoiceType: string
  kafukaFastVoiceType: string
}

function getConfig(): TtsConfig {
  try {
    if (fs.existsSync(CONFIG_PATH)) {
      const config = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf-8')) as Partial<TtsConfig>
      return {
        enabled: config.enabled !== false,
        secretId: config.secretId || '',
        secretKey: config.secretKey || '',
        appId: Number(config.appId) || 0,
        region: config.region || 'ap-guangzhou',
        cyreneFastVoiceType: config.cyreneFastVoiceType || '',
        xiadieFastVoiceType: config.xiadieFastVoiceType || '',
        baieFastVoiceType: config.baieFastVoiceType || '',
        fireflyFastVoiceType: config.fireflyFastVoiceType || '',
        kafukaFastVoiceType: config.kafukaFastVoiceType || '',
      }
    }
  } catch {}
  return { enabled: true, secretId: '', secretKey: '', appId: 0, region: 'ap-guangzhou', cyreneFastVoiceType: '', xiadieFastVoiceType: '', baieFastVoiceType: '', fireflyFastVoiceType: '', kafukaFastVoiceType: '' }
}

function saveConfig(config: TtsConfig): void {
  fs.writeFileSync(CONFIG_PATH, JSON.stringify(config, null, 2), 'utf-8')
}

function mask(value: string): string {
  return value.length > 8 ? `${value.slice(0, 4)}****${value.slice(-4)}` : value ? '****' : ''
}

export function getTtsConfigMasked() {
  const config = getConfig()
  return {
    enabled: config.enabled,
    hasCredentials: Boolean(config.secretId && config.secretKey && config.appId),
    secretId: mask(config.secretId),
    appId: config.appId || undefined,
    region: config.region,
    cyreneFastVoiceType: mask(config.cyreneFastVoiceType),
    xiadieFastVoiceType: mask(config.xiadieFastVoiceType),
    baieFastVoiceType: mask(config.baieFastVoiceType),
    fireflyFastVoiceType: mask(config.fireflyFastVoiceType),
    kafukaFastVoiceType: mask(config.kafukaFastVoiceType),
  }
}

export function updateTtsConfig(input: Partial<TtsConfig>): boolean {
  const current = getConfig()
  const next: TtsConfig = {
    enabled: input.enabled ?? current.enabled,
    secretId: input.secretId?.trim() || current.secretId,
    secretKey: input.secretKey?.trim() || current.secretKey,
    appId: Number(input.appId) || current.appId,
    region: input.region?.trim() || current.region,
    cyreneFastVoiceType: input.cyreneFastVoiceType?.trim() || current.cyreneFastVoiceType,
    xiadieFastVoiceType: input.xiadieFastVoiceType?.trim() || current.xiadieFastVoiceType,
    baieFastVoiceType: input.baieFastVoiceType?.trim() || current.baieFastVoiceType,
    fireflyFastVoiceType: input.fireflyFastVoiceType?.trim() || current.fireflyFastVoiceType,
    kafukaFastVoiceType: input.kafukaFastVoiceType?.trim() || current.kafukaFastVoiceType,
  }
  if (!next.secretId || !next.secretKey || !next.appId || !next.cyreneFastVoiceType) return false
  saveConfig(next)
  return true
}

export function setTtsEnabled(enabled: boolean): void {
  const config = getConfig()
  saveConfig({ ...config, enabled })
}

export function isSupportedVoiceSkill(skillId: string): skillId is VoiceSkillId {
  return SUPPORTED_VOICE_SKILLS.includes(skillId as VoiceSkillId)
}

function getFastVoiceType(config: TtsConfig, skillId: VoiceSkillId): string {
  if (skillId === 'xiadie') return config.xiadieFastVoiceType
  if (skillId === 'baie') return config.baieFastVoiceType
  if (skillId === 'firefly') return config.fireflyFastVoiceType
  if (skillId === 'kafuka') return config.kafukaFastVoiceType
  return config.cyreneFastVoiceType
}

export function hasVoiceForSkill(skillId: string): boolean {
  const config = getConfig()
  return config.enabled && isSupportedVoiceSkill(skillId) && Boolean(getFastVoiceType(config, skillId))
}

function splitSpeechText(text: string): string[] {
  const characters = Array.from(text)
  const chunks: string[] = []
  let start = 0
  while (start < characters.length) {
    let end = Math.min(start + MAX_TTS_REQUEST_LENGTH, characters.length)
    if (end < characters.length) {
      for (let index = end - 1; index > start; index -= 1) {
        if ('，。！？；、,.!?;'.includes(characters[index])) {
          end = index + 1
          break
        }
      }
    }
    chunks.push(characters.slice(start, end).join(''))
    start = end
  }
  return chunks.filter(Boolean)
}

export async function synthesizeSpeech(skillId: VoiceSkillId, text: string): Promise<Buffer> {
  const config = getConfig()
  const fastVoiceType = getFastVoiceType(config, skillId)
  if (!config.secretId || !config.secretKey || !config.appId || !fastVoiceType) {
    throw new Error('腾讯云语音尚未配置')
  }
  const cleanText = text.replace(/\s+/g, ' ').trim()
  if (!cleanText || cleanText.length > MAX_TTS_TEXT_LENGTH) throw new Error('语音文本长度无效')
  const client = new tencentcloud.tts.v20190823.Client({
    credential: { secretId: config.secretId, secretKey: config.secretKey },
    region: config.region,
    profile: { httpProfile: { reqTimeout: 30 } },
  })
  const audioParts: Buffer[] = []
  for (const part of splitSpeechText(cleanText)) {
    const response = await client.TextToVoice({
      Text: part,
      SessionId: crypto.randomUUID().replace(/-/g, '').slice(0, 32),
      ModelType: 1,
      VoiceType: 200000000,
      FastVoiceType: fastVoiceType,
      Codec: 'mp3',
      SampleRate: 24000,
      PrimaryLanguage: 1,
      ProjectId: 0,
    })
    if (!response.Audio) throw new Error('腾讯云未返回语音音频')
    audioParts.push(Buffer.from(response.Audio, 'base64'))
  }
  return Buffer.concat(audioParts)
}
