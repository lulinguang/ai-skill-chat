import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import initSqlJs, { type Database } from 'sql.js'
import { logger } from './logger.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const dataDir = path.join(__dirname, '..', '..', 'data')
const databasePath = path.join(dataDir, 'app.sqlite')
const backupsDir = path.join(dataDir, 'backups')
const backupRetention = 14

let database: Database | null = null
let saveTimer: NodeJS.Timeout | null = null
let saveAttempts = 0
// 脏标记：没有写入就不导出，避免空转把 14MB 全库写一遍
let dirty = false
type SqlParameter = number | string | Uint8Array | null

function requireDatabase(): Database {
  if (!database) throw new Error('数据库尚未初始化')
  return database
}

function saveDatabase(): boolean {
  const current = requireDatabase()
  if (!dirty) return true
  const tmpPath = `${databasePath}.${process.pid}.${Date.now()}.tmp`
  try {
    fs.writeFileSync(tmpPath, Buffer.from(current.export()))
    fs.renameSync(tmpPath, databasePath)
    saveAttempts = 0
    dirty = false
    return true
  } catch (error) {
    try {
      if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath)
    } catch {}
    logger.error('Database save failed', { msg: error instanceof Error ? error.message : String(error) })
    return false
  }
}

function scheduleSave(delay = 500): void {
  dirty = true
  if (saveTimer) return
  saveTimer = setTimeout(() => {
    saveTimer = null
    if (!saveDatabase()) {
      saveAttempts += 1
      scheduleSave(Math.min(1000 * 2 ** Math.min(saveAttempts, 5), 30000))
    }
  }, delay)
}

