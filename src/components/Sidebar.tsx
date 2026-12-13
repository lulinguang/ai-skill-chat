import { useState, useEffect } from 'react'
import { useChatStore } from '../store/chatStore'
import { useThemeStore } from '../store/themeStore'
import { useAuthStore } from '../store/authStore'
import { Bot, Star, Snowflake, Flame, Camera, Music, Sun, Sword, Feather, Coffee, Brain, HeartPulse, Scale, Shield, Settings, X, Moon, FileText, LogIn, LogOut, User, Loader2, Users, Plus, HeartHandshake, Compass, PanelLeftClose, MessageSquare } from 'lucide-react'
import { CustomCharacterModal } from './CustomCharacterModal'
import { ChangelogModal } from './ChangelogModal'
import { skillAvatars } from '../utils/skillAvatars'
import { useGroupStore } from '../store/groupStore'

const iconMap: Record<string, React.ComponentType<any>> = {
  Bot,
  Star,
  Snowflake,
  Flame,
  Camera,
  Music,
  Sun,
  Sword,
  Feather,
  Coffee,
  Brain,
  HeartPulse,
  Scale,
  Shield,
}

const skillAccents: Record<string, string> = {
  general: 'bg-sky-400',
  cyrene: 'bg-pink-400',
  xiadie: 'bg-purple-400',
  firefly: 'bg-orange-400',
  march7th: 'bg-cyan-400',
  kafuka: 'bg-violet-400',
  sunday: 'bg-amber-400',
  baie: 'bg-amber-400',
  danheng: 'bg-emerald-400',
  anaxa: 'bg-teal-400',
  himeko: 'bg-red-400',
  hyacine: 'bg-pink-400',
  caesar: 'bg-sky-400',
  saber: 'bg-blue-400',
}

const skillIconColors: Record<string, string> = {
  general: 'text-sky-400 bg-sky-500/10 ring-sky-500/15',
  cyrene: 'text-pink-400 bg-pink-500/10 ring-pink-500/15',
  xiadie: 'text-purple-400 bg-purple-500/10 ring-purple-500/15',
  firefly: 'text-orange-400 bg-orange-500/10 ring-orange-500/15',
  march7th: 'text-cyan-400 bg-cyan-500/10 ring-cyan-500/15',
  kafuka: 'text-violet-400 bg-violet-500/10 ring-violet-500/15',
  sunday: 'text-amber-400 bg-amber-500/10 ring-amber-500/15',
  baie: 'text-amber-400 bg-amber-500/10 ring-amber-500/15',
  danheng: 'text-emerald-400 bg-emerald-500/10 ring-emerald-500/15',
  anaxa: 'text-teal-400 bg-teal-500/10 ring-teal-500/15',
  himeko: 'text-red-400 bg-red-500/10 ring-red-500/15',
  hyacine: 'text-pink-400 bg-pink-500/10 ring-pink-500/15',
  caesar: 'text-sky-400 bg-sky-500/10 ring-sky-500/15',
  saber: 'text-blue-400 bg-blue-500/10 ring-blue-500/15',
}

interface Props {
  isOpen: boolean
  onClose: () => void
  /** 电脑端是否收起（手机端不使用） */
  collapsed?: boolean
  onToggleCollapse?: () => void
}

