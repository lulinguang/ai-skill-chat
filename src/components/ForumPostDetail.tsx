import { useState, type FormEvent } from 'react'
import { Check, Copy, Download, Heart, Loader2, MessageCircle, Send, Trash2, X, Flag, ShieldAlert } from 'lucide-react'
import type { ForumCommentView, ForumPostSummary } from '@shared/types'
import { getAuthToken } from '../store/authStore'
import { forumInputCls } from './ForumShell'

export type ForumPost = ForumPostSummary

export const FORUM_SORTS: Array<[string, string]> = [
  ['latest', '最新'],
  ['hot', '热门'],
  ['likes', '点赞榜'],
]

export const ROLE_SORTS: Array<[string, string]> = [
  ['hot', '热门'],
  ['imports', '导入榜'],
  ['likes', '点赞榜'],
  ['latest', '最新'],
]

export function authHeaders(): Record<string, string> {
  const token = getAuthToken()
  return token ? { Authorization: `Bearer ${token}` } : {}
}

export function formatForumTime(value: number): string {
  if (!value) return '—'
  return new Date(value).toLocaleDateString('zh-CN', { year: 'numeric', month: 'numeric', day: 'numeric' })
}

/** 把导入的角色写入本地并同步云端；两个页面共用 */
export async function importRoleByCode(code: string): Promise<{ ok: boolean; message: string }> {
  try {
    const response = await fetch(`/api/forum/import/${encodeURIComponent(code.trim().toUpperCase())}`, {
      method: 'POST',
      headers: authHeaders(),
    })
    const data = await response.json().catch(() => ({}))
    if (!response.ok) return { ok: false, message: data.error || '导入失败' }

    const skill = data.skill
    const raw = localStorage.getItem('custom-skills-v1')
    const current: unknown[] = raw ? JSON.parse(raw) : []
    if (Array.isArray(current) && current.length >= 20) {
      return { ok: false, message: '自定义角色数量已达上限（20 个），请先删除不需要的角色' }
    }
    localStorage.setItem('custom-skills-v1', JSON.stringify([...(Array.isArray(current) ? current : []), skill]))
    window.dispatchEvent(new CustomEvent('custom-skills-changed'))

    try {
      const { syncSkillToCloud } = await import('./CustomCharacterModal')
      await syncSkillToCloud(skill)
      return { ok: true, message: `已导入「${skill.name}」，可在聊天侧栏中使用` }
    } catch {
      return { ok: true, message: `已导入「${skill.name}」到本地，但云端同步失败` }
    }
  } catch {
    return { ok: false, message: '网络错误，请稍后再试' }
  }
}

interface DetailProps {
  post: ForumPost
  comments: ForumCommentView[]
  /** 角色广场模式：显示提示词预览、导入按钮、协议标签 */
  mode: 'forum' | 'roles'
  currentUserId?: string
  onClose: () => void
  onToggleLike: (post: ForumPost) => void
  onComment: (content: string) => Promise<boolean>
  onDelete: (post: ForumPost) => void
  onReport: () => void
  onImported?: () => void
}

