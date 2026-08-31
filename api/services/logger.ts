import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const logsDir = path.join(__dirname, '..', '..', 'logs')
if (!fs.existsSync(logsDir)) {
  fs.mkdirSync(logsDir, { recursive: true })
}

type Level = 'info' | 'warn' | 'error'

function fmt(level: Level, msg: string, meta?: unknown): string {
  const ts = new Date().toISOString()
  const metaStr = meta !== undefined ? ' ' + JSON.stringify(meta) : ''
  return `[${ts}] ${level.toUpperCase()} ${msg}${metaStr}`
}

function logFilePath(): string {
  const day = new Date().toISOString().slice(0, 10)
  return path.join(logsDir, `${day}.log`)
}

function write(level: Level, msg: string, meta?: unknown): void {
  const line = fmt(level, msg, meta)
  // 控制台输出（带颜色简化）
  if (level === 'error') console.error(line)
  else if (level === 'warn') console.warn(line)
  else console.log(line)
  // 落盘（忽略错误避免影响主流程）
  try {
    fs.appendFileSync(logFilePath(), line + '\n', 'utf-8')
  } catch { /* ignore */ }
}

export const logger = {
  info: (msg: string, meta?: unknown) => write('info', msg, meta),
  warn: (msg: string, meta?: unknown) => write('warn', msg, meta),
  error: (msg: string, meta?: unknown) => write('error', msg, meta),
}
