import fs from 'fs'
import path from 'path'
import crypto from 'crypto'
import { fileURLToPath } from 'url'
import { logger } from './logger.js'
import { deleteDocument, deleteDocumentsByPrefix, executeDatabase, readDocument, writeDocument } from './databaseService.js'
import { hashPassword, verifyPasswordHash } from './passwordHash.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const dataDir = path.join(__dirname, '..', '..', 'data')
const convDir = path.join(dataDir, 'conversations')
const moodsDir = path.join(dataDir, 'moods')
const memoriesDir = path.join(dataDir, 'memories')
const diariesDir = path.join(dataDir, 'diaries')
const affinitiesDir = path.join(dataDir, 'affinities')
const groupsDir = path.join(dataDir, 'groups')
const privacyDir = path.join(dataDir, 'privacy')

function ensureDir(dir: string) {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true })
  }
}
ensureDir(dataDir)
ensureDir(convDir)
ensureDir(moodsDir)
ensureDir(memoriesDir)
ensureDir(diariesDir)
ensureDir(affinitiesDir)
ensureDir(groupsDir)
ensureDir(privacyDir)

const usersPath = path.join(dataDir, 'users.json')
const codesPath = path.join(dataDir, 'codes.json')
const inviteCodesPath = path.join(dataDir, 'invite-codes.json')

function readJson<T>(filePath: string, fallback: T): T {
  return readDocument(`json:${filePath}`, fallback, filePath)
}

function writeJsonAtomic(filePath: string, data: unknown): void {
  writeDocument(`json:${filePath}`, data)
}

// ===== per-key 内存锁（避免并发 read→modify→write 丢更新） =====
const locks: Map<string, Promise<void>> = new Map()
export function withLock<T>(key: string, fn: () => T | Promise<T>): Promise<T> {
  const prev = locks.get(key) || Promise.resolve()
  const run = prev.then(fn, fn)
  // 让链在失败时也能继续
  const keep = run.then(
    () => undefined,
    () => undefined,
  )
  locks.set(key, keep)
  // 清理已完成的锁，避免 Map 无限增长
  keep.then(() => {
    if (locks.get(key) === keep) locks.delete(key)
  })
  return run
}

// ===== Users =====
export interface User {
  id: string
  email: string
  nickname?: string
  avatarEmoji?: string
  avatarExt?: string
  avatarUpdatedAt?: number
  createdAt: number
  lastLoginAt: number
  tokenVersion: number
  bannedAt?: number
  bannedReason?: string
  // 内测邀请码：注册时核销的邀请码（老账号为空）
  inviteCode?: string
  // 密码登录：scrypt 哈希，未设置密码的账号（老账号）为空
  passwordSalt?: string
  passwordHash?: string
  passwordUpdatedAt?: number
}

type UsersMap = Record<string, User>

function readUsers(): UsersMap {
  return readJson<UsersMap>(usersPath, {})
}

function writeUsers(users: UsersMap): void {
  writeJsonAtomic(usersPath, users)
}

export function findUserById(id: string): User | undefined {
  const users = readUsers()
  return users[id]
}

/** 批量按 ID 查用户（只读一次用户表） */
export function findUsersByIds(ids: string[]): Map<string, User> {
  const users = readUsers()
  const result = new Map<string, User>()
  for (const id of ids) {
    const user = users[id]
    if (user) result.set(id, user)
  }
  return result
}

export async function setUserAvatar(id: string, ext: string): Promise<User | undefined> {
  return withLock('users', () => {
    const users = readUsers()
    const user = users[id]
    if (!user) return undefined
    user.avatarExt = ext
    user.avatarUpdatedAt = Date.now()
    writeJsonAtomic(usersPath, users)
    return user
  })
}

export async function clearUserAvatar(id: string): Promise<User | undefined> {
  return withLock('users', () => {
    const users = readUsers()
    const user = users[id]
    if (!user) return undefined
    delete user.avatarExt
    delete user.avatarUpdatedAt
    writeJsonAtomic(usersPath, users)
    return user
  })
}

