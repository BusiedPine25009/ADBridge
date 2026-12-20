// Настройка аудитории публикации заявки и снятие с публикации.
import { t, useLocale, localizeError } from '../Localization/LanguageSettings'
import { useState } from 'react'
import { apiRequest } from '../Api/ApiClient'
import type { AdRequest } from '../Records/RecordTypes'
import { useWriteAction } from '../Api/useWriteAction'

export function PublishRequest({ item, changed }: { item: AdRequest; changed: () => void }) {
  useLocale()
  const action = useWriteAction()
  const [choosing, setChoosing] = useState(false)
  const submit = (audience: string | null) => void action.run(async () => {
    await apiRequest('/api/ad-requests/' + item.id + '/publication', {
      method: 'PUT', body: JSON.stringify({ audience }),
    })
    setChoosing(false)
    changed()
  })
  return <div className="record-fields">
    {item.audience && <p>{t("Опубликована · ")}{item.audience === 'all' ? t("для всех вошедших") : t("для подписчиков")}</p>}
    {!choosing ? <div className="record-actions">
      <button type="button" className="button button-outline" onClick={() => setChoosing(true)}>
        {item.audience ? t("Изменить аудиторию") : t("Опубликовать")}
      </button>
      {item.audience && <button type="button" className="button button-outline" disabled={action.busy}
        onClick={() => submit(null)}>{t("Снять с публикации")}</button>}
    </div> : <form className="record-fields" onSubmit={event => {
      event.preventDefault()
      submit(String(new FormData(event.currentTarget).get('audience')))
    }}>
      <p>{t("В ленте будут видны название, описание, город, страна, формат, бюджет и даты. Фотографии и контакты останутся в личной заявке.")}</p>
      <label>{t("Аудитория")}<select name="audience" defaultValue={item.audience ?? 'all'}>
        <option value="all">{t("Для всех вошедших")}</option>
        <option value="followers">{t("Для подписчиков")}</option>
      </select></label>
      <div className="record-actions">
        <button className="button button-red" disabled={action.busy}>{item.audience ? t("Сохранить аудиторию") : t("Подтвердить публикацию")}</button>
        <button type="button" className="button button-outline" disabled={action.busy} onClick={() => setChoosing(false)}>{t("Отмена")}</button>
      </div>
    </form>}
    {action.error && <p className="form-error" role="alert">{localizeError(action.error)}</p>}
  </div>
}