export async function initializeDatabase(): Promise<void> {
  fs.mkdirSync(dataDir, { recursive: true })
  const SQL = await initSqlJs({ locateFile: (file) => path.join(__dirname, '..', '..', 'node_modules', 'sql.js', 'dist', file) })
  database = fs.existsSync(databasePath) ? new SQL.Database(fs.readFileSync(databasePath)) : new SQL.Database()
  database.run(`
    CREATE TABLE IF NOT EXISTS documents (
      key TEXT PRIMARY KEY,
      content TEXT NOT NULL,
      updated_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS jobs (
      id TEXT PRIMARY KEY,
      type TEXT NOT NULL,
      payload TEXT NOT NULL,
      status TEXT NOT NULL,
      attempts INTEGER NOT NULL DEFAULT 0,
      run_after INTEGER NOT NULL,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      last_error TEXT
    );
    CREATE INDEX IF NOT EXISTS jobs_ready_idx ON jobs(status, run_after);
    CREATE TABLE IF NOT EXISTS metrics (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      outcome TEXT NOT NULL,
      duration_ms INTEGER NOT NULL,
      created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS metrics_created_idx ON metrics(created_at);
    CREATE TABLE IF NOT EXISTS feedback (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      user_email TEXT NOT NULL,
      category TEXT NOT NULL,
      content TEXT NOT NULL,
      status TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS feedback_status_created_idx ON feedback(status, created_at DESC);
    CREATE TABLE IF NOT EXISTS security_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      event_kind TEXT NOT NULL DEFAULT 'security',
      occurred_at INTEGER NOT NULL,
      category TEXT NOT NULL,
      method TEXT NOT NULL,
      path TEXT NOT NULL,
      status_code INTEGER NOT NULL,
      source_hash TEXT NOT NULL,
      source_ip TEXT
    );
    CREATE INDEX IF NOT EXISTS security_events_occurred_idx ON security_events(occurred_at DESC);
    CREATE TABLE IF NOT EXISTS user_endpoint_audits (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id TEXT NOT NULL,
      action TEXT NOT NULL,
      base_url TEXT NOT NULL,
      masked_key TEXT NOT NULL,
      reason TEXT,
      result TEXT,
      created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS user_endpoint_audits_created_idx ON user_endpoint_audits(created_at DESC);
    CREATE INDEX IF NOT EXISTS user_endpoint_audits_user_idx ON user_endpoint_audits(user_id, created_at DESC);
    CREATE TABLE IF NOT EXISTS admin_login_audits (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      event TEXT NOT NULL,
      email TEXT,
      source_ip TEXT,
      source TEXT,
      created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS admin_login_audits_created_idx ON admin_login_audits(created_at DESC);
    CREATE TABLE IF NOT EXISTS forum_posts (
      id TEXT PRIMARY KEY,
      share_code TEXT UNIQUE,
      author_id TEXT NOT NULL,
      title TEXT NOT NULL,
      description TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'character',
      prompt_license TEXT,
      system_prompt TEXT NOT NULL,
      personality TEXT,
      background TEXT,
      speaking_style TEXT,
      relationship TEXT,
      status TEXT NOT NULL DEFAULT 'pending',
      reject_reason TEXT,
      like_count INTEGER NOT NULL DEFAULT 0,
      view_count INTEGER NOT NULL DEFAULT 0,
      comment_count INTEGER NOT NULL DEFAULT 0,
      import_count INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      reviewed_at INTEGER
    );
    CREATE INDEX IF NOT EXISTS forum_posts_status_rank_idx ON forum_posts(status, import_count DESC, like_count DESC, created_at DESC);
    CREATE TABLE IF NOT EXISTS forum_likes (
      post_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      PRIMARY KEY (post_id, user_id)
    );
    CREATE TABLE IF NOT EXISTS forum_comments (
      id TEXT PRIMARY KEY,
      post_id TEXT NOT NULL,
      author_id TEXT NOT NULL,
      content TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'published',
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS forum_comments_post_idx ON forum_comments(post_id, created_at DESC);
    CREATE TABLE IF NOT EXISTS forum_imports (
      post_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      PRIMARY KEY (post_id, user_id)
    );
    CREATE TABLE IF NOT EXISTS forum_reports (
      id TEXT PRIMARY KEY,
      post_id TEXT NOT NULL,
      reporter_id TEXT NOT NULL,
      reason TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      resolution_note TEXT,
      created_at INTEGER NOT NULL,
      reviewed_at INTEGER
    );
    CREATE UNIQUE INDEX IF NOT EXISTS forum_reports_once_idx ON forum_reports(post_id, reporter_id);
    CREATE INDEX IF NOT EXISTS forum_reports_status_idx ON forum_reports(status, created_at DESC);
  `)
  try {
    database.run("ALTER TABLE security_events ADD COLUMN event_kind TEXT NOT NULL DEFAULT 'security'")
  } catch {}
  try {
    database.run('ALTER TABLE security_events ADD COLUMN source_ip TEXT')
  } catch {}
  try {
    database.run('ALTER TABLE forum_posts ADD COLUMN prompt_license TEXT')
  } catch {}
  try {
    database.run('ALTER TABLE forum_posts ADD COLUMN view_count INTEGER NOT NULL DEFAULT 0')
  } catch {}
  // metrics 聚合：每行代表一个时间桶，count 为该桶内实际请求数
  try {
    database.run('ALTER TABLE metrics ADD COLUMN count INTEGER NOT NULL DEFAULT 1')
  } catch {}
  // 论坛第一版曾把 share_code 设为 NOT NULL；普通帖子不生成角色码，需兼容已有库。
  try {
    const columns = database.exec('PRAGMA table_info(forum_posts)')[0]
    const shareCode = columns?.values.find((row) => row[1] === 'share_code')
    if (shareCode && Number(shareCode[3]) === 1) {
      database.run('ALTER TABLE forum_posts RENAME TO forum_posts_legacy')
      database.run(`
        CREATE TABLE forum_posts (
          id TEXT PRIMARY KEY,
          share_code TEXT UNIQUE,
          author_id TEXT NOT NULL,
          title TEXT NOT NULL,
          description TEXT NOT NULL,
          category TEXT NOT NULL DEFAULT 'character',
          prompt_license TEXT,
          system_prompt TEXT NOT NULL,
          personality TEXT,
          background TEXT,
          speaking_style TEXT,
          relationship TEXT,
          status TEXT NOT NULL DEFAULT 'pending',
          reject_reason TEXT,
          like_count INTEGER NOT NULL DEFAULT 0,
          comment_count INTEGER NOT NULL DEFAULT 0,
          import_count INTEGER NOT NULL DEFAULT 0,
          created_at INTEGER NOT NULL,
          updated_at INTEGER NOT NULL,
          reviewed_at INTEGER
        );
      `)
      database.run('INSERT INTO forum_posts SELECT id, share_code, author_id, title, description, category, NULL, system_prompt, personality, background, speaking_style, relationship, status, reject_reason, like_count, comment_count, import_count, created_at, updated_at, reviewed_at FROM forum_posts_legacy')
      database.run('DROP TABLE forum_posts_legacy')
      database.run('CREATE INDEX IF NOT EXISTS forum_posts_status_rank_idx ON forum_posts(status, import_count DESC, like_count DESC, created_at DESC)')
    }
  } catch (error) {
    logger.error('Forum schema migration failed', { msg: error instanceof Error ? error.message : String(error) })
    throw error
  }
  database.run("UPDATE jobs SET status = 'queued', updated_at = ? WHERE status = 'running'", [Date.now()])
  if (!saveDatabase()) scheduleSave()
  logger.info('SQLite database ready', { path: databasePath })
}

export function readDocument<T>(key: string, fallback: T, legacyPath?: string): T {
  const row = requireDatabase().exec('SELECT content FROM documents WHERE key = ?', [key])[0]
  if (row?.values[0]?.[0] && typeof row.values[0][0] === 'string') {
    try {
      return JSON.parse(row.values[0][0]) as T
    } catch {
      logger.error('Database document parse failed', { key })
      return fallback
    }
  }
  if (!legacyPath || !fs.existsSync(legacyPath)) return fallback
  try {
    const data = JSON.parse(fs.readFileSync(legacyPath, 'utf-8')) as T
    writeDocument(key, data)
    return data
  } catch (error) {
    logger.error('Legacy JSON import failed', { key, msg: error instanceof Error ? error.message : String(error) })
    return fallback
  }
}

