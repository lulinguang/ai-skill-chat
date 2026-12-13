import { useEffect, useState } from 'react'
import { useChatStore } from './store/chatStore'
import { useAuthStore, getAuthToken, redirectToLogin } from './store/authStore'
import { getCustomSkills } from './components/CustomCharacterModal'
import { Sidebar } from './components/Sidebar'
import { ChatArea } from './components/ChatArea'
import { GroupChatArea } from './components/GroupChatArea'
import { TosGate } from './components/TosGate'
import { hasAcceptedTerms, setTermsAccepted } from './utils/consent'
import { Loader2, PanelLeft } from 'lucide-react'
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
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(false)
  // 电脑端侧边栏收起状态（手机端走抽屉，不用这个）
  const [sidebarCollapsed, setSidebarCollapsed] = useState(() => {
    try { return localStorage.getItem('sidebar-collapsed') === '1' } catch { return false }
  })
  // 已登录（本地存在 token）才渲染聊天端；内测期不再对访客开放
  const [authed, setAuthed] = useState(() => !!getAuthToken())

  // 进入聊天必须登录：无 token 一律跳转 /login
  useEffect(() => {
    if (authed) return
    redirectToLogin()
  }, [authed])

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

  // 校验本地 token 是否仍然有效；失效则回登录页
  useEffect(() => {
    let cancelled = false
    const token = getAuthToken()
    if (!token) {
      setAuthed(false)
      return
    }
    fetch('/api/auth/me', { headers: { Authorization: `Bearer ${token}` } })
      .then((res) => {
        if (cancelled) return
        if (res.ok) {
          setAuthed(true)
          return
        }
        setAuthed(false)
      })
      .catch(() => { /* 网络异常时保留本地登录态，避免误踢 */ })
    return () => { cancelled = true }
  }, [])

  useEffect(() => {
    if (!tosAgreed) return
    useAuthStore.getState().restore()
    const params = new URLSearchParams(window.location.search)
    if (params.get('login') === '1') {
      window.history.replaceState({}, '', window.location.pathname)
      redirectToLogin()
    }
  }, [tosAgreed])

  // 公告不再在页面里常驻显示：改为「首次进入自动弹一次 + 聊天页右上角铃铛随时点开」
  // （逻辑已下沉到 ChatArea，这里只保留一个在首页也可见的入口提示）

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

    // 站方 API Key 是否已配置不再在前端提示：该配置已移到管理员控制台。
    // 这里只在缺失时记一条控制台日志，方便排查「AI 不回复」。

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

  // 未登录：不渲染聊天界面（useEffect 已触发跳转）
  if (!authed) {
    return (
      <div className="flex h-[var(--app-height)] bg-gray-100 dark:bg-surface-900 items-center justify-center">
        <div className="flex flex-col items-center gap-4">
          <Loader2 size={28} className="text-amber-glow/60 animate-spin" />
          <p className="text-gray-500 dark:text-white/40 text-sm">正在跳转登录页……</p>
        </div>
      </div>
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
    <div className={`flex h-[var(--app-height)] bg-game-canvas text-game-ink dark:bg-surface-900 dark:text-white overflow-hidden ${activeSkillId ? `theme-${activeSkillId}` : ''}`}>
      {/* 手机端抽屉遮罩（电脑端不用） */}
      <div
        className={`fixed inset-0 z-40 bg-black/50 backdrop-blur-sm transition-opacity duration-300 md:hidden ${
          sidebarOpen ? 'opacity-100' : 'opacity-0 pointer-events-none'
        }`}
        onClick={() => setSidebarOpen(false)}
      />

      <Sidebar
        isOpen={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
        collapsed={sidebarCollapsed}
        onToggleCollapse={() => setSidebarCollapsed((value) => {
          const next = !value
          try { localStorage.setItem('sidebar-collapsed', next ? '1' : '0') } catch { /* ignore */ }
          return next
        })}
      />

      {/* 电脑端：侧边栏收起后，左上角留一个悬浮按钮把它拉回来 */}
      {sidebarCollapsed && (
        <button
          onClick={() => {
            setSidebarCollapsed(false)
            try { localStorage.setItem('sidebar-collapsed', '0') } catch { /* ignore */ }
          }}
          title="展开侧边栏"
          className="hidden md:flex fixed left-3 top-3 z-40 h-8 w-8 items-center justify-center rounded-[3px] border border-game-line bg-game-shell text-game-mute shadow-sm transition-colors hover:border-game-edge hover:text-game-ink dark:border-white/[0.08] dark:bg-surface-800 dark:text-white/40 dark:hover:text-white/80"
          style={{ marginTop: 'env(safe-area-inset-top, 0px)' }}
        >
          <PanelLeft size={16} />
        </button>
      )}

      <div className="flex min-w-0 flex-1">
        {activeGroup ? <GroupChatArea onMenuClick={() => setSidebarOpen(true)} /> : <ChatArea onMenuClick={() => setSidebarOpen(true)} />}
      </div>
    </div>
  )
}

export default App