export function updateUserProfile(
  id: string,
  patch: { nickname?: string | null; avatarEmoji?: string | null },
): Promise<User | undefined> {
  return withLock('users', () => {
    const users = readUsers()
    const user = users[id]
    if (!user) return undefined
    if (patch.nickname !== undefined) {
      const value = typeof patch.nickname === 'string' ? patch.nickname.trim().slice(0, 12) : ''
      if (value) user.nickname = value
      else delete user.nickname
    }
    if (patch.avatarEmoji !== undefined) {
      const value = typeof patch.avatarEmoji === 'string' ? patch.avatarEmoji.trim().slice(0, 8) : ''
      if (value) user.avatarEmoji = value
      else delete user.avatarEmoji
    }
    writeJsonAtomic(usersPath, users)
    return user
  })
}

export function findUserByEmail(email: string): User | undefined {
  const normalizedEmail = email.toLowerCase().trim()
  return Object.values(readUsers()).find((user) => user.email === normalizedEmail)
}

export function listUsers(query = ''): User[] {
  const normalizedQuery = query.toLowerCase().trim()
  return Object.values(readUsers())
    .filter((user) => !normalizedQuery || user.email.includes(normalizedQuery))
    .sort((a, b) => b.lastLoginAt - a.lastLoginAt)
    .slice(0, 100)
}

export function getUserCounts(): { total: number; active24h: number } {
  const users = Object.values(readUsers())
  const since = Date.now() - 24 * 60 * 60 * 1000
  return { total: users.length, active24h: users.filter((user) => user.lastLoginAt >= since).length }
}

export async function banUser(userId: string, reason: string): Promise<User | undefined> {
  return withLock('users', () => {
    const users = readUsers()
    const user = users[userId]
    if (!user) return undefined
    user.bannedAt = Date.now()
    user.bannedReason = reason
    user.tokenVersion = (user.tokenVersion || 0) + 1
    writeUsers(users)
    return user
  })
}

export async function unbanUser(userId: string): Promise<User | undefined> {
  return withLock('users', () => {
    const users = readUsers()
    const user = users[userId]
    if (!user) return undefined
    delete user.bannedAt
    delete user.bannedReason
    writeUsers(users)
    return user
  })
}

export async function createOrUpdateUser(email: string, inviteCode?: string, password?: string): Promise<User> {
  return withLock('users', () => {
    const users = readUsers()
    let user = Object.values(users).find((u) => u.email === email)
    if (user) {
      user.lastLoginAt = Date.now()
      // 递增 tokenVersion，让旧设备的 token 失效（多设备互踢）
      user.tokenVersion = (user.tokenVersion || 0) + 1
      // 老账号补齐邀请码来源记录，便于后台查询归因
      if (inviteCode && !user.inviteCode) user.inviteCode = inviteCode
    } else {
      user = {
        id: crypto.randomUUID(),
        email,
        createdAt: Date.now(),
        lastLoginAt: Date.now(),
        tokenVersion: 1,
        ...(inviteCode ? { inviteCode } : {}),
      }
      users[user.id] = user
    }
    // 注册时可选设置密码（字段名必须与 passwordSalt/passwordHash 对应，
    // 否则会把凭据写进 salt/hash 这类会被管理接口带出的字段）
    if (password) {
      const record = hashPassword(password)
      user.passwordSalt = record.salt
      user.passwordHash = record.hash
      user.passwordUpdatedAt = Date.now()
    }
    writeUsers(users)
    return user
  })
}

/** 仅记录一次登录：更新登录时间并递增 tokenVersion（多设备互踢），不创建账号 */
export async function touchUserLogin(userId: string): Promise<User | undefined> {
  return withLock('users', () => {
    const users = readUsers()
    const user = users[userId]
    if (!user) return undefined
    user.lastLoginAt = Date.now()
    user.tokenVersion = (user.tokenVersion || 0) + 1
    writeUsers(users)
    return user
  })
}

