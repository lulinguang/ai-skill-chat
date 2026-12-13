import { useState, type ReactNode } from 'react'
import { ArrowLeft, Loader2, Moon, Search, Sparkles, Sun, X } from 'lucide-react'
import { useAuthStore, redirectToLogin } from '../store/authStore'
import { useThemeStore } from '../store/themeStore'
import { hasAcceptedTerms, setTermsAccepted } from '../utils/consent'
import { TosGate } from './TosGate'
import { avatarGradient, avatarInitial, forumHandle, forumUid } from '../utils/forumIdentity'

export const forumInputCls =
  'w-full rounded-lg border border-[var(--forum-border)] bg-[var(--forum-card-soft)] px-3 py-2 text-sm text-[var(--forum-text)] placeholder:text-[var(--forum-faint)] outline-none transition-colors focus:border-[var(--forum-accent)]'

export const forumCardCls = 'forum-card rounded-xl'

export const forumPrimaryBtn =
  'inline-flex items-center justify-center gap-1.5 rounded-lg bg-[var(--forum-accent)] px-4 py-2 text-sm font-medium text-[var(--forum-accent-fg)] transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50'

export const forumGhostBtn =
  'inline-flex items-center justify-center gap-1.5 rounded-lg border border-[var(--forum-border)] px-4 py-2 text-sm text-[var(--forum-muted)] transition-colors hover:border-[var(--forum-border-strong)] hover:text-[var(--forum-text)] disabled:cursor-not-allowed disabled:opacity-50'

interface Props {
  title: string
  subtitle: string
  active: 'forum' | 'roles'
  actions?: ReactNode
  children: ReactNode
}

/**
 * 论坛 / 角色广场公共外壳。
 * 顶部：返回 + 站点标识 + 主题切换 + 账号；下方：讨论区 / 角色广场分段导航。
 * 配色走 .forum-page 的 CSS 变量，跟随 .dark 自动切换深浅。
 */
export function ForumShell({ title, subtitle, active, actions, children }: Props) {
  const user = useAuthStore((state) => state.user)
  const theme = useThemeStore((state) => state.theme)
  const toggleTheme = useThemeStore((state) => state.toggleTheme)
  const [tosAgreed, setTosAgreed] = useState(hasAcceptedTerms)

  if (!tosAgreed) {
    return <TosGate onAgree={() => { setTermsAccepted(true); setTosAgreed(true) }} />
  }

  if (!user) {
    redirectToLogin()
    return (
      <div className="forum-page flex items-center justify-center bg-[var(--forum-bg)] p-5 text-center text-[var(--forum-text)]">
        <div>
          <Sparkles size={30} className="mx-auto mb-4 text-[var(--forum-faint)]" />
          <h1 className="text-lg">正在跳转登录页……</h1>
          <p className="mt-2 text-sm text-[var(--forum-muted)]">浏览、发帖、点赞、评论都需要登录。</p>
          <a href="/login" className={`${forumPrimaryBtn} mt-5`}>去登录</a>
          <a href="/" className={`${forumGhostBtn} mt-5 ml-2`}>返回首页</a>
        </div>
      </div>
    )
  }

  const tabs: Array<[string, string, 'forum' | 'roles']> = [
    ['/forum', '讨论区', 'forum'],
    ['/roles', '角色广场', 'roles'],
  ]
  const handle = user.nickname || forumHandle(user.id)

  return (
    <div className="forum-page bg-[var(--forum-bg)] text-[var(--forum-text)]">
      <header className="forum-shell-header sticky top-0 z-20 border-b border-[var(--forum-border)] bg-[var(--forum-bg)] backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-3 px-4">
          <a
            href="/chat"
            title="返回聊天"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[var(--forum-border)] text-[var(--forum-muted)] transition-colors hover:text-[var(--forum-text)]"
          >
            <ArrowLeft size={16} />
          </a>

          <div className="flex min-w-0 items-center gap-2.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--forum-accent-soft)] text-[var(--forum-accent)]">
              <Sparkles size={17} />
            </span>
            <div className="min-w-0 leading-tight">
              <h1 className="truncate text-[15px] font-semibold">{title}</h1>
              <p className="truncate text-[11px] text-[var(--forum-faint)]">Interastral Forum · {subtitle}</p>
            </div>
          </div>

          <div className="ml-auto flex items-center gap-2">
            <button
              onClick={toggleTheme}
              title={theme === 'dark' ? '切换到浅色' : '切换到深色'}
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--forum-border)] text-[var(--forum-muted)] transition-colors hover:text-[var(--forum-text)]"
            >
              {theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
            </button>

            <div className="hidden items-center gap-2 rounded-lg border border-[var(--forum-border)] px-2.5 py-1.5 sm:flex">
              {user.avatarUrl ? (
                <img src={user.avatarUrl} alt="" className="h-6 w-6 rounded-full object-cover" />
              ) : (
                <span
                  className="flex h-6 w-6 items-center justify-center rounded-full text-[11px] font-medium text-white"
                  style={{ background: avatarGradient(user.id) }}
                >
                  {user.avatarEmoji || avatarInitial(handle)}
                </span>
              )}
              <div className="leading-tight">
                <p className="text-[12px]">{handle}</p>
                <p className="text-[10px] text-[var(--forum-faint)]">UID {forumUid(user.id)}</p>
              </div>
            </div>

            {actions}
          </div>
        </div>

        <div className="mx-auto flex max-w-6xl items-center gap-2 px-4 pb-3">
          <nav className="flex gap-1 rounded-lg border border-[var(--forum-border)] bg-[var(--forum-card)] p-1">
            {tabs.map(([href, label, key]) => (
              <a
                key={key}
                href={href}
                className={`rounded-md px-3 py-1.5 text-[13px] transition-colors ${
                  active === key
                    ? 'bg-[var(--forum-accent-soft)] font-medium text-[var(--forum-accent)]'
                    : 'text-[var(--forum-muted)] hover:text-[var(--forum-text)]'
                }`}
              >
                {label}
              </a>
            ))}
          </nav>
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl px-4 pb-16 pt-5">{children}</main>
    </div>
  )
}

