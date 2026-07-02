import { removeBackground } from '@imgly/background-removal'
import type { RemovalOptions, Device } from '../../shared/engine/types'

const QUALITY_MODEL: Record<RemovalOptions['quality'], string> = {
  fast: 'isnet_quint8',
  balanced: 'isnet_fp16',
  high: 'isnet'
}

export interface RunResult {
  blob: Blob
  deviceUsed: 'cpu' | 'gpu'
}

// 使用デバイスを解決する。
// - 'cpu' / 'auto' は CPU(WASM) を使う（確実・全モデル対応）。
// - 'gpu' は WebGPU かつ shader-f16 拡張に対応する場合のみ。onnxruntime-web の
//   WebGPU カーネルは f16 を要求し、未対応だとシェーダ生成に失敗して結果が壊れる
//   （全面透過になる）ため、対応確認できない場合は CPU にフォールバックする。
async function resolveDevice(want: Device): Promise<'cpu' | 'gpu'> {
  if (want !== 'gpu') return 'cpu'
  try {
    const gpu = (navigator as { gpu?: { requestAdapter(): Promise<unknown> } }).gpu
    if (!gpu) return 'cpu'
    const adapter = (await gpu.requestAdapter()) as { features?: { has?(f: string): boolean } } | null
    if (!adapter) return 'cpu'
    if (!adapter.features?.has?.('shader-f16')) return 'cpu'
    return 'gpu'
  } catch {
    return 'cpu'
  }
}

// @imgly/background-removal (ISNet) による除去。後処理(defringe)は worker 側で共通適用する。
export async function runRemoval(
  input: ArrayBuffer,
  options: RemovalOptions,
  publicPath: string | null,
  onProgress?: (ratio: number, stage: string) => void
): Promise<RunResult> {
  const model = QUALITY_MODEL[options.quality] ?? 'isnet_fp16'
  const device = await resolveDevice(options.device)

  const base: Record<string, unknown> = {
    model,
    output: { format: 'image/png' },
    progress: (key: string, current: number, total: number) => {
      if (onProgress && total > 0) onProgress(current / total, key)
    }
  }
  if (publicPath) base.publicPath = publicPath

  // imgly は blob.type でフォーマットを判定する。元の MIME は不明なため
  // application/octet-stream を指定し、内部の createImageBitmap に実フォーマットを自動判定させる。
  const blob = new Blob([input], { type: 'application/octet-stream' })

  if (device === 'gpu') {
    try {
      const out = await removeBackground(blob, { ...base, device: 'gpu' } as never)
      return { blob: out, deviceUsed: 'gpu' }
    } catch {
      // GPU が失敗した場合は CPU へフォールバック
    }
  }
  const out = await removeBackground(blob, { ...base, device: 'cpu' } as never)
  return { blob: out, deviceUsed: 'cpu' }
}
