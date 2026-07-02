// BiRefNet 推論を onnxruntime-node(ネイティブ) で実行する。Main プロセス専用。
// 前処理/後処理(canvas)は Renderer 側で行い、ここは純粋な推論のみを担う。
import { join } from 'node:path'
import { existsSync } from 'node:fs'
import { modelsDir } from './protocol'

// onnxruntime-node は型のみ参照（実体は遅延 import）
type Ort = typeof import('onnxruntime-node')
type Session = import('onnxruntime-node').InferenceSession

let ort: Ort | null = null
let sessionPromise: Promise<Session> | null = null

function modelPath(): string {
  return join(modelsDir(), 'birefnet', 'model.onnx')
}

export function hasBiRefNet(): boolean {
  return existsSync(modelPath())
}

async function getSession(): Promise<Session> {
  if (!sessionPromise) {
    sessionPromise = (async () => {
      if (!ort) ort = await import('onnxruntime-node')
      return ort.InferenceSession.create(modelPath(), {
        executionProviders: ['cpu'],
        graphOptimizationLevel: 'all'
      })
    })()
  }
  return sessionPromise
}

export interface InferResult {
  data: Float32Array
  dims: readonly number[]
}

// 入力: 正規化済み CHW float32 [1,3,1024,1024]。出力: マスク float32 と dims。
export async function birefnetInfer(input: Float32Array, shape: number[]): Promise<InferResult> {
  const session = await getSession()
  if (!ort) throw new Error('onnxruntime-node not loaded')
  const tensor = new ort.Tensor('float32', input, shape)
  const feeds: Record<string, import('onnxruntime-node').Tensor> = {
    [session.inputNames[0]]: tensor
  }
  const out = await session.run(feeds)
  const o = out[session.outputNames[0]]
  return { data: o.data as Float32Array, dims: o.dims }
}