/** 搜索 + 排序（角色广场与讨论区共用） */
export function ForumToolbar({
  query, onQueryChange, onSearch, sort, onSortChange, sorts, category, onCategoryChange, categories,
}: {
  query: string
  onQueryChange: (value: string) => void
  onSearch: () => void
  sort: string
  onSortChange: (value: string) => void
  sorts: Array<[string, string]>
  category?: string
  onCategoryChange?: (value: string) => void
  categories?: Array<[string, string]>
}) {
  return (
    <div className="space-y-3">
      <div className="flex flex-col gap-3 rounded-xl border border-[var(--forum-border)] bg-[var(--forum-card)] p-2.5 sm:flex-row sm:items-center">
        <div className="flex gap-1">
          {sorts.map(([value, label]) => (
            <button
              key={value}
              onClick={() => onSortChange(value)}
              className={`rounded-lg px-3 py-1.5 text-[13px] transition-colors ${
                sort === value
                  ? 'bg-[var(--forum-accent-soft)] font-medium text-[var(--forum-accent)]'
                  : 'text-[var(--forum-muted)] hover:text-[var(--forum-text)]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <form
          onSubmit={(event) => { event.preventDefault(); onSearch() }}
          className="relative flex-1"
        >
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--forum-faint)]" />
          <input
            value={query}
            onChange={(event) => onQueryChange(event.target.value)}
            placeholder="搜索帖子标题或正文"
            className={`${forumInputCls} pl-9`}
          />
        </form>
      </div>

      {categories && onCategoryChange && (
        <div className="flex gap-1.5 overflow-x-auto pb-0.5">
          <button
            onClick={() => onCategoryChange('')}
            className={`shrink-0 rounded-full border px-3 py-1 text-[12px] transition-colors ${
              !category
                ? 'border-[var(--forum-accent)] bg-[var(--forum-accent-soft)] text-[var(--forum-accent)]'
                : 'border-[var(--forum-border)] text-[var(--forum-muted)] hover:text-[var(--forum-text)]'
            }`}
          >
            全部
          </button>
          {categories.map(([value, label]) => (
            <button
              key={value}
              onClick={() => onCategoryChange(value)}
              className={`shrink-0 rounded-full border px-3 py-1 text-[12px] transition-colors ${
                category === value
                  ? 'border-[var(--forum-accent)] bg-[var(--forum-accent-soft)] text-[var(--forum-accent)]'
                  : 'border-[var(--forum-border)] text-[var(--forum-muted)] hover:text-[var(--forum-text)]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

export function ForumLoading({ text = '加载中…' }: { text?: string }) {
  return (
    <div className="py-20 text-center text-sm text-[var(--forum-muted)]">
      <Loader2 className="mx-auto mb-3 animate-spin" size={22} />
      {text}
    </div>
  )
}

export function ForumEmpty({ text }: { text: string }) {
  return (
    <div className="rounded-xl border border-dashed border-[var(--forum-border)] py-20 text-center text-sm text-[var(--forum-muted)]">
      {text}
    </div>
  )
}

export function ForumError({ text }: { text: string }) {
  return (
    <div className="rounded-lg border border-red-400/30 bg-red-400/5 px-3 py-2 text-xs text-red-500">
      {text}
    </div>
  )
}

/** 举报弹窗（两个页面共用） */
export function ReportDialog({
  postTitle, reason, onReasonChange, message, loading, onClose, onSubmit,
}: {
  postTitle: string
  reason: string
  onReasonChange: (value: string) => void
  message: string
  loading: boolean
  onClose: () => void
  onSubmit: () => void
}) {
  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/60" onClick={() => !loading && onClose()} />
      <div className="relative w-full max-w-sm rounded-xl border border-[var(--forum-border)] bg-[var(--forum-card)] p-5 text-[var(--forum-text)]">
        <button onClick={onClose} className="absolute right-4 top-4 text-[var(--forum-faint)] hover:text-[var(--forum-text)]">
          <X size={16} />
        </button>
        <h2 className="text-base font-semibold">举报帖子</h2>
        <p className="mt-2 text-xs leading-relaxed text-[var(--forum-muted)]">
          请说明「{postTitle}」违反规则的具体原因，管理员会审核处理：
        </p>
        <textarea
          autoFocus
          value={reason}
          onChange={(event) => onReasonChange(event.target.value)}
          maxLength={300}
          rows={4}
          placeholder="例如：包含人身攻击、隐私信息、盗用内容等"
          className={`${forumInputCls} mt-3 resize-none text-xs`}
        />
        {message && <p className="mt-3 text-xs text-[var(--forum-muted)]">{message}</p>}
        <button
          onClick={onSubmit}
          disabled={loading || !reason.trim()}
          className="mt-4 flex w-full items-center justify-center gap-2 rounded-lg border border-red-500/30 bg-red-500/10 py-2.5 text-sm text-red-500 transition-colors hover:bg-red-500/20 disabled:opacity-40"
        >
          {loading && <Loader2 size={14} className="animate-spin" />}
          提交举报
        </button>
      </div>
    </div>
  )
}
