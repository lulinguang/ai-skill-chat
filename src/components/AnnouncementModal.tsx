import { AlertTriangle, Info, Megaphone, X } from 'lucide-react'

export interface Announcement {
  id: string
  title: string
  content: string
  type: 'info' | 'warning' | 'success'
  enabled: boolean
}

interface Props {
  announcements: Announcement[]
  isOpen: boolean
  onClose: () => void
}

const iconMap = {
  info: Info,
  warning: AlertTriangle,
  success: Megaphone,
}

const colorMap = {
  info: 'border-sky-500/25 bg-sky-500/8 text-sky-500 dark:text-sky-300',
  warning: 'border-amber-500/25 bg-amber-500/8 text-amber-600 dark:text-amber-300',
  success: 'border-emerald-500/25 bg-emerald-500/8 text-emerald-600 dark:text-emerald-300',
}

export function AnnouncementModal({ announcements, isOpen, onClose }: Props) {
  if (!isOpen || announcements.length === 0) return null

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={onClose} />
      <section className="relative flex w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-2xl dark:border-white/[0.08] dark:bg-surface-800">
        <header className="flex items-center justify-between border-b border-gray-200 px-5 py-4 dark:border-white/[0.06]">
          <div className="flex items-center gap-2"><Megaphone size={17} className="text-amber-glow" /><div><h2 className="text-sm font-semibold text-gray-800 dark:text-white/85">网站公告</h2><p className="mt-0.5 text-[11px] text-gray-400 dark:text-white/30">进入旅程前，请先留意这些信息</p></div></div>
          <button onClick={onClose} className="rounded-lg p-1 text-gray-400 transition-colors hover:bg-gray-100 hover:text-gray-600 dark:text-white/25 dark:hover:bg-white/[0.06] dark:hover:text-white/60"><X size={16} /></button>
        </header>
        <div className="max-h-[55vh] space-y-3 overflow-y-auto p-5">
          {announcements.map((announcement) => {
            const Icon = iconMap[announcement.type] || Info
            return <article key={announcement.id} className={`rounded-xl border p-3.5 ${colorMap[announcement.type] || colorMap.info}`}><div className="flex items-start gap-2.5"><Icon size={15} className="mt-0.5 shrink-0" /><div><h3 className="text-[13px] font-medium">{announcement.title}</h3><p className="mt-1 text-[12px] leading-relaxed text-gray-600 dark:text-white/55">{announcement.content}</p></div></div></article>
          })}
        </div>
        <footer className="flex justify-end border-t border-gray-200 px-4 py-3 dark:border-white/[0.06]"><button onClick={onClose} className="rounded-lg border border-amber-glow/30 bg-amber-glow/10 px-3.5 py-2 text-xs text-amber-700 transition-colors hover:bg-amber-glow/20 dark:text-amber-soft">我知道了</button></footer>
      </section>
    </div>
  )
}
