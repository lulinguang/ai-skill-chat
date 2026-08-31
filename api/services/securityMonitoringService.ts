import crypto from 'crypto'
import { executeDatabase, queryDatabase } from './databaseService.js'

const RETENTION_LIMIT = 500
const SENSITIVE_PATH_PATTERN = /(^|\/)\.(?:env|git|ssh|aws)(?:\/|$)|(?:^|\/)(?:wp-admin|phpmyadmin|adminer)(?:\/|$)/i

export interface SecurityEvent {
  id: number
  eventKind: 'security' | 'request_error'
  occurredAt: number
  category: 'authentication' | 'rate_limit' | 'invalid_request' | 'sensitive_path' | 'server_error'
  method: string
  path: string
  statusCode: number
  source: string
  sourceIp: string | null
}

export interface SecurityMonitoringSnapshot {
  securityLast24Hours: number
  requestErrorsLast24Hours: number
  byCategory: Record<SecurityEvent['category'], number>
  securityRecent: SecurityEvent[]
  requestErrorsRecent: SecurityEvent[]
}

function sourceHash(ip: string): string {
  return crypto.createHash('sha256').update(ip).digest('hex').slice(0, 12)
}

function getCategory(path: string, statusCode: number): SecurityEvent['category'] | null {
  if (SENSITIVE_PATH_PATTERN.test(path)) return 'sensitive_path'
  if (statusCode === 429) return 'rate_limit'
  if (statusCode === 401 || statusCode === 403) return 'authentication'
  if (statusCode === 400 || statusCode === 413) return 'invalid_request'
  if (statusCode >= 500) return 'server_error'
  return null
}

function getEventKind(path: string, statusCode: number, category: SecurityEvent['category']): SecurityEvent['eventKind'] {
  if (category === 'sensitive_path' || category === 'rate_limit') return 'security'
  if (category === 'authentication') return 'security'
  return statusCode >= 400 ? 'request_error' : 'security'
}

export function recordSecurityEvent(input: { ip: string; method: string; path: string; statusCode: number }): void {
  const category = getCategory(input.path, input.statusCode)
  if (!category) return
  const eventKind = getEventKind(input.path, input.statusCode, category)
  const occurredAt = Date.now()
  executeDatabase(
    'INSERT INTO security_events (event_kind, occurred_at, category, method, path, status_code, source_hash, source_ip) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    [eventKind, occurredAt, category, input.method.slice(0, 12), input.path.slice(0, 300), input.statusCode, sourceHash(input.ip), input.ip],
  )
  executeDatabase('DELETE FROM security_events WHERE id NOT IN (SELECT id FROM security_events ORDER BY id DESC LIMIT ?)', [RETENTION_LIMIT])
}

export function getSecurityMonitoringSnapshot(): SecurityMonitoringSnapshot {
  const since = Date.now() - 24 * 60 * 60 * 1000
  const categories: SecurityEvent['category'][] = ['authentication', 'rate_limit', 'invalid_request', 'sensitive_path', 'server_error']
  const counts = queryDatabase<{ category: SecurityEvent['category']; eventKind: SecurityEvent['eventKind']; count: number }>(
    'SELECT event_kind AS eventKind, category, COUNT(*) AS count FROM security_events WHERE occurred_at >= ? GROUP BY event_kind, category',
    [since],
  )
  const byCategory = Object.fromEntries(categories.map((category) => [category, 0])) as Record<SecurityEvent['category'], number>
  for (const row of counts) {
    if (row.eventKind === 'security') byCategory[row.category] = Number(row.count || 0)
  }
  const securityLast24Hours = Object.values(byCategory).reduce((sum, count) => sum + count, 0)
  const requestErrorsLast24Hours = Number(queryDatabase<{ count: number }>(
    "SELECT COUNT(*) AS count FROM security_events WHERE event_kind = 'request_error' AND occurred_at >= ?",
    [since],
  )[0]?.count || 0)
  const selectEvents = (eventKind: SecurityEvent['eventKind']) => queryDatabase<SecurityEvent>(
    'SELECT id, event_kind AS eventKind, occurred_at AS occurredAt, category, method, path, status_code AS statusCode, source_hash AS source, source_ip AS sourceIp FROM security_events WHERE event_kind = ? ORDER BY id DESC LIMIT 50',
    [eventKind],
  ).map((event) => ({ ...event, occurredAt: Number(event.occurredAt), statusCode: Number(event.statusCode) }))
  return { securityLast24Hours, requestErrorsLast24Hours, byCategory, securityRecent: selectEvents('security'), requestErrorsRecent: selectEvents('request_error') }
}
