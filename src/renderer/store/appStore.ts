import { create } from 'zustand'
import { DEFAULT_SETTINGS, type AppSettings } from '../../shared/ipc-contract'

type EngineStatus = 'idle' | 'ready' | 'error' | 'models-missing'

interface AppState {
  settings: AppSettings
  engineStatus: EngineStatus
  deviceInUse: 'cpu' | 'gpu' | null
  ready: boolean
  _overridden: boolean
  init: () => Promise<void>
  patchSettings: (p: Partial<AppSettings>) => Promise<void>
  overrideSettings: (p: Partial<AppSettings>) => void
  setEngineStatus: (s: EngineStatus) => void
  setDeviceInUse: (d: 'cpu' | 'gpu' | null) => void
}

function applyDoc(s: AppSettings): void {
  document.documentElement.setAttribute('data-theme', s.theme)
  document.documentElement.lang = s.locale
}

export const useAppStore = create<AppState>((set, get) => ({
  settings: DEFAULT_SETTINGS,
  engineStatus: 'idle',
  deviceInUse: null,
  ready: false,
  _overridden: false,
  init: async () => {
    try {
      const s = await window.api.getSettings()
      // override(自己診断など)が効いている場合は設定を上書きしない
      if (!get()._overridden) set({ settings: s })
      set({ ready: true })
      applyDoc(get().settings)
      const base = await window.api.getModelBaseUrl()
      set({ engineStatus: base ? 'ready' : 'models-missing' })
    } catch {
      set({ ready: true })
      applyDoc(get().settings)
    }
  },
  patchSettings: async (p) => {
    const s = await window.api.setSettings(p)
    set({ settings: s })
    applyDoc(s)
  },
  overrideSettings: (p) => {
    const s = { ...get().settings, ...p }
    set({ settings: s, _overridden: true })
    applyDoc(s)
  },
  setEngineStatus: (s) => set({ engineStatus: s }),
  setDeviceInUse: (d) => set({ deviceInUse: d })
}))