/** 设置/修改账号密码。传 null 表示清除密码（只能改用验证码登录） */
export async function setUserPassword(userId: string, password: string | null): Promise<boolean> {
  return withLock('users', () => {
    const users = readUsers()
    const user = users[userId]
    if (!user) return false
    if (password === null) {
      delete user.passwordSalt
      delete user.passwordHash
      delete user.passwordUpdatedAt
    } else {
      const record = hashPassword(password)
      user.passwordSalt = record.salt
      user.passwordHash = record.hash
      user.passwordUpdatedAt = Date.now()
    }
    // 改密后让其他设备的登录态失效
    user.tokenVersion = (user.tokenVersion || 0) + 1
    writeUsers(users)
    return true
  })
}

/** 校验账号密码 */
export function verifyUserPassword(user: User, password: string): boolean {
  if (!user.passwordSalt || !user.passwordHash) return false
  return verifyPasswordHash(password, { salt: user.passwordSalt, hash: user.passwordHash })
}

export function hasUserPassword(user: User): boolean {
  return Boolean(user.passwordSalt && user.passwordHash)
}

// 删除用户及其全部云端数据
export async function deleteUserCascade(userId: string): Promise<void> {  await withLock('users', () => {
    const users = readUsers()
    if (!users[userId]) return
    delete users[userId]
    writeUsers(users)
  })
  // 删除对话文件
  const convFile = userConvPath(userId)
  try { if (fs.existsSync(convFile)) fs.unlinkSync(convFile) } catch {}
  // 删除自定义角色文件
  const customFile = path.join(dataDir, 'custom-skills', `${userId}.json`)
  try { if (fs.existsSync(customFile)) fs.unlinkSync(customFile) } catch {}
  const memoriesFile = userMemoriesPath(userId)
  try { if (fs.existsSync(memoriesFile)) fs.unlinkSync(memoriesFile) } catch {}
  const diariesFile = userDiariesPath(userId)
  try { if (fs.existsSync(diariesFile)) fs.unlinkSync(diariesFile) } catch {}
  const affinitiesFile = userAffinitiesPath(userId)
  try { if (fs.existsSync(affinitiesFile)) fs.unlinkSync(affinitiesFile) } catch {}
  const groupsFile = userGroupsPath(userId)
  try { if (fs.existsSync(groupsFile)) fs.unlinkSync(groupsFile) } catch {}
  const moodFile = userMoodsPath(userId)
  try { if (fs.existsSync(moodFile)) fs.unlinkSync(moodFile) } catch {}
  const privacyFile = path.join(privacyDir, `${userId}.json`)
  try { if (fs.existsSync(privacyFile)) fs.unlinkSync(privacyFile) } catch {}
  deleteDocumentsByPrefix(`rolling-summary:${userId}:`)
  deleteDocument(`user-endpoint:${userId}`)
  executeDatabase('DELETE FROM forum_likes WHERE user_id = ?', [userId])
  executeDatabase('DELETE FROM forum_imports WHERE user_id = ?', [userId])
  executeDatabase('DELETE FROM forum_comments WHERE author_id = ?', [userId])
  executeDatabase('DELETE FROM forum_likes WHERE post_id IN (SELECT id FROM forum_posts WHERE author_id = ?)', [userId])
  executeDatabase('DELETE FROM forum_imports WHERE post_id IN (SELECT id FROM forum_posts WHERE author_id = ?)', [userId])
  executeDatabase('DELETE FROM forum_comments WHERE post_id IN (SELECT id FROM forum_posts WHERE author_id = ?)', [userId])
  executeDatabase('DELETE FROM forum_posts WHERE author_id = ?', [userId])
}

export interface PrivacySettings {
  longTermMemoryEnabled: boolean
  autoExtractionEnabled: boolean
  rollingSummaryEnabled: boolean
  groupMemoryEnabled: boolean
  diaryEnabled: boolean
  proactiveMessagingEnabled: boolean
}

const DEFAULT_PRIVACY: PrivacySettings = { longTermMemoryEnabled: true, autoExtractionEnabled: true, rollingSummaryEnabled: true, groupMemoryEnabled: true, diaryEnabled: true, proactiveMessagingEnabled: true }

