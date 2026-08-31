import { useEffect, useState } from 'react'
import { useChatStore } from './store/chatStore'
import { useAuthStore } from './store/authStore'
import { getCustomSkills } from './components/CustomCharacterModal'
import { Sidebar } from './components/Sidebar'
import { ChatArea } from './components/ChatArea'
import { GroupChatArea } from './components/GroupChatArea'
import { SettingsModal } from './components/SettingsModal'
import { Announcement, AnnouncementModal } from './components/AnnouncementModal'
import { TosGate } from './components/TosGate'
import { hasAcceptedTerms, setTermsAccepted } from './utils/consent'
import { Loader2 } from 'lucide-react'
import { useGroupStore } from './store/groupStore'

function mergeSkills(apiSkills: any[]) {
  const customs = getCustomSkills()
  return [...apiSkills, ...customs]
}

function App() {
  const { skills, setSkills, activeSkillId } = useChatStore()
  const user = useAuthStore((s) => s.user)
  const activeGroup = useGroupStore((s) => s.activeGroup)
  const [tosAgreed, setTosAgreed] = useState(hasAcceptedTerms)
  const [autoSettingsOpen, setAutoSettingsOpen] = useState(false)
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(false)
  const [entryAnnouncements, setEntryAnnouncements] = useState<Announcement[]>([])
  const [announcementsOpen, setAnnouncementsOpen] = useState(false)

  useEffect(() => {
    const viewport = window.visualViewport
    let frame = 0
    const updateAppHeight = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        document.documentElement.style.setProperty('--app-height', `${Math.round(viewport?.height ?? window.innerHeight)}px`)
        document.documentElement.style.setProperty('--app-offset-top', `${Math.round(viewport?.offsetTop ?? 0)}px`)
      })
    }
    updateAppHeight()
    viewport?.addEventListener('resize', updateAppHeight)
    viewport?.addEventListener('scroll', updateAppHeight)
    window.addEventListener('resize', updateAppHeight)
    window.addEventListener('orientationchange', updateAppHeight)
    return () => {
      cancelAnimationFrame(frame)
      viewport?.removeEventListener('resize', updateAppHeight)
      viewport?.removeEventListener('scroll', updateAppHeight)
      window.removeEventListener('resize', updateAppHeight)
      window.removeEventListener('orientationchange', updateAppHeight)
    }
  }, [])

  useEffect(() => {
    if (!tosAgreed) return
    useAuthStore.getState().restore()
    const params = new URLSearchParams(window.location.search)
    if (params.get('login') === '1') {
      window.history.replaceState({}, '', window.location.pathname)
      setTimeout(() => window.dispatchEvent(new CustomEvent('open-login')), 600)
    }
  }, [tosAgreed])

  useEffect(() => {
    if (!tosAgreed || loading || autoSettingsOpen) return
    let cancelled = false
    fetch('/api/announcements')
      .then((response) => response.ok ? response.json() : [])
      .then((announcements: Announcement[]) => {
        if (cancelled || !Array.isArray(announcements)) return
        let dismissed = new Set<string>()
        try {
          const stored = localStorage.getItem('dismissed_announcements')
          if (stored) dismissed = new Set(JSON.parse(stored))
        } catch {}
        const visible = announcements.filter((announcement) => announcement.enabled !== false && !dismissed.has(announcement.id))
        if (visible.length) {
          setEntryAnnouncements(visible)
          setAnnouncementsOpen(true)
        }
      })
      .catch(() => {})
    return () => { cancelled = true }
  }, [tosAgreed, loading, autoSettingsOpen])

  const dismissEntryAnnouncements = () => {
    let dismissed = new Set<string>()
    try {
      const stored = localStorage.getItem('dismissed_announcements')
      if (stored) dismissed = new Set(JSON.parse(stored))
    } catch {}
    entryAnnouncements.forEach((announcement) => dismissed.add(announcement.id))
    localStorage.setItem('dismissed_announcements', JSON.stringify([...dismissed]))
    setAnnouncementsOpen(false)
  }

  useEffect(() => {
    const skillId = useChatStore.getState().activeSkillId
    if (!tosAgreed || !user || !skillId) return
    useChatStore.getState().loadCloudConversation(skillId, true)
  }, [tosAgreed, user])

  useEffect(() => {
    if (!tosAgreed) return
    let cancelled = false

    async function loadSkills(retries = 2) {
      for (let i = 0; i <= retries; i++) {
        try {
          const res = await fetch('/api/skills')
          if (!res.ok) throw new Error(`HTTP ${res.status}`)
          const data = await res.json()
          if (!cancelled) {
            setSkills(mergeSkills(data.skills))
            setLoading(false)
          }
          return
        } catch (err) {
          if (i < retries) {
            await new Promise((r) => setTimeout(r, 1500 * (i + 1)))
          } else {
            if (!cancelled) {
              console.error('Failed to load skills:', err)
              setLoadError(true)
              setLoading(false)
            }
          }
        }
      }
    }

    loadSkills()

    fetch('/api/has-key')
      .then((res) => res.json())
      .then((data) => {
        if (!data.hasKey) setAutoSettingsOpen(true)
      })
      .catch(() => {})

    const handleCustomChange = () => {
      fetch('/api/skills')
        .then((res) => res.json())
        .then((data) => setSkills(mergeSkills(data.skills)))
        .catch(() => {})
    }
    window.addEventListener('custom-skills-changed', handleCustomChange)

    return () => {
      cancelled = true
      window.removeEventListener('custom-skills-changed', handleCustomChange)
    }
  }, [tosAgreed])

  // 未同意协议：全屏同意门，防止书签/直达绕过落地页同意弹窗。
  // 放在所有 Hooks 之后，确保同意状态改变时不破坏 Hooks 调用顺序。
  if (!tosAgreed) {
    return (
      <TosGate
        onAgree={() => {
          setTermsAccepted(true)
          setTosAgreed(true)
        }}
      />
    )
  }

  if (loading) {
    return (
      <div className="flex h-[var(--app-height)] bg-gray-100 dark:bg-surface-900 items-center justify-center">
        <div className="flex flex-col items-center gap-4">
          <Loader2 size={32} className="text-amber-glow/60 animate-spin" />
          <p className="text-gray-500 dark:text-white/40 text-sm">正在加载技能列表……</p>
        </div>
      </div>
    )
  }

  if (loadError) {
    return (
      <div className="flex h-[var(--app-height)] bg-gray-100 dark:bg-surface-900 items-center justify-center px-4">
        <div className="flex flex-col items-center gap-4 text-center max-w-sm">
          <p className="text-gray-600 dark:text-white/60 text-lg">加载失败</p>
          <p className="text-gray-400 dark:text-white/30 text-sm">无法连接到服务器，请检查网络后刷新页面</p>
          <button
            onClick={() => window.location.reload()}
            className="px-5 py-2 rounded-lg bg-amber-glow/10 border border-amber-glow/30 text-amber-soft text-sm hover:bg-amber-glow/20 transition-colors"
          >
            重新加载
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className={`flex h-[var(--app-height)] bg-theme-radial bg-white dark:bg-surface-900 text-gray-900 dark:text-white overflow-hidden ${activeSkillId ? `theme-${activeSkillId}` : ''}`}>
      <div
        className={`fixed inset-0 z-40 bg-black/50 backdrop-blur-sm transition-opacity duration-300 md:hidden ${
          sidebarOpen ? 'opacity-100' : 'opacity-0 pointer-events-none'
        }`}
        onClick={() => setSidebarOpen(false)}
      />

      <Sidebar isOpen={sidebarOpen} onClose={() => setSidebarOpen(false)} />

      {activeGroup ? <GroupChatArea onMenuClick={() => setSidebarOpen(true)} /> : <ChatArea onMenuClick={() => setSidebarOpen(true)} />}

      <SettingsModal isOpen={autoSettingsOpen} onClose={() => setAutoSettingsOpen(false)} />
      <AnnouncementModal announcements={entryAnnouncements} isOpen={announcementsOpen} onClose={dismissEntryAnnouncements} />
    </div>
  )
}

export default App
