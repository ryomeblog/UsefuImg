import RemovalWorker from '../workers/removal.worker?worker'
import type { RemovalOptions, WorkerDoneMsg, WorkerOutMsg } from '../../shared/engine/types'

interface Pending {
  resolve: (r: WorkerDoneMsg) => void
  reject: (e: Error) => void
  onProgress?: (ratio: number, stage: string) => void
}

// Web Worker をラップして Promise ベースの除去 API を提供する
export class EngineClient {
  private worker: Worker
  private pending = new Map<string, Pending>()

  constructor() {
    this.worker = new RemovalWorker()
    this.worker.onmessage = (e: MessageEvent<WorkerOutMsg>) => this.handle(e.data)
    this.worker.onerror = (e) => {
      // ワーカー全体のエラー: 保留中のジョブをすべて失敗させる
      const err = new Error(e.message || 'worker error')
      for (const [, p] of this.pending) p.reject(err)
      this.pending.clear()
    }
  }

  remove(
    id: string,
    input: ArrayBuffer,
    options: RemovalOptions,
    publicPath: string | null,
    onProgress?: (ratio: number, stage: string) => void
  ): Promise<WorkerDoneMsg> {
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject, onProgress })
      // input は構造化複製で渡す（転送しない＝呼び出し側の元データを保持）
      this.worker.postMessage({ type: 'remove', id, input, options, publicPath })
    })
  }

  private handle(msg: WorkerOutMsg): void {
    if (msg.type === 'ready') return
    const p = this.pending.get(msg.id)
    if (!p) return
    if (msg.type === 'progress') {
      p.onProgress?.(msg.ratio, msg.stage)
    } else if (msg.type === 'done') {
      this.pending.delete(msg.id)
      p.resolve(msg)
    } else if (msg.type === 'error') {
      this.pending.delete(msg.id)
      p.reject(new Error(msg.message))
    }
  }

  dispose(): void {
    this.worker.terminate()
    this.pending.clear()
  }
}
