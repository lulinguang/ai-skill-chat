import { useState, useEffect, useRef } from 'react'
import { X, Plus, Loader2, Share2 } from 'lucide-react'
import { useChatStore } from '../store/chatStore'
import { useAuthStore, getAuthToken } from '../store/authStore'

interface CustomSkill {
  id: string
  name: string
  description: string
  icon: string
  systemPrompt: string
  sourceLicense?: 'EPK216open' | 'EPK216use'
  sourcePostId?: string
  personality?: string
  background?: string
  speakingStyle?: string
  relationship?: string
}

interface Props {
  isOpen: boolean
  onClose: () => void
}

const STORAGE_KEY = 'custom-skills-v1'
const MAX_NAME = 50
const MAX_DESC = 100
const MAX_PROMPT = 4000

function loadCustomSkills(): CustomSkill[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    return raw ? JSON.parse(raw) : []
  } catch {
    return []
  }
}

function saveCustomSkills(skills: CustomSkill[]) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(skills))
  } catch {}
}

async function syncToCloud(skills: CustomSkill[]): Promise<void> {
  const token = getAuthToken()
  if (!token) throw new Error('未登录，无法同步到云端')
  for (const skill of skills) {
    await syncSkillToCloud(skill, token)
  }
}

export async function syncSkillToCloud(skill: CustomSkill, token = getAuthToken()): Promise<void> {
  if (!token) throw new Error('未登录，无法同步到云端')
  const res = await fetch(`/api/custom-skills/${encodeURIComponent(skill.id)}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ skill }),
  })
  if (!res.ok) {
    const err = await res.json().catch(() => ({}))
    if (res.status === 401 && err?.code === 'AUTH_EXPIRED') {
      useAuthStore.getState().notifyAuthError(err.error || '登录已过期，请重新登录')
    }
    throw new Error(err.error || `同步失败（${res.status}）`)
  }
}

async function pullFromCloud(): Promise<CustomSkill[] | null> {
  const token = getAuthToken()
  if (!token) return null
  try {
    const res = await fetch('/api/custom-skills', {
      headers: { Authorization: `Bearer ${token}` },
    })
    if (!res.ok) return null
    const data = await res.json()
    if (Array.isArray(data.skills)) return data.skills as CustomSkill[]
    return null
  } catch {
    return null
  }
}

export function loadCustomSkillPrompts(): Array<{ id: string; systemPrompt: string }> {
  return loadCustomSkills().map((s) => ({ id: s.id, systemPrompt: s.systemPrompt }))
}

export function getCustomSkill(id: string): CustomSkill | undefined {
  return loadCustomSkills().find((s) => s.id === id)
}

export function getCustomSkills(): CustomSkill[] {
  return loadCustomSkills()
}

export function CustomCharacterModal({ isOpen, onClose }: Props) {
  const [customSkills, setCustomSkills] = useState<CustomSkill[]>([])
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [prompt, setPrompt] = useState('')
  const [personality, setPersonality] = useState('')
  const [background, setBackground] = useState('')
  const [speakingStyle, setSpeakingStyle] = useState('')
  const [relationship, setRelationship] = useState('')
  const [editingId, setEditingId] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [syncError, setSyncError] = useState('')
  const [shareLoadingId, setShareLoadingId] = useState<string | null>(null)
  const [shareLicense, setShareLicense] = useState<'EPK216open' | 'EPK216use'>('EPK216open')
  const [importCode, setImportCode] = useState('')
  const [importLoading, setImportLoading] = useState(false)
  const user = useAuthStore((s) => s.user)

  useEffect(() => {
    if (isOpen) {
      setCustomSkills(loadCustomSkills())
    }
  }, [isOpen])

  const userSyncedRef = useRef(false)
  useEffect(() => {
    if (!user) {
      userSyncedRef.current = false
      return
    }
    // 同一登录会话只同步一次，避免 modal 反复打开/关闭时读到中间态 localStorage 把云端清空
    if (userSyncedRef.current) return
    userSyncedRef.current = true
    let cancelled = false
    ;(async () => {
      const cloud = await pullFromCloud()
      if (cancelled || !cloud) return
      const local = loadCustomSkills()
      if (cloud.length > 0 && cloud.length >= local.length) {
        saveCustomSkills(cloud)
        setCustomSkills([...cloud])
        window.dispatchEvent(new CustomEvent('custom-skills-changed'))
      } else if (local.length > 0) {
        await syncToCloud(local)
      } else if (cloud.length > 0) {
        saveCustomSkills(cloud)
        setCustomSkills([...cloud])
        window.dispatchEvent(new CustomEvent('custom-skills-changed'))
      }
    })()
    return () => { cancelled = true }
  }, [user])

  const handleSave = async () => {
    if (!name.trim() || !description.trim() || (!prompt.trim() && !personality.trim())) return
    setSaving(true)
    setSyncError('')
    const skills = loadCustomSkills()

    const structuredPrompt = [
      `你是${name.trim()}。`,
      background.trim() && `背景：${background.trim()}`,
      personality.trim() && `性格：${personality.trim()}`,
      speakingStyle.trim() && `说话方式：${speakingStyle.trim()}`,
      relationship.trim() && `与用户的关系：${relationship.trim()}`,
      '始终保持角色一致性，自然回应用户。',
    ].filter(Boolean).join('\n')
    const systemPrompt = prompt.trim() || structuredPrompt
    if (systemPrompt.length > MAX_PROMPT) {
      setSyncError(`角色设定不能超过 ${MAX_PROMPT} 字符，当前为 ${systemPrompt.length} 字符`)
      setSaving(false)
      return
    }
    const fields = { personality: personality.trim(), background: background.trim(), speakingStyle: speakingStyle.trim(), relationship: relationship.trim() }
    let savedSkill: CustomSkill
    if (editingId) {
      const idx = skills.findIndex((s) => s.id === editingId)
      if (idx >= 0) {
        savedSkill = { ...skills[idx], name: name.trim(), description: description.trim(), systemPrompt, ...fields }
        skills[idx] = savedSkill
      } else {
        setSaving(false)
        return
      }
    } else {
      const id = 'custom-' + Date.now()
      savedSkill = {
        id,
        name: name.trim(),
        description: description.trim(),
        icon: 'Bot',
        systemPrompt,
        ...fields,
      }
      skills.push(savedSkill)
    }

    saveCustomSkills(skills)
    setCustomSkills([...skills])
    setName('')
    setDescription('')
    setPrompt('')
    setPersonality('')
    setBackground('')
    setSpeakingStyle('')
    setRelationship('')
    setEditingId(null)
    window.dispatchEvent(new CustomEvent('custom-skills-changed'))

    // 登录用户额外同步到云端（跨设备）；未登录用户仅本地存储也能正常对话
    if (user) {
      try {
        await syncSkillToCloud(savedSkill)
      } catch (e) {
        setSyncError(e instanceof Error ? e.message : '云端同步失败，本地已保存')
      }
    }
    setSaving(false)
  }

  const handleEdit = (skill: CustomSkill) => {
    if (skill.sourceLicense === 'EPK216use') {
      setSyncError('EPK216use 角色仅允许使用，不允许编辑或复制')
      return
    }
    setName(skill.name)
    setDescription(skill.description)
    setPrompt(skill.systemPrompt)
    setPersonality(skill.personality || '')
    setBackground(skill.background || '')
    setSpeakingStyle(skill.speakingStyle || '')
    setRelationship(skill.relationship || '')
    setEditingId(skill.id)
  }

  const handleImportCode = async () => {
    const token = getAuthToken()
    if (!token) { setSyncError('登录后才能通过分享码导入角色'); return }
    const code = importCode.trim().toUpperCase()
    if (!/^AI-[A-F0-9]{10}$/.test(code)) { setSyncError('分享码格式应为 AI-XXXXXXXXXX'); return }
    const existing = loadCustomSkills()
    if (existing.length >= 20) { setSyncError('自定义角色数量已达上限（20 个）'); return }
    setImportLoading(true); setSyncError('')
    try {
      const res = await fetch(`/api/forum/import/${encodeURIComponent(code)}`, { method: 'POST', headers: { Authorization: `Bearer ${token}` } })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || '导入失败')
      const skill = data.skill as CustomSkill
      saveCustomSkills([...existing, skill])
      setCustomSkills((items) => [...items, skill])
      await syncSkillToCloud(skill, token)
      window.dispatchEvent(new CustomEvent('custom-skills-changed'))
      setImportCode('')
      setSyncError(`已导入「${skill.name}」`)
    } catch (error) {
      setSyncError(error instanceof Error ? error.message : '导入失败')
    } finally { setImportLoading(false) }
  }

  const handleShare = async (skill: CustomSkill) => {
    if (skill.sourceLicense === 'EPK216use') {
      setSyncError('EPK216use 角色仅允许使用，不允许再次分享')
      return
    }
    const token = getAuthToken()
    if (!token) {
      setSyncError('登录后才能分享角色')
      return
    }
    setShareLoadingId(skill.id)
    setSyncError('')
    try {
      const res = await fetch('/api/forum/posts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          title: skill.name,
          description: skill.description,
          category: 'character',
          promptLicense: shareLicense,
          systemPrompt: skill.systemPrompt,
          personality: skill.personality,
          background: skill.background,
          speakingStyle: skill.speakingStyle,
          relationship: skill.relationship,
        }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || '分享失败')
      setSyncError(`已提交审核${data.post?.shareCode ? `，分享码：${data.post.shareCode}` : ''}`)
    } catch (error) {
      setSyncError(error instanceof Error ? error.message : '分享失败')
    } finally {
      setShareLoadingId(null)
    }
  }

  const handleDelete = async (id: string) => {
    const skills = loadCustomSkills().filter((s) => s.id !== id)
    saveCustomSkills(skills)
    setCustomSkills([...skills])
    window.dispatchEvent(new CustomEvent('custom-skills-changed'))
    if (user) {
      try {
        const token = getAuthToken()
        const res = await fetch(`/api/custom-skills/${encodeURIComponent(id)}`, {
          method: 'DELETE',
          headers: token ? { Authorization: `Bearer ${token}` } : undefined,
        })
        if (!res.ok) {
          const err = await res.json().catch(() => ({}))
          throw new Error(err.error || `同步失败（${res.status}）`)
        }
      } catch (error) {
        setSyncError(error instanceof Error ? error.message : '云端删除失败，本地已删除')
      }
    }
  }

  if (!isOpen) return null

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={onClose} />
      <div className="relative bg-white dark:bg-surface-800 rounded-2xl border border-gray-200 dark:border-white/[0.06] shadow-2xl w-full max-w-md max-h-[80vh] flex flex-col">
        <div className="flex items-center justify-between p-5 border-b border-gray-200 dark:border-white/[0.04]">
          <h2 className="text-gray-800 dark:text-white/85 font-semibold text-sm">自定义角色</h2>
          <button onClick={onClose} className="p-1 rounded-lg hover:bg-gray-100 dark:hover:bg-white/[0.06] text-gray-400 dark:text-white/25 transition-colors">
            <X size={16} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {user && (
            <div className="rounded-xl border border-dashed border-sky-500/20 bg-sky-500/[0.03] p-3">
              <p className="mb-2 text-[11px] text-sky-500/80 dark:text-sky-300/70">从角色广场导入</p>
              <div className="flex gap-2"><input value={importCode} onChange={(event) => setImportCode(event.target.value.toUpperCase())} placeholder="AI-XXXXXXXXXX" maxLength={13} className="min-w-0 flex-1 rounded-lg border border-gray-200 bg-white px-2.5 py-1.5 font-mono text-[11px] text-gray-800 outline-none focus:border-sky-400/40 dark:border-white/[0.08] dark:bg-white/[0.03] dark:text-white/75" /><button onClick={() => void handleImportCode()} disabled={importLoading || !importCode.trim()} className="rounded-lg bg-sky-500/10 px-3 py-1.5 text-[11px] text-sky-500 hover:bg-sky-500/20 disabled:opacity-40 dark:text-sky-300">{importLoading ? <Loader2 size={12} className="animate-spin" /> : '导入'}</button></div>
            </div>
          )}
          {user && customSkills.length > 0 && (
            <div className="rounded-xl border border-amber-glow/15 bg-amber-glow/[0.03] p-3">
              <label className="text-[11px] text-amber-600/80 dark:text-amber-soft/70">分享角色时使用的协议</label>
              <select value={shareLicense} onChange={(event) => setShareLicense(event.target.value as 'EPK216open' | 'EPK216use')} className="mt-1 w-full rounded-lg border border-gray-200 bg-white px-2.5 py-1.5 text-[11px] text-gray-700 outline-none dark:border-white/[0.08] dark:bg-white/[0.03] dark:text-white/70"><option value="EPK216open">EPK216open：可编辑、复制、再分享</option><option value="EPK216use">EPK216use：仅限使用</option></select>
              <a href={`/licenses/${shareLicense}`} target="_blank" rel="noreferrer" className="mt-1 inline-block text-[10px] text-amber-600 hover:underline dark:text-amber-soft">查看协议全文 →</a>
            </div>
          )}
          {customSkills.length > 0 && (
            <div className="space-y-2">
              {customSkills.map((skill) => (
                <div key={skill.id} className="flex items-center gap-3 p-3 rounded-xl bg-gray-50 dark:bg-white/[0.03] border border-gray-100 dark:border-white/[0.04]">
                  <div className="w-8 h-8 rounded-lg bg-sky-500/10 flex items-center justify-center flex-shrink-0">
                    <Plus size={14} className="text-sky-400" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-[12px] font-medium text-gray-800 dark:text-white/80 truncate">{skill.name}</p>
                    <p className="text-[11px] text-gray-400 dark:text-white/25 truncate">{skill.description}{skill.sourceLicense ? ` · ${skill.sourceLicense}` : ''}</p>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      onClick={() => handleEdit(skill)}
                      disabled={skill.sourceLicense === 'EPK216use'}
                      className="px-2 py-1 text-[10px] text-gray-400 dark:text-white/30 hover:text-gray-600 dark:hover:text-white/60 rounded-md hover:bg-gray-200 dark:hover:bg-white/[0.06] transition-colors"
                    >
                      编辑
                    </button>
                    <button
                      onClick={() => { void handleShare(skill) }}
                      disabled={skill.sourceLicense === 'EPK216use' || shareLoadingId === skill.id}
                      className="inline-flex items-center gap-1 px-2 py-1 text-[10px] text-sky-500/70 dark:text-sky-300/60 hover:text-sky-600 dark:hover:text-sky-300 rounded-md hover:bg-sky-500/10 transition-colors disabled:opacity-40"
                    >
                      {shareLoadingId === skill.id ? <Loader2 size={10} className="animate-spin" /> : <Share2 size={10} />}
                      分享
                    </button>
                    <button
                      onClick={() => handleDelete(skill.id)}
                      className="px-2 py-1 text-[10px] text-red-400/60 hover:text-red-400 rounded-md hover:bg-red-500/10 transition-colors"
                    >
                      删除
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="space-y-3">
            <div>
              <label className="text-[11px] text-gray-400 dark:text-white/25">性格</label>
              <input value={personality} onChange={(e) => setPersonality(e.target.value)} placeholder="例如：冷静、嘴硬心软、好奇心强" className="w-full mt-1 px-3 py-2 bg-gray-50 dark:bg-white/[0.03] border border-gray-200 dark:border-white/[0.08] rounded-xl text-sm text-gray-800 dark:text-white/85 placeholder-gray-300 dark:placeholder-white/15 outline-none focus:border-sky-400/30 transition-colors" />
            </div>
            <div>
              <label className="text-[11px] text-gray-400 dark:text-white/25">背景</label>
              <input value={background} onChange={(e) => setBackground(e.target.value)} placeholder="例如：来自未来都市的独立调查员" className="w-full mt-1 px-3 py-2 bg-gray-50 dark:bg-white/[0.03] border border-gray-200 dark:border-white/[0.08] rounded-xl text-sm text-gray-800 dark:text-white/85 placeholder-gray-300 dark:placeholder-white/15 outline-none focus:border-sky-400/30 transition-colors" />
            </div>
            <div>
              <label className="text-[11px] text-gray-400 dark:text-white/25">说话方式</label>
              <input value={speakingStyle} onChange={(e) => setSpeakingStyle(e.target.value)} placeholder="例如：简短直接，偶尔带一点玩笑" className="w-full mt-1 px-3 py-2 bg-gray-50 dark:bg-white/[0.03] border border-gray-200 dark:border-white/[0.08] rounded-xl text-sm text-gray-800 dark:text-white/85 placeholder-gray-300 dark:placeholder-white/15 outline-none focus:border-sky-400/30 transition-colors" />
            </div>
            <div>
              <label className="text-[11px] text-gray-400 dark:text-white/25">与用户的关系</label>
              <input value={relationship} onChange={(e) => setRelationship(e.target.value)} placeholder="例如：熟悉的旅伴" className="w-full mt-1 px-3 py-2 bg-gray-50 dark:bg-white/[0.03] border border-gray-200 dark:border-white/[0.08] rounded-xl text-sm text-gray-800 dark:text-white/85 placeholder-gray-300 dark:placeholder-white/15 outline-none focus:border-sky-400/30 transition-colors" />
            </div>
            <div>
              <label className="text-[11px] text-gray-400 dark:text-white/25">角色名称</label>
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="例如：银狼"
                className="w-full mt-1 px-3 py-2 bg-gray-50 dark:bg-white/[0.03] border border-gray-200 dark:border-white/[0.08] rounded-xl text-sm text-gray-800 dark:text-white/85 placeholder-gray-300 dark:placeholder-white/15 outline-none focus:border-sky-400/30 transition-colors"
              />
            </div>
            <div>
              <label className="text-[11px] text-gray-400 dark:text-white/25">角色描述</label>
              <input
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="例如：星核猎手黑客，超级骇客少女"
                className="w-full mt-1 px-3 py-2 bg-gray-50 dark:bg-white/[0.03] border border-gray-200 dark:border-white/[0.08] rounded-xl text-sm text-gray-800 dark:text-white/85 placeholder-gray-300 dark:placeholder-white/15 outline-none focus:border-sky-400/30 transition-colors"
              />
            </div>
            <div>
              <label className="text-[11px] text-gray-400 dark:text-white/25">角色设定（System Prompt）</label>
              <textarea
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                placeholder="告诉模型这个角色的性格、说话方式、背景故事..."
                rows={5}
                className="w-full mt-1 px-3 py-2 bg-gray-50 dark:bg-white/[0.03] border border-gray-200 dark:border-white/[0.08] rounded-xl text-sm text-gray-800 dark:text-white/85 placeholder-gray-300 dark:placeholder-white/15 outline-none focus:border-sky-400/30 transition-colors resize-none font-mono"
              />
              <p className={`mt-1 text-right text-[10px] ${prompt.length > MAX_PROMPT ? 'text-red-500' : 'text-gray-400 dark:text-white/25'}`}>{prompt.length}/{MAX_PROMPT}</p>
            </div>
          </div>
        </div>

        <div className="p-5 border-t border-gray-200 dark:border-white/[0.04] flex flex-col gap-2">
          {syncError && (
            <p className="text-[11px] text-red-500 text-center leading-relaxed">{syncError}</p>
          )}
          <div className="flex gap-2">
            <button
              onClick={handleSave}
              disabled={saving || !name.trim() || !description.trim() || (!prompt.trim() && !personality.trim())}
              className="flex-1 py-2 rounded-xl bg-sky-500/10 border border-sky-500/20 text-sky-400 text-sm font-medium hover:bg-sky-500/20 disabled:opacity-30 disabled:cursor-not-allowed transition-colors flex items-center justify-center gap-2"
            >
              {saving ? (
                <>
                  <Loader2 size={13} className="animate-spin" />
                  同步中...
                </>
              ) : (
                editingId ? '保存修改' : '创建角色'
              )}
            </button>
            {editingId && (
              <button
                onClick={() => { setName(''); setDescription(''); setPrompt(''); setPersonality(''); setBackground(''); setSpeakingStyle(''); setRelationship(''); setEditingId(null); setSyncError('') }}
                className="px-4 py-2 rounded-xl bg-gray-100 dark:bg-white/[0.04] border border-gray-200 dark:border-white/[0.06] text-gray-500 dark:text-white/30 text-sm hover:text-gray-700 dark:hover:text-white/50 transition-colors"
              >
                取消编辑
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