function userPrivacyPath(userId: string): string { return path.join(privacyDir, `${userId}.json`) }
export function getPrivacySettings(userId: string): PrivacySettings { return { ...DEFAULT_PRIVACY, ...readJson<Partial<PrivacySettings>>(userPrivacyPath(userId), {}) } }
export async function savePrivacySettings(userId: string, settings: PrivacySettings): Promise<void> {
  return withLock(`privacy:${userId}`, () => writeJsonAtomic(userPrivacyPath(userId), settings))
}

// ===== Verification Codes =====
export const MAX_CODE_ATTEMPTS = 5

interface CodeRecord {
  code: string
  expiresAt: number
  sentAt: number
  attempts: number
}

type CodesMap = Record<string, CodeRecord>

function readCodes(): CodesMap {
  return readJson<CodesMap>(codesPath, {})
}

function writeCodes(codes: CodesMap): void {
  writeJsonAtomic(codesPath, codes)
}

export async function saveCode(email: string, code: string): Promise<void> {
  return withLock('codes', () => {
    const codes = readCodes()
    codes[email] = {
      code,
      expiresAt: Date.now() + 5 * 60 * 1000,
      sentAt: Date.now(),
      attempts: 0,
    }
    writeCodes(codes)
  })
}

export function getCode(email: string): CodeRecord | undefined {
  const codes = readCodes()
  return codes[email]
}

export async function deleteCode(email: string): Promise<void> {
  return withLock('codes', () => {
    const codes = readCodes()
    delete codes[email]
    writeCodes(codes)
  })
}

// 记录一次错误尝试，返回剩余次数（已作废返回 0）
export async function recordCodeAttempt(email: string): Promise<number> {
  return withLock('codes', () => {
    const codes = readCodes()
    const rec = codes[email]
    if (!rec) return 0
    rec.attempts += 1
    if (rec.attempts >= MAX_CODE_ATTEMPTS) {
      delete codes[email]
      writeCodes(codes)
      return 0
    }
    writeCodes(codes)
    return MAX_CODE_ATTEMPTS - rec.attempts
  })
}

// ===== Invite Codes（内测邀请码，一码一用） =====
export interface InviteCode {
  code: string
  createdAt: number
  createdBy: string
  note?: string
  usedAt?: number
  usedByUserId?: string
  usedByEmail?: string
  revokedAt?: number
  revokedBy?: string
}

export type InviteCodeStatus = 'unused' | 'used' | 'revoked'

export interface InviteCodeView extends InviteCode {
  status: InviteCodeStatus
}

type InviteCodesMap = Record<string, InviteCode>

function readInviteCodes(): InviteCodesMap {
  return readJson<InviteCodesMap>(inviteCodesPath, {})
}

function writeInviteCodes(codes: InviteCodesMap): void {
  writeJsonAtomic(inviteCodesPath, codes)
}

export function inviteCodeStatus(record: InviteCode): InviteCodeStatus {
  if (record.revokedAt) return 'revoked'
  return record.usedAt ? 'used' : 'unused'
}

function toInviteCodeView(record: InviteCode): InviteCodeView {
  return { ...record, status: inviteCodeStatus(record) }
}

// 归一化邀请码：去掉易混淆分隔符、统一大写
export function normalizeInviteCode(input: string): string {
  return input.replace(/[\s\-_]/g, '').toUpperCase()
}

function generateInviteCode(): string {
  // 排除易混淆字符（0/O/1/I），避免手抄出错
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  const bytes = crypto.randomBytes(12)
  let out = ''
  for (let i = 0; i < 12; i++) {
    out += alphabet[bytes[i] % alphabet.length]
    if (i === 3 || i === 7) out += '-'
  }
  return out
}

export async function createInviteCodes(count: number, createdBy: string, note?: string): Promise<InviteCodeView[]> {
  return withLock('invite-codes', () => {
    const codes = readInviteCodes()
    const created: InviteCodeView[] = []
    for (let i = 0; i < count; i++) {
      let display = generateInviteCode()
      let key = normalizeInviteCode(display)
      while (codes[key]) {
        display = generateInviteCode()
        key = normalizeInviteCode(display)
      }
      const record: InviteCode = { code: display, createdAt: Date.now(), createdBy, note }
      // 以归一化形式做键，用户输入大小写/省略分隔符都能命中
      codes[key] = record
      created.push(toInviteCodeView(record))
    }
    writeInviteCodes(codes)
    return created
  })
}