export function writeDocument(key: string, data: unknown): void {
  const now = Date.now()
  requireDatabase().run('INSERT OR REPLACE INTO documents (key, content, updated_at) VALUES (?, ?, ?)', [key, JSON.stringify(data), now])
  scheduleSave()
}

export function deleteDocument(key: string): void {
  requireDatabase().run('DELETE FROM documents WHERE key = ?', [key])
  scheduleSave()
}

export function deleteDocumentsByPrefix(prefix: string): void {
  requireDatabase().run("DELETE FROM documents WHERE key LIKE ? ESCAPE '\\'", [`${prefix.replace(/[%_\\]/g, '\\$&')}%`])
  scheduleSave()
}

export function executeDatabase(sql: string, params: SqlParameter[] = []): void {
  requireDatabase().run(sql, params)
  scheduleSave()
}

export function queryDatabase<T>(sql: string, params: SqlParameter[] = []): T[] {
  const result = requireDatabase().exec(sql, params)[0]
  if (!result) return []
  return result.values.map((values) => Object.fromEntries(result.columns.map((column, index) => [column, values[index]])) as T)
}

export function flushDatabase(): void {
  if (saveTimer) {
    clearTimeout(saveTimer)
    saveTimer = null
  }
  if (!saveDatabase()) scheduleSave()
}

// ===== 数据保留与空间回收 =====
const METRICS_RETENTION_MS = 14 * 24 * 60 * 60 * 1000
const JOBS_RETENTION_MS = 7 * 24 * 60 * 60 * 1000
const SECURITY_EVENTS_RETENTION_MS = 30 * 24 * 60 * 60 * 1000

export interface PruneResult {
  metrics: number
  jobs: number
  securityEvents: number
}

function countRows(sql: string, params: SqlParameter[] = []): number {
  return Number(queryDatabase<{ count: number }>(sql, params)[0]?.count || 0)
}

/** 删除过期数据（metrics / 已完成的 jobs / 旧安全事件），返回各表删除行数 */
export function pruneOldData(): PruneResult {
  const now = Date.now()
  const metricsBefore = countRows('SELECT COUNT(*) AS count FROM metrics')
  const jobsBefore = countRows("SELECT COUNT(*) AS count FROM jobs WHERE status IN ('completed', 'failed')")
  const securityBefore = countRows('SELECT COUNT(*) AS count FROM security_events')
  executeDatabase('DELETE FROM metrics WHERE created_at < ?', [now - METRICS_RETENTION_MS])
  executeDatabase("DELETE FROM jobs WHERE status IN ('completed', 'failed') AND created_at < ?", [now - JOBS_RETENTION_MS])
  executeDatabase('DELETE FROM security_events WHERE occurred_at < ?', [now - SECURITY_EVENTS_RETENTION_MS])
  return {
    metrics: metricsBefore - countRows('SELECT COUNT(*) AS count FROM metrics'),
    jobs: jobsBefore - countRows("SELECT COUNT(*) AS count FROM jobs WHERE status IN ('completed', 'failed')"),
    securityEvents: securityBefore - countRows('SELECT COUNT(*) AS count FROM security_events'),
  }
}

/** 回收空闲页并把文件写回磁盘（sql.js 需要显式 VACUUM） */
export function vacuumDatabase(): void {
  requireDatabase().run('VACUUM')
  dirty = true
  flushDatabase()
}

export interface DatabaseBackupStatus {
  lastBackupAt: number | null
  backupCount: number
  databaseBytes: number
}

function getBackupFiles(): fs.Dirent[] {
  if (!fs.existsSync(backupsDir)) return []
  return fs.readdirSync(backupsDir, { withFileTypes: true })
    .filter((entry) => entry.isFile() && /^app-\d{8}-\d{6}\.sqlite$/.test(entry.name))
    .sort((left, right) => right.name.localeCompare(left.name))
}

export function getDatabaseBackupStatus(): DatabaseBackupStatus {
  const backups = getBackupFiles()
  const newest = backups[0]
  const newestPath = newest ? path.join(backupsDir, newest.name) : ''
  return {
    lastBackupAt: newest ? fs.statSync(newestPath).mtimeMs : null,
    backupCount: backups.length,
    databaseBytes: fs.existsSync(databasePath) ? fs.statSync(databasePath).size : 0,
  }
}

export function createDatabaseBackup(): DatabaseBackupStatus {
  flushDatabase()
  fs.mkdirSync(backupsDir, { recursive: true })
  const timestamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, '').replace('T', '-')
  const targetPath = path.join(backupsDir, `app-${timestamp}.sqlite`)
  fs.copyFileSync(databasePath, targetPath, fs.constants.COPYFILE_EXCL)
  const backups = getBackupFiles()
  for (const stale of backups.slice(backupRetention)) {
    fs.unlinkSync(path.join(backupsDir, stale.name))
  }
  logger.info('Database backup created', { path: targetPath })
  return getDatabaseBackupStatus()
}
