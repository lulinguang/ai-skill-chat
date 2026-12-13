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
  /** 消息上方显示的角色名（游戏短信里每条消息都带发送者名） */
  speakerName?: string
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

export const MessageBubble = memo(function MessageBubble({ role, content, imageDataUrl, isLast, isStreaming, mood, proactive, avatar, speakerName, skillId, autoPlay, speechContent, voiceEnabled = false }: Props) {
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
        /* 游戏短信里的头像是正圆 */
        <img
          src={avatar}
          alt=""
          className="w-9 h-9 mt-5 mr-3 rounded-full object-cover flex-shrink-0 bg-game-avatar"
        />
      )}
      <div className={`max-w-[88%] md:max-w-[80%] ${proactive ? 'flex flex-col' : ''}`}>
        {/* 游戏里每条消息上方显示发送者名字 */}
        {!isUser && (speakerName || proactive) && (
          <span className="block mb-1 ml-1 text-[11px] leading-none text-game-mute">
            {proactive ? '主动搭话' : speakerName}
          </span>
        )}
      {/* 注意：背景色与圆角必须由「二选一」的分支各自提供。
          若在同一元素上同时挂 bg-game-self 和 bg-game-bubble，生效顺序取决于编译后
          CSS 的顺序（Tailwind 同属性类冲突与 class 书写顺序无关），会随机出错。 */}
      <div
        className={`px-3.5 md:px-4 py-2.5 md:py-3 text-[13px] md:text-sm leading-relaxed game-bubble-outline text-game-ink ${
          isUser
            /* 自己的消息：游戏标志性金色气泡，靠头像侧给一点圆角 */
            ? 'bg-game-self rounded-msg-out'
            /* 他人消息：浅灰气泡 */
            : 'bg-game-bubble rounded-msg-in'
        }`}
      >
        {isUser ? (
          <div className="space-y-2">
            {imageDataUrl && <img src={imageDataUrl} alt="用户发送的图片" className="max-h-72 max-w-full rounded-lg object-contain" />}
            {content && <p className="whitespace-pre-wrap break-words">{content}</p>}
          </div>
        ) : (
          <>
            <div className="prose game-prose max-w-none text-[13px] md:text-sm [&>*:first-child]:mt-0 [&>*:last-child]:mb-0">
              <ReactMarkdown components={{
                img: () => null,
                a: ({ href, children }) => href === '/role-aside'
                  ? <span className="role-aside">{children}</span>
                  : <a href={href}>{children}</a>,
              }}>{formatRoleAsides(content)}</ReactMarkdown>
              {isStreaming && (
                <span className="inline-block w-1.5 h-3.5 ml-0.5 bg-game-ink/45 animate-pulse align-middle" />
              )}
            </div>
            {/* 心情标签：流式完成后显示 */}
            {mood && !isStreaming && (
              <div className="flex items-center gap-1.5 mt-2 pt-2 border-t border-game-line/30">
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
              <div className="mt-2 pt-2 border-t border-game-line/30">
                <button onClick={() => { void playSpeech() }} title={isSpeaking ? '停止播放' : '播放角色语音'} className="inline-flex items-center gap-1.5 text-[10px] text-game-mute hover:text-pink-500 transition-colors">
                  {isSpeaking ? <Square size={11} fill="currentColor" /> : <Volume2 size={13} />}{isSpeaking ? '停止播放' : isAutoVoiceEnabled() ? '播放语音' : '播放并启用自动语音'}
                </button>
                {speechError && <p className="mt-1 text-[10px] text-red-500">{speechError}</p>}
              </div>
            )}
          </>
        )}
      </div>
      </div>
    </div>
  )
})
