import { create } from 'zustand'

interface UiState {
  settingsOpen: boolean
  toast: string | null
  comparePos: number // 0..100
  setSettingsOpen: (b: boolean) => void
  setComparePos: (n: number) => void
  showToast: (m: string) => void
}

let toastTimer: ReturnType<typeof setTimeout> | undefined

export const useUiStore = create<UiState>((set) => ({
  settingsOpen: false,
  toast: null,
  comparePos: 50,
  setSettingsOpen: (b) => set({ settingsOpen: b }),
  setComparePos: (n) => set({ comparePos: Math.max(0, Math.min(100, n)) }),
  showToast: (m) => {
    set({ toast: m })
    if (toastTimer) clearTimeout(toastTimer)
    toastTimer = setTimeout(() => set({ toast: null }), 3500)
  }
}))
