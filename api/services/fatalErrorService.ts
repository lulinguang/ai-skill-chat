/**
 * 致命错误判定
 *
 * 背景：本项目的数据库是 sql.js（WASM 版 SQLite），整个库常驻 WASM 线性内存。
 * 进程长时间运行后 WASM 实例可能损坏，典型报错：
 *   RuntimeError: memory access out of bounds
 *   RuntimeError: table index is out of bounds
 *   RuntimeError: null function or function signature mismatch
 *   RuntimeError: unreachable
 *   Aborted(...)
 *
 * 这类错误**无法在进程内恢复**：sqlite3 的句柄已变成悬空指针，
 * 之后所有数据库读写都会失败，但进程仍存活、数据目录仍可写，
 * 表面上「在线」，实际全功能瘫痪（曾因此瘫了 29 小时无人发现）。
 *
 * 因此约定：识别到这类错误时不要在进程内兜底，而是让它冒泡到
 * api/index.ts 的全局处理器，由那里 process.exit(1)，交给 pm2 用
 * 全新的 WASM 实例拉起 —— 几秒即可恢复。
 */

export const FATAL_DATABASE_ERROR_PATTERNS = [
  'memory access out of bounds',
  'table index is out of bounds',
  'null function or function signature mismatch',
  'RuntimeError: unreachable',
  'Aborted(',
]

export function isFatalDatabaseError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err)
  return FATAL_DATABASE_ERROR_PATTERNS.some((pattern) => msg.includes(pattern))
}