/** 帖子详情弹窗：讨论帖与角色卡共用，靠 mode 切换差异部分 */
export function ForumPostDetail({
  post, comments, mode, currentUserId, onClose, onToggleLike, onComment, onDelete, onReport, onImported,
}: DetailProps) {
  const [comment, setComment] = useState('')
  const [sending, setSending] = useState(false)
  const [copied, setCopied] = useState(false)
  const [importing, setImporting] = useState(false)
  const [importMessage, setImportMessage] = useState('')

  const isOwner = Boolean(currentUserId && currentUserId === post.authorId)
  const isRole = mode === 'roles'
  const canImport = isRole && post.promptLicense !== 'EPK216use' || (isRole && Boolean(post.shareCode))

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (!comment.trim() || sending) return
    setSending(true)
    const ok = await onComment(comment.trim())
    setSending(false)
    if (ok) setComment('')
  }

  const copyCode = async () => {
    if (!post.shareCode) return
    try { await navigator.clipboard?.writeText(post.shareCode) } catch { /* 非 HTTPS 环境忽略 */ }
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }

  const doImport = async () => {
    if (!post.shareCode || importing) return
    setImporting(true)
    setImportMessage('')
    const result = await importRoleByCode(post.shareCode)
    setImporting(false)
    setImportMessage(result.message)
    if (result.ok) onImported?.()
  }

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center p-2 sm:p-4">
      <div className="absolute inset-0 bg-black/60" onClick={onClose} />
      <section className="relative flex max-h-[calc(var(--app-height)-1rem)] w-full max-w-2xl flex-col overflow-hidden rounded-[6px] border border-[var(--forum-border)] bg-[var(--forum-card)] sm:max-h-[90vh]">
        <header className="flex items-start justify-between gap-3 border-b border-[var(--forum-border)] px-5 py-4">
          <div className="min-w-0">
            <h2 className="truncate font-semibold text-[var(--forum-text)]">{post.title}</h2>
            <p className="mt-1 text-[11px] text-[var(--forum-muted)]">
              {post.authorEmail} · {formatForumTime(post.createdAt)}
              {isRole && post.promptLicense ? ` · ${post.promptLicense}` : ''}
            </p>
          </div>
          <button onClick={onClose} className="shrink-0 p-1 text-[var(--forum-faint)] transition-colors hover:text-[var(--forum-text)]"><X size={17} /></button>
        </header>

        <div className="overflow-y-auto p-5 game-scrollbar">
          <p className="whitespace-pre-wrap text-sm leading-relaxed text-[var(--forum-text)]">{post.description}</p>

          {/* 角色卡专属：分享码 / 提示词预览 / 导入 */}
          {isRole && (
            <div className="mt-4 rounded-[4px] border border-[var(--forum-border)] bg-[var(--forum-card-soft)] p-3.5">
              {post.promptLicense === 'EPK216use' ? (
                <p className="text-xs leading-relaxed text-[var(--forum-muted)]">
                  此角色卡采用 <span className="font-mono text-[var(--forum-text)]">EPK216use</span> 协议：仅限在平台内使用，
                  不公开显示提示词内容，不允许编辑、复制或再次分享。
                </p>
              ) : (
                <>
                  <div className="mb-2 flex items-center justify-between text-[11px] text-[var(--forum-faint)]">
                    <span>角色提示词预览</span>
                    <span>{post.promptLength || 0} 字</span>
                  </div>
                  <pre className="max-h-52 overflow-y-auto whitespace-pre-wrap text-xs leading-relaxed text-[var(--forum-text)] game-scrollbar">
                    {post.systemPrompt || '（提示词较长，请导入后查看完整内容）'}
                  </pre>
                </>
              )}
            </div>
          )}

          {/* 操作区 */}
          <div className="mt-4 flex flex-wrap items-center gap-2 text-xs">
            <button
              onClick={() => onToggleLike(post)}
              className={`inline-flex items-center gap-1 rounded-[3px] border px-2.5 py-1.5 transition-colors ${
                post.liked ? 'border-red-400/40 bg-red-400/10 text-red-500' : 'border-[var(--forum-border)] text-[var(--forum-muted)] hover:text-[var(--forum-text)]'
              }`}
            >
              <Heart size={13} fill={post.liked ? 'currentColor' : 'none'} />{post.likeCount}
            </button>
            <span className="inline-flex items-center gap-1 rounded-[3px] border border-[var(--forum-border)] px-2.5 py-1.5 text-[var(--forum-muted)]">
              <MessageCircle size={13} />{post.commentCount}
            </span>

            {isRole && post.shareCode && (
              <>
                <button
                  onClick={copyCode}
                  className="inline-flex items-center gap-1 rounded-[3px] border border-[var(--forum-border)] px-2.5 py-1.5 font-mono text-[var(--forum-muted)] transition-colors hover:border-[var(--forum-border-strong)] hover:text-[var(--forum-text)]"
                >
                  {copied ? <Check size={13} /> : <Copy size={13} />}{post.shareCode}
                </button>
                {canImport && (
                  <button
                    onClick={doImport}
                    disabled={importing}
                    className="inline-flex items-center gap-1 rounded-[3px] border border-[var(--forum-accent)] bg-[var(--forum-accent-soft)] px-2.5 py-1.5 text-[var(--forum-text)] transition-colors hover:brightness-105 disabled:opacity-50"
                  >
                    {importing ? <Loader2 size={13} className="animate-spin" /> : <Download size={13} />}
                    导入到我的角色
                  </button>
                )}
              </>
            )}

            <button onClick={onReport} className="inline-flex items-center gap-1 rounded-[3px] border border-[var(--forum-border)] px-2.5 py-1.5 text-[var(--forum-muted)] transition-colors hover:border-[var(--forum-border-strong)] hover:text-[var(--forum-text)]">
              <Flag size={13} />举报
            </button>

            {isOwner && (
              <button
                onClick={() => onDelete(post)}
                className="inline-flex items-center gap-1 rounded-[3px] border border-red-500/30 bg-red-500/10 px-2.5 py-1.5 text-red-500 transition-colors hover:bg-red-500/20"
              >
                <Trash2 size={13} />删除
              </button>
            )}
          </div>

          {importMessage && <p className="mt-3 text-xs text-[var(--forum-muted)]">{importMessage}</p>}

          {/* 评论 */}
          <div className="mt-5 border-t border-[var(--forum-border)] pt-4">
            <h3 className="mb-3 flex items-center gap-1.5 text-xs font-semibold text-[var(--forum-text)]">
              <MessageCircle size={13} />评论 {comments.length > 0 && <span className="text-[var(--forum-faint)]">({comments.length})</span>}
            </h3>
            {comments.length === 0 ? (
              <p className="py-4 text-center text-[11px] text-[var(--forum-faint)]">还没有评论，来说两句</p>
            ) : (
              <ul className="space-y-2.5">
                {comments.map((item) => (
                  <li key={item.id} className="rounded-[4px] border border-[var(--forum-border)] bg-[var(--forum-card-soft)] px-3 py-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-[11px] text-[var(--forum-muted)]">{item.authorEmail}</span>
                      <span className="shrink-0 text-[10px] text-[var(--forum-faint)]">{formatForumTime(item.createdAt)}</span>
                    </div>
                    <p className="mt-1 whitespace-pre-wrap text-xs leading-relaxed text-[var(--forum-text)]">{item.content}</p>
                  </li>
                ))}
              </ul>
            )}

            <form onSubmit={submit} className="mt-3 flex items-end gap-2">
              <textarea
                value={comment}
                onChange={(event) => setComment(event.target.value)}
                maxLength={500}
                rows={2}
                placeholder="写一条评论…"
                className={`${forumInputCls} resize-none text-xs`}
              />
              <button
                disabled={sending || !comment.trim()}
                className="shrink-0 rounded-[4px] border border-transparent bg-[var(--forum-accent)] p-2.5 text-[var(--forum-text)] transition-colors hover:brightness-105 disabled:opacity-50"
              >
                {sending ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
              </button>
            </form>
          </div>
        </div>

        {post.status === 'pending' && (
          <div className="flex items-center gap-2 border-t border-[var(--forum-border)] bg-amber-500/[0.08] px-5 py-2.5 text-[11px] text-amber-600">
            <ShieldAlert size={13} />该角色卡正在等待管理员审核，审核通过后其他用户才能看到。
          </div>
        )}
        {post.status === 'rejected' && post.rejectReason && (
          <div className="flex items-center gap-2 border-t border-[var(--forum-border)] bg-red-500/[0.08] px-5 py-2.5 text-[11px] text-red-500">
            <ShieldAlert size={13} />审核未通过：{post.rejectReason}
          </div>
        )}
      </section>
    </div>
  )
}
