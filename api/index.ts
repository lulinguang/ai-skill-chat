import express from 'express'
import cors from 'cors'
import compression from 'compression'
import helmet from 'helmet'
import rateLimit, { ipKeyGenerator } from 'express-rate-limit'
import dotenv from 'dotenv'
import path from 'path'
import fs from 'fs'
import { fileURLToPath } from 'url'
import { chatRouter } from './routes/chat.js'
import { adminRouter } from './routes/admin.js'
import { authRouter } from './routes/auth.js'
import { conversationsRouter } from './routes/conversations.js'
import { memoriesRouter } from './routes/memories.js'
import { relationshipRouter } from './routes/relationship.js'
import { customSkillsRouter } from './routes/customSkills.js'
import { proactiveRouter } from './routes/proactive.js'
import { groupsRouter } from './routes/groups.js'
import { ttsRouter } from './routes/tts.js'
import { privacyRouter } from './routes/privacy.js'
import { feedbackRouter } from './routes/feedback.js'
import { userEndpointRouter } from './routes/userEndpoint.js'
import { forumRouter } from './routes/forum.js'
import { getOrCreateInitialPassword } from './services/aiService.js'
import { logger } from './services/logger.js'
import { createDatabaseBackup, flushDatabase, initializeDatabase } from './services/databaseService.js'
import { enqueueUniqueJob, registerJobHandler, startJobWorker, stopJobWorker } from './services/jobService.js'
import { recordMetric } from './services/metricsService.js'
import { recordSecurityEvent } from './services/securityMonitoringService.js'

dotenv.config()

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const app = express()
const PORT = parseInt(process.env.PORT || '3000', 10)

app.set('trust proxy', 1)

app.use(compression({
  level: 6,
  threshold: 512,
  // SSE 流式响应不压缩，避免缓冲导致 chunk 不实时到达客户端
  filter: (req, res) => {
    const ct = res.getHeader('Content-Type')
    if (typeof ct === 'string' && ct.includes('text/event-stream')) return false
    return compression.filter(req, res)
  },
}))

app.use(helmet({
  // 项目大量使用内联样式和内联脚本（SW 注册），精细配置 CSP 风险高、收益低，保持关闭
  contentSecurityPolicy: false,
  crossOriginEmbedderPolicy: false,
  crossOriginOpenerPolicy: false,
  originAgentCluster: false,
}))

const allowedCorsOrigins = new Set([
  'https://chat.llgaichat.online',
  'http://localhost:5173',
  'http://127.0.0.1:5173',
])

app.use(cors({
  origin(origin, callback) {
    callback(null, !origin || allowedCorsOrigins.has(origin))
  },
  methods: ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE'],
  allowedHeaders: ['Authorization', 'Content-Type'],
  maxAge: 86400,
}))

app.use('/api/chat/stream', express.json({ limit: '384kb' }))
app.use(express.json({ limit: '16kb' }))

const globalLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 500,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: '请求过于频繁，请15分钟后再试' },
})

const apiLimiter = rateLimit({
  windowMs: 1 * 60 * 1000,
  max: 40,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'API 请求过于频繁，请稍后再试' },
  skipSuccessfulRequests: false,
})

const adminLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: '设置请求过于频繁' },
})

const authSendCodeLimiter = rateLimit({
  windowMs: 1 * 60 * 1000,
  max: 3,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: '验证码请求过于频繁，请稍后再试' },
  // 同时按 IP + 邮箱计数，防止单一邮箱被刷 + 单一 IP 刷不同邮箱
  keyGenerator: (req) => {
    const email = (req.body && typeof req.body === 'object' && (req.body as any).email) || ''
    return `${ipKeyGenerator(req.ip || '0.0.0.0')}::${String(email).toLowerCase().trim()}`
  },
})

// 按邮箱维度的限频（同一邮箱每小时最多 5 次）
const emailSendCodeLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 5,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: '该邮箱请求验证码过于频繁，请稍后再试' },
  keyGenerator: (req) => {
    const email = (req.body && typeof req.body === 'object' && (req.body as any).email) || ''
    return `email::${String(email).toLowerCase().trim()}`
  },
})

