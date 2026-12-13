import { useEffect, useState, type FormEvent } from 'react'
import { Download, Flame, Heart, Loader2, MessageCircle, Share2, ShieldAlert, Upload, X } from 'lucide-react'
import { useAuthStore } from '../store/authStore'
import { getCustomSkills } from '../components/CustomCharacterModal'
import {
  ForumShell, ForumToolbar, ForumLoading, ForumEmpty, ForumError, ReportDialog,
  forumInputCls, forumCardCls, forumPrimaryBtn, forumGhostBtn,
} from '../components/ForumShell'
import {
  ForumPostDetail, ROLE_SORTS, authHeaders, formatForumTime, importRoleByCode,
  type ForumPost,
} from '../components/ForumPostDetail'
import type { ForumCommentView, PromptLicense } from '@shared/types'

interface RoleDraft {
  title: string
  description: string
  systemPrompt: string
  personality: string
  background: string
  speakingStyle: string
  relationship: string
}

const emptyRoleDraft: RoleDraft = {
  title: '', description: '', systemPrompt: '', personality: '', background: '', speakingStyle: '', relationship: '',
}

const LICENSE_LABEL: Record<PromptLicense, string> = {
  EPK216open: 'EPK216open',
  EPK216use: 'EPK216use',
}

/**
 * 角色广场：只放角色卡（可导入的自定义角色）。
 * 与讨论区分离：这里每张卡都能生成分享码供他人导入，新卡需管理员审核。
 */
