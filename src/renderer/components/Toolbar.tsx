import { useJobStore } from '../store/jobStore'
import { useUiStore } from '../store/uiStore'
import { useT } from '../i18n'
import {
  actionOpen,
  actionRun,
  actionFlip,
  actionSaveSelected,
  actionSaveAll,
  actionToggleTheme,
  actionClear
} from '../actions'

export default function Toolbar() {
  const t = useT()
  const jobs = useJobStore((s) => s.jobs)
  const selectedId = useJobStore((s) => s.selectedId)
  const setSettingsOpen = useUiStore((s) => s.setSettingsOpen)

  const selected = jobs.find((j) => j.id === selectedId)
  const running = jobs.some((j) => j.status === 'processing')
  const doneCount = jobs.filter((j) => j.status === 'done').length
  const hasJobs = jobs.length > 0

  return (
    <div className="toolbar">
      <span className="brand">Vault&nbsp;Breaker</span>
      <button className="btn" onClick={actionOpen}>
        📂 {t('toolbar.open')}
      </button>
      <button className="btn primary" onClick={actionRun} disabled={!hasJobs}>
        {running ? '■ ' + t('toolbar.running') : '✨ ' + t('toolbar.run')}
      </button>
      <span className="sep" />
      <button className="btn" onClick={() => actionFlip('h')} disabled={!selected} title={t('toolbar.flipH')}>
        ⇄ {t('toolbar.flipH')}
      </button>
      <button className="btn" onClick={() => actionFlip('v')} disabled={!selected} title={t('toolbar.flipV')}>
        ⇅ {t('toolbar.flipV')}
      </button>
      <span className="sep" />
      <button className="btn" onClick={actionSaveSelected} disabled={!selected?.resultBytes}>
        💾 {t('toolbar.save')}
      </button>
      <button className="btn" onClick={actionSaveAll} disabled={doneCount < 1}>
        🗂 {t('toolbar.saveAll')}
      </button>
      <span className="spacer" />
      <button className="btn ghost" onClick={actionClear} disabled={!hasJobs} title={t('toolbar.clear')}>
        🗑
      </button>
      <button className="btn ghost" onClick={actionToggleTheme} title={t('toolbar.theme')}>
        🌓
      </button>
      <button className="btn ghost" onClick={() => setSettingsOpen(true)} title={t('toolbar.settings')}>
        ⚙
      </button>
    </div>
  )
}
