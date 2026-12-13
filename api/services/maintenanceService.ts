import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import { logger } from './logger.js'
import { pruneOldData, readDocument, vacuumDatabase, writeDocument } from './databaseService.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const logsDir = path.join(__dirname, '..', '..', 'logs')

const MAINTENANCE_INTERVAL_MS = 24 * 60 * 60 * 1000
const VACUUM_INTERVAL_MS = 7 * 24 * 60 * 60 * 1000
const LOG_RETENTION_MS = 30 * 24 * 60 * 60 * 1000
const LAST_VACUUM_KEY = 'maintenance:last-vacuum'
const PRESERVED_LOGS = new Set(['pm2-out.log', 'pm2-error.log'])

let timer: NodeJS.Timeout | null = null

interface LastVacuum {
  at: number
}

/** 清理 30 天前的按天日志文件（pm2 日志交给 logrotate） */
function pruneOldLogFiles(): number {
  let removed = 0
  try {
    const now = Date.now()
    for (const name of fs.readdirSync(logsDir)) {
      if (PRESERVED_LOGS.has(name)) continue
      const fullPath = path.join(logsDir, name)
      try {
        const stat = fs.statSync(fullPath)
        if (!stat.isFile()) continue
        if (now - stat.mtimeMs > LOG_RETENTION_MS) {
          fs.unlinkSync(fullPath)
          removed += 1
        }
      } catch {
        // 单个文件失败不影响整体清理
      }
    }
  } catch (error) {
    logger.warn('日志清理失败', { msg: error instanceof Error ? error.message : String(error) })
  }
  return removed
}

/** 清理过期数据；必要时 VACUUM 回收空间 */
export function runMaintenance(forceVacuum = false): void {
  try {
    const removed = pruneOldData()
    const removedLogs = pruneOldLogFiles()
    logger.info('数据库清理完成', { ...removed, logFiles: removedLogs })
    const lastVacuum = Number(readDocument<LastVacuum>(LAST_VACUUM_KEY, { at: 0 }).at || 0)
    if (forceVacuum || Date.now() - lastVacuum > VACUUM_INTERVAL_MS) {
      vacuumDatabase()
      writeDocument(LAST_VACUUM_KEY, { at: Date.now() })
      logger.info('数据库 VACUUM 完成')
    }
  } catch (error) {
    logger.error('数据库维护失败', { msg: error instanceof Error ? error.message : String(error) })
  }
}

export function startMaintenanceWorker(): void {
  if (timer) return
  // 启动 30 秒后跑一次，之后每 24 小时一次
  setTimeout(() => runMaintenance(), 30_000).unref?.()
  timer = setInterval(() => runMaintenance(), MAINTENANCE_INTERVAL_MS)
  timer.unref?.()
}

export function stopMaintenanceWorker(): void {
  if (timer) {
    clearInterval(timer)
    timer = null
  }
}
