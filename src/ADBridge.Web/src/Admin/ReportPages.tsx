// Форма жалобы, список своих жалоб, причины и статусы.
import { t, useLocale, locale, localizeError } from '../Localization/LanguageSettings'
import { useRef, useState } from 'react'
import { Flag } from 'lucide-react'
import { Link } from 'react-router-dom'
import { apiRequest } from '../Api/ApiClient'
import { useWriteAction } from '../Api/useWriteAction'
import { DataState, useApiData } from '../Api/ApiData'

export const reportReasons: Record<string, string> = {
  get spam() { return t("Спам") }, get fraud() { return t("Обман или мошенничество") }, get inappropriate() { return t("Недопустимое содержание") }, get other() { return t("Другая причина") },
}
export const reportStatuses: Record<string, string> = {
  get new() { return t("Новая") }, get review() { return t("На рассмотрении") }, get resolved() { return t("Решена") }, get rejected() { return t("Отклонена") },
}
export const targetLabels: Record<string, string> = {
  get profile() { return t("Профиль") }, get placement() { return t("Площадка") }, get request() { return t("Заявка") }, get report() { return t("Жалоба") }, get support() { return t("Обращение") },
}

export function displayDate(value: string) {
  return new Date(value.endsWith('Z') || /[+-]\d\d:\d\d$/.test(value) ? value : value + 'Z').toLocaleString(locale())
}

export type Report = {
  id: string; targetKind: string; targetId: string; targetTitle: string; reason: string
  description: string | null; status: string; createdAtUtc: string; resolution: string | null
  updatedAtUtc: string | null
}

export function ReportButton({ kind, id }: { kind: 'profile' | 'placement' | 'request'; id: string }) {
  useLocale()
  const dialog = useRef<HTMLDialogElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const action = useWriteAction()
  const [sent, setSent] = useState(false)
  return <div className="report-action">
    <button ref={trigger} type="button" className="button button-outline" disabled={sent}
      aria-haspopup="dialog" onClick={() => dialog.current?.showModal()}><Flag size={15} aria-hidden="true" />{t("Пожаловаться")}</button>
    {sent && <p className="record-notice" role="status">{t("Жалоба отправлена. ")}<Link className="work-text-link" to="/reports">{t("Мои жалобы")}</Link></p>}
    <dialog ref={dialog} className="record-confirm" aria-label={t("Отправить жалобу")}
      onClose={() => trigger.current?.focus()} onCancel={event => { if (action.busy) event.preventDefault() }}>
      <h2>{t("Пожаловаться")}</h2>
      <form className="record-fields" onSubmit={event => {
        event.preventDefault()
        const data = new FormData(event.currentTarget)
        void action.run(async () => {
          await apiRequest('/api/reports', { method: 'POST', body: JSON.stringify({
            targetKind: kind, targetId: id, reason: data.get('reason'), description: data.get('description'),
          }) })
          dialog.current?.close()
          setSent(true)
        })
      }}>
        <label htmlFor={'reason-' + id}>{t("Причина")}</label><select id={'reason-' + id} name="reason" required defaultValue="">
          <option value="" disabled>{t("Выберите причину")}</option>
          {Object.entries(reportReasons).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select>
        <label>{t("Описание (необязательно)")}<textarea name="description" rows={3} maxLength={1000} /></label>
        {action.error && <p className="form-error" role="alert">{localizeError(action.error)}</p>}
        <div className="record-actions">
          <button className="button button-red" disabled={action.busy}>{t("Отправить жалобу")}</button>
          <button type="button" className="button button-outline" disabled={action.busy} onClick={() => dialog.current?.close()}>{t("Отмена")}</button>
        </div>
      </form>
    </dialog>
  </div>
}

export function BlockButton({ id, blocked, changed }: { id: string; blocked: boolean; changed: () => void }) {
  useLocale()
  const [confirm, setConfirm] = useState(false)
  const action = useWriteAction()
  return <div className="report-action">
    {!confirm ? <button type="button" className="button button-outline" onClick={() => setConfirm(true)}>
      {blocked ? t("Разблокировать пользователя") : t("Заблокировать пользователя")}
    </button> : <div className="work-panel block-confirm">
      <p>{blocked ? t("Снять вашу личную блокировку?") : t("Новые предложения и личные сообщения в обе стороны будут ограничены. По действующим сделкам можно отправлять и принимать результат, отменять сделку и оставлять отзывы после завершения.")}</p>
      <div className="record-actions">
        <button className="button button-red" disabled={action.busy} onClick={() => void action.run(async () => {
          await apiRequest('/api/blocks/' + encodeURIComponent(id), { method: blocked ? 'DELETE' : 'PUT' })
          setConfirm(false)
          changed()
        })}>{blocked ? t("Разблокировать") : t("Заблокировать")}</button>
        <button className="button button-outline" disabled={action.busy} onClick={() => setConfirm(false)}>{t("Отмена")}</button>
      </div>
    </div>}
    {blocked && <p className="record-message">{t("Вы заблокировали пользователя. История сделок доступна.")}</p>}
    {action.error && <p className="form-error" role="alert">{localizeError(action.error)}</p>}
  </div>
}

export function MyReportsPage() {
  useLocale()
  const query = useApiData<Report[]>('/api/reports/mine', 5000)
  return <main className="work-page">
    <div className="work-page-heading"><h1>{t("Мои жалобы")}</h1></div>
    <DataState query={query}>{reports => reports.length ? <div className="deal-stack">
      {reports.map(report => <article className="work-panel deal-panel" key={report.id} id={'report-' + report.id}>
        <div className="deal-list-status"><span className="work-status-pill">{reportStatuses[report.status]}</span>
          <span className="record-meta">{displayDate(report.createdAtUtc)}</span></div>
        <h2>{report.targetTitle}</h2>
        <p>{targetLabels[report.targetKind]} · {reportReasons[report.reason]}</p>
        {report.description && <p className="record-description">{report.description}</p>}
        {report.resolution && <div className="record-message"><strong>{t("Комментарий модератора")}</strong><p>{report.resolution}</p></div>}
      </article>)}
    </div> : <p className="record-message">{t("У вас пока нет жалоб.")}</p>}</DataState>
  </main>
}
