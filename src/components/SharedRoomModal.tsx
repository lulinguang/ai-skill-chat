import { useEffect, useMemo, useState } from 'react'
import { BookHeart, ChevronLeft, ChevronRight, House, LampDesk, NotebookPen, X } from 'lucide-react'
import { getAuthToken } from '../store/authStore'

interface Props {
  isOpen: boolean
  skillId: string
  skillName: string
  sceneId: string | null
  onClose: () => void
}

interface Memory {
  id: string
  content: string
}

interface Diary {
  id: string
  content: string
  createdAt: number
}

interface Relationship {
  stage: string
  stageDescription: string
}

const roomBackgrounds: Record<string, string> = {
  train: '/room-scenes/parlor-car.jpg',
  rain: '/room-scenes/fyxestroll-garden.png',
  cafe: '/room-scenes/golden-hour.jpg',
  stars: '/room-scenes/dreams-edge.png',
}

const defaultBackground = roomBackgrounds.train

export function SharedRoomModal({ isOpen, skillId, skillName, sceneId, onClose }: Props) {
  const [memories, setMemories] = useState<Memory[]>([])
  const [diaries, setDiaries] = useState<Diary[]>([])
  const [relationship, setRelationship] = useState<Relationship | null>(null)
  const [selected, setSelected] = useState<{ title: string; content: string } | null>(null)

  useEffect(() => {
    if (!isOpen) return
    const token = getAuthToken()
    if (!token) return
    const headers = { Authorization: `Bearer ${token}` }
    void Promise.all([
      fetch(`/api/memories/${encodeURIComponent(skillId)}`, { headers }).then((res) => res.ok ? res.json() : null),
      fetch(`/api/relationship/${encodeURIComponent(skillId)}/diaries`, { headers }).then((res) => res.ok ? res.json() : null),
      fetch(`/api/relationship/${encodeURIComponent(skillId)}`, { headers }).then((res) => res.ok ? res.json() : null),
    ]).then(([memoryData, diaryData, relationshipData]) => {
      setMemories(memoryData?.memories || [])
      setDiaries(diaryData?.entries || [])
      setRelationship(relationshipData?.relationship || null)
    }).catch(() => {})
  }, [isOpen, skillId])

  const background = roomBackgrounds[sceneId || ''] || defaultBackground
  const latestDiary = diaries[0]
  const visibleMemories = useMemo(() => memories.slice(0, 3), [memories])

  if (!isOpen) return null

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/80 p-3 backdrop-blur-sm">
      <section className="relative h-[min(700px,90vh)] w-full max-w-5xl overflow-hidden rounded-lg border border-white/15 bg-surface-900 shadow-2xl">
        <img src={background} alt="" className="absolute inset-0 h-full w-full object-cover opacity-70" />
        <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/35 to-black/45" />
        <header className="absolute inset-x-0 top-0 z-10 flex items-center justify-between border-b border-white/10 bg-black/20 px-4 py-3 backdrop-blur-md md:px-6">
          <div className="flex min-w-0 items-center gap-2.5">
            <House size={17} className="shrink-0 text-amber-soft" />
            <div className="min-w-0"><h2 className="text-sm font-medium text-white/90">{skillName} 的记忆房间</h2><p className="truncate text-[10px] text-white/45">这里留下了你们一起经历过的事</p></div>
          </div>
          <button onClick={onClose} className="rounded-md p-1.5 text-white/50 transition-colors hover:bg-white/10 hover:text-white"><X size={17} /></button>
        </header>

        <div className="absolute inset-0 pt-16">
          <button onClick={() => relationship && setSelected({ title: `关系 · ${relationship.stage}`, content: relationship.stageDescription })} className="group absolute left-[10%] top-[13%] flex w-32 flex-col items-center text-center sm:left-[16%]">
            <span className="mb-1 h-4 w-4 rounded-full bg-amber-200/90 shadow-[0_0_28px_rgba(253,224,71,0.95)] transition-transform duration-300 group-hover:scale-125" />
            <span className="text-[11px] font-medium text-amber-100 drop-shadow">{relationship?.stage || '初识'}</span>
            <span className="mt-0.5 text-[9px] text-white/55">关系的灯光</span>
          </button>

          <div className="absolute left-[8%] top-[35%] grid w-44 grid-cols-2 gap-2 sm:left-[14%] sm:w-56">
            {visibleMemories.map((memory, index) => <button key={memory.id} onClick={() => setSelected({ title: '共同回忆', content: memory.content })} className={`group min-h-20 rotate-${index % 2 === 0 ? '[-2deg]' : '[2deg]'} border border-amber-100/25 bg-amber-50/85 p-2 text-left shadow-lg transition-transform hover:scale-105`}>
              <BookHeart size={12} className="mb-1 text-amber-700/70" /><p className="line-clamp-3 text-[10px] leading-relaxed text-stone-700">{memory.content}</p>
            </button>)}
            {!visibleMemories.length && <div className="col-span-2 border border-white/15 bg-black/20 p-3 text-center text-[10px] text-white/55">再聊几轮，这里会出现新的便签</div>}
          </div>

          <button onClick={() => latestDiary && setSelected({ title: '角色日记', content: latestDiary.content })} className="group absolute bottom-[12%] right-[7%] w-40 text-left sm:right-[13%] sm:w-56">
            <div className="relative border border-white/20 bg-stone-100/90 p-3 shadow-2xl transition-transform group-hover:-translate-y-1">
              <div className="mb-2 flex items-center gap-1.5 text-stone-500"><NotebookPen size={12} /><span className="text-[10px]">桌上的手账</span></div>
              <p className="line-clamp-4 text-[11px] leading-relaxed text-stone-700">{latestDiary?.content || '下一篇日记，会在一次值得记下的交谈后出现。'}</p>
            </div>
            <LampDesk size={26} className="ml-3 mt-1 text-amber-200/80 drop-shadow-[0_0_12px_rgba(253,224,71,0.7)]" />
          </button>
        </div>

        <footer className="absolute inset-x-0 bottom-0 z-10 flex items-center justify-between bg-black/35 px-4 py-3 text-[10px] text-white/55 backdrop-blur-md md:px-6">
          <span>{sceneId ? '房间正跟随当前聊天场景变化' : '选择聊天场景，让房间换一副样子'}</span>
          <span>{memories.length} 张便签 · {diaries.length} 篇日记</span>
        </footer>

        {selected && <div className="absolute inset-0 z-20 flex items-center justify-center bg-black/60 p-5 backdrop-blur-sm" onClick={() => setSelected(null)}>
          <article className="relative w-full max-w-sm border border-white/15 bg-surface-800/95 p-5 shadow-2xl" onClick={(event) => event.stopPropagation()}>
            <button onClick={() => setSelected(null)} className="absolute right-3 top-3 text-white/40 hover:text-white"><X size={15} /></button>
            <h3 className="mb-3 text-sm font-medium text-amber-soft">{selected.title}</h3><p className="whitespace-pre-wrap text-[13px] leading-relaxed text-white/75">{selected.content}</p>
          </article>
        </div>}
      </section>
    </div>
  )
}
