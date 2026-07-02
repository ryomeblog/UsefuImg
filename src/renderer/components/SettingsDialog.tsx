import { useAppStore } from '../store/appStore'
import { useUiStore } from '../store/uiStore'
import { useT } from '../i18n'
import type { AppSettings } from '../../shared/ipc-contract'

export default function SettingsDialog() {
  const t = useT()
  const open = useUiStore((s) => s.settingsOpen)
  const setOpen = useUiStore((s) => s.setSettingsOpen)
  const settings = useAppStore((s) => s.settings)
  const patch = useAppStore((s) => s.patchSettings)

  if (!open) return null

  const set = (p: Partial<AppSettings>) => {
    void patch(p)
  }

  const chooseDir = async (): Promise<void> => {
    const dir = await window.api.chooseOutputDir()
    if (dir) set({ defaultOutputDir: dir })
  }

  return (
    <div className="modal-backdrop" onClick={() => setOpen(false)}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">{t('settings.title')}</div>
        <div className="modal-body">
          <label className="field">
            <span>{t('settings.engine')}</span>
            <select value={settings.engine} onChange={(e) => set({ engine: e.target.value as AppSettings['engine'] })}>
              <option value="birefnet">{t('settings.engine.birefnet')}</option>
              <option value="imgly">{t('settings.engine.imgly')}</option>
            </select>
          </label>
          <div className="hint">{t('settings.engine.hint')}</div>

          {settings.engine === 'imgly' && (
            <label className="field">
              <span>{t('settings.quality')}</span>
              <select value={settings.quality} onChange={(e) => set({ quality: e.target.value as AppSettings['quality'] })}>
                <option value="fast">{t('settings.quality.fast')}</option>
                <option value="balanced">{t('settings.quality.balanced')}</option>
              </select>
            </label>
          )}

          <label className="field">
            <span>{t('settings.device')}</span>
            <select value={settings.device} onChange={(e) => set({ device: e.target.value as AppSettings['device'] })}>
              <option value="auto">{t('settings.device.auto')}</option>
              <option value="cpu">{t('settings.device.cpu')}</option>
              <option value="gpu">{t('settings.device.gpu')}</option>
            </select>
          </label>

          <label className="field">
            <span>{t('settings.defringe')}</span>
            <select
              value={settings.defringe}
              onChange={(e) => set({ defringe: e.target.value as AppSettings['defringe'] })}
            >
              <option value="off">{t('settings.defringe.off')}</option>
              <option value="normal">{t('settings.defringe.normal')}</option>
              <option value="strong">{t('settings.defringe.strong')}</option>
            </select>
          </label>
          <div className="hint">{t('settings.defringe.hint')}</div>

          <label className="field">
            <span>{t('settings.theme')}</span>
            <select value={settings.theme} onChange={(e) => set({ theme: e.target.value as AppSettings['theme'] })}>
              <option value="dark">{t('settings.theme.dark')}</option>
              <option value="light">{t('settings.theme.light')}</option>
            </select>
          </label>

          <label className="field">
            <span>{t('settings.locale')}</span>
            <select value={settings.locale} onChange={(e) => set({ locale: e.target.value as AppSettings['locale'] })}>
              <option value="ja">日本語</option>
              <option value="en">English</option>
            </select>
          </label>

          <label className="field">
            <span>{t('settings.naming')}</span>
            <input
              type="text"
              value={settings.namingPattern}
              onChange={(e) => set({ namingPattern: e.target.value })}
            />
          </label>
          <div className="hint">{t('settings.namingHint')}</div>

          <label className="field">
            <span>{t('settings.outputDir')}</span>
            <div className="row">
              <input type="text" readOnly value={settings.defaultOutputDir || t('settings.outputDirNone')} />
              <button className="btn" onClick={chooseDir}>
                {t('settings.choose')}
              </button>
              {settings.defaultOutputDir && (
                <button className="btn ghost" onClick={() => set({ defaultOutputDir: null })}>
                  ×
                </button>
              )}
            </div>
          </label>
        </div>
        <div className="modal-foot">
          <button className="btn primary" onClick={() => setOpen(false)}>
            {t('settings.close')}
          </button>
        </div>
      </div>
    </div>
  )
}
