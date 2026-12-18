import { useRef, useState } from 'react'
import { Flag } from 'lucide-react'
import { Link } from 'react-router-dom'
import { apiRequest } from './api'
import { useWriteAction } from './useWriteAction'
import { DataState, useApiData } from './WorkspaceRecords'

export const reportReasons: Record<string, string> = {
  spam: 'Спам', fraud: 'Обман или мошенничество', inappropriate: 'Недопустимое содержание', other: 'Другая причина',
}
export const reportStatuses: Record<string, string> = {
  new: 'Новая', review: 'На рассмотрении', resolved: 'Решена', rejected: 'Отклонена',
}
export const targetLabels: Record<string, string> = {
  profile: 'Профиль', placement: 'Площадка', request: 'Заявка', report: 'Жалоба',
}

export function displayDate(value: string) {
  return new Date(value.endsWith('Z') || /[+-]\d\d:\d\d$/.test(value) ? value : value + 'Z').toLocaleString('ru-RU')
}

export type Report = {
  id: string; targetKind: string; targetId: string; targetTitle: string; reason: string
  description: string | null; status: string; createdAtUtc: string; resolution: string | null
  updatedAtUtc: string | null
}

export function ReportButton({ kind, id }: { kind: 'profile' | 'placement' | 'request'; id: string }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const action = useWriteAction()
  const [sent, setSent] = useState(false)
  return <div className="report-action">
    <button ref={trigger} type="button" className="button button-outline" disabled={sent}
      aria-haspopup="dialog" onClick={() => dialog.current?.showModal()}><Flag size={15} aria-hidden="true" />Пожаловаться</button>
    {sent && <p className="record-notice" role="status">Жалоба отправлена. <Link className="work-text-link" to="/reports">Мои жалобы</Link></p>}
    <dialog ref={dialog} className="record-confirm" aria-label="Отправить жалобу"
      onClose={() => trigger.current?.focus()} onCancel={event => { if (action.busy) event.preventDefault() }}>
      <h2>Пожаловаться</h2>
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
        <label htmlFor={'reason-' + id}>Причина</label><select id={'reason-' + id} name="reason" required defaultValue="">
          <option value="" disabled>Выберите причину</option>
          {Object.entries(reportReasons).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select>
        <label>Описание (необязательно)<textarea name="description" rows={3} maxLength={1000} /></label>
        {action.error && <p className="form-error" role="alert">{action.error}</p>}
        <div className="record-actions">
          <button className="button button-red" disabled={action.busy}>Отправить жалобу</button>
          <button type="button" className="button button-outline" disabled={action.busy} onClick={() => dialog.current?.close()}>Отмена</button>
        </div>
      </form>
    </dialog>
  </div>
}

export function BlockButton({ id, blocked, changed }: { id: string; blocked: boolean; changed: () => void }) {
  const [confirm, setConfirm] = useState(false)
  const action = useWriteAction()
  return <div className="report-action">
    {!confirm ? <button type="button" className="button button-outline" onClick={() => setConfirm(true)}>
      {blocked ? 'Разблокировать пользователя' : 'Заблокировать пользователя'}
    </button> : <div className="work-panel block-confirm">
      <p>{blocked ? 'Снять вашу личную блокировку?' : 'Новые предложения и личные сообщения в обе стороны будут ограничены. По действующим сделкам можно отправлять и принимать результат, отменять сделку и оставлять отзывы после завершения.'}</p>
      <div className="record-actions">
        <button className="button button-red" disabled={action.busy} onClick={() => void action.run(async () => {
          await apiRequest('/api/blocks/' + encodeURIComponent(id), { method: blocked ? 'DELETE' : 'PUT' })
          setConfirm(false)
          changed()
        })}>{blocked ? 'Разблокировать' : 'Заблокировать'}</button>
        <button className="button button-outline" disabled={action.busy} onClick={() => setConfirm(false)}>Отмена</button>
      </div>
    </div>}
    {blocked && <p className="record-message">Вы заблокировали пользователя. История сделок доступна.</p>}
    {action.error && <p className="form-error" role="alert">{action.error}</p>}
  </div>
}

export function MyReportsPage() {
  const query = useApiData<Report[]>('/api/reports/mine', 5000)
  return <main className="work-page">
    <div className="work-page-heading"><h1>Мои жалобы</h1></div>
    <DataState query={query}>{reports => reports.length ? <div className="deal-stack">
      {reports.map(report => <article className="work-panel deal-panel" key={report.id} id={'report-' + report.id}>
        <div className="deal-list-status"><span className="work-status-pill">{reportStatuses[report.status]}</span>
          <span className="record-meta">{displayDate(report.createdAtUtc)}</span></div>
        <h2>{report.targetTitle}</h2>
        <p>{targetLabels[report.targetKind]} · {reportReasons[report.reason]}</p>
        {report.description && <p className="record-description">{report.description}</p>}
        {report.resolution && <div className="record-message"><strong>Комментарий модератора</strong><p>{report.resolution}</p></div>}
      </article>)}
    </div> : <p className="record-message">У вас пока нет жалоб.</p>}</DataState>
  </main>
}
