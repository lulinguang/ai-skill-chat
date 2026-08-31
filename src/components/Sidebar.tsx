import { useState, useEffect } from 'react'
import { useChatStore } from '../store/chatStore'
import { useThemeStore } from '../store/themeStore'
import { useAuthStore } from '../store/authStore'
import { Bot, Star, Snowflake, Flame, Camera, Music, Sun, Sword, Feather, Coffee, Brain, HeartPulse, Scale, Shield, Settings, X, Moon, FileText, LogIn, LogOut, User, Trash2, Loader2, AlertTriangle, Users, Plus, MessageSquarePlus, HeartHandshake, Compass } from 'lucide-react'
import { SettingsModal } from './SettingsModal'
import { CustomCharacterModal } from './CustomCharacterModal'
import { ChangelogModal } from './ChangelogModal'
import { LoginModal } from './LoginModal'
import { skillAvatars } from '../utils/skillAvatars'
import { useGroupStore } from '../store/groupStore'
import { FeedbackModal } from './FeedbackModal'
import { PrivacyCenterModal } from './PrivacyCenterModal'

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
}

export function Sidebar({ isOpen, onClose }: Props) {
  const { skills, activeSkillId, setActiveSkill } = useChatStore()
  const { theme, toggleTheme } = useThemeStore()
  const { user, logout, deleteAccount } = useAuthStore()
  const totalTokens = useChatStore((s) => s.totalTokens)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [customModalOpen, setCustomModalOpen] = useState(false)
  const [changelogOpen, setChangelogOpen] = useState(false)
  const [loginOpen, setLoginOpen] = useState(false)
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [deleteLoading, setDeleteLoading] = useState(false)
  const [deleteError, setDeleteError] = useState('')
  const [deleteConfirmText, setDeleteConfirmText] = useState('')
  const [groupModalOpen, setGroupModalOpen] = useState(false)
  const [groupTitle, setGroupTitle] = useState('')
  const [groupMembers, setGroupMembers] = useState<string[]>([])
  const [groupCreating, setGroupCreating] = useState(false)
  const [feedbackOpen, setFeedbackOpen] = useState(false)
  const [supportOpen, setSupportOpen] = useState(false)
  const [privacyOpen, setPrivacyOpen] = useState(false)
  const groups = useGroupStore((state) => state.groups)
  const activeGroup = useGroupStore((state) => state.activeGroup)
  const loadGroups = useGroupStore((state) => state.loadGroups)
  const openGroup = useGroupStore((state) => state.openGroup)
  const createGroup = useGroupStore((state) => state.createGroup)

  const handleSelectSkill = (id: string) => {
    setActiveSkill(id)
    onClose()
  }

  useEffect(() => {
    const open = () => setLoginOpen(true)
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
        className={`fixed md:relative z-50 w-64 flex-shrink-0 bg-white/80 dark:bg-surface-800/80 backdrop-blur-xl border-r border-gray-200 dark:border-white/[0.06] flex flex-col h-full transition-transform duration-300 md:translate-x-0 shadow-2xl ${
          isOpen ? 'translate-x-0' : '-translate-x-full md:translate-x-0'
        }`}
        style={{ paddingTop: 'env(safe-area-inset-top, 0px)' }}
      >
        <div className="p-5 border-b border-gray-200 dark:border-white/[0.04]">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-sky-400/30 to-indigo-400/20 ring-1 ring-sky-400/20 flex items-center justify-center">
                <Bot size={14} className="text-sky-400/80" />
              </div>
              <h1 className="font-display text-lg text-gray-800 dark:text-white/80 tracking-wide select-none font-semibold">
                AI Chat
              </h1>
            </div>
            <div className="flex items-center gap-1">
              <button
                onClick={() => setSettingsOpen(true)}
                className="p-1.5 rounded-lg hover:bg-gray-200 dark:hover:bg-white/[0.06] transition-colors text-gray-400 hover:text-gray-600 dark:text-white/25 dark:hover:text-white/50"
                title="设置 API Key"
              >
                <Settings size={15} />
              </button>
              <button
                onClick={() => window.location.assign('/admin')}
                className="p-1.5 rounded-lg hover:bg-red-500/10 transition-colors text-white/25 hover:text-red-400/60 dark:text-white/25 dark:hover:text-red-400/60"
                title="管理员控制台"
              >
                <Shield size={15} />
              </button>
              <button
                onClick={() => setChangelogOpen(true)}
                className="p-1.5 rounded-lg hover:bg-gray-200 dark:hover:bg-white/[0.06] transition-colors text-gray-400 hover:text-gray-600 dark:text-white/25 dark:hover:text-white/50"
                title="更新日志"
              >
                <FileText size={15} />
              </button>
              <button
                onClick={toggleTheme}
                className="p-1.5 rounded-lg hover:bg-gray-200 dark:hover:bg-white/[0.06] transition-colors text-gray-400 hover:text-gray-600 dark:text-white/25 dark:hover:text-white/50"
                title={theme === 'dark' ? '切换亮色主题' : '切换暗色主题'}
              >
                {theme === 'dark' ? <Sun size={15} /> : <Moon size={15} />}
              </button>
              <button
                onClick={onClose}
                className="p-1.5 rounded-lg hover:bg-gray-200 dark:hover:bg-white/[0.06] transition-colors text-gray-400 hover:text-gray-600 dark:text-white/25 dark:hover:text-white/50 md:hidden"
              >
                <X size={15} />
              </button>
            </div>
          </div>
          <p className="text-gray-400 dark:text-white/25 text-[11px] mt-2 font-body tracking-wide">技能列表</p>
        </div>

        <nav className="flex-1 overflow-y-auto p-2.5 space-y-1">
          {user && (
            <>
            <button onClick={() => { window.location.assign('/forum'); onClose() }} className="mb-3 flex w-full items-center gap-2 rounded-lg border border-sky-500/15 bg-sky-500/5 px-2.5 py-2 text-left text-sky-600 transition-colors hover:bg-sky-500/10 dark:text-sky-300">
              <Compass size={14} />
              <span className="text-[12px]">角色广场</span>
              <span className="ml-auto text-[10px] text-sky-400/60">分享提示词</span>
            </button>
            <div className="mb-3 border-b border-gray-200 pb-3 dark:border-white/[0.04]">
              <div className="mb-1 flex items-center justify-between px-2 pt-1">
                <span className="text-[10px] text-gray-400 dark:text-white/25">AI 群聊</span>
                <button onClick={() => setGroupModalOpen(true)} title="创建群聊" className="p-1 text-amber-600 hover:bg-amber-glow/10 dark:text-amber-soft"><Plus size={13} /></button>
              </div>
              {groups.map((group) => (
                <button key={group.id} onClick={() => { openGroup(group.id); onClose() }} className={`mb-1 flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left transition-colors ${activeGroup?.id === group.id ? 'bg-amber-glow/10 text-amber-700 dark:text-amber-soft' : 'text-gray-500 hover:bg-gray-100 dark:text-white/45 dark:hover:bg-white/[0.03]'}`}>
                  <Users size={14} className="shrink-0" />
                  <span className="truncate text-[12px]">{group.title}</span>
                </button>
              ))}
              {groups.length === 0 && <p className="px-2.5 py-1 text-[11px] text-gray-400 dark:text-white/18">创建一个角色群聊</p>}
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
                className={`w-full text-left py-2.5 px-3 rounded-xl transition-all duration-300 group relative overflow-hidden ${
                  isActive
                    ? 'bg-gray-100 dark:bg-white/[0.04] border border-gray-200 dark:border-white/[0.08]'
                    : 'hover:bg-gray-100 dark:hover:bg-white/[0.02] border border-transparent'
                }`}
              >
                <div className="flex items-center gap-3 relative z-10">
                  <div
                    className={`w-8 h-8 rounded-lg flex items-center justify-center transition-all duration-300 ring-1 ${
                      isActive ? iconColor : 'text-gray-400 dark:text-white/30 group-hover:text-gray-600 dark:group-hover:text-white/50 bg-gray-100 dark:bg-white/[0.03] ring-gray-200 dark:ring-white/[0.04]'
                    }`}
                  >
                    {avatar ? (
                      <img src={avatar} alt="" className="w-full h-full rounded-lg object-cover" />
                    ) : (
                      <IconComponent size={16} />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <div
                        className={`text-[13px] font-medium truncate transition-colors ${
                          isActive ? 'text-gray-800 dark:text-white/85' : 'text-gray-500 dark:text-white/55 group-hover:text-gray-700 dark:group-hover:text-white/80'
                        }`}
                      >
                        {skill.name}
                      </div>
                      <div className={`w-1.5 h-1.5 rounded-full ${accent} ${isActive ? 'opacity-80' : 'opacity-0 group-hover:opacity-40'} transition-opacity`} />
                    </div>
                    <div className="text-gray-400 dark:text-white/20 text-[11px] truncate mt-0.5">
                      {skill.description}
                    </div>
                  </div>
                </div>
              </button>
            )
          })}
        </nav>

        <div className="px-3 py-2 mx-2 mb-1 rounded-lg border border-gray-200 dark:border-white/[0.04]">
          {user ? (
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <div className="w-6 h-6 rounded-full bg-amber-glow/15 border border-amber-glow/30 flex items-center justify-center flex-shrink-0">
                  <User size={12} className="text-amber-soft" />
                </div>
                <span className="text-[11px] text-gray-600 dark:text-white/50 truncate" title={user.email}>
                  {user.email}
                </span>
              </div>
              <div className="flex items-center gap-1 flex-shrink-0">
                <button onClick={() => setFeedbackOpen(true)} title="提交反馈" className="p-1 rounded-md hover:bg-gray-200 dark:hover:bg-white/[0.06] text-gray-400 dark:text-white/25 hover:text-amber-500 transition-colors"><MessageSquarePlus size={13} /></button>
                <button onClick={() => setPrivacyOpen(true)} title="隐私与记忆" className="p-1 rounded-md hover:bg-gray-200 dark:hover:bg-white/[0.06] text-gray-400 dark:text-white/25 hover:text-amber-500 transition-colors"><Shield size={13} /></button>
                <button
                  onClick={() => setDeleteOpen(true)}
                  title="注销账号"
                  className="p-1 rounded-md hover:bg-gray-200 dark:hover:bg-white/[0.06] text-gray-400 dark:text-white/25 hover:text-red-400/70 transition-colors"
                >
                  <Trash2 size={13} />
                </button>
                <button
                  onClick={logout}
                  title="退出登录"
                  className="p-1 rounded-md hover:bg-gray-200 dark:hover:bg-white/[0.06] text-gray-400 dark:text-white/25 hover:text-red-400/70 transition-colors"
                >
                  <LogOut size={13} />
                </button>
              </div>
            </div>
          ) : (
            <button
              onClick={() => setLoginOpen(true)}
              className="w-full flex items-center justify-center gap-1.5 py-1.5 rounded-md text-[11px] text-amber-soft hover:bg-amber-glow/10 transition-colors"
            >
              <LogIn size={12} />
              登录 · 开启云端同步
            </button>
          )}
        </div>

        <div className="px-4 pt-2 pb-1">
          <p className="text-gray-400 dark:text-white/12 text-[11px] text-center">
            Token 用量: {totalTokens.toLocaleString()}
          </p>
          <button
            onClick={() => setCustomModalOpen(true)}
            className="w-full mt-2 px-3 py-1.5 rounded-lg text-[11px] text-gray-400 dark:text-white/18 hover:text-gray-600 dark:hover:text-white/40 hover:bg-gray-100 dark:hover:bg-white/[0.03] transition-colors border border-dashed border-gray-200 dark:border-white/[0.04]"
          >
            + 创建角色
          </button>
        </div>

        <div
          className="p-4 border-t border-gray-200 dark:border-white/[0.04]"
          style={{ paddingBottom: 'calc(env(safe-area-inset-bottom, 0px) + 1rem)' }}
        >
          <p className="text-gray-400 dark:text-white/15 text-[11px] text-center leading-relaxed">
            © 2026 EPK216. All Rights Reserved.<br />
            感谢{" "}
            <a href="https://ai.xilianai.com/" target="_blank" rel="noreferrer" className="underline underline-offset-2 hover:text-amber-soft transition-colors">往昔项目组</a>
            {" "}提供 AI 技能包支持
          </p>
          <button
            onClick={() => setSupportOpen(true)}
            className="mx-auto mt-2 flex items-center gap-1 rounded-md px-2 py-1 text-[11px] text-amber-600 transition-colors hover:bg-amber-glow/10 hover:text-amber-700 dark:text-amber-soft dark:hover:text-amber-200"
          >
            <HeartHandshake size={13} />
            赞助支持
          </button>
        </div>
      </aside>

      <SettingsModal isOpen={settingsOpen} onClose={() => setSettingsOpen(false)} />
      <CustomCharacterModal isOpen={customModalOpen} onClose={() => setCustomModalOpen(false)} />
      <ChangelogModal isOpen={changelogOpen} onClose={() => setChangelogOpen(false)} />
      <FeedbackModal isOpen={feedbackOpen} onClose={() => setFeedbackOpen(false)} />
      <LoginModal isOpen={loginOpen} onClose={() => setLoginOpen(false)} />

      {privacyOpen && <PrivacyCenterModal onClose={() => setPrivacyOpen(false)} />}

      {supportOpen && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={() => setSupportOpen(false)} />
          <section className="relative flex w-full max-w-3xl flex-col overflow-hidden rounded-xl border border-gray-200 bg-white shadow-2xl dark:border-white/[0.08] dark:bg-surface-800">
            <header className="flex items-center justify-between border-b border-gray-200 px-5 py-4 dark:border-white/[0.06]">
              <div className="flex items-center gap-2.5"><HeartHandshake size={17} className="text-amber-soft" /><div><h2 className="text-sm font-medium text-gray-800 dark:text-white/85">赞助支持</h2><p className="mt-0.5 text-[11px] text-gray-400 dark:text-white/30">感谢每一份支持</p></div></div>
              <button onClick={() => setSupportOpen(false)} className="rounded-md p-1.5 text-gray-400 hover:bg-gray-100 hover:text-gray-600 dark:text-white/30 dark:hover:bg-white/[0.06] dark:hover:text-white/70" title="关闭"><X size={16} /></button>
            </header>
            <div className="grid gap-4 p-5 sm:grid-cols-2">
              <figure className="overflow-hidden rounded-lg border border-gray-200 bg-gray-50 p-2 dark:border-white/[0.06] dark:bg-surface-900">
                <img src="/support/xiadie.webp" alt="遐蝶支付赞助码" className="aspect-square w-full rounded-md object-contain" />
                <figcaption className="pt-2 text-center text-xs text-gray-500 dark:text-white/45">遐蝶支付</figcaption>
              </figure>
              <figure className="overflow-hidden rounded-lg border border-gray-200 bg-gray-50 p-2 dark:border-white/[0.06] dark:bg-surface-900">
                <img src="/support/EBF6F0F8B3128B627D5C9C5C75178E70.png" alt="Castorice 赞赏码" className="aspect-square w-full rounded-md object-contain" />
                <figcaption className="pt-2 text-center text-xs text-gray-500 dark:text-white/45">Castorice 的赞赏码</figcaption>
              </figure>
            </div>
          </section>
        </div>
      )}

      {groupModalOpen && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={() => !groupCreating && setGroupModalOpen(false)} />
          <div className="relative w-full max-w-md rounded-2xl border border-gray-200 bg-white shadow-2xl dark:border-white/[0.06] dark:bg-surface-800">
            <div className="flex items-center justify-between border-b border-gray-200 p-5 dark:border-white/[0.04]">
              <div className="flex items-center gap-2"><Users size={16} className="text-amber-soft" /><h2 className="text-sm font-semibold text-gray-800 dark:text-white/85">创建 AI 群聊</h2></div>
              <button onClick={() => setGroupModalOpen(false)} disabled={groupCreating} className="p-1 text-gray-400 dark:text-white/30"><X size={16} /></button>
            </div>
            <div className="space-y-4 p-5">
              <input value={groupTitle} onChange={(event) => setGroupTitle(event.target.value)} maxLength={40} placeholder="群聊名称" className="w-full rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-sm outline-none focus:border-amber-glow/50 dark:border-white/[0.06] dark:bg-white/[0.03] dark:text-white/85" />
              <div>
                <div className="mb-2 flex items-center justify-between"><span className="text-xs text-gray-500 dark:text-white/45">选择 2 到 4 名角色</span><span className="text-[11px] text-gray-400 dark:text-white/25">{groupMembers.length}/4</span></div>
                <div className="grid grid-cols-2 gap-2">
                  {skills.map((skill) => {
                    const selected = groupMembers.includes(skill.id)
                    return <button key={skill.id} onClick={() => toggleGroupMember(skill.id)} className={`flex items-center gap-2 rounded-lg border p-2 text-left transition-colors ${selected ? 'border-amber-glow/50 bg-amber-glow/10' : 'border-gray-200 hover:bg-gray-50 dark:border-white/[0.06] dark:hover:bg-white/[0.03]'}`}>
                      {skillAvatars[skill.id] ? <img src={skillAvatars[skill.id]} alt="" className="h-7 w-7 rounded-full object-cover" /> : <Bot size={15} className="text-gray-400" />}
                      <span className="truncate text-xs text-gray-700 dark:text-white/70">{skill.name}</span>
                    </button>
                  })}
                </div>
              </div>
              <button onClick={handleCreateGroup} disabled={groupCreating || !groupTitle.trim() || groupMembers.length < 2} className="flex w-full items-center justify-center gap-2 rounded-lg bg-amber-glow/15 py-2 text-sm text-amber-700 transition-colors hover:bg-amber-glow/25 disabled:opacity-40 dark:text-amber-soft">
                {groupCreating && <Loader2 size={14} className="animate-spin" />}创建群聊
              </button>
            </div>
          </div>
        </div>
      )}

      {deleteOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={() => !deleteLoading && setDeleteOpen(false)} />
          <div className="relative bg-white dark:bg-surface-800 rounded-2xl border border-gray-200 dark:border-white/[0.06] shadow-2xl w-full max-w-sm flex flex-col">
            <div className="flex items-center justify-between p-5 border-b border-gray-200 dark:border-white/[0.04]">
              <div className="flex items-center gap-2">
                <AlertTriangle size={16} className="text-red-500" />
                <h2 className="text-gray-800 dark:text-white/85 font-semibold text-sm">注销账号</h2>
              </div>
              {!deleteLoading && (
                <button
                  onClick={() => setDeleteOpen(false)}
                  className="p-1 rounded-lg hover:bg-gray-100 dark:hover:bg-white/[0.06] text-gray-400 dark:text-white/25 transition-colors"
                >
                  <X size={16} />
                </button>
              )}
            </div>
            <div className="p-5 space-y-4">
              <p className="text-gray-600 dark:text-white/55 text-xs leading-relaxed">
                注销后将永久删除：
              </p>
              <ul className="text-gray-500 dark:text-white/40 text-xs space-y-1 pl-4 list-disc">
                <li>账号信息与邮箱</li>
                <li>全部云端对话记录</li>
                <li>全部云端自定义角色</li>
              </ul>
              <p className="text-gray-500 dark:text-white/40 text-xs leading-relaxed">
                此操作<strong className="text-red-500">不可恢复</strong>。如确认注销，请在下方输入 <code className="px-1 py-0.5 rounded bg-gray-100 dark:bg-white/[0.06] text-red-500 font-mono">删除我的账号</code> 以确认。
              </p>
              <input
                type="text"
                value={deleteConfirmText}
                onChange={(e) => { setDeleteConfirmText(e.target.value); setDeleteError('') }}
                placeholder="删除我的账号"
                disabled={deleteLoading}
                className="w-full px-3 py-2 rounded-lg bg-gray-50 dark:bg-white/[0.03] border border-gray-200 dark:border-white/[0.06] text-sm text-gray-800 dark:text-white/85 placeholder-gray-400 dark:placeholder-white/20 focus:outline-none focus:border-red-400/40 transition-colors"
                autoFocus
              />
              {deleteError && <p className="text-red-500 text-xs">{deleteError}</p>}
              <button
                onClick={async () => {
                  setDeleteError('')
                  if (deleteConfirmText.trim() !== '删除我的账号') {
                    setDeleteError('请输入正确的确认文字')
                    return
                  }
                  setDeleteLoading(true)
                  const result = await deleteAccount()
                  setDeleteLoading(false)
                  if (result.success) {
                    setDeleteOpen(false)
                    setDeleteConfirmText('')
                    // 清空当前对话显示
                    useChatStore.getState().clearMessages()
                  } else {
                    setDeleteError(result.error || '注销失败')
                  }
                }}
                disabled={deleteLoading || deleteConfirmText.trim() !== '删除我的账号'}
                className="w-full py-2 rounded-lg bg-red-500/10 border border-red-500/30 text-red-500 text-sm font-medium hover:bg-red-500/20 transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
              >
                {deleteLoading ? <Loader2 size={14} className="animate-spin" /> : <Trash2 size={14} />}
                确认注销账号
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
