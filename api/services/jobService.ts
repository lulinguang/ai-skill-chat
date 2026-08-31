import crypto from 'crypto'
import { executeDatabase, queryDatabase } from './databaseService.js'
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

async function runNextJob(): Promise<void> {
  if (running) return
  const job = queryDatabase<JobRow>(
    "SELECT id, type, payload, attempts FROM jobs WHERE status = 'queued' AND run_after <= ? ORDER BY created_at LIMIT 1",
    [Date.now()],
  )[0]
  if (!job) return
  const handler = handlers.get(job.type)
  if (!handler) {
    executeDatabase("UPDATE jobs SET status = 'failed', last_error = ?, updated_at = ? WHERE id = ?", ['没有对应任务处理器', Date.now(), job.id])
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
    executeDatabase(
      'UPDATE jobs SET status = ?, run_after = ?, updated_at = ?, last_error = ? WHERE id = ?',
      [retry ? 'queued' : 'failed', Date.now() + attempts * 30_000, Date.now(), error instanceof Error ? error.message.slice(0, 300) : String(error).slice(0, 300), job.id],
    )
    logger.error('Background job failed', { type: job.type, attempts, msg: error instanceof Error ? error.message : String(error) })
  } finally {
    running = false
  }
}

export function startJobWorker(): void {
  if (worker) return
  worker = setInterval(() => void runNextJob(), 1_000)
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
