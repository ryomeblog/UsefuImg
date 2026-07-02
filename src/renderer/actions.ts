// UI から呼ぶ高レベル操作を集約（開く/実行/保存/反転/テーマ/クリア）
import { useJobStore } from './store/jobStore'
import { useAppStore } from './store/appStore'
import { useUiStore } from './store/uiStore'
import { processor } from './engine/processor'
import { exportPng } from './lib/image'
import { applyNaming } from './lib/naming'
import { makeT } from './i18n'

function t() {
  return makeT(useAppStore.getState().settings.locale)
}

const IMAGE_RE = /\.(png|jpe?g|webp|bmp|gif)$/i

export async function addDroppedFiles(files: FileList | File[]): Promise<void> {
  const list = Array.from(files).filter(
    (f) => f.type.startsWith('image/') || IMAGE_RE.test(f.name)
  )
  const imgs = await Promise.all(
    list.map(async (f) => ({ name: f.name, bytes: new Uint8Array(await f.arrayBuffer()) }))
  )
  if (imgs.length) useJobStore.getState().addImages(imgs)
}

export async function actionOpen(): Promise<void> {
  const imgs = await window.api.openImages()
  if (imgs.length) useJobStore.getState().addImages(imgs)
}

export async function actionRun(): Promise<void> {
  if (processor.isRunning()) {
    processor.cancel()
    return
  }
  await processor.runAll()
}

export function actionFlip(axis: 'h' | 'v'): void {
  const id = useJobStore.getState().selectedId
  if (id) useJobStore.getState().toggleFlip(id, axis)
}

export async function actionSaveSelected(): Promise<void> {
  const st = useJobStore.getState()
  const job = st.jobs.find((j) => j.id === st.selectedId)
  if (!job?.resultBytes) {
    useUiStore.getState().showToast(t()('msg.noResult'))
    return
  }
  try {
    const bytes = await exportPng(job.resultBytes, job.flip)
    const name = applyNaming(useAppStore.getState().settings.namingPattern, job.name)
    const path = await window.api.saveImage({ bytes, suggestedName: name })
    if (path) useUiStore.getState().showToast(t()('msg.saved', { path }))
  } catch {
    useUiStore.getState().showToast(t()('msg.saveFailed'))
  }
}

export async function actionSaveAll(): Promise<void> {
  const st = useJobStore.getState()
  const done = st.jobs.filter((j) => j.status === 'done' && j.resultBytes)
  if (!done.length) {
    useUiStore.getState().showToast(t()('msg.noResult'))
    return
  }
  let dir = useAppStore.getState().settings.defaultOutputDir
  if (!dir) dir = await window.api.chooseOutputDir()
  if (!dir) return
  const pattern = useAppStore.getState().settings.namingPattern
  const items: { name: string; bytes: Uint8Array }[] = []
  const used = new Set<string>()
  for (const j of done) {
    const bytes = await exportPng(j.resultBytes as Uint8Array, j.flip)
    let name = applyNaming(pattern, j.name)
    // 同名衝突を避ける
    if (used.has(name)) {
      const dot = name.lastIndexOf('.')
      let i = 2
      let candidate = name
      while (used.has(candidate)) {
        candidate = name.slice(0, dot) + `_${i}` + name.slice(dot)
        i++
      }
      name = candidate
    }
    used.add(name)
    items.push({ name, bytes })
  }
  try {
    const res = await window.api.saveBatch(dir, items)
    useUiStore.getState().showToast(t()('msg.savedBatch', { ok: res.ok }))
  } catch {
    useUiStore.getState().showToast(t()('msg.saveFailed'))
  }
}

export async function actionToggleTheme(): Promise<void> {
  const cur = useAppStore.getState().settings.theme
  await useAppStore.getState().patchSettings({ theme: cur === 'dark' ? 'light' : 'dark' })
}

export function actionClear(): void {
  useJobStore.getState().clear()
}
