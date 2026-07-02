import { useJobStore } from '../store/jobStore'
import { useAppStore } from '../store/appStore'
import { useT } from '../i18n'

export default function StatusBar() {
  const t = useT()
  const jobs = useJobStore((s) => s.jobs)
  const selectedId = useJobStore((s) => s.selectedId)
  const engineStatus = useAppStore((s) => s.engineStatus)
  const deviceInUse = useAppStore((s) => s.deviceInUse)

  const selected = jobs.find((j) => j.id === selectedId)
  const total = jobs.length
  const done = jobs.filter((j) => j.status === 'done').length
  const missing = engineStatus === 'models-missing'
  const engineText = missing ? t('status.modelsMissing') : t('status.offline')

  return (
    <div className="statusbar">
      <span className={missing ? 'dot warn' : 'dot ok'}>● {engineText}</span>
      <span className="spacer" />
      {deviceInUse && (
        <span className="si">
          {t('status.device')}: {deviceInUse.toUpperCase()}
        </span>
      )}
      {selected?.width ? (
        <span className="si">
          {t('status.size')}: {selected.width}×{selected.height}
        </span>
      ) : null}
      {total > 0 && <span className="si">{t('status.done', { done, total })}</span>}
    </div>
  )
}