export function getInviteCode(code: string): InviteCodeView | undefined {
  const normalized = normalizeInviteCode(code)
  const record = readInviteCodes()[normalized]
  return record ? toInviteCodeView(record) : undefined
}

export function listInviteCodes(): InviteCodeView[] {
  return Object.values(readInviteCodes())
    .map(toInviteCodeView)
    .sort((a, b) => b.createdAt - a.createdAt)
}

export function getInviteCodeStats(): { total: number; unused: number; used: number; revoked: number } {
  const all = Object.values(readInviteCodes())
  return {
    total: all.length,
    unused: all.filter((record) => inviteCodeStatus(record) === 'unused').length,
    used: all.filter((record) => inviteCodeStatus(record) === 'used').length,
    revoked: all.filter((record) => inviteCodeStatus(record) === 'revoked').length,
  }
}

// 校验邀请码是否可用于注册（不消耗）
export function validateInviteCodeForUse(code: string): { ok: boolean; error?: string; code?: string } {
  const normalized = normalizeInviteCode(code)
  if (!normalized) return { ok: false, error: '请输入邀请码' }
  const record = readInviteCodes()[normalized]
  if (!record) return { ok: false, error: '邀请码无效，请确认后重试' }
  const status = inviteCodeStatus(record)
  if (status === 'used') return { ok: false, error: '该邀请码已被使用' }
  if (status === 'revoked') return { ok: false, error: '该邀请码已被管理员作废' }
  return { ok: true, code: normalized }
}

// 核销邀请码：一码只能用一次，重复核销直接失败
export async function consumeInviteCode(code: string, userId: string, email: string): Promise<{ ok: boolean; error?: string }> {
  return withLock('invite-codes', () => {
    const normalized = normalizeInviteCode(code)
    const codes = readInviteCodes()
    const record = codes[normalized]
    if (!record) return { ok: false, error: '邀请码无效，请确认后重试' }
    if (record.revokedAt) return { ok: false, error: '该邀请码已被管理员作废' }
    if (record.usedAt) return { ok: false, error: '该邀请码已被使用' }
    record.usedAt = Date.now()
    record.usedByUserId = userId
    record.usedByEmail = email
    writeInviteCodes(codes)
    return { ok: true }
  })
}

export async function revokeInviteCode(code: string, revokedBy: string): Promise<{ ok: boolean; error?: string }> {
  return withLock('invite-codes', () => {
    const normalized = normalizeInviteCode(code)
    const codes = readInviteCodes()
    const record = codes[normalized]
    if (!record) return { ok: false, error: '邀请码不存在' }
    if (record.usedAt) return { ok: false, error: '该邀请码已被使用，无法作废' }
    if (record.revokedAt) return { ok: false, error: '该邀请码已作废' }
    record.revokedAt = Date.now()
    record.revokedBy = revokedBy
    writeInviteCodes(codes)
    return { ok: true }
  })
}

// 删除邀请码记录：已使用的码保留作为使用记录，不允许删除
export async function deleteInviteCode(code: string): Promise<{ ok: boolean; error?: string }> {
  return withLock('invite-codes', () => {
    const normalized = normalizeInviteCode(code)
    const codes = readInviteCodes()
    const record = codes[normalized]
    if (!record) return { ok: false, error: '邀请码不存在' }
    if (record.usedAt) return { ok: false, error: '该邀请码已被使用，记录需保留' }
    delete codes[normalized]
    writeInviteCodes(codes)
    return { ok: true }
  })
}

// ===== Conversations (per user, per skill) =====
export interface StoredMessage {
  role: string
  content: string
  timestamp: number
  mood?: MoodState
}

type ConversationsMap = Record<string, StoredMessage[]>

function userConvPath(userId: string): string {
  return path.join(convDir, `${userId}.json`)
}

export function getUserConversations(userId: string): ConversationsMap {
  return readJson<ConversationsMap>(userConvPath(userId), {})
}

