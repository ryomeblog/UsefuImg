// IPC のチャンネル名・型の正本（main / preload / renderer で共有）
import type { ModelQuality, Device, DefringeLevel, EngineKind } from './engine/types'

export const IPC = {
  openImages: 'open-images',
  saveImage: 'save-image',
  chooseOutputDir: 'choose-output-dir',
  saveBatch: 'save-batch',
  revealInFolder: 'reveal-in-folder',
  getSettings: 'get-settings',
  setSettings: 'set-settings',
  getModelBaseUrl: 'get-model-base-url',
  hasBiRefNet: 'has-birefnet',
  birefnetInfer: 'birefnet-infer',
  menuAction: 'menu-action'
} as const

export type BiRefInferResult =
  | { ok: true; data: Float32Array; dims: number[] }
  | { ok: false; error: string }

export interface OpenedImage {
  path: string
  name: string
  bytes: Uint8Array
}
export interface SaveImageRequest {
  bytes: Uint8Array
  suggestedName: string
}
export interface BatchSaveItem {
  name: string
  bytes: Uint8Array
}
export interface SaveBatchResult {
  ok: number
  failed: string[]
  dir: string
}

export interface AppSettings {
  engine: EngineKind
  quality: ModelQuality
  device: Device
  defringe: DefringeLevel
  defaultOutputDir: string | null
  namingPattern: string
  preserveSubdirs: boolean
  theme: 'dark' | 'light'
  locale: 'ja' | 'en'
}

export const DEFAULT_SETTINGS: AppSettings = {
  engine: 'birefnet',
  quality: 'balanced',
  device: 'cpu',
  defringe: 'strong',
  defaultOutputDir: null,
  namingPattern: '{name}_nobg',
  preserveSubdirs: false,
  theme: 'dark',
  locale: 'ja'
}

// preload が contextBridge で公開する API（window.api）
export interface Api {
  openImages(): Promise<OpenedImage[]>
  saveImage(req: SaveImageRequest): Promise<string | null>
  chooseOutputDir(): Promise<string | null>
  saveBatch(dir: string, items: BatchSaveItem[]): Promise<SaveBatchResult>
  revealInFolder(path: string): Promise<void>
  getSettings(): Promise<AppSettings>
  setSettings(patch: Partial<AppSettings>): Promise<AppSettings>
  getModelBaseUrl(): Promise<string | null>
  hasBiRefNet(): Promise<boolean>
  birefnetInfer(input: Float32Array, shape: number[]): Promise<BiRefInferResult>
  onMenuAction(cb: (action: string) => void): () => void
}
