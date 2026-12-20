// Действие уведомления подписчиков о свободной рекламной площадке.
import { t, useLocale, localizeError } from '../Localization/LanguageSettings'
import { useRef, useState } from 'react'
import { apiRequest } from '../Api/ApiClient'
import { useWriteAction } from '../Api/useWriteAction'

export function AnnouncePlacement({ id }: { id: string }) {
  useLocale()
  const action = useWriteAction()
  const eventId = useRef<string | undefined>(undefined)
  const [confirm, setConfirm] = useState(false)
  const [sent, setSent] = useState(false)
  return <div>
    {!confirm ? <button type="button" className="button button-outline" onClick={() => { setConfirm(true); setSent(false) }}>{t("Сообщить, что площадка свободна")}</button> : <div className="record-fields">
      <p>{t("Отправить подписчикам уведомление об этой площадке?")}</p>
      <div className="record-actions">
        <button type="button" className="button button-red" disabled={action.busy} onClick={() => void action.run(async () => {
          eventId.current ??= crypto.randomUUID()
          await apiRequest('/api/placements/' + id + '/announce', { method: 'POST', body: JSON.stringify({ eventId: eventId.current }) })
          eventId.current = undefined
          setSent(true)
          setConfirm(false)
        })}>{t("Уведомить подписчиков")}</button>
        <button type="button" className="button button-outline" disabled={action.busy} onClick={() => setConfirm(false)}>{t("Отмена")}</button>
      </div>
    </div>}
    {sent && <p role="status">{t("Уведомление отправлено.")}</p>}
    {action.error && <p className="form-error" role="alert">{localizeError(action.error)}</p>}
  </div>
}
