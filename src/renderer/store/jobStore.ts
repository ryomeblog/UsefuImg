import { create } from 'zustand'
import type { FlipState } from '../../shared/engine/types'

export type JobStatus = 'queued' | 'processing' | 'done' | 'error' | 'canceled'

export interface ImageJob {
  id: string
  name: string
  path?: string
  srcBytes: Uint8Array
  srcUrl: string
  resultBytes?: Uint8Array
  resultUrl?: string
  status: JobStatus
  progress: number
  error?: string
  durationMs?: number
  width?: number
  height?: number
  flip: FlipState
}

export interface NewImage {
  name: string
  bytes: Uint8Array
  path?: string
}

interface JobState {
  jobs: ImageJob[]
  selectedId: string | null
  addImages: (imgs: NewImage[]) => ImageJob[]
  remove: (id: string) => void
  clear: () => void
  select: (id: string) => void
  update: (id: string, patch: Partial<ImageJob>) => void
  toggleFlip: (id: string, axis: 'h' | 'v') => void
  requeue: (id: string) => void
}

let counter = 0
function uid(): string {
  counter += 1
  return `job_${Date.now().toString(36)}_${counter}`
}

export const useJobStore = create<JobState>((set, get) => ({
  jobs: [],
  selectedId: null,
  addImages: (imgs) => {
    const added: ImageJob[] = imgs.map((im) => ({
      id: uid(),
      name: im.name,
      path: im.path,
      srcBytes: im.bytes,
      srcUrl: URL.createObjectURL(new Blob([im.bytes as BlobPart])),
      status: 'queued',
      progress: 0,
      flip: { h: false, v: false }
    }))
    set((st) => ({
      jobs: [...st.jobs, ...added],
      selectedId: st.selectedId ?? added[0]?.id ?? null
    }))
    return added
  },
  remove: (id) =>
    set((st) => {
      const j = st.jobs.find((x) => x.id === id)
      if (j) {
        URL.revokeObjectURL(j.srcUrl)
        if (j.resultUrl) URL.revokeObjectURL(j.resultUrl)
      }
      const jobs = st.jobs.filter((x) => x.id !== id)
      const selectedId = st.selectedId === id ? (jobs[0]?.id ?? null) : st.selectedId
      return { jobs, selectedId }
    }),
  clear: () =>
    set((st) => {
      st.jobs.forEach((j) => {
        URL.revokeObjectURL(j.srcUrl)
        if (j.resultUrl) URL.revokeObjectURL(j.resultUrl)
      })
      return { jobs: [], selectedId: null }
    }),
  select: (id) => set({ selectedId: id }),
  update: (id, patch) =>
    set((st) => ({ jobs: st.jobs.map((j) => (j.id === id ? { ...j, ...patch } : j)) })),
  toggleFlip: (id, axis) =>
    set((st) => ({
      jobs: st.jobs.map((j) => (j.id === id ? { ...j, flip: { ...j.flip, [axis]: !j.flip[axis] } } : j))
    })),
  requeue: (id) =>
    set((st) => ({
      jobs: st.jobs.map((j) =>
        j.id === id ? { ...j, status: 'queued', progress: 0, error: undefined } : j
      )
    }))
}))
