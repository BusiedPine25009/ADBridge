// Уведомление о переносе записи в корзину с действием возврата.
import { t, useLocale, localizeError } from '../Localization/LanguageSettings'
import { useEffect, useRef, useState } from 'react'
import { Check, X } from 'lucide-react'
import { restoreRecord } from './TrashActions'
import type { TrashRecord } from './TrashActions'

export default function TrashNotice({ record, motion, onDismiss, onRestored }: {
  record: TrashRecord
  motion: boolean
  onDismiss: () => void
  onRestored: (record: TrashRecord) => void
}) {
  useLocale()
  const inFlight = useRef(false)
  const [busy, setBusy] = useState(false)
  const [focused, setFocused] = useState(false)
  const [hovered, setHovered] = useState(false)
  const [hidden, setHidden] = useState(document.hidden)
  const [error, setError] = useState('')

  useEffect(() => {
    const visibility = () => setHidden(document.hidden)
    document.addEventListener('visibilitychange', visibility)
    return () => document.removeEventListener('visibilitychange', visibility)
  }, [])

  useEffect(() => {
    if (focused || hovered || hidden || busy || error) return
    const timer = window.setTimeout(onDismiss, 10000)
    return () => window.clearTimeout(timer)
  }, [focused, hovered, hidden, busy, error, onDismiss])

  async function undo() {
    if (inFlight.current) return
    inFlight.current = true
    setBusy(true)
    setError('')
    try {
      await restoreRecord(record)
      onRestored(record)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : t("Не удалось восстановить запись."))
      setBusy(false)
      inFlight.current = false
    }
  }

  return <aside className="trash-notice work-motion-surface" aria-label={t("Уведомление корзины")} data-motion={motion}
    onMouseEnter={() => setHovered(true)} onMouseLeave={() => setHovered(false)}
    onFocus={() => setFocused(true)} onBlur={event => {
      if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false)
    }}>
    <div className="trash-notice-message">
      <Check size={19} aria-hidden="true" />
      <div><p role="status">{t("Перемещено в корзину")}</p><p className="trash-notice-title">{record.title}</p></div>
    </div>
    <div className="trash-notice-actions">
      <button type="button" className="button button-outline" disabled={busy} onClick={() => void undo()}>
        {busy ? t("Возвращаем…") : t("Вернуть")}
      </button>
      <button type="button" className="trash-notice-close" aria-label={t("Закрыть уведомление")} disabled={busy} onClick={onDismiss}>
        <X size={18} aria-hidden="true" />
      </button>
    </div>
    {error && <p role="alert" className="form-error">{localizeError(error)}</p>}
  </aside>
}
