import { memo, useEffect, useRef, useState } from 'react'
import ReactMarkdown from 'react-markdown'
import { Square, Volume2 } from 'lucide-react'
import { getMoodConfig } from '../utils/moodConfig'
import { getAuthToken } from '../store/authStore'
import { enableAutoVoice, isAutoVoiceEnabled, playVoiceAudio } from '../utils/voicePlayback'

interface Props {
  role: 'user' | 'assistant'
  content: string
  imageDataUrl?: string
  isLast: boolean
  isStreaming?: boolean
  mood?: { mood: string; intensity: number }
  proactive?: boolean
  avatar?: string
  skillId?: string
  autoPlay?: boolean
  speechContent?: string
  voiceEnabled?: boolean
}

function formatRoleAsides(content: string): string {
  return content
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/(^|[^\]])([（(][^（）()\n]*[\u4e00-\u9fff][^（）()\n]{0,120}[）)])/gm, '$1[$2](/role-aside)')
}

export const MessageBubble = memo(function MessageBubble({ role, content, imageDataUrl, isLast, isStreaming, mood, proactive, avatar, skillId, autoPlay, speechContent, voiceEnabled = false }: Props) {
  const isUser = role === 'user'
  const [isSpeaking, setIsSpeaking] = useState(false)
  const [speechError, setSpeechError] = useState('')
  const stopAudioRef = useRef<(() => void) | null>(null)
  const streamedRef = useRef(false)
  const canSpeak = voiceEnabled && !isUser && ['cyrene', 'xiadie', 'baie', 'firefly', 'kafuka'].includes(skillId || '') && !isStreaming && Boolean(content.trim()) && Boolean(getAuthToken())
  // 朗读时剔除括号演出描写（（动作/场景）），避免 TTS 读出演出的舞台提示
  const textToSpeak = (speechContent || content).replace(/[（(][^（）()\n]*[）)]/g, '').replace(/[ \t]+/g, ' ').trim()

  const stopSpeaking = () => {
    stopAudioRef.current?.()
    stopAudioRef.current = null
    setIsSpeaking(false)
  }

  const playSpeech = async (manual = true) => {
    if (isSpeaking) {
      stopSpeaking()
      return
    }
    setSpeechError('')
    setIsSpeaking(true)
    try {
      if (manual) await enableAutoVoice()
      const response = await fetch('/api/tts/speak', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${getAuthToken()}` },
        body: JSON.stringify({ skillId, text: textToSpeak }),
      })
      if (!response.ok) {
        const data = await response.json().catch(() => ({}))
        throw new Error(data.error || '语音生成失败')
      }
      const stopAudio = await playVoiceAudio(await response.arrayBuffer(), stopSpeaking)
      stopAudioRef.current = stopAudio
    } catch (error) {
      setSpeechError(error instanceof Error ? error.message : '语音生成失败')
      stopSpeaking()
    }
  }

  useEffect(() => {
    if (isStreaming) streamedRef.current = true
  }, [isStreaming])

  useEffect(() => {
    if (!autoPlay || !streamedRef.current || !canSpeak || isSpeaking || !isAutoVoiceEnabled()) return
    streamedRef.current = false
    void playSpeech(false)
  }, [autoPlay, canSpeak, isSpeaking, textToSpeak])

  useEffect(() => {
    if (!voiceEnabled) stopSpeaking()
  }, [voiceEnabled])

  useEffect(() => stopSpeaking, [])

  return (
    <div
      className={`flex ${isUser ? 'justify-end' : 'justify-start'} ${
        isLast ? 'animate-fade-slide-in' : ''
      }`}
    >
      {!isUser && avatar && (
        <img src={avatar} alt="" className="w-7 h-7 mt-1 mr-2 rounded-full object-cover border border-gray-200 dark:border-white/[0.12] flex-shrink-0" />
      )}
      <div className={`max-w-[88%] md:max-w-[80%] ${proactive ? 'flex flex-col' : ''}`}>
        {proactive && (
          <div className="flex items-center gap-1 mb-1 ml-1">
            <span className="w-1 h-1 rounded-full bg-amber-glow animate-pulse" />
            <span className="text-[10px] text-gray-400 dark:text-white/25">主动搭话</span>
          </div>
        )}
      <div
        className={`rounded-2xl px-4 md:px-5 py-3 md:py-3.5 transition-shadow duration-200 ${
          isUser
            ? 'bg-amber-glow/12 border border-amber-glow/15 text-gray-900 dark:text-white/90 shadow-[0_0_20px_rgb(var(--color-glow)_/_0.04)]'
            : 'bg-gray-100 dark:bg-surface-700/50 backdrop-blur-sm border border-gray-200 dark:border-white/[0.06] text-gray-800 dark:text-white/85'
        }`}
      >
        {isUser ? (
          <div className="space-y-2">
            {imageDataUrl && <img src={imageDataUrl} alt="用户发送的图片" className="max-h-72 max-w-full rounded-lg object-contain" />}
            {content && <p className="text-sm leading-relaxed whitespace-pre-wrap break-words">{content}</p>}
          </div>
        ) : (
          <>
            <div className="prose prose-invert prose-sm max-w-none text-[13px] md:text-sm [&>*:first-child]:mt-0 [&>*:last-child]:mb-0">
              <ReactMarkdown components={{
                img: () => null,
                a: ({ href, children }) => href === '/role-aside'
                  ? <span className="role-aside">{children}</span>
                  : <a href={href}>{children}</a>,
              }}>{formatRoleAsides(content)}</ReactMarkdown>
              {isStreaming && (
                <span className="inline-block w-1.5 h-3.5 ml-0.5 bg-amber-glow/60 animate-pulse align-middle" />
              )}
            </div>
            {/* 心情标签：流式完成后显示 */}
            {mood && !isStreaming && (
              <div className="flex items-center gap-1.5 mt-2 pt-2 border-t border-gray-200/50 dark:border-white/[0.04]">
                <span
                  className={`w-1.5 h-1.5 rounded-full ${getMoodConfig(mood.mood).dot}`}
                  style={{ opacity: 0.4 + mood.intensity * 0.6 }}
                />
                <span className={`text-[10px] ${getMoodConfig(mood.mood).text}`} style={{ opacity: 0.6 + mood.intensity * 0.4 }}>
                  {getMoodConfig(mood.mood).label}
                </span>
              </div>
            )}
            {canSpeak && (
              <div className="mt-2 pt-2 border-t border-gray-200/50 dark:border-white/[0.04]">
                <button onClick={() => { void playSpeech() }} title={isSpeaking ? '停止播放' : '播放角色语音'} className="inline-flex items-center gap-1.5 text-[10px] text-gray-400 hover:text-pink-500 dark:text-white/30 dark:hover:text-pink-300 transition-colors">
                  {isSpeaking ? <Square size={11} fill="currentColor" /> : <Volume2 size={13} />}{isSpeaking ? '停止播放' : isAutoVoiceEnabled() ? '播放语音' : '播放并启用自动语音'}
                </button>
                {speechError && <p className="mt-1 text-[10px] text-red-400">{speechError}</p>}
              </div>
            )}
          </>
        )}
      </div>
      </div>
    </div>
  )
})
