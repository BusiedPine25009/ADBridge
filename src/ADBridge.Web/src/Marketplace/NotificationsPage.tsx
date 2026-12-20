// Внутренние уведомления, их названия и маршруты к связанным записям.
import { t, useLocale, locale, localizeError } from '../Localization/LanguageSettings'
import { Bell } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { apiRequest } from '../Api/ApiClient'
import { DataState, useApiData } from '../Api/ApiData'
import { useWriteAction } from '../Api/useWriteAction'

type Notice = { id: number; kind: string; targetId: string; isRead: boolean; createdAtUtc: string }

const noticeLabels: Record<string, string> = {
  get 'report-decided'() { return t("По жалобе принято решение") }, get 'placement-moderated'() { return t("Площадка скрыта модератором") }, get 'request-moderated'() { return t("Заявка скрыта модератором") },
  get 'request-published'() { return t("Новая заявка из подписок") }, get 'deal-cancelled'() { return t("Сделка отменена") }, get 'placement-free'() { return t("Площадка из подписок свободна") },
  get 'support-reply'() { return t("Ответ технической поддержки") }, get 'support-status'() { return t("Статус обращения изменён") },
  get 'deal-submitted'() { return t("Результат отправлен на проверку") }, get 'deal-revision'() { return t("Работа возвращена на доработку") }, get 'deal-completed'() { return t("Сделка успешно завершена") },
  get offer() { return t("Новое предложение") }, get response() { return t("Новый отклик") }, get accepted() { return t("Предложение принято") },
  get declined() { return t("Предложение отклонено") }, get withdrawn() { return t("Предложение отозвано") }, get message() { return t("Новое сообщение в чате") },
}

function noticePath(item: Notice) {
  switch (item.kind) {
    case 'support-reply':
    case 'support-status': return '/support/tickets/' + item.targetId
    case 'report-decided': return '/reports#report-' + item.targetId
    case 'placement-moderated': return '/catalog/' + item.targetId
    case 'request-moderated': return '/requests/' + item.targetId
    case 'request-published': return '/open-requests/' + item.targetId
    case 'placement-free': return '/catalog/' + item.targetId
    case 'message': return '/chats/' + item.targetId
    case 'deal-cancelled':
    case 'deal-submitted':
    case 'deal-revision':
    case 'deal-completed':
    case 'accepted': return '/deals/' + item.targetId
    case 'declined': return '/offers?direction=outgoing#offer-' + item.targetId
    default: return '/offers#offer-' + item.targetId
  }
}

export function NotificationsPage() {
  useLocale()
  const query = useApiData<Notice[]>('/api/notifications', 5000)
  const navigate = useNavigate()
  const action = useWriteAction()
  return <main className="work-page">
    <div className="work-page-heading"><h1>{t("Уведомления")}</h1></div>
    {action.error && <p className="form-error" role="alert">{localizeError(action.error)}</p>}
    <DataState query={query}>{items => items.length ? <div className="work-panel notification-list">
      {items.map(item => <button key={item.id} className="notification-row" type="button" disabled={action.busy}
        onClick={() => void action.run(async () => {
          if (!item.isRead) await apiRequest('/api/notifications/' + item.id + '/read', { method: 'PUT' })
          navigate(noticePath(item))
        })}><Bell size={18} aria-hidden="true" />
        <span><strong>{noticeLabels[item.kind] ?? t("Обновление")}</strong>
          <time dateTime={item.createdAtUtc}>{new Date(item.createdAtUtc).toLocaleString(locale())}</time></span>
        {!item.isRead && <span className="work-unread">{t("Новое")}</span>}
      </button>)}
    </div> : <p className="record-message">{t("Уведомлений пока нет.")}</p>}</DataState>
  </main>
}
