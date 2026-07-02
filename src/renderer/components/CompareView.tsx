import { useRef } from 'react'
import { useJobStore } from '../store/jobStore'
import { useUiStore } from '../store/uiStore'
import { useT } from '../i18n'
import { actionRun } from '../actions'

export default function CompareView() {
  const t = useT()
  const jobs = useJobStore((s) => s.jobs)
  const selectedId = useJobStore((s) => s.selectedId)
  const pos = useUiStore((s) => s.comparePos)
  const setPos = useUiStore((s) => s.setComparePos)
  const ref = useRef<HTMLDivElement>(null)
  const dragging = useRef(false)

  const job = jobs.find((j) => j.id === selectedId)
  if (!job) return <div className="compare empty">{t('compare.empty')}</div>

  const hasResult = !!job.resultUrl
  const processing = job.status === 'processing'
  const flipStyle = { transform: `scale(${job.flip.h ? -1 : 1}, ${job.flip.v ? -1 : 1})` }

  const updateX = (clientX: number): void => {
    const el = ref.current
    if (!el) return
    const r = el.getBoundingClientRect()
    setPos(((clientX - r.left) / r.width) * 100)
  }

  return (
    <div className="compare">
      <div
        className="stage checker"
        ref={ref}
        onPointerDown={
          hasResult
            ? (e) => {
                dragging.current = true
                updateX(e.clientX)
                ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
              }
            : undefined
        }
        onPointerMove={
          hasResult
            ? (e) => {
                if (dragging.current) updateX(e.clientX)
              }
            : undefined
        }
        onPointerUp={hasResult ? () => (dragging.current = false) : undefined}
      >
        {/* Before: 元画像（不透明） */}
        <img className="layer" style={flipStyle} src={job.srcUrl} draggable={false} alt="before" />

        {/* After: 市松の上に透過結果。左 pos% に切り抜き */}
        {hasResult && (
          <div className="after checker" style={{ clipPath: `inset(0 ${100 - pos}% 0 0)` }}>
            <img className="layer" style={flipStyle} src={job.resultUrl} draggable={false} alt="after" />
          </div>
        )}

        {hasResult && (
          <>
            <div className="handle" style={{ left: `${pos}%` }}>
              <div className="grip" />
            </div>
            <span className="badge left">{t('compare.after')}</span>
            <span className="badge right">{t('compare.before')}</span>
          </>
        )}

        {processing && (
          <div className="overlay">
            <div className="spinner" />
            <div className="ov-text">
              {t('compare.processing')} {Math.round(job.progress * 100)}%
            </div>
          </div>
        )}

        {!hasResult && !processing && (
          <div className="overlay">
            <button className="btn primary lg" onClick={actionRun}>
              ✨ {t('compare.run')}
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
