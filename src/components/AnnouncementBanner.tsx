import { useState, useEffect, memo } from 'react'
import { X, Info, AlertTriangle, Megaphone } from 'lucide-react'

interface Announcement {
  id: string
  title: string
  content: string
  type: 'info' | 'warning' | 'success'
  enabled: boolean
}

export const AnnouncementBanner = memo(function AnnouncementBanner() {
  const [announcements, setAnnouncements] = useState<Announcement[]>([])
  const [dismissed, setDismissed] = useState<Set<string>>(new Set())

  useEffect(() => {
    const stored = localStorage.getItem('dismissed_announcements')
    if (stored) {
      try { setDismissed(new Set(JSON.parse(stored))) } catch { /* ignore */ }
    }

    fetch('/api/announcements')
      .then((res) => res.json())
      .then((data: Announcement[]) => setAnnouncements(data))
      .catch(() => {})
  }, [])

  const handleDismiss = (id: string) => {
    const next = new Set(dismissed)
    next.add(id)
    setDismissed(next)
    localStorage.setItem('dismissed_announcements', JSON.stringify([...next]))
  }

  const visible = announcements.filter((a) => !dismissed.has(a.id))
  if (visible.length === 0) return null

  const iconMap = {
    info: <Info size={14} />,
    warning: <AlertTriangle size={14} />,
    success: <Megaphone size={14} />,
  }

  const colorMap = {
    info: 'border-sky-500/30 bg-sky-500/8',
    warning: 'border-amber-500/30 bg-amber-500/8',
    success: 'border-emerald-500/30 bg-emerald-500/8',
  }

  const iconColorMap = {
    info: 'text-sky-400/70',
    warning: 'text-amber-400/70',
    success: 'text-emerald-400/70',
  }

  return (
    <div className="flex-shrink-0 flex flex-col gap-1.5 px-4 pt-3 pb-1">
      {visible.map((a) => (
        <div
          key={a.id}
          className={`animate-fade-slide-in border ${colorMap[a.type] || colorMap.info} rounded-xl px-4 py-2.5 flex items-start gap-3`}
        >
          <span className={`mt-0.5 shrink-0 ${iconColorMap[a.type] || iconColorMap.info}`}>
            {iconMap[a.type] || iconMap.info}
          </span>
          <div className="flex-1 min-w-0">
            <span className="text-gray-700 dark:text-white/70 text-xs font-medium">{a.title}</span>
            <span className="text-gray-500 dark:text-white/30 text-[11px] ml-2">{a.content}</span>
          </div>
          <button
            onClick={() => handleDismiss(a.id)}
            className="shrink-0 p-0.5 rounded-md hover:bg-gray-200 dark:hover:bg-white/10 text-gray-400 hover:text-gray-600 dark:text-white/25 dark:hover:text-white/50 transition-colors"
          >
            <X size={14} />
          </button>
        </div>
      ))}
    </div>
  )
})
