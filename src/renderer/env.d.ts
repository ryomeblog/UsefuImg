/// <reference types="vite/client" />
import type { Api } from '../shared/ipc-contract'

declare module 'onnxruntime-web/wasm' {
  export * from 'onnxruntime-web'
}

declare global {
  interface Window {
    api: Api
    selftest?: {
      onRun: (
        cb: (p: {
          bytes: Uint8Array
          name: string
          quality?: string
          device?: string
          defringe?: string
          engine?: string
        }) => void
      ) => () => void
      done: (
        bytes: Uint8Array,
        stats: { transparentRatio: number; width: number; height: number; flipOk: boolean },
        viz?: Uint8Array
      ) => Promise<void>
      fail: (msg: string) => Promise<void>
    }
  }
}

export {}
