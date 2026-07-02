// @imgly/background-removal のモデル/WASM を CDN から取得し、
// resources/models/ にフラット配置する（オフライン同梱用）。
//
// 既定: CPU/GPU の onnxruntime-web + isnet_fp16(標準) + isnet_quint8(高速) を取得。
//       高品質 isnet(168MB) は容量が大きいため既定では取得しない（--all で追加）。
//
// 使い方:  node scripts/fetch-models.mjs            (約160MB)
//          node scripts/fetch-models.mjs --all      (約330MB, isnet を含む)
import { mkdir, writeFile, readFile, stat } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const root = join(here, '..')
const outDir = join(root, 'resources', 'models')

const pkg = JSON.parse(
  await readFile(join(root, 'node_modules/@imgly/background-removal/package.json'), 'utf-8')
)
const VERSION = pkg.version
const BASE = `https://staticimgly.com/@imgly/background-removal-data/${VERSION}/dist/`

const INCLUDE = new Set([
  '/onnxruntime-web/ort-wasm-simd-threaded.wasm',
  '/onnxruntime-web/ort-wasm-simd-threaded.mjs',
  '/onnxruntime-web/ort-wasm-simd-threaded.jsep.wasm',
  '/onnxruntime-web/ort-wasm-simd-threaded.jsep.mjs',
  '/models/isnet_fp16',
  '/models/isnet_quint8'
])
if (process.argv.includes('--all')) INCLUDE.add('/models/isnet')

async function fetchBuf(url, tries = 4) {
  let lastErr
  for (let i = 0; i < tries; i++) {
    try {
      const r = await fetch(url)
      if (!r.ok) throw new Error('HTTP ' + r.status)
      return Buffer.from(await r.arrayBuffer())
    } catch (e) {
      lastErr = e
      await new Promise((s) => setTimeout(s, 600 * (i + 1)))
    }
  }
  throw lastErr
}

async function mapLimit(items, limit, fn) {
  let i = 0
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (i < items.length) {
      const idx = i++
      await fn(items[idx])
    }
  })
  await Promise.all(workers)
}

console.log('[models] version', VERSION)
console.log('[models] base   ', BASE)
const manifest = await (await fetch(BASE + 'resources.json')).json()
await mkdir(outDir, { recursive: true })

const pruned = {}
const chunks = []
let totalBytes = 0
for (const key of Object.keys(manifest)) {
  if (!INCLUDE.has(key)) continue
  const entry = manifest[key]
  pruned[key] = entry
  totalBytes += entry.size || 0
  for (const c of entry.chunks) chunks.push({ name: c.name, size: c.offsets[1] - c.offsets[0] })
}
console.log(
  `[models] entries ${Object.keys(pruned).length}, chunks ${chunks.length}, total ${(totalBytes / 1048576).toFixed(1)}MB`
)

let done = 0
await mapLimit(chunks, 6, async (job) => {
  const dest = join(outDir, job.name)
  if (existsSync(dest)) {
    const s = await stat(dest)
    if (s.size === job.size) {
      done += job.size
      return
    }
  }
  const buf = await fetchBuf(BASE + job.name)
  if (buf.length !== job.size) {
    throw new Error(`size mismatch ${job.name}: got ${buf.length}, want ${job.size}`)
  }
  await writeFile(dest, buf)
  done += job.size
  process.stdout.write(`\r[models] ${(done / 1048576).toFixed(1)}/${(totalBytes / 1048576).toFixed(1)}MB   `)
})

process.stdout.write('\n')
await writeFile(join(outDir, 'resources.json'), JSON.stringify(pruned))
console.log('[models] wrote', join(outDir, 'resources.json'))

// BiRefNet_lite (MIT) fp16 — 高品質エンジン(onnxruntime-node)用
const birefDir = join(outDir, 'birefnet')
await mkdir(birefDir, { recursive: true })
const birefDest = join(birefDir, 'model.onnx')
let birefOk = false
try {
  if (existsSync(birefDest) && (await stat(birefDest)).size > 100 * 1024 * 1024) birefOk = true
} catch {
  birefOk = false
}
if (birefOk) {
  console.log('[models] BiRefNet already present')
} else {
  console.log('[models] downloading BiRefNet_lite fp16 (~110MB)...')
  const buf = await fetchBuf(
    'https://huggingface.co/onnx-community/BiRefNet_lite/resolve/main/onnx/model_fp16.onnx'
  )
  await writeFile(birefDest, buf)
  console.log('[models] BiRefNet saved', Math.round(buf.length / 1048576) + 'MB')
}

console.log('[models] DONE ->', outDir)