export function getUserConversation(userId: string, skillId: string): StoredMessage[] {
  const all = getUserConversations(userId)
  return all[skillId] || []
}

export async function saveUserConversation(userId: string, skillId: string, messages: StoredMessage[], preserveRollingSummary = false): Promise<void> {
  return withLock(`conv:${userId}`, () => {
    const all = getUserConversations(userId)
    all[skillId] = messages
    writeJsonAtomic(userConvPath(userId), all)
    if (!preserveRollingSummary) deleteDocument(`rolling-summary:${userId}:${skillId}`)
  })
}

export async function deleteUserConversation(userId: string, skillId: string): Promise<void> {
  return withLock(`conv:${userId}`, () => {
    const all = getUserConversations(userId)
    delete all[skillId]
    writeJsonAtomic(userConvPath(userId), all)
    deleteDocument(`rolling-summary:${userId}:${skillId}`)
  })
}

// 追加单条消息到云端（带锁，避免 read→modify→write 丢更新）
export async function appendUserMessage(userId: string, skillId: string, message: StoredMessage): Promise<void> {
  return withLock(`conv:${userId}`, () => {
    const all = getUserConversations(userId)
    if (!all[skillId]) all[skillId] = []
    all[skillId].push(message)
    writeJsonAtomic(userConvPath(userId), all)
  })
}

/**
 * 原子追加一条回复：只有当前最后一条仍是这条用户消息时才写入。
 * 用于替代「先读全量、再整档覆盖」的写法，避免并发下丢消息。
 */
export async function appendAssistantReply(
  userId: string,
  skillId: string,
  expectedLastUserContent: string,
  reply: StoredMessage,
): Promise<boolean> {
  return withLock(`conv:${userId}`, () => {
    const all = getUserConversations(userId)
    const list = all[skillId] || (all[skillId] = [])
    const last = list[list.length - 1]
    if (!last || last.role !== 'user' || last.content !== expectedLastUserContent) return false
    list.push(reply)
    writeJsonAtomic(userConvPath(userId), all)
    return true
  })
}

export interface LongTermMemory {
  id: string
  content: string
  createdAt: number
  updatedAt: number
  mood?: MoodState
}

/**
 * 约定 / 待办（2026-09-29 新增）
 *
 * 和 LongTermMemory 分开存的原因：
 * 约定和时间强相关，且用户对「AI 记不记得我们说好的事」最敏感。
 * 混在普通记忆池里时，它会和偏好、经历抢同一个配额，一旦到上限
 * 最容易被模型当作"可以扔掉的那条"。
 * 独立成池后有自己的配额，且注入时放在最靠近用户消息的位置。
 */
export interface Commitment {
  id: string
  content: string
  /** 约定指向的时间点（能解析出来才存），用于判断是否已过期 */
  dueAt?: number
  status: 'open' | 'done' | 'expired'
  createdAt: number
  updatedAt: number
}

// ===== AI Group Conversations =====
export interface GroupStoredMessage {
  id: string
  role: 'user' | 'assistant'
  content: string
  skillId?: string
  timestamp: number
}

export interface GroupMemoryState {
  memories: string[]
  sourceAssistantCount: number
  updatedAt: number
}

export interface GroupConversationRecord {
  id: string
  title: string
  memberSkillIds: string[]
  messages: GroupStoredMessage[]
  memory: GroupMemoryState
  createdAt: number
  updatedAt: number
}

function userGroupsPath(userId: string): string {
  return path.join(groupsDir, `${userId}.json`)
}

function readUserGroups(userId: string): GroupConversationRecord[] {
  return readJson<GroupConversationRecord[]>(userGroupsPath(userId), [])
}

function writeUserGroups(userId: string, groups: GroupConversationRecord[]): void {
  writeJsonAtomic(userGroupsPath(userId), groups)
}

export function listGroupConversations(userId: string): GroupConversationRecord[] {
  return readUserGroups(userId)
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .map((group) => ({ ...group, messages: [] }))
}

export function getGroupConversation(userId: string, groupId: string): GroupConversationRecord | undefined {
  return readUserGroups(userId).find((group) => group.id === groupId)
}

