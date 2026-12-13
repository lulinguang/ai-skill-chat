import crypto from 'crypto'
import { executeDatabase, queryDatabase } from './databaseService.js'
import { isFatalDatabaseError } from './fatalErrorService.js'
import { logger } from './logger.js'

type JobHandler = (payload: Record<string, string>) => Promise<void>

interface JobRow {
  id: string
  type: string
  payload: string
  attempts: number
}

const handlers = new Map<string, JobHandler>()
let worker: NodeJS.Timeout | null = null
let running = false

export function registerJobHandler(type: string, handler: JobHandler): void {
  handlers.set(type, handler)
}

export function enqueueUniqueJob(type: string, payload: Record<string, string>, delayMs = 0): void {
  const now = Date.now()
  const content = JSON.stringify(payload)
  const existing = queryDatabase<{ id: string }>(
    "SELECT id FROM jobs WHERE type = ? AND payload = ? AND status IN ('queued', 'running') LIMIT 1",
    [type, content],
  )[0]
  if (existing) return
  executeDatabase(
    'INSERT INTO jobs (id, type, payload, status, attempts, run_after, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    [crypto.randomUUID(), type, content, 'queued', 0, now + delayMs, now, now],
  )
}

const WORKER_INTERVAL_NORMAL = 1_000
const WORKER_INTERVAL_DEGRADED = 30_000

// 连续查库失败计数：数据库不可用时避免每秒刷屏（曾因此 29 小时刷出 10 万条日志）
let consecutiveDatabaseFailures = 0

function rescheduleWorker(intervalMs: number): void {
  if (!worker) return
  clearInterval(worker)
  worker = setInterval(() => void runNextJob(), intervalMs)
}

function noteJobWorkerSuccess(): void {
  if (consecutiveDatabaseFailures === 0) return
  consecutiveDatabaseFailures = 0
  rescheduleWorker(WORKER_INTERVAL_NORMAL)
}

async function runNextJob(): Promise<void> {
  if (running) return
  try {
    const job = queryDatabase<JobRow>(
      "SELECT id, type, payload, attempts FROM jobs WHERE status = 'queued' AND run_after <= ? ORDER BY created_at LIMIT 1",
      [Date.now()],
    )[0]
    if (!job) {
      noteJobWorkerSuccess()
      return
    }
    const handler = handlers.get(job.type)
    if (!handler) {
      executeDatabase("UPDATE jobs SET status = 'failed', last_error = ?, updated_at = ? WHERE id = ?", ['没有对应任务处理器', Date.now(), job.id])
      noteJobWorkerSuccess()
      return
    }
    running = true
    executeDatabase("UPDATE jobs SET status = 'running', attempts = attempts + 1, updated_at = ? WHERE id = ?", [Date.now(), job.id])
    try {
      const payload = JSON.parse(job.payload) as Record<string, string>
      await handler(payload)
      executeDatabase("UPDATE jobs SET status = 'completed', updated_at = ? WHERE id = ?", [Date.now(), job.id])
    } catch (error) {
      const attempts = job.attempts + 1
      const retry = attempts < 3
      // 注意：这里若数据库本身不可用，executeDatabase 会抛到外层 catch
      executeDatabase(
        'UPDATE jobs SET status = ?, run_after = ?, updated_at = ?, last_error = ? WHERE id = ?',
        [retry ? 'queued' : 'failed', Date.now() + attempts * 30_000, Date.now(), error instanceof Error ? error.message.slice(0, 300) : String(error).slice(0, 300), job.id],
      )
      logger.error('Background job failed', { type: job.type, attempts, msg: error instanceof Error ? error.message : String(error) })
    } finally {
      running = false
    }
    noteJobWorkerSuccess()
  } catch (error) {
    // 数据库引擎致命错误（WASM 实例损坏）无法在进程内恢复：
    // 直接抛给全局处理器，由它退出进程交给 pm2 用全新实例拉起。
    // 这样即使没有外部请求，也能在几秒内自愈。
    if (isFatalDatabaseError(error)) throw error

    // 其他情况（数据库暂时不可用等）：不让每秒一次的轮询刷爆日志，并自动降频
    consecutiveDatabaseFailures += 1
    if (consecutiveDatabaseFailures <= 3 || consecutiveDatabaseFailures % 60 === 0) {
      logger.error('Job worker database access failed', {
        msg: error instanceof Error ? error.message : String(error),
        consecutiveFailures: consecutiveDatabaseFailures,
      })
    }
    // 连续失败达到阈值就降频，减少无谓消耗，等数据库恢复后自动升回
    if (consecutiveDatabaseFailures === 5) {
      logger.error('Job worker degraded: 数据库连续不可用，轮询间隔降为 30s')
      rescheduleWorker(WORKER_INTERVAL_DEGRADED)
    }
  }
}

export function startJobWorker(): void {
  if (worker) return
  consecutiveDatabaseFailures = 0
  worker = setInterval(() => void runNextJob(), WORKER_INTERVAL_NORMAL)
  void runNextJob()
}

export function stopJobWorker(): void {
  if (!worker) return
  clearInterval(worker)
  worker = null
}

export function getJobStats(): { queued: number; failed: number } {
  const rows = queryDatabase<{ status: string; count: number }>("SELECT status, COUNT(*) AS count FROM jobs WHERE status IN ('queued', 'failed') GROUP BY status")
  return { queued: Number(rows.find((row) => row.status === 'queued')?.count || 0), failed: Number(rows.find((row) => row.status === 'failed')?.count || 0) }
}

export function isJobWorkerRunning(): boolean {
  return worker !== null
}
