import { useEffect, useState, type FormEvent } from 'react'
import { Eye, Flame, Heart, Loader2, MessageCircle, PenLine, X } from 'lucide-react'
import { useAuthStore } from '../store/authStore'
import {
  ForumShell, ForumToolbar, ForumLoading, ForumEmpty, ForumError, ReportDialog,
  forumInputCls, forumPrimaryBtn, forumGhostBtn,
} from '../components/ForumShell'
import {
  ForumPostDetail, FORUM_SORTS, authHeaders, formatForumTime,
  type ForumPost,
} from '../components/ForumPostDetail'
import { avatarGradient, avatarInitial, forumHandle, forumUid } from '../utils/forumIdentity'
import type { ForumCommentView } from '@shared/types'

/** 讨论区分类：角色卡有独立的角色广场，这里不再包含 character */
const DISCUSSION_CATEGORIES: Array<[string, string]> = [
  ['assistant', '助手玩法'],
  ['story', '故事创作'],
  ['other', '综合闲聊'],
]

/** 列表里的时间：参考论坛习惯，显示 MM/DD HH:mm */
function formatShortTime(value: number): string {
  if (!value) return '—'
  const date = new Date(value)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${pad(date.getMonth() + 1)}/${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`
}

interface Draft {
  title: string
  description: string
  category: string
}

const emptyDraft: Draft = { title: '', description: '', category: 'other' }

function categoryLabel(value: string): string {
  return DISCUSSION_CATEGORIES.find(([id]) => id === value)?.[1] || '综合'
}

const RANK_COLORS = [
  'bg-amber-400 text-amber-950',
  'bg-slate-300 text-slate-800',
  'bg-orange-400/80 text-orange-950',
  'bg-[var(--forum-card-soft)] text-[var(--forum-muted)]',
  'bg-[var(--forum-card-soft)] text-[var(--forum-muted)]',
]

/** 帖子卡片（讨论区） */
function PostCard({ post, onOpen, onLike }: { post: ForumPost; onOpen: () => void; onLike: () => void }) {
  const handle = post.authorNickname || forumHandle(post.authorId)
  return (
    <article className="forum-card rounded-xl p-4 transition-colors sm:p-5">
      <div className="flex items-start gap-3">
        {post.authorAvatarUrl ? (
          <img src={post.authorAvatarUrl} alt="" className="mt-0.5 h-9 w-9 shrink-0 rounded-full object-cover" />
        ) : (
          <span
            className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[13px] font-medium text-white"
            style={{ background: avatarGradient(post.authorId) }}
          >
            {post.authorAvatar || avatarInitial(handle)}
          </span>
        )}

        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="truncate text-[13px] font-medium">{handle}</span>
            <span className="shrink-0 text-[11px] text-[var(--forum-faint)]">UID {forumUid(post.authorId)}</span>
            <span className="ml-auto shrink-0 text-[11px] text-[var(--forum-faint)]">{formatShortTime(post.createdAt)}</span>
          </div>

          <button
            onClick={onOpen}
            className="mt-2 block w-full text-left text-[16px] font-semibold leading-snug transition-colors hover:text-[var(--forum-accent)]"
          >
            {post.title}
          </button>

          <p className="mt-1 line-clamp-2 text-[13px] leading-relaxed text-[var(--forum-muted)]">{post.description}</p>

          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button
              onClick={onLike}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[12px] transition-colors ${
                post.liked
                  ? 'border-red-400/40 bg-red-400/10 text-red-500'
                  : 'border-[var(--forum-border)] text-[var(--forum-muted)] hover:border-[var(--forum-border-strong)] hover:text-[var(--forum-text)]'
              }`}
            >
              <Heart size={13} fill={post.liked ? 'currentColor' : 'none'} />
              点赞 {post.likeCount}
            </button>
            <button
              onClick={onOpen}
              className="inline-flex items-center gap-1.5 rounded-full border border-[var(--forum-border)] px-3 py-1 text-[12px] text-[var(--forum-muted)] transition-colors hover:border-[var(--forum-border-strong)] hover:text-[var(--forum-text)]"
            >
              <MessageCircle size={13} />
              评论 {post.commentCount}
            </button>
            <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-[var(--forum-border)] px-2.5 py-1 text-[11px] text-[var(--forum-faint)]">
              {categoryLabel(post.category)}
            </span>
            <span className="ml-auto flex shrink-0 items-center gap-1 text-[11px] text-[var(--forum-faint)]">
              <Eye size={13} />
              {post.viewCount ?? 0}
            </span>
          </div>
        </div>
      </div>
    </article>
  )
}

/**
 * 讨论区：纯文字讨论（玩法、创作、闲聊）。
 * 角色卡不在这里发布——分享提示词请去「角色广场」。
 */
