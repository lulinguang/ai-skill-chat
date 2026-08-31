import { existsSync, rmSync } from 'fs'
import { join } from 'path'

const distDir = join(process.cwd(), 'dist-release')

if (existsSync(distDir)) {
  rmSync(distDir, { recursive: true, force: true })
}