const authVerifyLimiter = rateLimit({
  windowMs: 1 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: '验证请求过于频繁，请稍后再试' },
})

app.use('/api', (req, res, next) => {
  const startedAt = Date.now()
  res.once('finish', () => {
    const name = req.path.startsWith('/chat') ? 'chat' : req.path.startsWith('/groups') ? 'group-chat' : 'api'
    recordMetric(name, res.statusCode >= 400 ? 'error' : 'success', Date.now() - startedAt)
    recordSecurityEvent({ ip: req.ip || req.socket.remoteAddress || '0.0.0.0', method: req.method, path: req.path, statusCode: res.statusCode })
  })
  next()
})

app.use(globalLimiter)

app.use('/api/chat', apiLimiter)
app.use('/api/proactive', apiLimiter)
app.use('/api/groups', apiLimiter)
app.use('/api/tts', apiLimiter)
app.use('/api/feedback', apiLimiter)
app.use('/api/admin/login', adminLimiter)
app.use('/api/set-key', adminLimiter)
app.use('/api/save-config', adminLimiter)
app.use('/api/moderation', adminLimiter)
app.use('/api/users', adminLimiter)
app.use('/api/tts/config', adminLimiter)
app.use('/api/tts/toggle', adminLimiter)
app.use('/api/tts/save-config', adminLimiter)
app.use('/api/auth/send-code', authSendCodeLimiter)
app.use('/api/auth/send-code', emailSendCodeLimiter)
app.use('/api/auth/verify', authVerifyLimiter)
app.use('/api/user-endpoint', apiLimiter)
app.use('/api/forum', apiLimiter)
app.use('/api/admin/user-endpoints', adminLimiter)
app.use('/api/admin/forum', adminLimiter)

app.use('/api', authRouter)
app.use('/api', conversationsRouter)
app.use('/api', memoriesRouter)
app.use('/api', relationshipRouter)
app.use('/api', customSkillsRouter)
app.use('/api', chatRouter)
app.use('/api', proactiveRouter)
app.use('/api', groupsRouter)
app.use('/api', ttsRouter)
app.use('/api', privacyRouter)
app.use('/api', feedbackRouter)
app.use('/api', userEndpointRouter)
app.use('/api', forumRouter)
app.use('/api', adminRouter)

app.get('/api/health', (_req, res) => {
  // 健康检查：进程存活 + 数据目录可写
  let dataWritable = false
  try {
    const probe = path.join(__dirname, '..', 'data', '.health-probe')
    fs.writeFileSync(probe, '1', 'utf-8')
    fs.unlinkSync(probe)
    dataWritable = true
  } catch { /* ignore */ }
  res.setHeader('Cache-Control', 'no-store')
  res.json({
    status: dataWritable ? 'ok' : 'degraded',
    dataWritable,
    uptime: Math.floor(process.uptime()),
    timestamp: Date.now(),
  })
})

app.get('/api/announcements', (_req, res) => {
  try {
    const raw = fs.readFileSync(path.join(__dirname, '..', 'announcements.json'), 'utf-8')
    const all = JSON.parse(raw)
    const active = all.filter((a: any) => a.enabled !== false)
    res.json(active)
  } catch {
    res.json([])
  }
})

app.use((error: unknown, _req: express.Request, res: express.Response, next: express.NextFunction) => {
  if (error instanceof SyntaxError && 'body' in error) {
    res.status(400).json({ error: '请求内容格式无效' })
    return
  }
  next(error)
})

const distPath = path.join(__dirname, '..', 'dist-release')

// Serve promo landing page at root
app.get('/', (_req, res) => {
  res.setHeader('Cache-Control', 'no-cache')
  res.sendFile(path.join(distPath, 'promo.html'))
})

app.get('/tos', (_req, res) => {
  res.setHeader('Cache-Control', 'public, max-age=86400')
  res.sendFile(path.join(distPath, 'tos.html'))
})

app.get('/recruit', (_req, res) => {
  res.setHeader('Cache-Control', 'no-cache')
  res.sendFile(path.join(distPath, 'recruit.html'))
})

