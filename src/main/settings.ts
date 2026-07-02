import { app } from 'electron'
import { join } from 'node:path'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { AppSettings, DEFAULT_SETTINGS } from '../shared/ipc-contract'

let cache: AppSettings | null = null

function settingsFile(): string {
  return join(app.getPath('userData'), 'settings.json')
}

// 旧バージョン互換 & 値の検証
function normalize(s: AppSettings): AppSettings {
  const d: unknown = (s as { defringe: unknown }).defringe
  if (typeof d === 'boolean') s.defringe = d ? 'normal' : 'off'
  if (s.defringe !== 'off' && s.defringe !== 'normal' && s.defringe !== 'strong') s.defringe = 'normal'
  if (s.engine !== 'birefnet' && s.engine !== 'imgly') s.engine = 'birefnet'
  return s
}

export function getSettings(): AppSettings {
  if (cache) return cache
  try {
    if (existsSync(settingsFile())) {
      const raw = JSON.parse(readFileSync(settingsFile(), 'utf-8'))
      const loaded: AppSettings = normalize({ ...DEFAULT_SETTINGS, ...raw })
      cache = loaded
      return loaded
    }
  } catch {
    // 破損時は既定にフォールバック
  }
  const fallback: AppSettings = { ...DEFAULT_SETTINGS }
  cache = fallback
  return fallback
}

export function setSettings(patch: Partial<AppSettings>): AppSettings {
  cache = { ...getSettings(), ...patch }
  try {
    writeFileSync(settingsFile(), JSON.stringify(cache, null, 2), 'utf-8')
  } catch {
    // 書き込み失敗は致命ではない（メモリ上の設定は反映）
  }
  return cache
}
