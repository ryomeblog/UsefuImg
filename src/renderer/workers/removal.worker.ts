/// <reference lib="webworker" />
// imgly(ISNet) エンジン専用ワーカー。BiRefNet は onnxruntime-node(Main) 側で実行する。
import { runRemoval } from '../engine/imgly-engine'
import { applyDefringe } from '../engine/postprocess'
import type { WorkerRemoveMsg } from '../../shared/engine/types'

const ctx = self as unknown as DedicatedWorkerGlobalScope

ctx.postMessage({ type: 'ready' })

ctx.onmessage = async (e: MessageEvent<WorkerRemoveMsg>) => {
  const msg = e.data
  if (!msg || msg.type !== 'remove') return
  const start = performance.now()
  try {
    const onProgress = (ratio: number, stage: string): void => {
      ctx.postMessage({ type: 'progress', id: msg.id, ratio, stage })
    }

    let { blob } = await runRemoval(msg.input, msg.options, msg.publicPath, onProgress)
    const deviceUsed = 'cpu'

    if (msg.options.defringe === 'normal' || msg.options.defringe === 'strong') {
      blob = await applyDefringe(blob, msg.options.defringe)
    }

    const output = await blob.arrayBuffer()
    let width = 0
    let height = 0
    try {
      const bmp = await createImageBitmap(blob)
      width = bmp.width
      height = bmp.height
      bmp.close()
    } catch {
      // 寸法取得失敗は致命ではない
    }
    ctx.postMessage(
      { type: 'done', id: msg.id, output, width, height, durationMs: performance.now() - start, deviceUsed },
      [output]
    )
  } catch (err) {
    ctx.postMessage({ type: 'error', id: msg.id, message: String((err as Error)?.message ?? err) })
  }
}