export function Sidebar({ isOpen, onClose, collapsed = false, onToggleCollapse }: Props) {
  const { skills, activeSkillId, setActiveSkill } = useChatStore()
  const { theme, toggleTheme } = useThemeStore()
  const { user, logout } = useAuthStore()
  const totalTokens = useChatStore((s) => s.totalTokens)
  const [customModalOpen, setCustomModalOpen] = useState(false)
  const [changelogOpen, setChangelogOpen] = useState(false)
  const [groupModalOpen, setGroupModalOpen] = useState(false)
  const [groupTitle, setGroupTitle] = useState('')
  const [groupMembers, setGroupMembers] = useState<string[]>([])
  const [groupCreating, setGroupCreating] = useState(false)
  const [supportOpen, setSupportOpen] = useState(false)
  const groups = useGroupStore((state) => state.groups)
  const activeGroup = useGroupStore((state) => state.activeGroup)
  const loadGroups = useGroupStore((state) => state.loadGroups)
  const openGroup = useGroupStore((state) => state.openGroup)
  const createGroup = useGroupStore((state) => state.createGroup)

  const handleSelectSkill = (id: string) => {
    setActiveSkill(id)
    onClose()
  }

  // 登录态失效统一回登录页（保留事件名兼容旧调用）
  useEffect(() => {
    const open = () => window.location.assign('/login')
    window.addEventListener('open-login', open)
    return () => window.removeEventListener('open-login', open)
  }, [])

  useEffect(() => {
    if (user) loadGroups()
  }, [user, loadGroups])

  const toggleGroupMember = (skillId: string) => {
    setGroupMembers((members) => members.includes(skillId)
      ? members.filter((id) => id !== skillId)
      : members.length < 4 ? [...members, skillId] : members)
  }

  const handleCreateGroup = async () => {
    if (!groupTitle.trim() || groupMembers.length < 2) return
    setGroupCreating(true)
    const group = await createGroup(groupTitle.trim(), groupMembers)
    setGroupCreating(false)
    if (group) {
      setGroupModalOpen(false)
      setGroupTitle('')
      setGroupMembers([])
      onClose()
    }
  }

  return (
    <>
      <aside
        className={`fixed md:relative z-50 w-64 flex-shrink-0 bg-game-shell dark:bg-surface-800/80 backdrop-blur-xl border-r border-game-line/40 dark:border-white/[0.06] flex flex-col h-full transition-[transform,width,opacity] duration-300 shadow-2xl ${
          /* 手机端：抽屉滑入滑出 */
          isOpen ? 'translate-x-0' : '-translate-x-full md:translate-x-0'
        } ${
          /* 电脑端：收起时宽度归零并淡出，避免占位 */
          collapsed ? 'md:w-0 md:opacity-0 md:pointer-events-none md:border-r-0 md:overflow-hidden' : 'md:w-64 md:opacity-100'
        }`}
        style={{ paddingTop: 'env(safe-area-inset-top, 0px)' }}
      >
        <div className="p-5 border-b border-game-line/40 dark:border-white/[0.04]">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="w-7 h-7 rounded-[3px] bg-gradient-to-br from-sky-400/30 to-indigo-400/20 ring-1 ring-sky-400/20 flex items-center justify-center">
                <Bot size={14} className="text-sky-400/80" />
              </div>
              <h1 className="font-display text-lg text-game-ink/90 dark:text-white/80 tracking-wide select-none font-semibold">
                AI Chat
              </h1>
            </div>
            <div className="flex items-center gap-1">
              {/* 电脑端：收起侧边栏（手机端用右上角 X 关闭抽屉） */}
              {onToggleCollapse && (
                <button
                  onClick={onToggleCollapse}
                  title="收起侧边栏"
                  className="hidden md:inline-flex p-1.5 rounded-[3px] hover:bg-game-edge/40 transition-colors text-game-mute hover:text-game-ink dark:text-white/25 dark:hover:text-white/70"
                >
                  <PanelLeftClose size={15} />
                </button>
              )}
              <button
                onClick={() => window.location.assign('/admin')}
                className="p-1.5 rounded-[3px] hover:bg-red-500/10 transition-colors text-white/25 hover:text-red-400/60 dark:text-white/25 dark:hover:text-red-400/60"
                title="管理员控制台"
              >
                <Shield size={15} />
              </button>
              <button
                onClick={() => setChangelogOpen(true)}
                className="p-1.5 rounded-[3px] hover:bg-game-edge/40 dark:hover:bg-white/[0.06] transition-colors text-gray-400 hover:text-gray-600 dark:text-white/25 dark:hover:text-white/50"
                title="更新日志"
              >
                <FileText size={15} />
              </button>
              <button
                onClick={toggleTheme}
                className="p-1.5 rounded-[3px] hover:bg-game-edge/40 dark:hover:bg-white/[0.06] transition-colors text-gray-400 hover:text-gray-600 dark:text-white/25 dark:hover:text-white/50"
                title={theme === 'dark' ? '切换亮色主题' : '切换暗色主题'}
              >
                {theme === 'dark' ? <Sun size={15} /> : <Moon size={15} />}
              </button>
              <button
                onClick={onClose}
                className="p-1.5 rounded-[3px] hover:bg-game-edge/40 dark:hover:bg-white/[0.06] transition-colors text-gray-400 hover:text-gray-600 dark:text-white/25 dark:hover:text-white/50 md:hidden"
              >
                <X size={15} />
              </button>
            </div>
          </div>
          <p className="text-game-mute dark:text-white/25 text-[11px] mt-2 font-body tracking-wide">技能列表</p>
        </div>

        <nav className="flex-1 overflow-y-auto p-2.5 space-y-1">
          {user && (
            <>
            {/* 讨论区与角色广场分开：前者纯讨论，后者是角色卡 */}
            <div className="mb-3 grid grid-cols-2 gap-1.5">
              <button onClick={() => { window.location.assign('/forum'); onClose() }} className="flex items-center gap-1.5 rounded-[3px] border border-game-line px-2.5 py-2 text-left text-game-ink/80 transition-colors hover:border-game-edge hover:bg-game-edge/20">
                <MessageSquare size={13} className="shrink-0" />
                <span className="truncate text-[12px]">讨论区</span>
              </button>
              <button onClick={() => { window.location.assign('/roles'); onClose() }} className="flex items-center gap-1.5 rounded-[3px] border border-game-selfEdge/60 bg-game-self/30 px-2.5 py-2 text-left text-game-ink transition-colors hover:brightness-105">
                <Compass size={13} className="shrink-0" />
                <span className="truncate text-[12px]">角色广场</span>
              </button>
            </div>
            <div className="mb-3 border-b border-gray-200 pb-3 dark:border-white/[0.04]">
              <div className="mb-1 flex items-center justify-between px-2 pt-1">
                <span className="text-[10px] text-game-mute dark:text-white/25">AI 群聊</span>
                <button onClick={() => setGroupModalOpen(true)} title="创建群聊" className="p-1 text-amber-600 hover:bg-amber-glow/10 dark:text-amber-soft"><Plus size={13} /></button>
              </div>
              {groups.map((group) => (
                <button key={group.id} onClick={() => { openGroup(group.id); onClose() }} className={`mb-1 flex w-full items-center gap-2 rounded-[3px] px-2.5 py-2 text-left transition-colors ${activeGroup?.id === group.id ? 'bg-amber-glow/10 text-amber-700 dark:text-amber-soft' : 'text-gray-500 hover:bg-gray-100 dark:text-white/45 dark:hover:bg-white/[0.03]'}`}>
                  <Users size={14} className="shrink-0" />
                  <span className="truncate text-[12px]">{group.title}</span>
                </button>
              ))}
              {groups.length === 0 && <p className="px-2.5 py-1 text-[11px] text-game-faint dark:text-white/18">创建一个角色群聊</p>}
            </div>
            </>
          )}
          {skills.map((skill) => {
            const IconComponent = iconMap[skill.icon] || Bot
            const isActive = skill.id === activeSkillId
            const accent = skillAccents[skill.id] || skillAccents.general
            const iconColor = skillIconColors[skill.id] || skillIconColors.general
            const avatar = skillAvatars[skill.id]

            return (
              <button
                key={skill.id}
                onClick={() => handleSelectSkill(skill.id)}
                className={`w-full text-left py-2.5 px-3 rounded-[4px] transition-all duration-300 group relative overflow-hidden ${
                  isActive
                    ? 'bg-game-panel/70 dark:bg-white/[0.04] border border-game-line/40 dark:border-white/[0.08]'
                    : 'hover:bg-game-edge/25 dark:hover:bg-white/[0.02] border border-transparent'
                }`}
              >
                <div className="flex items-center gap-3 relative z-10">
                  <div
                    className={`w-8 h-8 rounded-[3px] flex items-center justify-center transition-all duration-300 ring-1 ${
                      isActive ? iconColor : 'text-game-mute dark:text-white/30 group-hover:text-game-ink/70 dark:group-hover:text-white/50 bg-gray-100 dark:bg-white/[0.03] ring-gray-200 dark:ring-white/[0.04]'
                    }`}
                  >
                    {avatar ? (
                      <img src={avatar} alt="" className="w-full h-full rounded-[3px] object-cover" />
                    ) : (
                      <IconComponent size={16} />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <div
                        className={`text-[13px] font-medium truncate transition-colors ${
                          isActive ? 'text-game-ink/90 dark:text-white/85' : 'text-gray-500 dark:text-white/55 group-hover:text-gray-700 dark:group-hover:text-white/80'
                        }`}
                      >
                        {skill.name}
                      </div>
                      <div className={`w-1.5 h-1.5 rounded-full ${accent} ${isActive ? 'opacity-80' : 'opacity-0 group-hover:opacity-40'} transition-opacity`} />
                    </div>
                    <div className="text-game-faint dark:text-white/20 text-[11px] truncate mt-0.5">
                      {skill.description}
                    </div>
                  </div>
                </div>
              </button>
            )
          })}
        </nav>

        <div className="px-3 py-2 mx-2 mb-1 rounded-[3px] border border-game-line/40 dark:border-white/[0.04]">
          {user ? (
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                {user.avatarUrl ? (
                  <img src={user.avatarUrl} alt="" className="h-6 w-6 flex-shrink-0 rounded-full object-cover" />
                ) : (
                  <div className="w-6 h-6 rounded-full bg-amber-glow/15 border border-amber-glow/30 flex items-center justify-center flex-shrink-0">
                    <User size={12} className="text-amber-soft" />
                  </div>
                )}
                <span className="text-[11px] text-game-mute dark:text-white/50 truncate" title={user.email}>
                  {user.nickname || user.email}
                </span>
              </div>
              <div className="flex items-center gap-1 flex-shrink-0">
                <button
                  onClick={() => { window.location.assign('/settings'); onClose() }}
                  title="账号设置"
                  className="p-1 rounded-[3px] hover:bg-game-edge/40 dark:hover:bg-white/[0.06] text-game-mute dark:text-white/25 hover:text-game-ink transition-colors"
                ><Settings size={13} /></button>
                <button
                  onClick={logout}
                  title="退出登录"
                  className="p-1 rounded-[3px] hover:bg-game-edge/40 dark:hover:bg-white/[0.06] text-game-mute dark:text-white/25 hover:text-red-400/70 transition-colors"
                >
                  <LogOut size={13} />
                </button>
              </div>
            </div>
          ) : (
            <button
              onClick={() => window.location.assign('/login')}
              className="w-full flex items-center justify-center gap-1.5 py-1.5 rounded-[3px] text-[11px] text-amber-soft hover:bg-amber-glow/10 transition-colors"
            >
              <LogIn size={12} />
              登录 · 内测邀请码
            </button>
          )}
        </div>

        <div className="px-4 pt-2 pb-1">
          <p className="text-game-faint dark:text-white/12 text-[11px] text-center">
            Token 用量: {totalTokens.toLocaleString()}
          </p>
          <button
            onClick={() => setCustomModalOpen(true)}
            className="w-full mt-2 px-3 py-1.5 rounded-[3px] text-[11px] text-game-faint dark:text-white/18 hover:text-gray-600 dark:hover:text-white/40 hover:bg-gray-100 dark:hover:bg-white/[0.03] transition-colors border border-dashed border-game-line/40 dark:border-white/[0.04]"
          >
            + 创建角色
          </button>
        </div>

        <div
          className="p-4 border-t border-game-line/40 dark:border-white/[0.04]"
          style={{ paddingBottom: 'calc(env(safe-area-inset-bottom, 0px) + 1rem)' }}
        >
          <p className="text-game-faint dark:text-white/15 text-[11px] text-center leading-relaxed">
            © 2026 EPK216. All Rights Reserved.<br />
            感谢{" "}
            <a href="https://ai.xilianai.com/" target="_blank" rel="noreferrer" className="underline underline-offset-2 hover:text-amber-soft transition-colors">往昔项目组</a>
            {" "}提供 AI 技能包支持
          </p>
          <button
            onClick={() => setSupportOpen(true)}
            className="mx-auto mt-2 flex items-center gap-1 rounded-[3px] px-2 py-1 text-[11px] text-amber-600 transition-colors hover:bg-amber-glow/10 hover:text-amber-700 dark:text-amber-soft dark:hover:text-amber-200"
          >
            <HeartHandshake size={13} />
            赞助支持
          </button>
        </div>
      </aside>

      <CustomCharacterModal isOpen={customModalOpen} onClose={() => setCustomModalOpen(false)} />
      <ChangelogModal isOpen={changelogOpen} onClose={() => setChangelogOpen(false)} />


      {supportOpen && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={() => setSupportOpen(false)} />
          <section className="relative flex w-full max-w-3xl flex-col overflow-hidden rounded-[4px] border border-gray-200 bg-white shadow-2xl dark:border-white/[0.08] dark:bg-surface-800">
            <header className="flex items-center justify-between border-b border-gray-200 px-5 py-4 dark:border-white/[0.06]">
              <div className="flex items-center gap-2.5"><HeartHandshake size={17} className="text-amber-soft" /><div><h2 className="text-sm font-medium text-game-ink/90 dark:text-white/85">赞助支持</h2><p className="mt-0.5 text-[11px] text-game-mute dark:text-white/30">感谢每一份支持</p></div></div>
              <button onClick={() => setSupportOpen(false)} className="rounded-[3px] p-1.5 text-game-mute hover:bg-game-edge/30 hover:text-game-ink dark:text-white/30 dark:hover:bg-white/[0.06] dark:hover:text-white/70" title="关闭"><X size={16} /></button>
            </header>
            <div className="grid gap-4 p-5 sm:grid-cols-2">
              <figure className="overflow-hidden rounded-[3px] border border-gray-200 bg-gray-50 p-2 dark:border-white/[0.06] dark:bg-surface-900">
                <img src="/support/xiadie.webp" alt="遐蝶支付赞助码" className="aspect-square w-full rounded-[3px] object-contain" />
                <figcaption className="pt-2 text-center text-xs text-gray-500 dark:text-white/45">遐蝶支付</figcaption>
              </figure>
              <figure className="overflow-hidden rounded-[3px] border border-gray-200 bg-gray-50 p-2 dark:border-white/[0.06] dark:bg-surface-900">
                <img src="/support/EBF6F0F8B3128B627D5C9C5C75178E70.png" alt="Castorice 赞赏码" className="aspect-square w-full rounded-[3px] object-contain" />
                <figcaption className="pt-2 text-center text-xs text-gray-500 dark:text-white/45">Castorice 的赞赏码</figcaption>
              </figure>
            </div>
          </section>
        </div>
      )}

      {groupModalOpen && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={() => !groupCreating && setGroupModalOpen(false)} />
          <div className="relative w-full max-w-md rounded-[4px] border border-gray-200 bg-white shadow-2xl dark:border-white/[0.06] dark:bg-surface-800">
            <div className="flex items-center justify-between border-b border-gray-200 p-5 dark:border-white/[0.04]">
              <div className="flex items-center gap-2"><Users size={16} className="text-amber-soft" /><h2 className="text-sm font-semibold text-game-ink/90 dark:text-white/85">创建 AI 群聊</h2></div>
              <button onClick={() => setGroupModalOpen(false)} disabled={groupCreating} className="p-1 text-game-mute dark:text-white/30"><X size={16} /></button>
            </div>
            <div className="space-y-4 p-5">
              <input value={groupTitle} onChange={(event) => setGroupTitle(event.target.value)} maxLength={40} placeholder="群聊名称" className="w-full rounded-[3px] border border-gray-200 bg-gray-50 px-3 py-2 text-sm outline-none focus:border-amber-glow/50 dark:border-white/[0.06] dark:bg-white/[0.03] dark:text-white/85" />
              <div>
                <div className="mb-2 flex items-center justify-between"><span className="text-xs text-gray-500 dark:text-white/45">选择 2 到 4 名角色</span><span className="text-[11px] text-game-mute dark:text-white/25">{groupMembers.length}/4</span></div>
                <div className="grid grid-cols-2 gap-2">
                  {skills.map((skill) => {
                    const selected = groupMembers.includes(skill.id)
                    return <button key={skill.id} onClick={() => toggleGroupMember(skill.id)} className={`flex items-center gap-2 rounded-[3px] border p-2 text-left transition-colors ${selected ? 'border-amber-glow/50 bg-amber-glow/10' : 'border-gray-200 hover:bg-gray-50 dark:border-white/[0.06] dark:hover:bg-white/[0.03]'}`}>
                      {skillAvatars[skill.id] ? <img src={skillAvatars[skill.id]} alt="" className="h-7 w-7 rounded-full object-cover" /> : <Bot size={15} className="text-gray-400" />}
                      <span className="truncate text-xs text-gray-700 dark:text-white/70">{skill.name}</span>
                    </button>
                  })}
                </div>
              </div>
              <button onClick={handleCreateGroup} disabled={groupCreating || !groupTitle.trim() || groupMembers.length < 2} className="flex w-full items-center justify-center gap-2 rounded-[3px] bg-amber-glow/15 py-2 text-sm text-amber-700 transition-colors hover:bg-amber-glow/25 disabled:opacity-40 dark:text-amber-soft">
                {groupCreating && <Loader2 size={14} className="animate-spin" />}创建群聊
              </button>
            </div>
          </div>
        </div>
      )}

    </>
  )
}
