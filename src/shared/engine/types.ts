// 背景除去エンジンの共有型（main / renderer / worker で共用）

export type ModelQuality = 'fast' | 'balanced' | 'high'
export type Device = 'auto' | 'cpu' | 'gpu'
export type OutputFormat = 'png' // 現状PNGのみ（透過）。将来拡張余地として型だけ残す
// エッジ白フチ/半透明モヤの除去強度
export type DefringeLevel = 'off' | 'normal' | 'strong'
// 背景除去エンジン: birefnet(高品質/BiRefNet) または imgly(高速/ISNet)
export type EngineKind = 'birefnet' | 'imgly'
export interface FlipState {
  h: boolean // 左右反転
  v: boolean // 上下反転
}

export interface RemovalOptions {
  engine: EngineKind
  quality: ModelQuality
  device: Device
  defringe: DefringeLevel
}

// --- Worker メッセージ（Renderer -> Worker） ---
export interface WorkerRemoveMsg {
  type: 'remove'
  id: string
  input: ArrayBuffer
  options: RemovalOptions
  publicPath: string | null
}

// --- Worker メッセージ（Worker -> Renderer） ---
export interface WorkerReadyMsg {
  type: 'ready'
}
export interface WorkerProgressMsg {
  type: 'progress'
  id: string
  ratio: number
  stage: string
}
export interface WorkerDoneMsg {
  type: 'done'
  id: string
  output: ArrayBuffer
  width: number
  height: number
  durationMs: number
  deviceUsed: 'cpu' | 'gpu'
}
export interface WorkerErrorMsg {
  type: 'error'
  id: string
  message: string
}
export type WorkerOutMsg =
  | WorkerReadyMsg
  | WorkerProgressMsg
  | WorkerDoneMsg
  | WorkerErrorMsg
