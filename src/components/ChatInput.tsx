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
      className="flex-shrink-0 border-t border-gray-200 dark:border-white/[0.04] bg-white/80 dark:bg-surface-900/80 backdrop-blur-xl p-3 md:p-4"
      style={{ paddingBottom: 'calc(env(safe-area-inset-bottom, 0px) + 0.75rem)' }}
    >
      <div className="max-w-3xl mx-auto">
        <div className="mb-2 flex items-center gap-1.5 overflow-x-auto">
          <MapPin size={12} className="shrink-0 text-gray-400 dark:text-white/25" />
          {scenes.map((scene) => (
            <button key={scene.id} onClick={() => setSceneId(sceneId === scene.id ? null : scene.id)} className={`shrink-0 rounded-md px-2 py-1 text-[10px] transition-colors ${sceneId === scene.id ? 'bg-amber-glow/15 text-amber-600 dark:text-amber-soft' : 'text-gray-400 hover:bg-gray-100 dark:text-white/25 dark:hover:bg-white/[0.04]'}`}>
              {scene.label}
            </button>
          ))}
          {sceneId && <button onClick={() => setSceneId(null)} title="退出场景" className="p-1 text-gray-400 dark:text-white/25"><X size={11} /></button>}
          <span className="mx-0.5 h-3.5 w-px shrink-0 bg-gray-200 dark:bg-white/10" />
          <button
            onClick={() => setSceneDescription(!sceneDescriptionEnabled)}
            title={sceneDescriptionEnabled ? '关闭演出描写（角色动作/场景）' : '开启演出描写（角色动作/场景）'}
            aria-pressed={sceneDescriptionEnabled}
            className={`shrink-0 inline-flex items-center gap-1 rounded-md px-2 py-1 text-[10px] transition-colors ${sceneDescriptionEnabled ? 'bg-amber-glow/15 text-amber-600 dark:text-amber-soft' : 'text-gray-400 hover:bg-gray-100 dark:text-white/25 dark:hover:bg-white/[0.04]'}`}
          >
            <Clapperboard size={11} />
            演出
          </button>
        </div>
        <div className="relative flex items-end gap-2 bg-gray-100 dark:bg-surface-700/40 backdrop-blur-sm rounded-2xl border border-gray-200 dark:border-white/[0.08] focus-within:border-amber-glow/30 focus-within:shadow-[0_0_25px_rgb(var(--color-glow)_/_0.06)] transition-all duration-300 p-2">
          <input ref={fileInputRef} type="file" accept="image/jpeg,image/png,image/webp" onChange={handleImageChange} className="hidden" />
          <button onClick={() => fileInputRef.current?.click()} disabled={isLoading} title="发送图片" className="flex-shrink-0 w-9 h-9 rounded-xl text-gray-400 hover:bg-gray-200 hover:text-amber-600 disabled:opacity-50 dark:text-white/25 dark:hover:bg-white/[0.06] dark:hover:text-amber-soft transition-colors">
            <ImagePlus size={17} className="mx-auto" />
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
            className="flex-1 bg-transparent text-gray-800 dark:text-white/90 text-sm placeholder-gray-400 dark:placeholder-white/25 resize-none outline-none px-2 md:px-3 py-1.5 md:py-2 max-h-[100px] font-body disabled:opacity-50"
          />
          <button
            onClick={handleSend}
            disabled={(!input.trim() && !imageDataUrl) || isLoading}
            className="flex-shrink-0 w-9 h-9 md:w-10 md:h-10 rounded-xl bg-amber-glow/15 hover:bg-amber-glow/25 disabled:bg-gray-200 dark:disabled:bg-white/[0.03] disabled:cursor-not-allowed transition-all duration-200 flex items-center justify-center group hover:shadow-[0_0_15px_rgb(var(--color-glow)_/_0.1)]"
          >
            {isLoading ? (
              <Loader2 size={16} className="text-amber-glow animate-spin md:size-[18px]" />
            ) : (
              <Send
                size={16}
                className={`transition-colors md:size-[17px] ${
                  input.trim()
                    ? 'text-amber-glow group-hover:text-amber-soft'
                    : 'text-gray-300 dark:text-white/20'
                }`}
              />
            )}
          </button>
        </div>
        {(imageDataUrl || imageError) && (
          <div className="mt-2 flex items-center gap-2">
            {imageDataUrl && <div className="relative"><img src={imageDataUrl} alt="待发送图片" className="h-14 w-14 rounded-md object-cover border border-gray-200 dark:border-white/[0.08]" /><button onClick={() => setImageDataUrl('')} title="移除图片" className="absolute -right-1.5 -top-1.5 rounded-full bg-gray-700 p-0.5 text-white"><X size={10} /></button></div>}
            {imageError && <span className="text-[11px] text-red-500">{imageError}</span>}
          </div>
        )}
      </div>
    </div>
  )
})
