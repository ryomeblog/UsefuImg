import { useEffect, type DragEvent } from 'react'
import { useAppStore } from './store/appStore'
import { useJobStore } from './store/jobStore'
import { useUiStore } from './store/uiStore'
import Toolbar from './components/Toolbar'
import Dropzone from './components/Dropzone'
import BatchPanel from './components/BatchPanel'
import CompareView from './components/CompareView'
import SettingsDialog from './components/SettingsDialog'
import StatusBar from './components/StatusBar'
import {
  addDroppedFiles,
  actionOpen,
  actionRun,
  actionFlip,
  actionSaveSelected,
  actionSaveAll,
  actionToggleTheme
} from './actions'
import { processor } from './engine/processor'
import { transparentRatio, exportPng, compositeOver } from './lib/image'

export default function App() {
  const init = useAppStore((s) => s.init)
  const jobs = useJobStore((s) => s.jobs)
  const toast = useUiStore((s) => s.toast)
  const setSettingsOpen = useUiStore((s) => s.setSettingsOpen)

  useEffect(() => {
    void init()
  }, [init])

  // ネイティブメニュー操作
  useEffect(() => {
    return window.api.onMenuAction((action) => {
      switch (action) {
        case 'open':
          void actionOpen()
          break
        case 'run':
          void actionRun()
          break
        case 'save':
          void actionSaveSelected()
          break
        case 'save-all':
          void actionSaveAll()
          break
        case 'flip-h':
          actionFlip('h')
          break
        case 'flip-v':
          actionFlip('v')
          break
        case 'settings':
          setSettingsOpen(true)
          break
        case 'toggle-theme':
          void actionToggleTheme()
          break
      }
    })
  }, [setSettingsOpen])

  // ヘッドレス自己診断（VBP_SELFTEST_* 実行時のみ）
  useEffect(() => {
    const st = window.selftest
    if (!st) return
    return st.onRun(async ({ bytes, name, quality, device, defringe, engine }) => {
      try {
        useAppStore.getState().overrideSettings({
          device: (device as 'auto' | 'cpu' | 'gpu') || 'cpu',
          quality:
            (quality as 'fast' | 'balanced' | 'high') || useAppStore.getState().settings.quality,
          defringe:
            (defringe as 'off' | 'normal' | 'strong') || useAppStore.getState().settings.defringe,
          engine: (engine as 'birefnet' | 'imgly') || useAppStore.getState().settings.engine
        })
        const [job] = useJobStore.getState().addImages([{ name, bytes: new Uint8Array(bytes) }])
        useJobStore.getState().select(job.id)
        await processor.runAll()
        const done = useJobStore.getState().jobs.find((j) => j.id === job.id)
        if (!done?.resultBytes) throw new Error(done?.error || 'no result')
        const stats = await transparentRatio(done.resultBytes)
        // 反転機能の検証: 左右反転を焼き込み、有効なPNGが得られることを確認
        const flipped = await exportPng(done.resultBytes, { h: true, v: false })
        const flipOk = flipped.byteLength > 100 && flipped[0] === 0x89 && flipped[1] === 0x50
        // 可視化: 除去箇所をマゼンタで塗った不透明PNG
        const viz = await compositeOver(done.resultBytes, '#ff00ff')
        await st.done(
          done.resultBytes,
          { transparentRatio: stats.ratio, width: stats.width, height: stats.height, flipOk },
          viz
        )
      } catch (e) {
        await st.fail(String((e as Error)?.message ?? e))
      }
    })
  }, [])

  const onDrop = (e: DragEvent<HTMLDivElement>): void => {
    e.preventDefault()
    if (e.dataTransfer?.files?.length) void addDroppedFiles(e.dataTransfer.files)
  }
  const onDragOver = (e: DragEvent<HTMLDivElement>): void => e.preventDefault()

  return (
    <div className="app" onDrop={onDrop} onDragOver={onDragOver}>
      <Toolbar />
      <div className="main">
        {jobs.length === 0 ? (
          <Dropzone />
        ) : (
          <>
            <BatchPanel />
            <CompareView />
          </>
        )}
      </div>
      <StatusBar />
      <SettingsDialog />
      {toast && <div className="toast">{toast}</div>}
    </div>
  )
}
