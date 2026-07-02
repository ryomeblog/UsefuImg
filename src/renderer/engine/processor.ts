import { EngineClient } from './engine-client'
import { birefnetRemove } from './birefnet-client'
import { useJobStore } from '../store/jobStore'
import { useAppStore } from '../store/appStore'

// キューにある queued ジョブを順に処理するオーケストレータ（単体・バッチ共通）
class Processor {
  private client: EngineClient | null = null
  private running = false
  private cancelRequested = false

  private getClient(): EngineClient {
    if (!this.client) this.client = new EngineClient()
    return this.client
  }

  isRunning(): boolean {
    return this.running
  }

  cancel(): void {
    this.cancelRequested = true
  }

  async runAll(): Promise<void> {
    if (this.running) return
    this.running = true
    this.cancelRequested = false

    const publicPath = await window.api.getModelBaseUrl()
    const { engine, quality, device, defringe } = useAppStore.getState().settings
    const opts = { engine, quality, device, defringe }
    // BiRefNet が利用可能か（同梱モデルの有無）
    const biRefAvailable = engine === 'birefnet' ? await window.api.hasBiRefNet() : false

    try {
      while (!this.cancelRequested) {
        const job = useJobStore.getState().jobs.find((j) => j.status === 'queued')
        if (!job) break

        useJobStore.getState().update(job.id, { status: 'processing', progress: 0, error: undefined })
        try {
          const setProgress = (ratio: number): void =>
            useJobStore.getState().update(job.id, { progress: ratio })

          let bytes: Uint8Array
          let width: number
          let height: number
          let durationMs: number
          let deviceUsed: 'cpu' | 'gpu' = 'cpu'
          const t0 = performance.now()

          let producedByBiRef = false
          if (engine === 'birefnet' && biRefAvailable) {
            try {
              const r = await birefnetRemove(job.srcBytes, defringe, (ratio) => setProgress(ratio))
              bytes = r.output
              width = r.width
              height = r.height
              durationMs = performance.now() - t0
              producedByBiRef = true
            } catch {
              producedByBiRef = false
            }
          }

          if (!producedByBiRef) {
            // imgly(ISNet) フォールバック（Worker）
            const input = job.srcBytes.buffer.slice(
              job.srcBytes.byteOffset,
              job.srcBytes.byteOffset + job.srcBytes.byteLength
            ) as ArrayBuffer
            const res = await this.getClient().remove(job.id, input, opts, publicPath, setProgress)
            bytes = new Uint8Array(res.output)
            width = res.width
            height = res.height
            durationMs = res.durationMs
            deviceUsed = res.deviceUsed
          }

          if (this.cancelRequested) {
            useJobStore.getState().update(job.id, { status: 'canceled' })
            break
          }
          const url = URL.createObjectURL(new Blob([bytes! as BlobPart], { type: 'image/png' }))
          // 既存の結果URLがあれば解放
          const prev = useJobStore.getState().jobs.find((j) => j.id === job.id)?.resultUrl
          if (prev) URL.revokeObjectURL(prev)
          useJobStore.getState().update(job.id, {
            status: 'done',
            resultBytes: bytes!,
            resultUrl: url,
            durationMs: durationMs!,
            width: width!,
            height: height!,
            progress: 1
          })
          useAppStore.getState().setDeviceInUse(deviceUsed)
        } catch (e) {
          useJobStore.getState().update(job.id, {
            status: 'error',
            error: String((e as Error)?.message ?? e)
          })
        }
      }
    } finally {
      this.running = false
    }
  }
}

export const processor = new Processor()