export async function createGroupConversation(userId: string, title: string, memberSkillIds: string[]): Promise<GroupConversationRecord> {
  return withLock(`groups:${userId}`, () => {
    const groups = readUserGroups(userId)
    const now = Date.now()
    const group: GroupConversationRecord = {
      id: crypto.randomUUID(),
      title,
      memberSkillIds,
      messages: [],
      memory: { memories: [], sourceAssistantCount: 0, updatedAt: now },
      createdAt: now,
      updatedAt: now,
    }
    groups.push(group)
    writeUserGroups(userId, groups)
    return group
  })
}

export async function appendGroupMessage(userId: string, groupId: string, message: GroupStoredMessage): Promise<GroupConversationRecord | undefined> {
  return withLock(`groups:${userId}`, () => {
    const groups = readUserGroups(userId)
    const group = groups.find((item) => item.id === groupId)
    if (!group) return undefined
    group.messages.push(message)
    group.messages = group.messages.slice(-100)
    group.updatedAt = message.timestamp
    writeUserGroups(userId, groups)
    return group
  })
}

export async function deleteGroupConversation(userId: string, groupId: string): Promise<boolean> {
  return withLock(`groups:${userId}`, () => {
    const groups = readUserGroups(userId)
    const next = groups.filter((group) => group.id !== groupId)
    if (next.length === groups.length) return false
    writeUserGroups(userId, next)
    return true
  })
}

export async function saveGroupMemories(userId: string, groupId: string, memories: string[], sourceAssistantCount: number): Promise<void> {
  return withLock(`groups:${userId}`, () => {
    const groups = readUserGroups(userId)
    const group = groups.find((item) => item.id === groupId)
    if (!group) return
    group.memory = { memories, sourceAssistantCount, updatedAt: Date.now() }
    writeUserGroups(userId, groups)
  })
}

export interface SkillMemoryState {
  memories: LongTermMemory[]
  /** 约定/待办，与 memories 分开计配额。老数据没有这个字段，读取时兜底为空数组 */
  commitments?: Commitment[]
  sourceAssistantCount: number
  updatedAt: number
}

type UserMemories = Record<string, SkillMemoryState>

function userMemoriesPath(userId: string): string {
  return path.join(memoriesDir, `${userId}.json`)
}

function readUserMemories(userId: string): UserMemories {
  return readJson<UserMemories>(userMemoriesPath(userId), {})
}

function writeUserMemories(userId: string, memories: UserMemories): void {
  writeJsonAtomic(userMemoriesPath(userId), memories)
}

export function getLongTermMemories(userId: string, skillId: string): LongTermMemory[] {
  return readUserMemories(userId)[skillId]?.memories || []
}

export function getLongTermMemoryState(userId: string, skillId: string): SkillMemoryState {
  return readUserMemories(userId)[skillId] || { memories: [], sourceAssistantCount: 0, updatedAt: 0 }
}

export function getCommitments(userId: string, skillId: string): Commitment[] {
  return readUserMemories(userId)[skillId]?.commitments || []
}

export async function saveLongTermMemories(
  userId: string,
  skillId: string,
  memories: LongTermMemory[],
  sourceAssistantCount: number,
  commitments?: Commitment[],
): Promise<void> {
  return withLock(`memories:${userId}`, () => {
    const all = readUserMemories(userId)
    const previous = all[skillId]
    all[skillId] = {
      memories,
      // 不传第 5 个参数时保留原约定，避免只更新记忆时把约定抹掉
      commitments: commitments ?? previous?.commitments ?? [],
      sourceAssistantCount,
      updatedAt: Date.now(),
    }
    writeUserMemories(userId, all)
  })
}

export async function appendProactiveMessageIfLatest(userId: string, skillId: string, expectedRole: string, expectedTimestamp: number, message: StoredMessage): Promise<boolean> {
  return withLock(`conv:${userId}`, () => {
    const all = getUserConversations(userId)
    const messages = all[skillId] || []
    const last = messages[messages.length - 1]
    if (!last || last.role !== expectedRole || last.timestamp !== expectedTimestamp) return false
    messages.push(message)
    all[skillId] = messages
    writeJsonAtomic(userConvPath(userId), all)
    return true
  })
}

