import { useT } from '../i18n'
import { actionOpen } from '../actions'

export default function Dropzone() {
  const t = useT()
  return (
    <div className="dropzone">
      <div className="dropzone-inner">
        <div className="dz-icon">🖼️</div>
        <div className="dz-title">{t('empty.title')}</div>
        <div className="dz-hint">{t('empty.hint')}</div>
        <button className="btn primary lg" onClick={actionOpen}>
          {t('empty.open')}
        </button>
      </div>
    </div>
  )
}
