import { ipcMain, dialog, shell } from 'electron'
import { readFile, writeFile } from 'node:fs/promises'
import { basename, join } from 'node:path'
import {
  IPC,
  type SaveImageRequest,
  type BatchSaveItem,
  type OpenedImage,
  type SaveBatchResult
} from '../shared/ipc-contract'
import { getSettings, setSettings } from './settings'
import { hasModels } from './protocol'
import { hasBiRefNet, birefnetInfer } from './birefnet'

const IMAGE_EXT = ['png', 'jpg', 'jpeg', 'webp', 'bmp', 'gif']

function ensurePng(name: string): string {
  if (/\.png$/i.test(name)) return name
  return name.replace(/\.[^./\\]+$/, '') + '.png'
}

export function registerIpc(): void {
  ipcMain.handle(IPC.openImages, async (): Promise<OpenedImage[]> => {
    const r = await dialog.showOpenDialog({
      title: '画像を開く',
      properties: ['openFile', 'multiSelections'],
      filters: [{ name: 'Images', extensions: IMAGE_EXT }]
    })
    if (r.canceled) return []
    const out: OpenedImage[] = []
    for (const p of r.filePaths) {
      try {
        const buf = await readFile(p)
        out.push({ path: p, name: basename(p), bytes: new Uint8Array(buf) })
      } catch {
        // 読めないファイルはスキップ
      }
    }
    return out
  })

  ipcMain.handle(IPC.saveImage, async (_e, req: SaveImageRequest): Promise<string | null> => {
    if (!req?.bytes) return null
    const r = await dialog.showSaveDialog({
      title: '透過PNGを保存',
      defaultPath: ensurePng(req.suggestedName || 'image_nobg.png'),
      filters: [{ name: 'PNG', extensions: ['png'] }]
    })
    if (r.canceled || !r.filePath) return null
    await writeFile(r.filePath, Buffer.from(req.bytes))
    return r.filePath
  })

  ipcMain.handle(IPC.chooseOutputDir, async (): Promise<string | null> => {
    const r = await dialog.showOpenDialog({
      title: '出力フォルダを選択',
      properties: ['openDirectory', 'createDirectory']
    })
    if (r.canceled || !r.filePaths[0]) return null
    return r.filePaths[0]
  })

  ipcMain.handle(
    IPC.saveBatch,
    async (_e, dir: string, items: BatchSaveItem[]): Promise<SaveBatchResult> => {
      let ok = 0
      const failed: string[] = []
      for (const it of items ?? []) {
        try {
          const safe = ensurePng(basename(it.name)) // パストラバーサル防止
          await writeFile(join(dir, safe), Buffer.from(it.bytes))
          ok++
        } catch {
          failed.push(it.name)
        }
      }
      return { ok, failed, dir }
    }
  )

  ipcMain.handle(IPC.revealInFolder, async (_e, p: string) => {
    if (typeof p === 'string' && p) shell.showItemInFolder(p)
  })

  ipcMain.handle(IPC.getSettings, async () => getSettings())
  ipcMain.handle(IPC.setSettings, async (_e, patch) => setSettings(patch))
  ipcMain.handle(IPC.getModelBaseUrl, async () => (hasModels() ? 'app://models/' : null))
  ipcMain.handle(IPC.hasBiRefNet, async () => hasBiRefNet())
  ipcMain.handle(IPC.birefnetInfer, async (_e, input: Float32Array, shape: number[]) => {
    try {
      const { data, dims } = await birefnetInfer(input, shape)
      return { ok: true, data, dims: [...dims] }
    } catch (e) {
      return { ok: false, error: String((e as Error)?.message ?? e) }
    }
  })
}
