import fs from 'fs'
import path from 'path'
import crypto from 'crypto'
import { fileURLToPath } from 'url'
import { logger } from './logger.js'
import { deleteDocument, deleteDocumentsByPrefix, executeDatabase, readDocument, writeDocument } from './databaseService.js'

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
  createdAt: number
  lastLoginAt: number
  tokenVersion: number
  bannedAt?: number
  bannedReason?: string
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

export async function createOrUpdateUser(email: string): Promise<User> {
  return withLock('users', () => {
    const users = readUsers()
    let user = Object.values(users).find((u) => u.email === email)
    if (user) {
      user.lastLoginAt = Date.now()
      // 递增 tokenVersion，让旧设备的 token 失效（多设备互踢）
      user.tokenVersion = (user.tokenVersion || 0) + 1
    } else {
      user = {
        id: crypto.randomUUID(),
        email,
        createdAt: Date.now(),
        lastLoginAt: Date.now(),
        tokenVersion: 1,
      }
      users[user.id] = user
    }
    writeUsers(users)
    return user
  })
}

// 删除用户及其全部云端数据
export async function deleteUserCascade(userId: string): Promise<void> {
  await withLock('users', () => {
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

export interface LongTermMemory {
  id: string
  content: string
  createdAt: number
  updatedAt: number
  mood?: MoodState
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

interface SkillMemoryState {
  memories: LongTermMemory[]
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

export async function saveLongTermMemories(
  userId: string,
  skillId: string,
  memories: LongTermMemory[],
  sourceAssistantCount: number,
): Promise<void> {
  return withLock(`memories:${userId}`, () => {
    const all = readUserMemories(userId)
    all[skillId] = {
      memories,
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