export function RolesPage() {
  const user = useAuthStore((state) => state.user)
  const [posts, setPosts] = useState<ForumPost[]>([])
  const [sort, setSort] = useState('hot')
  const [query, setQuery] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const [selected, setSelected] = useState<ForumPost | null>(null)
  const [comments, setComments] = useState<ForumCommentView[]>([])

  // 分享角色卡
  const [shareOpen, setShareOpen] = useState(false)
  const [roleDraft, setRoleDraft] = useState<RoleDraft>(emptyRoleDraft)
  const [promptLicense, setPromptLicense] = useState<PromptLicense>('EPK216open')
  const [licenseAgreed, setLicenseAgreed] = useState(false)
  const [selectedSkillId, setSelectedSkillId] = useState('')
  const [shareLoading, setShareLoading] = useState(false)
  const [shareMessage, setShareMessage] = useState('')
  const [sharedCode, setSharedCode] = useState('')

  // 用分享码导入
  const [importOpen, setImportOpen] = useState(false)
  const [importCode, setImportCode] = useState('')
  const [importLoading, setImportLoading] = useState(false)
  const [importMessage, setImportMessage] = useState('')

  const [reportOpen, setReportOpen] = useState(false)
  const [reportReason, setReportReason] = useState('')
  const [reportMessage, setReportMessage] = useState('')
  const [reportLoading, setReportLoading] = useState(false)

  const customSkills = getCustomSkills()

  const loadPosts = async () => {
    setLoading(true)
    setError('')
    try {
      const params = new URLSearchParams({ sort, scope: 'roles' })
      if (query.trim()) params.set('q', query.trim())
      const response = await fetch(`/api/forum/posts?${params.toString()}`, { headers: authHeaders() })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(data.error || '读取角色广场失败')
      setPosts(data.posts || [])
    } catch (e) {
      setError(e instanceof Error ? e.message : '读取失败')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { void loadPosts() }, [sort])

  const openPost = async (post: ForumPost) => {
    setSelected(post)
    setComments([])
    try {
      // 列表里不含完整提示词，详情单独取
      const [detailRes, commentRes] = await Promise.all([
        fetch(`/api/forum/posts/${post.id}`, { headers: authHeaders() }),
        fetch(`/api/forum/posts/${post.id}/comments`, { headers: authHeaders() }),
      ])
      const detail = await detailRes.json().catch(() => ({}))
      const commentData = await commentRes.json().catch(() => ({}))
      if (detailRes.ok && detail.post) setSelected(detail.post)
      if (commentRes.ok) setComments(commentData.comments || [])
    } catch { /* 详情读取失败保留列表数据 */ }
  }

  const toggleLike = async (post: ForumPost) => {
    const response = await fetch(`/api/forum/posts/${post.id}/like`, { method: 'POST', headers: authHeaders() })
    const data = await response.json().catch(() => ({}))
    if (!response.ok) { setError(data.error || '点赞失败'); return }
    const update = (item: ForumPost) => item.id === post.id ? { ...item, liked: data.liked, likeCount: data.count } : item
    setPosts((items) => items.map(update))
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

  const fillFromSkill = (skillId: string) => {
    const skill = getCustomSkills().find((item) => item.id === skillId)
    if (!skill) return
    setSelectedSkillId(skill.id)
    setRoleDraft({
      title: skill.name,
      description: skill.description,
      systemPrompt: skill.systemPrompt,
      personality: skill.personality || '',
      background: skill.background || '',
      speakingStyle: skill.speakingStyle || '',
      relationship: skill.relationship || '',
    })
  }

  const openShare = () => {
    setShareMessage('')
    setSharedCode('')
    setLicenseAgreed(false)
    setPromptLicense('EPK216open')
    const skills = getCustomSkills()
    if (!skills.length) {
      setError('请先在聊天页创建一个自定义角色，再分享到角色广场')
      return
    }
    fillFromSkill(skills[0].id)
    setShareOpen(true)
  }

  const publishRole = async (event: FormEvent) => {
    event.preventDefault()
    if (shareLoading) return
    if (!licenseAgreed) { setShareMessage('请先阅读并勾选同意对应的提示词分享协议'); return }
    if (!roleDraft.title.trim() || !roleDraft.description.trim() || !roleDraft.systemPrompt.trim()) {
      setShareMessage('标题、简介与 System Prompt 均为必填')
      return
    }
    setShareLoading(true)
    setShareMessage('')
    try {
      const response = await fetch('/api/forum/posts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders() },
        body: JSON.stringify({ ...roleDraft, category: 'character', promptLicense }),
      })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(data.error || '提交失败')
      setSharedCode(data.post?.shareCode || '')
      setShareMessage('角色卡已提交审核，通过后会出现在角色广场')
    } catch (e) {
      setShareMessage(e instanceof Error ? e.message : '提交失败')
    } finally {
      setShareLoading(false)
    }
  }

  const doImport = async (event: FormEvent) => {
    event.preventDefault()
    if (importLoading || !importCode.trim()) return
    setImportLoading(true)
    setImportMessage('')
    const result = await importRoleByCode(importCode)
    setImportLoading(false)
    setImportMessage(result.message)
    if (result.ok) {
      setImportCode('')
      void loadPosts()
    }
  }

  const deletePost = async (post: ForumPost) => {
    if (!window.confirm(`确定删除「${post.title}」吗？删除后分享码立即失效。`)) return
    const response = await fetch(`/api/forum/posts/${post.id}`, { method: 'DELETE', headers: authHeaders() })
    if (!response.ok) {
      const data = await response.json().catch(() => ({}))
      setError(data.error || '删除失败')
      return
    }
    setSelected(null)
    setPosts((items) => items.filter((item) => item.id !== post.id))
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

  return (
    <ForumShell
      title="角色广场"
      subtitle="分享与导入角色卡：复制分享码即可把别人的角色带回家"
      active="roles"
      actions={
        <>
          <button onClick={() => { setImportMessage(''); setImportOpen(true) }} className={`${forumGhostBtn} flex-1 sm:flex-none`}>
            <Upload size={13} />导入
          </button>
          <button onClick={openShare} className={`${forumPrimaryBtn} flex-1 sm:flex-none`}>
            <Share2 size={13} />分享角色
          </button>
        </>
      }
    >
      <ForumToolbar
        query={query}
        onQueryChange={setQuery}
        onSearch={loadPosts}
        sort={sort}
        onSortChange={setSort}
        sorts={ROLE_SORTS}
      />

      {(error || notice) && <ForumError text={error || notice} />}

      {loading ? (
        <ForumLoading />
      ) : posts.length === 0 ? (
        <ForumEmpty text="还没有公开的角色卡，来分享第一个吧。" />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {posts.map((post) => (
            <article key={post.id} className={`${forumCardCls} p-4 sm:p-5 ${post.status === 'pending' ? 'opacity-70' : ''}`}>
              <button onClick={() => void openPost(post)} className="text-left">
                <div className="mb-2 flex items-start justify-between gap-2">
                  <h2 className="min-w-0 truncate font-medium text-[var(--forum-text)]">{post.title}</h2>
                  {post.promptLicense ? (
                    <span className={`shrink-0 rounded-[3px] px-1.5 py-0.5 text-[10px] ${
                      post.promptLicense === 'EPK216open'
                        ? 'bg-emerald-500/10 text-emerald-600'
                        : 'bg-[var(--forum-accent-soft)] text-[var(--forum-accent)]'
                    }`}>
                      {LICENSE_LABEL[post.promptLicense]}
                    </span>
                  ) : (
                    <span className="shrink-0 rounded-[3px] bg-[var(--forum-card-soft)] px-1.5 py-0.5 text-[10px] text-[var(--forum-muted)]">旧帖</span>
                  )}
                </div>
                <p className="line-clamp-3 min-h-[3.4rem] whitespace-pre-wrap text-xs leading-relaxed text-[var(--forum-muted)]">
                  {post.description}
                </p>
                <div className="mt-2 flex flex-wrap items-center gap-2 text-[10px] text-[var(--forum-faint)]">
                  {post.promptLength ? <span>提示词 {post.promptLength} 字</span> : null}
                  {post.status === 'pending' && (
                    <span className="inline-flex items-center gap-1 text-amber-600"><ShieldAlert size={11} />待审核</span>
                  )}
                </div>
              </button>
              <div className="mt-3 flex items-center justify-between text-[10px] text-[var(--forum-faint)]">
                <span className="truncate">{post.authorEmail}</span>
                <span className="shrink-0">{formatForumTime(post.createdAt)}</span>
              </div>
              <div className="mt-3 flex items-center gap-3 border-t border-[var(--forum-border)] pt-3 text-xs">
                <button
                  onClick={() => void toggleLike(post)}
                  className={`inline-flex items-center gap-1 transition-colors ${post.liked ? 'text-red-500' : 'text-[var(--forum-muted)] hover:text-red-500'}`}
                >
                  <Heart size={13} fill={post.liked ? 'currentColor' : 'none'} />{post.likeCount}
                </button>
                <span className="inline-flex items-center gap-1 text-[var(--forum-muted)]"><MessageCircle size={13} />{post.commentCount}</span>
                <span className="inline-flex items-center gap-1 text-[var(--forum-muted)]"><Download size={13} />{post.importCount}</span>
                {post.importCount > 0 && (
                  <span className="inline-flex items-center gap-1 text-[var(--forum-accent)]"><Flame size={12} />热门</span>
                )}
              </div>
            </article>
          ))}
        </div>
      )}

      {selected && (
        <ForumPostDetail
          post={selected}
          comments={comments}
          mode="roles"
          currentUserId={user?.id}
          onClose={() => setSelected(null)}
          onToggleLike={(post) => void toggleLike(post)}
          onComment={addComment}
          onDelete={(post) => void deletePost(post)}
          onReport={() => { setReportMessage(''); setReportReason(''); setReportOpen(true) }}
          onImported={() => void loadPosts()}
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

      {/* 分享角色卡 */}
      {shareOpen && (
        <div className="fixed inset-0 z-40 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/60" onClick={() => !shareLoading && setShareOpen(false)} />
          <form onSubmit={publishRole} className="relative flex max-h-[90vh] w-full max-w-lg flex-col overflow-hidden rounded-[6px] border border-[var(--forum-border)] bg-[var(--forum-card)]">
            <header className="flex items-center justify-between border-b border-[var(--forum-border)] px-5 py-4">
              <div>
                <h2 className="text-base font-semibold text-[var(--forum-text)]">分享角色卡</h2>
                <p className="mt-1 text-[11px] text-[var(--forum-muted)]">提交后需管理员审核，通过后其他用户可用分享码导入。</p>
              </div>
              <button type="button" onClick={() => setShareOpen(false)} className="text-[var(--forum-faint)] hover:text-[var(--forum-text)]"><X size={16} /></button>
            </header>
            <div className="space-y-3 overflow-y-auto p-5 game-scrollbar">
              <label className="block">
                <span className="mb-1 block text-[11px] text-[var(--forum-muted)]">从我的自定义角色带入</span>
                <select
                  value={selectedSkillId}
                  onChange={(e) => fillFromSkill(e.target.value)}
                  className={`${forumInputCls} text-xs`}
                >
                  <option value="">手动填写</option>
                  {customSkills.map((skill) => <option key={skill.id} value={skill.id}>{skill.name}</option>)}
                </select>
              </label>

              <label className="block">
                <span className="mb-1 block text-[11px] text-[var(--forum-muted)]">提示词授权协议</span>
                <select
                  value={promptLicense}
                  onChange={(e) => { setPromptLicense(e.target.value as PromptLicense); setLicenseAgreed(false) }}
                  className={`${forumInputCls} text-xs`}
                >
                  <option value="EPK216open">EPK216open：允许编辑、复制、再分享</option>
                  <option value="EPK216use">EPK216use：仅限使用，不得编辑、复制、再分享</option>
                </select>
                <p className="mt-1 text-[10px] text-[var(--forum-faint)]">
                  <a href={`/licenses/${promptLicense}`} target="_blank" rel="noreferrer" className="text-[var(--forum-text)]/70 underline">查看协议全文 →</a>
                </p>
                <label className="mt-2 flex items-start gap-2 text-[11px] leading-relaxed text-[var(--forum-muted)]">
                  <input
                    type="checkbox"
                    checked={licenseAgreed}
                    onChange={(e) => setLicenseAgreed(e.target.checked)}
                    className="mt-0.5 h-3.5 w-3.5 shrink-0 accent-[var(--forum-accent)]"
                  />
                  我已阅读并同意 {promptLicense} 协议，并确认我有权分享这份提示词。
                </label>
              </label>

              <label className="block">
                <span className="mb-1 block text-[11px] text-[var(--forum-muted)]">角色名</span>
                <input value={roleDraft.title} onChange={(e) => setRoleDraft({ ...roleDraft, title: e.target.value })} maxLength={80} className={forumInputCls} />
              </label>
              <label className="block">
                <span className="mb-1 block text-[11px] text-[var(--forum-muted)]">简介</span>
                <textarea value={roleDraft.description} onChange={(e) => setRoleDraft({ ...roleDraft, description: e.target.value })} maxLength={240} rows={3} className={`${forumInputCls} resize-none`} />
              </label>
              <label className="block">
                <span className="mb-1 block text-[11px] text-[var(--forum-muted)]">System Prompt</span>
                <textarea value={roleDraft.systemPrompt} onChange={(e) => setRoleDraft({ ...roleDraft, systemPrompt: e.target.value })} maxLength={4000} rows={7} className={`${forumInputCls} resize-none font-mono text-[11px]`} />
              </label>
              <div className="grid gap-3 sm:grid-cols-2">
                {([['personality', '性格'], ['background', '背景'], ['speakingStyle', '说话方式'], ['relationship', '与用户关系']] as const).map(([key, label]) => (
                  <label key={key} className="block">
                    <span className="mb-1 block text-[11px] text-[var(--forum-muted)]">{label}</span>
                    <input value={roleDraft[key]} onChange={(e) => setRoleDraft({ ...roleDraft, [key]: e.target.value })} className={`${forumInputCls} text-xs`} />
                  </label>
                ))}
              </div>

              {shareMessage && (
                <div className="rounded-[4px] bg-[var(--forum-accent-soft)] px-3 py-2 text-xs text-[var(--forum-text)]">
                  {shareMessage}
                  {sharedCode && (
                    <p className="mt-1 font-mono text-[var(--forum-text)]">分享码：{sharedCode}</p>
                  )}
                </div>
              )}
            </div>
            <footer className="flex justify-end gap-2 border-t border-[var(--forum-border)] px-5 py-3">
              <button type="button" onClick={() => setShareOpen(false)} className={forumGhostBtn}>关闭</button>
              <button disabled={shareLoading || !licenseAgreed} className={forumPrimaryBtn}>
                {shareLoading ? <Loader2 size={13} className="animate-spin" /> : <Share2 size={13} />}
                提交审核
              </button>
            </footer>
          </form>
        </div>
      )}

      {/* 用分享码导入 */}
      {importOpen && (
        <div className="fixed inset-0 z-40 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/60" onClick={() => !importLoading && setImportOpen(false)} />
          <form onSubmit={doImport} className="relative w-full max-w-sm rounded-[6px] border border-[var(--forum-border)] bg-[var(--forum-card)] p-5">
            <button type="button" onClick={() => setImportOpen(false)} className="absolute right-4 top-4 text-[var(--forum-faint)] hover:text-[var(--forum-text)]"><X size={16} /></button>
            <h2 className="text-base font-semibold text-[var(--forum-text)]">导入角色</h2>
            <p className="mt-2 text-xs leading-relaxed text-[var(--forum-muted)]">输入角色卡的分享码，角色会作为新的自定义角色副本保存。</p>
            <input
              autoFocus
              value={importCode}
              onChange={(e) => setImportCode(e.target.value.toUpperCase())}
              placeholder="AI-XXXXXXXXXX"
              className={`${forumInputCls} mt-3 font-mono uppercase`}
            />
            {importMessage && <p className="mt-3 text-xs text-[var(--forum-muted)]">{importMessage}</p>}
            <button disabled={importLoading || !importCode.trim()} className={`${forumPrimaryBtn} mt-4 w-full`}>
              {importLoading ? <Loader2 size={13} className="animate-spin" /> : <Download size={13} />}
              导入角色
            </button>
          </form>
        </div>
      )}
    </ForumShell>
  )
}