export interface AffinityState {
  score: number
  stage: string
  stageDescription: string
  sourceAssistantCount: number
  updatedAt: number
  lastChange?: { delta: number; reason: string; timestamp: number }
}

type UserAffinities = Record<string, AffinityState>

function userAffinitiesPath(userId: string): string {
  return path.join(affinitiesDir, `${userId}.json`)
}

function readUserAffinities(userId: string): UserAffinities {
  return readJson<UserAffinities>(userAffinitiesPath(userId), {})
}

export function getAffinityState(userId: string, skillId: string): AffinityState | null {
  return readUserAffinities(userId)[skillId] || null
}

export async function saveAffinityState(userId: string, skillId: string, state: AffinityState): Promise<void> {
  return withLock(`affinity:${userId}`, () => {
    const affinities = readUserAffinities(userId)
    affinities[skillId] = state
    writeJsonAtomic(userAffinitiesPath(userId), affinities)
  })
}

export async function deleteLongTermMemory(userId: string, skillId: string, memoryId: string): Promise<boolean> {
  return withLock(`memories:${userId}`, () => {
    const all = readUserMemories(userId)
    const state = all[skillId]
    if (!state) return false
    const memories = state.memories.filter((memory) => memory.id !== memoryId)
    if (memories.length === state.memories.length) return false
    all[skillId] = { ...state, memories, updatedAt: Date.now() }
    writeUserMemories(userId, all)
    return true
  })
}

export async function clearLongTermMemories(userId: string, skillId?: string): Promise<void> {
  return withLock(`memories:${userId}`, () => {
    if (!skillId) {
      try { if (fs.existsSync(userMemoriesPath(userId))) fs.unlinkSync(userMemoriesPath(userId)) } catch {}
      return
    }
    const all = readUserMemories(userId)
    delete all[skillId]
    writeUserMemories(userId, all)
  })
}

export interface DiaryEntry {
  id: string
  content: string
  createdAt: number
  mood?: MoodState
}

type UserDiaries = Record<string, DiaryEntry[]>

function userDiariesPath(userId: string): string {
  return path.join(diariesDir, `${userId}.json`)
}

function readUserDiaries(userId: string): UserDiaries {
  return readJson<UserDiaries>(userDiariesPath(userId), {})
}

export function getDiaryEntries(userId: string, skillId: string): DiaryEntry[] {
  return readUserDiaries(userId)[skillId] || []
}

export async function addDiaryEntry(userId: string, skillId: string, entry: DiaryEntry): Promise<void> {
  return withLock(`diaries:${userId}`, () => {
    const all = readUserDiaries(userId)
    const entries = all[skillId] || []
    all[skillId] = [entry, ...entries].slice(0, 20)
    writeJsonAtomic(userDiariesPath(userId), all)
  })
}

// ===== Moods（心情累积系统） =====
// 每个用户一个文件：{ [skillId]: { current: {mood, intensity}, updatedAt } }
type MoodState = { mood: string; intensity: number }
type UserMoods = Record<string, { current: MoodState; updatedAt: number }>

function userMoodsPath(userId: string): string {
  return path.join(moodsDir, `${userId}.json`)
}

function readUserMoods(userId: string): UserMoods {
  return readJson<UserMoods>(userMoodsPath(userId), {})
}

function writeUserMoods(userId: string, moods: UserMoods): void {
  writeJsonAtomic(userMoodsPath(userId), moods)
}

const DEFAULT_MOOD: MoodState = { mood: '平静', intensity: 0.3 }

export function getMood(userId: string, skillId: string): MoodState {
  const moods = readUserMoods(userId)
  return moods[skillId]?.current || DEFAULT_MOOD
}

export async function setMood(userId: string, skillId: string, mood: string, intensity: number): Promise<void> {
  return withLock(`moods:${userId}`, () => {
    const moods = readUserMoods(userId)
    moods[skillId] = {
      current: { mood, intensity },
      updatedAt: Date.now(),
    }
    writeUserMoods(userId, moods)
  })
}
