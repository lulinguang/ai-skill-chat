import { createReadStream, createWriteStream, readdirSync, statSync } from 'fs'
import { join, extname } from 'path'
import { createGzip } from 'zlib'
import { pipeline } from 'stream/promises'

const distDir = join(process.cwd(), 'dist-release')
const exts = ['.js', '.css', '.html', '.svg', '.json']

function walk(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name)
    if (entry.isDirectory()) {
      if (entry.name.startsWith('c:')) continue
      walk(full)
    } else if (exts.includes(extname(entry.name))) {
      gzipFile(full)
    }
  }
}

async function gzipFile(filePath) {
  const gzPath = filePath + '.gz'
  if (statSync(filePath).size < 512) return
  try {
    await pipeline(
      createReadStream(filePath),
      createGzip({ level: 9 }),
      createWriteStream(gzPath),
    )
    const orig = statSync(filePath).size
    const gz = statSync(gzPath).size
    console.log(`  gzip: ${filePath.slice(distDir.length)}  ${(orig / 1024).toFixed(1)}KB → ${(gz / 1024).toFixed(1)}KB`)
  } catch (e) {
    console.error(`  gzip failed: ${filePath}`, e.message)
  }
}

console.log('Gzipping dist files...')
walk(distDir)
console.log('Done.')
