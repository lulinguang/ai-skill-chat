import { useState, useRef, useEffect, memo } from 'react'
import { useChatStore } from '../store/chatStore'
import { Send, Loader2, MapPin, X, ImagePlus, Clapperboard } from 'lucide-react'

const scenes = [
  { id: 'train', label: '列车' },
  { id: 'rain', label: '雨夜' },
  { id: 'cafe', label: '咖啡馆' },
  { id: 'stars', label: '观星台' },
]

const MAX_IMAGE_DATA_URL_LENGTH = 360_000
const MAX_IMAGE_SIDE = 1024

function compressImage(image: HTMLImageElement): string | null {
  const originalMaxSide = Math.max(image.width, image.height)
  let maxSide = Math.min(MAX_IMAGE_SIDE, originalMaxSide)

  while (maxSide >= 384) {
    const scale = Math.min(1, maxSide / originalMaxSide)
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(image.width * scale))
    canvas.height = Math.max(1, Math.round(image.height * scale))
    const context = canvas.getContext('2d')
    if (!context) return null

    context.drawImage(image, 0, 0, canvas.width, canvas.height)
    for (const quality of [0.9, 0.82, 0.74]) {
      const dataUrl = canvas.toDataURL('image/jpeg', quality)
      if (dataUrl.length <= MAX_IMAGE_DATA_URL_LENGTH) return dataUrl
    }
    maxSide = Math.floor(maxSide * 0.8)
  }

  return null
}

export const ChatInput = memo(function ChatInput() {
  const [input, setInput] = useState('')
  const [imageDataUrl, setImageDataUrl] = useState('')
  const [imageError, setImageError] = useState('')
  const { sendMessage, isLoading, sceneId, setSceneId, sceneDescriptionEnabled, setSceneDescription } = useChatStore()
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto'
      textareaRef.current.style.height = Math.min(textareaRef.current.scrollHeight, 100) + 'px'
    }
  }, [input])

  const handleSend = async () => {
    const trimmed = input.trim()
    if ((!trimmed && !imageDataUrl) || isLoading) return
    setInput('')
    setImageDataUrl('')
    setImageError('')
    await sendMessage(trimmed, imageDataUrl || undefined)
  }

  const handleImageChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setImageError('仅支持 JPG、PNG 或 WebP 图片')
      return
    }
    const image = new Image()
    const reader = new FileReader()
    reader.onload = () => {
      image.onload = () => {
        const dataUrl = compressImage(image)
        if (!dataUrl) {
          setImageError('图片过大，请选择更小的图片')
          return
        }
        setImageDataUrl(dataUrl)
        setImageError('')
      }
      image.onerror = () => setImageError('无法读取图片，请换一张重试')
      image.src = String(reader.result)
    }
    reader.onerror = () => setImageError('无法读取图片，请换一张重试')
    reader.readAsDataURL(file)
  }

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      handleSend()
    }
  }

  const handleFocus = () => {
    window.dispatchEvent(new Event('chat-input-focus'))
  }

  return (
    <div
      className="flex-shrink-0 border-t-2 border-game-line bg-game-chrome p-2 md:p-2.5"
      style={{ paddingBottom: 'calc(env(safe-area-inset-bottom, 0px) + 0.625rem)' }}
    >
      <div className="max-w-3xl mx-auto">
        {/* 场景 / 演出切换：游戏里是一排方角浅灰按钮 */}
        <div className="mb-2 flex items-center gap-1.5 overflow-x-auto">
          <MapPin size={12} className="shrink-0 text-game-faint" />
          {scenes.map((scene) => (
            <button key={scene.id} onClick={() => setSceneId(sceneId === scene.id ? null : scene.id)} className={`shrink-0 rounded-[3px] px-2 py-1 text-[10px] transition-colors ${sceneId === scene.id ? 'bg-game-self/50 text-game-ink' : 'bg-game-shell text-game-mute hover:border-game-edge border border-transparent'}`}>
              {scene.label}
            </button>
          ))}
          {sceneId && <button onClick={() => setSceneId(null)} title="退出场景" className="p-1 text-game-faint hover:text-game-ink"><X size={11} /></button>}
          <span className="mx-0.5 h-4 w-px shrink-0 bg-game-line" />
          <button
            onClick={() => setSceneDescription(!sceneDescriptionEnabled)}
            title={sceneDescriptionEnabled ? '关闭演出描写（角色动作/场景）' : '开启演出描写（角色动作/场景）'}
            aria-pressed={sceneDescriptionEnabled}
            className={`shrink-0 inline-flex items-center gap-1 rounded-[3px] px-2 py-1 text-[10px] transition-colors ${sceneDescriptionEnabled ? 'bg-game-self/50 text-game-ink' : 'bg-game-shell text-game-mute hover:border-game-edge border border-transparent'}`}
          >
            <Clapperboard size={11} />
            演出
          </button>
        </div>

        {/* 输入栏：游戏里是「方角浅灰按钮 + 方角浅灰输入框」，无圆角、无光晕 */}
        <div className="flex items-end gap-1.5">
          <input ref={fileInputRef} type="file" accept="image/jpeg,image/png,image/webp" onChange={handleImageChange} className="hidden" />
          <button
            onClick={() => fileInputRef.current?.click()}
            disabled={isLoading}
            title="发送图片"
            className="flex-shrink-0 w-9 h-9 md:w-10 md:h-10 rounded-[3px] bg-game-shell border-2 border-game-line text-game-mute hover:border-game-edge hover:text-game-ink disabled:opacity-50 transition-colors"
          >
            <ImagePlus size={16} className="mx-auto" />
          </button>
          <textarea
            ref={textareaRef}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            onFocus={handleFocus}
            placeholder={imageDataUrl ? '添加一句话（可选）...' : '输入你的消息...'}
            rows={1}
            disabled={isLoading}
            className="flex-1 rounded-[3px] bg-game-shell border-2 border-game-line text-game-ink text-sm placeholder-game-faint resize-none outline-none focus:border-game-edge px-2.5 py-2 max-h-[100px] font-body disabled:opacity-50"
          />
          <button
            onClick={handleSend}
            disabled={(!input.trim() && !imageDataUrl) || isLoading}
            className="flex-shrink-0 w-9 h-9 md:w-10 md:h-10 rounded-[3px] bg-game-self border-2 border-game-selfEdge hover:brightness-105 disabled:bg-game-edge/40 disabled:border-game-line disabled:cursor-not-allowed transition-colors flex items-center justify-center"
          >
            {isLoading ? (
              <Loader2 size={16} className="text-game-ink animate-spin md:size-[18px]" />
            ) : (
              <Send size={16} className={`md:size-[17px] ${input.trim() ? 'text-game-ink' : 'text-game-ink/35'}`} />
            )}
          </button>
        </div>

        {(imageDataUrl || imageError) && (
          <div className="mt-2 flex items-center gap-2">
            {imageDataUrl && <div className="relative"><img src={imageDataUrl} alt="待发送图片" className="h-14 w-14 rounded-[3px] object-cover border-2 border-game-line" /><button onClick={() => setImageDataUrl('')} title="移除图片" className="absolute -right-1.5 -top-1.5 rounded-[3px] bg-game-avatar px-1 text-white text-[10px]">×</button></div>}
            {imageError && <span className="text-[11px] text-red-500">{imageError}</span>}
          </div>
        )}
      </div>
    </div>
  )
})
