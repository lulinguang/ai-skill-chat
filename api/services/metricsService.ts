import { executeDatabase, queryDatabase } from './databaseService.js'

// 同一 (name, outcome) 在内存里累加，定期合并成一行写库。
// 这样每个 API 请求不再单独 INSERT + 触发全库落盘。
const FLUSH_INTERVAL_MS = 30_000

interface MetricBucket {
  name: string
  outcome: 'success' | 'error'
  count: number
  durationSum: number
}

const buckets = new Map<string, MetricBucket>()
let flushTimer: NodeJS.Timeout | null = null

export function recordMetric(name: string, outcome: 'success' | 'error', durationMs: number): void {
  const key = `${name}|${outcome}`
  const duration = Math.max(0, Math.round(Number.isFinite(durationMs) ? durationMs : 0))
  const existing = buckets.get(key)
  if (existing) {
    existing.count += 1
    existing.durationSum += duration
  } else {
    buckets.set(key, { name, outcome, count: 1, durationSum: duration })
  }
  if (!flushTimer) {
    flushTimer = setTimeout(() => {
      flushTimer = null
      flushMetrics()
    }, FLUSH_INTERVAL_MS)
    flushTimer.unref?.()
  }
}

/** 把内存里的计数写入数据库（定时、查询前、进程退出前调用） */
export function flushMetrics(): void {
  if (flushTimer) {
    clearTimeout(flushTimer)
    flushTimer = null
  }
  if (buckets.size === 0) return
  const rows = [...buckets.values()]
  buckets.clear()
  const now = Date.now()
  for (const row of rows) {
    const averageDuration = Math.round(row.durationSum / row.count)
    executeDatabase(
      'INSERT INTO metrics (name, outcome, duration_ms, count, created_at) VALUES (?, ?, ?, ?, ?)',
      [row.name, row.outcome, averageDuration, row.count, now],
    )
  }
}

export interface RuntimeMetrics {
  requests: number
  failures: number
  averageLatencyMs: number
  chats: number
  rollingSummaryFailures: number
}

export function getRuntimeMetrics(): RuntimeMetrics {
  flushMetrics()
  const since = Date.now() - 24 * 60 * 60 * 1000
  const row = queryDatabase<{
    requests: number
    failures: number
    averageLatencyMs: number
    chats: number
    rollingSummaryFailures: number
  }>(
    "SELECT SUM(count) AS requests, SUM(CASE WHEN outcome = 'error' THEN count ELSE 0 END) AS failures, SUM(duration_ms * count) / MAX(SUM(count), 1) AS averageLatencyMs, SUM(CASE WHEN name IN ('chat', 'group-chat') THEN count ELSE 0 END) AS chats, SUM(CASE WHEN name = 'rolling-summary' AND outcome = 'error' THEN count ELSE 0 END) AS rollingSummaryFailures FROM metrics WHERE created_at >= ?",
    [since],
  )[0]
  return {
    requests: Number(row?.requests || 0),
    failures: Number(row?.failures || 0),
    averageLatencyMs: Math.round(Number(row?.averageLatencyMs || 0)),
    chats: Number(row?.chats || 0),
    rollingSummaryFailures: Number(row?.rollingSummaryFailures || 0),
  }
}

/** 最近 24 小时的错误数（不再读整份日志文件） */
export function getRecentErrorCount(): number {
  flushMetrics()
  const since = Date.now() - 24 * 60 * 60 * 1000
  const row = queryDatabase<{ count: number }>("SELECT SUM(count) AS count FROM metrics WHERE outcome = 'error' AND created_at >= ?", [since])[0]
  return Number(row?.count || 0)
}
