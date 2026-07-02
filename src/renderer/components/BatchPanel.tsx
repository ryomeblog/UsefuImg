import { useJobStore, type JobStatus } from '../store/jobStore'
import { useT, type TFunc } from '../i18n'

function statusLabel(t: TFunc, s: JobStatus): string {
  return t('job.' + s)
}

export default function BatchPanel() {
  const t = useT()
  const jobs = useJobStore((s) => s.jobs)
  const selectedId = useJobStore((s) => s.selectedId)
  const select = useJobStore((s) => s.select)
  const remove = useJobStore((s) => s.remove)

  return (
    <div className="batch">
      <div className="batch-head">
        {t('batch.title')} ({jobs.length})
      </div>
      <div className="batch-list">
        {jobs.map((j) => (
          <div
            key={j.id}
            className={'batch-item' + (j.id === selectedId ? ' active' : '')}
            onClick={() => select(j.id)}
          >
            <img className="thumb checker" src={j.resultUrl || j.srcUrl} alt="" draggable={false} />
            <div className="bi-main">
              <div className="bi-name" title={j.name}>
                {j.name}
              </div>
              <div className={'bi-status s-' + j.status}>
                {statusLabel(t, j.status)}
                {j.status === 'processing' ? ` ${Math.round(j.progress * 100)}%` : ''}
              </div>
              {j.status === 'processing' && (
                <div className="bi-bar">
                  <span style={{ width: `${Math.round(j.progress * 100)}%` }} />
                </div>
              )}
            </div>
            <button
              className="bi-del"
              onClick={(e) => {
                e.stopPropagation()
                remove(j.id)
              }}
              title="×"
            >
              ×
            </button>
          </div>
        ))}
      </div>
    </div>
  )
}
