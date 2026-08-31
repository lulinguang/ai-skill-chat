import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import { executeDatabase, queryDatabase } from './databaseService.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const logsDir = path.join(__dirname, '..', '..', 'logs')

export function recordMetric(name: string, outcome: 'success' | 'error', durationMs: number): void {
  executeDatabase('INSERT INTO metrics (name, outcome, duration_ms, created_at) VALUES (?, ?, ?, ?)', [name, outcome, Math.max(0, Math.round(durationMs)), Date.now()])
}

export function getRuntimeMetrics(): { requests: number; failures: number; averageLatencyMs: number; chats: number; rollingSummaryFailures: number } {
  const since = Date.now() - 24 * 60 * 60 * 1000
  const row = queryDatabase<{ requests: number; failures: number; averageLatencyMs: number; chats: number; rollingSummaryFailures: number }>(
    "SELECT COUNT(*) AS requests, SUM(CASE WHEN outcome = 'error' THEN 1 ELSE 0 END) AS failures, AVG(duration_ms) AS averageLatencyMs, SUM(CASE WHEN name IN ('chat', 'group-chat') THEN 1 ELSE 0 END) AS chats, SUM(CASE WHEN name = 'rolling-summary' AND outcome = 'error' THEN 1 ELSE 0 END) AS rollingSummaryFailures FROM metrics WHERE created_at >= ?",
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

export function getRecentErrorCount(): number {
  const logPath = path.join(logsDir, `${new Date().toISOString().slice(0, 10)}.log`)
  if (!fs.existsSync(logPath)) return 0
  try {
    return fs.readFileSync(logPath, 'utf-8').split('\n').filter((line) => line.includes(' ERROR ')).length
  } catch {
    return 0
  }
}
