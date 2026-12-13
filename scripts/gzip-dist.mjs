import { createReadStream, createWriteStream, readdirSync, statSync } from 'fs'
import { join, extname, relative } from 'path'
import { createGzip } from 'zlib'
import { pipeline } from 'stream/promises'

const distDir = join(process.cwd(), 'dist-release')
const exts = ['.js', '.css', '.html', '.svg', '.json']
const MIN_SIZE = 512

// 说明（2026-09-29 修复）：
// 原实现中 walk() 调用 gzipFile() 但没有 await，且 main 流程立即打印 "Done."
// 并结束进程 —— pipeline 是异步的，进程退出时部分流还没写完，
// 会偶发产生 0 字节或被截断的 .gz 文件。
// nginx 开了 gzip_static，一旦拿到这种坏文件就会向浏览器返回空资源。
// 现在改为收集全部任务后统一 await，并在写完后校验大小。

const files = []

function walk(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name)
    if (entry.isDirectory()) {
      if (entry.name.startsWith('c:')) continue
      walk(full)
    } else if (exts.includes(extname(entry.name))) {
      files.push(full)
    }
  }
}

async function gzipFile(filePath) {
  const gzPath = filePath + '.gz'
  const orig = statSync(filePath).size
  if (orig < MIN_SIZE) return null

  await pipeline(
    createReadStream(filePath),
    createGzip({ level: 9 }),
    createWriteStream(gzPath),
  )

  const gz = statSync(gzPath).size
  if (gz === 0) throw new Error('生成的 .gz 为空文件')

  return `  gzip: ${relative(distDir, filePath)}  ${(orig / 1024).toFixed(1)}KB → ${(gz / 1024).toFixed(1)}KB`
}

console.log('Gzipping dist files...')

walk(distDir)

const results = []
const failures = []

for (const file of files) {
  try {
    const line = await gzipFile(file)
    if (line) results.push(line)
  } catch (e) {
    failures.push(`  ❌ ${relative(distDir, file)}: ${e.message}`)
  }
}

console.log('Done.')
for (const line of results) console.log(line)

if (failures.length) {
  console.error('')
  for (const line of failures) console.error(line)
  console.error(`\n⚠️ ${failures.length} 个文件生成失败，请检查后重新构建！`)
  process.exit(1)
}
