import { contextBridge, ipcRenderer } from 'electron'
import {
  IPC,
  type Api,
  type SaveImageRequest,
  type BatchSaveItem,
  type AppSettings
} from '../shared/ipc-contract'

const api: Api = {
  openImages: () => ipcRenderer.invoke(IPC.openImages),
  saveImage: (req: SaveImageRequest) => ipcRenderer.invoke(IPC.saveImage, req),
  chooseOutputDir: () => ipcRenderer.invoke(IPC.chooseOutputDir),
  saveBatch: (dir: string, items: BatchSaveItem[]) =>
    ipcRenderer.invoke(IPC.saveBatch, dir, items),
  revealInFolder: (path: string) => ipcRenderer.invoke(IPC.revealInFolder, path),
  getSettings: () => ipcRenderer.invoke(IPC.getSettings),
  setSettings: (patch: Partial<AppSettings>) =>
    ipcRenderer.invoke(IPC.setSettings, patch),
  getModelBaseUrl: () => ipcRenderer.invoke(IPC.getModelBaseUrl),
  hasBiRefNet: () => ipcRenderer.invoke(IPC.hasBiRefNet),
  birefnetInfer: (input: Float32Array, shape: number[]) =>
    ipcRenderer.invoke(IPC.birefnetInfer, input, shape),
  onMenuAction: (cb: (action: string) => void) => {
    const listener = (_e: unknown, action: string) => cb(action)
    ipcRenderer.on(IPC.menuAction, listener as never)
    return () => ipcRenderer.removeListener(IPC.menuAction, listener as never)
  }
}

contextBridge.exposeInMainWorld('api', api)

// ヘッドレス自己診断用の内部ブリッジ（VBP_SELFTEST_* 環境変数時のみ main 側が使用）
type SelftestRunPayload = {
  bytes: Uint8Array
  name: string
  quality?: string
  device?: string
  defringe?: string
  engine?: string
}
contextBridge.exposeInMainWorld('selftest', {
  onRun: (cb: (p: SelftestRunPayload) => void) => {
    const l = (_e: unknown, p: SelftestRunPayload) => cb(p)
    ipcRenderer.on('selftest:run', l as never)
    return () => ipcRenderer.removeListener('selftest:run', l as never)
  },
  done: (
    bytes: Uint8Array,
    stats: { transparentRatio: number; width: number; height: number; flipOk: boolean },
    viz?: Uint8Array
  ) => ipcRenderer.invoke('selftest:done', bytes, stats, viz),
  fail: (msg: string) => ipcRenderer.invoke('selftest:fail', msg)
})