app.get('/privacy', (_req, res) => {
  res.setHeader('Cache-Control', 'public, max-age=86400')
  res.sendFile(path.join(distPath, 'privacy.html'))
})

app.get(/\.(js|css)$/, (req, res, next) => {
  const filePath = path.join(distPath, req.path)
  const gzPath = filePath + '.gz'
  if (fs.existsSync(gzPath) && (req.headers['accept-encoding'] || '').includes('gzip')) {
    res.setHeader('Content-Encoding', 'gzip')
    res.setHeader('Content-Type', req.path.endsWith('.js') ? 'application/javascript' : 'text/css')
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable')
    fs.createReadStream(gzPath).pipe(res)
    return
  }
  next()
})

app.use((req, res, next) => {
  if (req.path.split('/').some((segment) => segment.startsWith('.') && segment !== '.well-known')) {
    res.status(404).type('text/plain').send('Not Found')
    return
  }
  next()
})

app.use(express.static(distPath, {
  setHeaders(res, filePath) {
    if (filePath.endsWith('.html')) {
      res.setHeader('Cache-Control', 'no-cache')
    } else if (filePath.match(/\.(js|css|woff2?|ttf|svg)$/)) {
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable')
    }
  },
}))

// 未定义的 /api/* 路由返回 JSON，避免前端 fetch 解析 HTML 失败
app.use('/api', (_req, res) => {
  res.status(404).json({ error: '接口不存在' })
})

app.get('/assets/*', (req, res) => {
  res.status(404).type('text/plain').send(`静态资源不存在: ${req.path}`)
})

app.get('*', (_req, res) => {
  res.setHeader('Cache-Control', 'no-cache')
  res.sendFile(path.join(distPath, 'index.html'))
})

async function startServer() {
  await initializeDatabase()
  registerJobHandler('database-backup', async () => { createDatabaseBackup() })
  startJobWorker()
  enqueueUniqueJob('database-backup', {}, 60_000)
  setInterval(() => enqueueUniqueJob('database-backup', {}, 24 * 60 * 60 * 1000), 24 * 60 * 60 * 1000).unref()
  const server = app.listen(PORT, '0.0.0.0', () => {
  console.log(`Server running on http://localhost:${PORT}`)
  console.log(`Also accessible via http://0.0.0.0:${PORT}`)
  
  const initialPw = getOrCreateInitialPassword()
  if (initialPw) {
    console.log('')
    console.log('========================================')
    console.log(`  Admin password: ${initialPw}`)
    console.log('  Save this password to manage API settings')
    console.log('========================================')
    console.log('')
  }
  })

// 流式 AI 回复可能持续 45s+，给足超时余量
  server.timeout = 120_000
  server.headersTimeout = 125_000
  server.keepAliveTimeout = 121_000

process.on('uncaughtException', (err) => {
  logger.error('Uncaught exception', { msg: err.message, stack: err.stack })
  // EADDRINUSE（端口占用）必须退出，否则会反复失败
  // 其他异常仅记录日志，不退出（无 pm2 守护，退出=服务中断，比继续运行更糟）
  if (err.message.includes('EADDRINUSE')) process.exit(1)
})

process.on('unhandledRejection', (reason) => {
  logger.error('Unhandled rejection', { reason: String(reason) })
})

  function shutdown(signal: string) {
  console.log(`\n${signal} received, shutting down gracefully...`)
    stopJobWorker()
    flushDatabase()
    server.close(() => {
    console.log('Server closed')
    process.exit(0)
  })
  // AI 流式请求最长 45s，给 60s 余量让进行中的对话自然结束，避免重启打断用户
  setTimeout(() => {
    console.error('Forced shutdown after timeout')
    process.exit(1)
  }, 60000)
  }

  process.on('SIGTERM', () => shutdown('SIGTERM'))
  process.on('SIGINT', () => shutdown('SIGINT'))
}

void startServer().catch((error) => {
  logger.error('Server startup failed', { msg: error instanceof Error ? error.message : String(error) })
  process.exit(1)
})
