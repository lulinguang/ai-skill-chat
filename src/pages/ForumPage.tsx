import { FormEvent, useEffect, useMemo, useState } from 'react'
import { ArrowLeft, Check, Copy, Heart, Loader2, MessageCircle, Search, Send, Share2, Sparkles, Upload, X } from 'lucide-react'
import { getAuthToken, useAuthStore } from '../store/authStore'
import { getCustomSkills, syncSkillToCloud } from '../components/CustomCharacterModal'
import { hasAcceptedTerms, setTermsAccepted } from '../utils/consent'
import { TosGate } from '../components/TosGate'

interface ForumPost {
  id: string
  shareCode?: string
  authorId: string
  authorEmail: string
  title: string
  description: string
  category: string
  systemPrompt: string
  personality?: string
  background?: string
  speakingStyle?: string
  relationship?: string
  status: string
  rejectReason?: string
  likeCount: number
  commentCount: number
  importCount: number
  liked: boolean
  createdAt: number
  updatedAt: number
}

interface ForumComment {
  id: string
  postId: string
  authorEmail: string
  content: string
  createdAt: number
}

interface PublishForm {
  title: string
  description: string
  systemPrompt: string
  personality: string
  background: string
  speakingStyle: string
  relationship: string
}

const categories: Array<[string, string]> = [
  ['character', '角色卡'],
  ['assistant', '助手'],
  ['story', '故事'],
  ['other', '其他'],
]

const sorts: Array<[string, string]> = [
  ['hot', '热门'],
  ['likes', '点赞榜'],
  ['imports', '导入榜'],
  ['latest', '最新'],
]

const emptyPublishForm: PublishForm = {
  title: '',
  description: '',
  systemPrompt: '',
  personality: '',
  background: '',
  speakingStyle: '',
  relationship: '',
}

function formatTime(value: number): string {
  if (!value) return '—'
  return new Date(value).toLocaleDateString('zh-CN', { year: 'numeric', month: 'numeric', day: 'numeric' })
}

function authHeaders(): Record<string, string> {
  const token = getAuthToken()
  return token ? { Authorization: `Bearer ${token}` } : {}
}

function categoryLabel(value: string): string {
  return categories.find(([id]) => id === value)?.[1] || value
}

