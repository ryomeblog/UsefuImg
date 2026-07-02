// ヘッドレス自己診断: ビルド済みアプリを起動し、サンプル画像の背景除去→透過PNG出力を検証する。
// 事前に `npm run build` が必要。 使い方: node scripts/selftest.mjs [画像パス]
import { spawn } from 'node:child_process'
import { readdir, readFile, mkdir } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import electronPath from 'electron'

const here = dirname(fileURLToPath(import.meta.url))
const root = join(here, '..')
const sampleDir = join(root, '..', 'input', 'sample')
const outDir = join(root, 'selftest-output')

if (!existsSync(join(root, 'out', 'main', 'index.js'))) {
  console.error('[selftest] out/ が無い。先に `npm run build` を実行してください。')
  process.exit(2)
}

let sample = process.argv[2]
// `match:<部分文字列>` でサンプルフォルダ内をFS名から検索（日本語パスをbash経由で渡さずに済む）
if (sample && sample.startsWith('match:')) {
  const sub = sample.slice(6)
  const files = (await readdir(sampleDir)).filter(
    (f) => /\.(png|jpe?g|webp|bmp)$/i.test(f) && f.includes(sub)
  )
  if (!files.length) {
    console.error('[selftest] 一致するサンプルが無い:', sub, 'in', sampleDir)
    process.exit(2)
  }
  sample = join(sampleDir, files[0])
} else if (!sample) {
  const files = (await readdir(sampleDir)).filter((f) => /\.(png|jpe?g|webp|bmp)$/i.test(f))
  if (!files.length) {
    console.error('[selftest] サンプル画像が無い:', sampleDir)
    process.exit(2)
  }
  sample = join(sampleDir, files[0])
}
await mkdir(outDir, { recursive: true })
const outPng = join(outDir, 'result.png')

console.log('[selftest] sample:', sample)
console.log('[selftest] launching electron (headless)...')

const env = { ...process.env, VBP_SELFTEST_IN: sample, VBP_SELFTEST_OUT: outPng }
const child = spawn(electronPath, ['.'], { cwd: root, env, stdio: 'inherit' })
const code = await new Promise((res) => child.on('exit', res))

if (code !== 0) {
  console.error('[selftest] electron exited with', code)
  process.exit(code || 1)
}
if (!existsSync(outPng)) {
  console.error('[selftest] 出力PNGがありません')
  process.exit(1)
}

const buf = await readFile(outPng)
const sig = buf.subarray(0, 8).toString('hex')
if (sig !== '89504e470d0a1a0a') {
  console.error('[selftest] PNGシグネチャ不正')
  process.exit(1)
}
const colorType = buf[25] // IHDR color type
const hasAlpha = colorType === 6 || colorType === 4
console.log(`[selftest] PNG colorType=${colorType} hasAlpha=${hasAlpha} bytes=${buf.length}`)
if (!hasAlpha) {
  console.error('[selftest] アルファチャンネルがありません')
  process.exit(1)
}
console.log('[selftest] PASS ->', outPng)