export function ForumPage() {
  const user = useAuthStore((state) => state.user)
  const [posts, setPosts] = useState<ForumPost[]>([])
  const [hotPosts, setHotPosts] = useState<ForumPost[]>([])
  const [sort, setSort] = useState('latest')
  const [category, setCategory] = useState('')
  const [query, setQuery] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const [selected, setSelected] = useState<ForumPost | null>(null)
  const [comments, setComments] = useState<ForumCommentView[]>([])

  const [draftOpen, setDraftOpen] = useState(false)
  const [draft, setDraft] = useState<Draft>(emptyDraft)
  const [draftLoading, setDraftLoading] = useState(false)
  const [draftMessage, setDraftMessage] = useState('')

  const [reportOpen, setReportOpen] = useState(false)
  const [reportReason, setReportReason] = useState('')
  const [reportMessage, setReportMessage] = useState('')
  const [reportLoading, setReportLoading] = useState(false)

  const loadPosts = async () => {
    setLoading(true)
    setError('')
    try {
      const params = new URLSearchParams({ sort, scope: 'discussion' })
      if (category) params.set('category', category)
      if (query.trim()) params.set('q', query.trim())
      const response = await fetch(`/api/forum/posts?${params.toString()}`, { headers: authHeaders() })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(data.error || '读取讨论区失败')
      setPosts(data.posts || [])
    } catch (e) {
      setError(e instanceof Error ? e.message : '读取失败')
    } finally {
      setLoading(false)
    }
  }

  const loadHotPosts = async () => {
    try {
      const response = await fetch('/api/forum/posts?sort=hot&scope=discussion&limit=5', { headers: authHeaders() })
      const data = await response.json().catch(() => ({}))
      if (response.ok) setHotPosts(data.posts || [])
    } catch { /* 热榜失败不影响主列表 */ }
  }

  useEffect(() => { void loadPosts() }, [sort, category])
  useEffect(() => { void loadHotPosts() }, [])

  const openPost = async (post: ForumPost) => {
    setSelected(post)
    setComments([])
    try {
      const response = await fetch(`/api/forum/posts/${post.id}/comments`, { headers: authHeaders() })
      const data = await response.json().catch(() => ({}))
      if (response.ok) setComments(data.comments || [])
    } catch { /* 评论读取失败不影响详情展示 */ }
  }

  const toggleLike = async (post: ForumPost) => {
    const response = await fetch(`/api/forum/posts/${post.id}/like`, { method: 'POST', headers: authHeaders() })
    const data = await response.json().catch(() => ({}))
    if (!response.ok) { setError(data.error || '点赞失败'); return }
    const update = (item: ForumPost) => item.id === post.id ? { ...item, liked: data.liked, likeCount: data.count } : item
    setPosts((items) => items.map(update))
    setHotPosts((items) => items.map(update))
    setSelected((item) => item ? update(item) : item)
  }

  const addComment = async (content: string): Promise<boolean> => {
    if (!selected) return false
    try {
      const response = await fetch(`/api/forum/posts/${selected.id}/comments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders() },
        body: JSON.stringify({ content }),
      })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(data.error || '评论失败')
      setComments((items) => [...items, data.comment])
      setSelected((item) => item ? { ...item, commentCount: item.commentCount + 1 } : item)
      setPosts((items) => items.map((item) => item.id === selected.id ? { ...item, commentCount: item.commentCount + 1 } : item))
      return true
    } catch (e) {
      setError(e instanceof Error ? e.message : '评论失败')
      return false
    }
  }

  const publish = async (event: FormEvent) => {
    event.preventDefault()
    if (draftLoading) return
    if (!draft.title.trim() || !draft.description.trim()) {
      setDraftMessage('请填写标题与内容')
      return
    }
    setDraftLoading(true)
    setDraftMessage('')
    try {
      const response = await fetch('/api/forum/posts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders() },
        body: JSON.stringify({ title: draft.title, description: draft.description, category: draft.category }),
      })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(data.error || '发布失败')
      setDraftMessage('已发布')
      setDraft(emptyDraft)
      setTimeout(() => setDraftOpen(false), 1200)
      void loadPosts()
      void loadHotPosts()
    } catch (e) {
      setDraftMessage(e instanceof Error ? e.message : '发布失败')
    } finally {
      setDraftLoading(false)
    }
  }

  const deletePost = async (post: ForumPost) => {
    if (!window.confirm(`确定删除「${post.title}」吗？删除后不再公开。`)) return
    const response = await fetch(`/api/forum/posts/${post.id}`, { method: 'DELETE', headers: authHeaders() })
    if (!response.ok) {
      const data = await response.json().catch(() => ({}))
      setError(data.error || '删除失败')
      return
    }
    setSelected(null)
    setPosts((items) => items.filter((item) => item.id !== post.id))
    setHotPosts((items) => items.filter((item) => item.id !== post.id))
  }

  const submitReport = async () => {
    if (!selected || !reportReason.trim() || reportLoading) return
    setReportLoading(true)
    setReportMessage('')
    try {
      const response = await fetch(`/api/forum/posts/${selected.id}/report`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders() },
        body: JSON.stringify({ reason: reportReason.trim() }),
      })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(data.error || '举报提交失败')
      setReportMessage('举报已提交，管理员会尽快处理')
      setReportReason('')
      setTimeout(() => setReportOpen(false), 1600)
    } catch (e) {
      setReportMessage(e instanceof Error ? e.message : '举报提交失败')
    } finally {
      setReportLoading(false)
    }
  }

  const openDraft = () => { setDraftMessage(''); setDraftOpen(true) }

  return (
    <ForumShell
      title="讨论区"
      subtitle="聊玩法、交换心得、约角色"
      active="forum"
      actions={
        <button onClick={openDraft} className={`${forumPrimaryBtn} hidden sm:inline-flex`}>
          <PenLine size={14} />发帖
        </button>
      }
    >
      {/* Hero 横幅 */}
      <section className="relative mb-5 overflow-hidden rounded-xl border border-[var(--forum-border)]">
        <img
          src="/promo-bg.webp"
          alt=""
          className="absolute inset-0 h-full w-full object-cover"
          style={{ objectPosition: '16% 34%' }}
          loading="lazy"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-[#05070d]/95 via-[#05070d]/75 to-[#05070d]/25" />
        <div className="relative px-6 py-7 sm:py-9">
          <p className="text-[12px] tracking-[0.18em] text-[#7da8ff]">公共讨论频道</p>
          <h2 className="mt-1.5 text-2xl font-semibold text-white sm:text-[28px]">最新动态</h2>
          <p className="mt-1.5 text-[13px] text-white/55">聊聊角色、剧情与玩法，也可以只是来坐坐</p>
        </div>
      </section>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_300px]">
        <div className="min-w-0 space-y-4">
          <ForumToolbar
            query={query}
            onQueryChange={setQuery}
            onSearch={loadPosts}
            sort={sort}
            onSortChange={setSort}
            sorts={FORUM_SORTS.filter(([value]) => value === 'latest' || value === 'hot')}
            category={category}
            onCategoryChange={setCategory}
            categories={DISCUSSION_CATEGORIES}
          />

          {/* 发帖引导条 */}
          <div
            role="button"
            tabIndex={0}
            onClick={openDraft}
            onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') openDraft() }}
            className="flex cursor-text items-center gap-3 rounded-xl border border-dashed border-[var(--forum-border-strong)] bg-[var(--forum-card)] px-4 py-3 transition-colors hover:border-[var(--forum-accent)]"
          >
            <PenLine size={16} className="shrink-0 text-[var(--forum-accent)]" />
            <span className="flex-1 truncate text-[13px] text-[var(--forum-faint)]">
              分享一点你在星穹列车上的新发现…
            </span>
            <span className={`${forumPrimaryBtn} hidden sm:inline-flex`}>发帖</span>
          </div>

          {error && <ForumError text={error} />}

          {loading ? (
            <ForumLoading />
          ) : posts.length === 0 ? (
            <ForumEmpty text="还没有讨论帖，来开第一帖吧。" />
          ) : (
            <div className="space-y-3">
              {posts.map((post) => (
                <PostCard
                  key={post.id}
                  post={post}
                  onOpen={() => void openPost(post)}
                  onLike={() => void toggleLike(post)}
                />
              ))}
            </div>
          )}
        </div>

        {/* 右侧热榜 */}
        <aside className="hidden lg:block">
          <section className="forum-card sticky top-32 rounded-xl p-4">
            <div className="flex items-center justify-between">
              <h3 className="flex items-center gap-1.5 text-[14px] font-semibold">
                <Flame size={15} className="text-[var(--forum-accent)]" />
                最热排行
              </h3>
              <button
                onClick={() => setSort('hot')}
                className="rounded-full border border-[var(--forum-border)] px-2.5 py-0.5 text-[11px] text-[var(--forum-muted)] transition-colors hover:text-[var(--forum-text)]"
              >
                完整榜单
              </button>
            </div>

            {hotPosts.length === 0 ? (
              <p className="py-6 text-center text-[12px] text-[var(--forum-faint)]">还没有上榜的帖子</p>
            ) : (
              <ol className="mt-3 space-y-3">
                {hotPosts.map((post, index) => (
                  <li key={post.id} className="flex gap-2.5">
                    <span className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold ${RANK_COLORS[index] || RANK_COLORS[3]}`}>
                      {index + 1}
                    </span>
                    <div className="min-w-0">
                      <button
                        onClick={() => void openPost(post)}
                        className="line-clamp-2 text-left text-[13px] leading-snug transition-colors hover:text-[var(--forum-accent)]"
                      >
                        {post.title}
                      </button>
                      <p className="mt-0.5 text-[11px] text-[var(--forum-faint)]">
                        {post.likeCount} 点赞 · {post.commentCount} 评论
                      </p>
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </section>
        </aside>
      </div>

      {/* 移动端悬浮发帖 */}
      <button
        onClick={openDraft}
        className="fixed bottom-5 right-5 z-30 flex items-center gap-2 rounded-full bg-[var(--forum-accent)] px-4 py-3 text-[13px] font-medium text-[var(--forum-accent-fg)] shadow-lg transition-transform active:scale-95 lg:hidden"
      >
        <PenLine size={15} />发帖
      </button>

      {selected && (
        <ForumPostDetail
          post={selected}
          comments={comments}
          mode="forum"
          currentUserId={user?.id}
          onClose={() => setSelected(null)}
          onToggleLike={(item) => void toggleLike(item)}
          onComment={addComment}
          onDelete={(item) => void deletePost(item)}
          onReport={() => { setReportMessage(''); setReportReason(''); setReportOpen(true) }}
        />
      )}

      {reportOpen && selected && (
        <ReportDialog
          postTitle={selected.title}
          reason={reportReason}
          onReasonChange={setReportReason}
          message={reportMessage}
          loading={reportLoading}
          onClose={() => setReportOpen(false)}
          onSubmit={() => void submitReport()}
        />
      )}

      {draftOpen && (
        <div className="fixed inset-0 z-40 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/60" onClick={() => !draftLoading && setDraftOpen(false)} />
          <form
            onSubmit={publish}
            className="relative flex max-h-[90vh] w-full max-w-lg flex-col overflow-hidden rounded-xl border border-[var(--forum-border)] bg-[var(--forum-card)] text-[var(--forum-text)]"
          >
            <header className="flex items-center justify-between border-b border-[var(--forum-border)] px-5 py-4">
              <div>
                <h2 className="text-base font-semibold">发布讨论</h2>
                <p className="mt-1 text-[11px] text-[var(--forum-muted)]">纯文字讨论，发布后立即可见。分享角色卡请去「角色广场」。</p>
              </div>
              <button type="button" onClick={() => setDraftOpen(false)} className="text-[var(--forum-faint)] hover:text-[var(--forum-text)]">
                <X size={17} />
              </button>
            </header>

            <div className="space-y-3 overflow-y-auto p-5">
              <label className="block">
                <span className="mb-1 block text-[11px] text-[var(--forum-muted)]">分类</span>
                <select
                  value={draft.category}
                  onChange={(event) => setDraft((value) => ({ ...value, category: event.target.value }))}
                  className={`${forumInputCls} text-xs`}
                >
                  {DISCUSSION_CATEGORIES.map(([value, label]) => (
                    <option key={value} value={value}>{label}</option>
                  ))}
                </select>
              </label>

              <label className="block">
                <span className="mb-1 block text-[11px] text-[var(--forum-muted)]">标题</span>
                <input
                  value={draft.title}
                  onChange={(event) => setDraft((value) => ({ ...value, title: event.target.value }))}
                  maxLength={80}
                  placeholder="一句话说清楚你想聊什么"
                  className={forumInputCls}
                />
              </label>

              <label className="block">
                <span className="mb-1 block text-[11px] text-[var(--forum-muted)]">内容</span>
                <textarea
                  value={draft.description}
                  onChange={(event) => setDraft((value) => ({ ...value, description: event.target.value }))}
                  maxLength={240}
                  rows={5}
                  placeholder="补充细节，最多 240 字"
                  className={`${forumInputCls} resize-none`}
                />
                <span className="mt-1 block text-right text-[10px] text-[var(--forum-faint)]">{draft.description.length}/240</span>
              </label>

              {draftMessage && <p className="text-xs text-[var(--forum-muted)]">{draftMessage}</p>}
            </div>

            <footer className="flex items-center justify-end gap-2 border-t border-[var(--forum-border)] px-5 py-3">
              <button type="button" onClick={() => setDraftOpen(false)} className={forumGhostBtn}>取消</button>
              <button type="submit" disabled={draftLoading} className={forumPrimaryBtn}>
                {draftLoading && <Loader2 size={14} className="animate-spin" />}
                发布
              </button>
            </footer>
          </form>
        </div>
      )}
    </ForumShell>
  )
}