export function ForumPage() {
  const user = useAuthStore((state) => state.user)
  const [tosAgreed, setTosAgreed] = useState(hasAcceptedTerms)
  const [posts, setPosts] = useState<ForumPost[]>([])
  const [sort, setSort] = useState('hot')
  const [category, setCategory] = useState('')
  const [query, setQuery] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [selected, setSelected] = useState<ForumPost | null>(null)
  const [comments, setComments] = useState<ForumComment[]>([])
  const [comment, setComment] = useState('')
  const [commentLoading, setCommentLoading] = useState(false)
  const [publishOpen, setPublishOpen] = useState(false)
  const [publishCategory, setPublishCategory] = useState('other')
  const [selectedSkillId, setSelectedSkillId] = useState('')
  const [publishForm, setPublishForm] = useState<PublishForm>(emptyPublishForm)
  const [publishLoading, setPublishLoading] = useState(false)
  const [publishMessage, setPublishMessage] = useState('')
  const [importOpen, setImportOpen] = useState(false)
  const [importCode, setImportCode] = useState('')
  const [importLoading, setImportLoading] = useState(false)
  const [importMessage, setImportMessage] = useState('')
  const [copied, setCopied] = useState(false)
  const [reportOpen, setReportOpen] = useState(false)
  const [reportReason, setReportReason] = useState('')
  const [reportLoading, setReportLoading] = useState(false)
  const [reportMessage, setReportMessage] = useState('')
  const customSkills = useMemo(() => getCustomSkills(), [publishOpen, importOpen])

  const loadPosts = async () => {
    setLoading(true)
    setError('')
    try {
      const params = new URLSearchParams({ sort })
      if (category) params.set('category', category)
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

  useEffect(() => {
    if (tosAgreed) void loadPosts()
  }, [sort, category, tosAgreed])

  const openPost = async (post: ForumPost) => {
    setSelected(post)
    setComments([])
    setComment('')
    try {
      const response = await fetch(`/api/forum/posts/${post.id}/comments`, { headers: authHeaders() })
      const data = await response.json().catch(() => ({}))
      if (response.ok) setComments(data.comments || [])
    } catch {
      // 评论读取失败不影响帖子预览
    }
  }

  const toggleLike = async (post: ForumPost) => {
    if (!user) {
      setError('登录后才能点赞')
      return
    }
    const response = await fetch(`/api/forum/posts/${post.id}/like`, { method: 'POST', headers: authHeaders() })
    const data = await response.json().catch(() => ({}))
    if (!response.ok) {
      setError(data.error || '点赞失败')
      return
    }
    const update = (item: ForumPost) => item.id === post.id ? { ...item, liked: data.liked, likeCount: data.count } : item
    setPosts((items) => items.map(update))
    setSelected((item) => item ? update(item) : item)
  }

  const addComment = async (event: FormEvent) => {
    event.preventDefault()
    if (!selected || !comment.trim() || commentLoading) return
    if (!user) {
      setError('登录后才能评论')
      return
    }
    setCommentLoading(true)
    setError('')
    try {
      const response = await fetch(`/api/forum/posts/${selected.id}/comments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders() },
        body: JSON.stringify({ content: comment.trim() }),
      })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(data.error || '评论失败')
      setComments((items) => [...items, data.comment])
      setComment('')
      setSelected((item) => item ? { ...item, commentCount: item.commentCount + 1 } : item)
    } catch (e) {
      setError(e instanceof Error ? e.message : '评论失败')
    } finally {
      setCommentLoading(false)
    }
  }

  const fillFromSkill = (skillId: string) => {
    const skill = getCustomSkills().find((item) => item.id === skillId)
    if (!skill) return
    setSelectedSkillId(skill.id)
    setPublishCategory('character')
    setPublishForm({
      title: skill.name,
      description: skill.description,
      systemPrompt: skill.systemPrompt,
      personality: skill.personality || '',
      background: skill.background || '',
      speakingStyle: skill.speakingStyle || '',
      relationship: skill.relationship || '',
    })
  }

  const openPublish = (fromCharacter: boolean) => {
    setPublishMessage('')
    if (fromCharacter) {
      const skills = getCustomSkills()
      if (!skills.length) {
        setError('请先创建一个自定义角色，再分享为角色卡帖子')
        return
      }
      fillFromSkill(skills[0].id)
    } else {
      setSelectedSkillId('')
      setPublishCategory('other')
      setPublishForm(emptyPublishForm)
    }
    setPublishOpen(true)
  }

  const publish = async (event: FormEvent) => {
    event.preventDefault()
    if (publishLoading) return
    setPublishLoading(true)
    setPublishMessage('')
    try {
      const response = await fetch('/api/forum/posts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders() },
        body: JSON.stringify({ ...publishForm, category: publishCategory }),
      })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(data.error || '发帖失败')
      setPublishMessage(data.message || (publishCategory === 'character' ? `角色卡已提交审核，分享码：${data.post?.shareCode || '稍后生成'}` : '帖子已发布'))
      setTimeout(() => setPublishOpen(false), 1800)
    } catch (e) {
      setPublishMessage(e instanceof Error ? e.message : '发帖失败')
    } finally {
      setPublishLoading(false)
    }
  }

  const importSkill = async (event: FormEvent) => {
    event.preventDefault()
    if (importLoading) return
    setImportLoading(true)
    setImportMessage('')
    try {
      const response = await fetch(`/api/forum/import/${encodeURIComponent(importCode.trim().toUpperCase())}`, { method: 'POST', headers: authHeaders() })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(data.error || '导入失败')
      const skill = data.skill
      const current = getCustomSkills()
      if (current.length >= 20) throw new Error('自定义角色数量已达上限（20 个），请先删除不需要的角色')
      localStorage.setItem('custom-skills-v1', JSON.stringify([...current, skill]))
      window.dispatchEvent(new CustomEvent('custom-skills-changed'))
      try {
        await syncSkillToCloud(skill)
        setImportMessage(`已导入「${skill.name}」，可在聊天侧栏中使用`)
      } catch {
        setImportMessage(`已导入「${skill.name}」到本地，但云端同步失败`)
      }
      setImportCode('')
      setTimeout(() => setImportOpen(false), 1800)
    } catch (e) {
      setImportMessage(e instanceof Error ? e.message : '导入失败')
    } finally {
      setImportLoading(false)
    }
  }

  const deleteOwnPost = async (post: ForumPost) => {
    if (!window.confirm(`确定删除帖子「${post.title}」吗？删除后将不再公开${post.category === 'character' ? '，角色分享码也会立即失效' : ''}。`)) return
    try {
      const response = await fetch(`/api/forum/posts/${post.id}`, { method: 'DELETE', headers: authHeaders() })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(data.error || '删除失败')
      setSelected(null)
      setPosts((items) => items.filter((item) => item.id !== post.id))
    } catch (error) {
      setError(error instanceof Error ? error.message : '删除失败')
    }
  }

  const submitReport = async (event: FormEvent) => {
    event.preventDefault()
    if (!selected || !reportReason.trim() || reportLoading) return
    setReportLoading(true); setReportMessage('')
    try {
      const response = await fetch(`/api/forum/posts/${selected.id}/report`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...authHeaders() }, body: JSON.stringify({ reason: reportReason.trim() }) })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(data.error || '举报提交失败')
      setReportMessage('举报已提交，管理员会尽快处理')
      setReportReason('')
      setTimeout(() => setReportOpen(false), 1600)
    } catch (error) {
      setReportMessage(error instanceof Error ? error.message : '举报提交失败')
    } finally { setReportLoading(false) }
  }

  const copyCode = async (code: string) => {
    try { await navigator.clipboard?.writeText(code) } catch {}
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }

  const selectedPreview = useMemo(() => selected?.systemPrompt.slice(0, 600) || '', [selected])
  const requiresPrompt = publishCategory === 'character'

  if (!tosAgreed) {
    return <TosGate onAgree={() => { setTermsAccepted(true); setTosAgreed(true) }} />
  }

  if (!user) {
    return (
      <div className="min-h-screen bg-surface-900 bg-theme-radial flex items-center justify-center p-5 text-center">
        <div>
          <Sparkles size={32} className="mx-auto mb-4 text-amber-glow/60" />
          <h1 className="text-xl text-white/85">登录后进入角色广场</h1>
          <p className="mt-2 text-sm text-white/40">浏览、发帖、分享角色、点赞、评论和导入都需要登录。</p>
          <a href="/login" className="mt-5 inline-flex rounded-xl bg-amber-glow/15 px-5 py-2.5 text-sm text-amber-soft">去登录</a>
          <a href="/" className="ml-2 inline-flex rounded-xl border border-white/10 px-5 py-2.5 text-sm text-white/50">返回首页</a>
        </div>
      </div>
    )
  }

  return (
    <div className="forum-page bg-surface-900 bg-theme-radial text-white touch-pan-y">
      <header className="sticky top-0 z-10 border-b border-white/[0.06] bg-surface-900/95 px-3 py-3 backdrop-blur-xl sm:px-4">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-2 sm:gap-3">
          <a href="/chat" className="shrink-0 rounded-lg p-2 text-white/45 hover:bg-white/[0.05] hover:text-white/80" title="返回聊天"><ArrowLeft size={17} /></a>
          <div className="min-w-0 flex-1"><h1 className="truncate text-base font-semibold text-white/85">角色广场</h1><p className="truncate text-[11px] text-white/30">发帖讨论、分享角色提示词，寻找有趣的灵魂</p></div>
          <div className="order-3 flex w-full gap-2 sm:order-none sm:w-auto">
            <button onClick={() => setImportOpen(true)} className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-white/10 px-2.5 py-2 text-xs text-white/55 hover:text-white/85 sm:flex-none sm:px-3"><Upload size={13} />导入</button>
            <button onClick={() => openPublish(false)} className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-sky-500/25 bg-sky-500/10 px-2.5 py-2 text-xs text-sky-300 hover:bg-sky-500/20 sm:flex-none sm:px-3"><Send size={13} />发帖子</button>
            <button onClick={() => openPublish(true)} className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-amber-glow/15 px-2.5 py-2 text-xs text-amber-soft hover:bg-amber-glow/25 sm:flex-none sm:px-3"><Share2 size={13} />分享角色</button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-3 pb-8 pt-4 sm:px-4 sm:py-5">
        <div className="mb-5 flex flex-col gap-3 md:flex-row md:items-center">
          <form onSubmit={(e) => { e.preventDefault(); void loadPosts() }} className="relative flex-1"><Search size={15} className="absolute left-3 top-2.5 text-white/25" /><input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="搜索标题、简介或角色提示词" className="w-full rounded-xl border border-white/10 bg-white/[0.03] py-2 pl-9 pr-3 text-sm text-white/80 outline-none focus:border-amber-glow/40" /></form>
          <div className="flex gap-1 overflow-x-auto">{sorts.map(([value, label]) => <button key={value} onClick={() => setSort(value)} className={`shrink-0 rounded-lg px-3 py-2 text-xs ${sort === value ? 'bg-amber-glow/15 text-amber-soft' : 'text-white/40 hover:bg-white/[0.04]'}`}>{label}</button>)}</div>
        </div>
        <div className="mb-5 flex gap-2 overflow-x-auto"><button onClick={() => setCategory('')} className={`shrink-0 rounded-full border px-3 py-1 text-[11px] ${!category ? 'border-amber-glow/40 text-amber-soft' : 'border-white/10 text-white/40'}`}>全部</button>{categories.map(([value, label]) => <button key={value} onClick={() => setCategory(value)} className={`shrink-0 rounded-full border px-3 py-1 text-[11px] ${category === value ? 'border-amber-glow/40 text-amber-soft' : 'border-white/10 text-white/40'}`}>{label}</button>)}</div>
        {error && <div className="mb-4 rounded-lg border border-red-400/20 bg-red-400/5 px-3 py-2 text-xs text-red-300">{error}</div>}
        {loading ? <div className="py-20 text-center text-sm text-white/35"><Loader2 className="mx-auto mb-3 animate-spin" size={22} />加载中…</div> : posts.length === 0 ? <div className="rounded-2xl border border-white/[0.06] py-20 text-center text-sm text-white/35">还没有公开帖子，来发布第一个吧。</div> : <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{posts.map((post) => <article key={post.id} className="flex flex-col rounded-2xl border border-white/[0.06] bg-surface-800/60 p-4 transition-colors hover:border-amber-glow/20"><button onClick={() => void openPost(post)} className="text-left"><div className="mb-2 flex items-start justify-between gap-2"><h2 className="truncate font-medium text-white/85">{post.title}</h2><span className="shrink-0 rounded bg-white/[0.05] px-1.5 py-0.5 text-[10px] text-white/35">{categoryLabel(post.category)}</span></div><p className="line-clamp-3 min-h-[4.5rem] text-xs leading-relaxed text-white/45">{post.description}</p></button><div className="mt-4 flex items-center justify-between text-[10px] text-white/30"><span className="truncate">{post.authorEmail}</span><span>{formatTime(post.createdAt)}</span></div><div className="mt-3 flex items-center gap-3 border-t border-white/[0.05] pt-3 text-xs text-white/35"><button onClick={() => void toggleLike(post)} className={`inline-flex items-center gap-1 hover:text-red-300 ${post.liked ? 'text-red-300' : ''}`}><Heart size={13} fill={post.liked ? 'currentColor' : 'none'} />{post.likeCount}</button><span className="inline-flex items-center gap-1"><MessageCircle size={13} />{post.commentCount}</span>{post.category === 'character' && <span className="inline-flex items-center gap-1"><Upload size={13} />{post.importCount}</span>}<button onClick={() => void openPost(post)} className="ml-auto text-amber-soft/60 hover:text-amber-soft">查看</button></div></article>)}</div>}
      </main>

      {selected && <div className="fixed inset-0 z-30 flex items-center justify-center p-2 sm:p-4"><div className="absolute inset-0 bg-black/70" onClick={() => setSelected(null)} /><section className="relative flex max-h-[calc(var(--app-height)-1rem)] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-white/[0.08] bg-surface-800 sm:max-h-[90vh] sm:rounded-2xl"><header className="flex items-center justify-between border-b border-white/[0.06] px-5 py-4"><div><h2 className="font-semibold text-white/85">{selected.title}</h2><p className="mt-1 text-[11px] text-white/35">{selected.authorEmail} · {formatTime(selected.createdAt)}{selected.category === 'character' && selected.shareCode ? ` · 分享码 ${selected.shareCode}` : ''}</p></div><button onClick={() => setSelected(null)} className="p-1 text-white/35 hover:text-white/80"><X size={17} /></button></header><div className="overflow-y-auto p-5"><p className="text-sm leading-relaxed text-white/60">{selected.description}</p>{selected.category === 'character' && <div className="mt-4 rounded-xl border border-white/[0.06] bg-surface-900/60 p-3"><div className="mb-2 flex items-center justify-between text-[11px] text-white/35"><span>角色提示词预览</span><span>{selected.systemPrompt.length} 字</span></div><pre className="max-h-52 overflow-y-auto whitespace-pre-wrap text-xs leading-relaxed text-white/55">{selectedPreview}{selected.systemPrompt.length > 600 ? '…' : ''}</pre></div>}<div className="mt-4 flex flex-wrap items-center gap-3 text-xs text-white/40"><button onClick={() => void toggleLike(selected)} className={`inline-flex items-center gap-1 ${selected.liked ? 'text-red-300' : ''}`}><Heart size={14} fill={selected.liked ? 'currentColor' : 'none'} />{selected.likeCount}</button>{selected.category === 'character' && <><span>导入 {selected.importCount}</span>{selected.shareCode && <button onClick={() => void copyCode(selected.shareCode!)} className="inline-flex items-center gap-1 text-amber-soft/70">{copied ? <Check size={13} /> : <Copy size={13} />}分享码</button>}</>}</div><div className="mt-5 border-t border-white/[0.06] pt-4"><h3 className="mb-3 text-sm text-white/70">评论（{comments.length}）</h3><div className="space-y-3">{comments.map((item) => <div key={item.id} className="rounded-lg bg-white/[0.025] p-3"><p className="text-[10px] text-white/30">{item.authorEmail} · {formatTime(item.createdAt)}</p><p className="mt-1 whitespace-pre-wrap text-xs leading-relaxed text-white/60">{item.content}</p></div>)}</div><form onSubmit={addComment} className="mt-4 flex gap-2"><input value={comment} onChange={(e) => setComment(e.target.value)} maxLength={500} placeholder="友善地说点什么…" className="min-w-0 flex-1 rounded-lg border border-white/10 bg-surface-900 px-3 py-2 text-xs text-white/75 outline-none focus:border-amber-glow/40" /><button disabled={commentLoading || !comment.trim()} className="rounded-lg bg-amber-glow/15 px-3 text-amber-soft disabled:opacity-40"><Send size={14} /></button></form></div></div><footer className="flex justify-end gap-2 border-t border-white/[0.06] px-5 py-3">{selected.authorId === user.id ? <button onClick={() => void deleteOwnPost(selected)} className="rounded-lg border border-red-500/25 bg-red-500/10 px-4 py-2 text-xs text-red-300">删除我的帖子</button> : selected.category !== 'character' ? <button onClick={() => { setReportReason(''); setReportMessage(''); setReportOpen(true) }} className="rounded-lg border border-white/10 px-4 py-2 text-xs text-white/45 hover:text-red-300">举报</button> : null}{selected.category === 'character' && <button onClick={() => { setImportCode(selected.shareCode || ''); setSelected(null); setImportOpen(true) }} className="rounded-lg bg-amber-glow/15 px-4 py-2 text-xs text-amber-soft">导入为我的角色</button>}</footer></section></div>}

      {reportOpen && selected && <div className="fixed inset-0 z-40 flex items-center justify-center p-4"><div className="absolute inset-0 bg-black/70" onClick={() => !reportLoading && setReportOpen(false)} /><form onSubmit={submitReport} className="relative w-full max-w-sm rounded-2xl border border-white/[0.08] bg-surface-800 p-5"><button type="button" onClick={() => setReportOpen(false)} className="absolute right-4 top-4 text-white/30"><X size={16} /></button><h2 className="text-base text-white/85">举报帖子</h2><p className="mt-2 text-xs leading-relaxed text-white/40">请说明「{selected.title}」违反规则的具体原因，管理员会审核处理。</p><textarea autoFocus value={reportReason} onChange={(event) => setReportReason(event.target.value)} maxLength={300} rows={4} placeholder="例如：包含人身攻击、隐私信息、盗用内容等" className="mt-4 w-full resize-none rounded-xl border border-white/10 bg-surface-900 px-3 py-2 text-xs text-white/75 outline-none focus:border-red-400/40" />{reportMessage && <p className="mt-3 text-xs text-amber-soft">{reportMessage}</p>}<button disabled={reportLoading || !reportReason.trim()} className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-red-500/10 py-2.5 text-sm text-red-300 disabled:opacity-40">{reportLoading && <Loader2 size={14} className="animate-spin" />}提交举报</button></form></div>}

      {importOpen && <div className="fixed inset-0 z-40 flex items-center justify-center p-4"><div className="absolute inset-0 bg-black/70" onClick={() => !importLoading && setImportOpen(false)} /><form onSubmit={importSkill} className="relative w-full max-w-sm rounded-2xl border border-white/[0.08] bg-surface-800 p-5"><button type="button" onClick={() => setImportOpen(false)} className="absolute right-4 top-4 text-white/30"><X size={16} /></button><h2 className="text-base text-white/85">导入角色</h2><p className="mt-2 text-xs leading-relaxed text-white/40">输入角色卡的论坛分享码，角色会作为新的自定义角色副本保存。</p><input autoFocus value={importCode} onChange={(e) => setImportCode(e.target.value.toUpperCase())} placeholder="AI-XXXXXXXXXX" className="mt-4 w-full rounded-xl border border-white/10 bg-surface-900 px-3 py-2.5 font-mono text-sm uppercase text-white/80 outline-none focus:border-amber-glow/40" />{importMessage && <p className="mt-3 text-xs text-amber-soft">{importMessage}</p>}<button disabled={importLoading || !importCode.trim()} className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-amber-glow/15 py-2.5 text-sm text-amber-soft disabled:opacity-40">{importLoading && <Loader2 size={14} className="animate-spin" />}导入角色</button></form></div>}

      {publishOpen && <div className="fixed inset-0 z-40 flex items-center justify-center p-4"><div className="absolute inset-0 bg-black/70" onClick={() => !publishLoading && setPublishOpen(false)} /><form onSubmit={publish} className="relative flex max-h-[90vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-white/[0.08] bg-surface-800"><header className="flex items-center justify-between border-b border-white/[0.06] px-5 py-4"><div><h2 className="text-base text-white/85">发布帖子</h2><p className="mt-1 text-[11px] text-white/35">角色卡需审核后公开；普通帖子可用于讨论和分享心得。</p></div><button type="button" onClick={() => setPublishOpen(false)} className="text-white/30"><X size={16} /></button></header><div className="space-y-3 overflow-y-auto p-5"><label className="block"><span className="mb-1 block text-[11px] text-white/45">帖子分类</span><select value={publishCategory} onChange={(e) => { setPublishCategory(e.target.value); if (e.target.value !== 'character') setSelectedSkillId('') }} className="w-full rounded-lg border border-white/10 bg-surface-900 px-3 py-2 text-xs text-white/75 outline-none">{categories.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>{publishCategory === 'character' && <label className="block"><span className="mb-1 block text-[11px] text-white/45">从我的自定义角色带入（可选）</span><select value={selectedSkillId} onChange={(e) => fillFromSkill(e.target.value)} className="w-full rounded-lg border border-white/10 bg-surface-900 px-3 py-2 text-xs text-white/75 outline-none"><option value="">手动填写角色卡</option>{customSkills.map((skill) => <option key={skill.id} value={skill.id}>{skill.name}</option>)}</select></label>}<label className="block"><span className="mb-1 block text-[11px] text-white/45">标题</span><input value={publishForm.title} onChange={(e) => setPublishForm({ ...publishForm, title: e.target.value })} maxLength={80} placeholder="给帖子起个标题" className="w-full rounded-lg border border-white/10 bg-surface-900 px-3 py-2 text-xs text-white/75 outline-none focus:border-amber-glow/40" /></label><label className="block"><span className="mb-1 block text-[11px] text-white/45">简介 / 正文摘要</span><textarea value={publishForm.description} onChange={(e) => setPublishForm({ ...publishForm, description: e.target.value })} maxLength={240} rows={3} placeholder="介绍你想分享的内容" className="w-full resize-none rounded-lg border border-white/10 bg-surface-900 px-3 py-2 text-xs text-white/75 outline-none focus:border-amber-glow/40" /></label>{publishCategory === 'character' && <><label className="block"><span className="mb-1 block text-[11px] text-white/45">System Prompt（角色卡必填）</span><textarea value={publishForm.systemPrompt} onChange={(e) => setPublishForm({ ...publishForm, systemPrompt: e.target.value })} maxLength={4000} rows={7} placeholder="完整角色提示词" className="w-full resize-none rounded-lg border border-white/10 bg-surface-900 px-3 py-2 text-xs text-white/75 outline-none focus:border-amber-glow/40" /></label><div className="grid gap-3 sm:grid-cols-2">{([['personality', '性格'], ['background', '背景'], ['speakingStyle', '说话方式'], ['relationship', '与用户关系']] as const).map(([key, label]) => <label key={key} className="block"><span className="mb-1 block text-[11px] text-white/45">{label}</span><input value={publishForm[key]} onChange={(e) => setPublishForm({ ...publishForm, [key]: e.target.value })} className="w-full rounded-lg border border-white/10 bg-surface-900 px-3 py-2 text-xs text-white/75 outline-none focus:border-amber-glow/40" /></label>)}</div></>} {publishMessage && <p className="rounded-lg bg-amber-glow/5 px-3 py-2 text-xs text-amber-soft">{publishMessage}</p>}</div><footer className="flex justify-end gap-2 border-t border-white/[0.06] px-5 py-3"><button type="button" onClick={() => setPublishOpen(false)} className="rounded-lg px-4 py-2 text-xs text-white/40">取消</button><button disabled={publishLoading || !publishForm.title.trim() || !publishForm.description.trim() || (requiresPrompt && !publishForm.systemPrompt.trim())} className="inline-flex items-center gap-2 rounded-lg bg-amber-glow/15 px-4 py-2 text-xs text-amber-soft disabled:opacity-40">{publishLoading && <Loader2 size={13} className="animate-spin" />}提交审核</button></footer></form></div>}
    </div>
  )
}
