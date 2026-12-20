// Обзор администратора, пользователи, жалобы, публикации, сделки и журнал.
import { supportStatuses, supportPriorities } from '../Support/SupportPages'
import { t, useLocale, formatNumber, localizeError } from '../Localization/LanguageSettings'
import { useState } from 'react'
import type { ReactNode } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ClipboardList, Flag, Handshake, History, LayoutGrid, ShieldAlert, Users, HelpCircle } from 'lucide-react'
import { DataState, useApiData, useSearchData } from '../Api/ApiData'
import { formatMoney, formatPeriod } from '../Localization/DisplayFormatting'
import { SearchField, useUrlFilters } from '../Components/SearchFilters'
import { apiRequest } from '../Api/ApiClient'
import Avatar from '../Components/Avatar'
import { reportReasons, reportStatuses, targetLabels, displayDate } from './ReportPages'
import type { Report } from './ReportPages'
import { useWriteAction } from '../Api/useWriteAction'

const publicationStatuses: Record<string, string> = {
  get published() { return t("Опубликована") }, get private() { return t("Не опубликована") }, get hidden() { return t("Скрыта модератором") }, get cancelled() { return t("Отменена") },
  get archived() { return t("В архиве") }, get deleted() { return t("В корзине") },
}
const dealStatuses = { get active() { return t("В работе") }, get completed() { return t("Завершена") }, get cancelled() { return t("Отменена") } }
const userStatuses = { get active() { return t("Доступен") }, get restricted() { return t("Ограничен") } }
const operationLabels: Record<string, string> = {
  get restrict() { return t("Ограничение аккаунта") }, get release() { return t("Снятие ограничения") }, get hide() { return t("Скрытие публикации") },
  get 'report-review'() { return t("Жалоба принята к рассмотрению") }, get 'report-resolved'() { return t("Жалоба решена") }, get 'report-rejected'() { return t("Жалоба отклонена") },
  get 'support-reply'() { return t("Ответ поддержки") }, get 'support-status'() { return t("Изменение статуса обращения") }, get 'support-priority'() { return t("Изменение приоритета обращения") },
}
type Page<T> = { items: T[]; total: number; page: number; pageSize: number }

function AdminHeading({ title, children }: { title: string; children?: ReactNode }) {
  useLocale()
  return <div className="work-page-heading"><div><h1>{title}</h1>{children}</div></div>
}

function UserLink({ id, name }: { id: string; name?: string | null }) {
  useLocale()
  return <Link className="work-text-link" to={'/admin/users/' + encodeURIComponent(id)}>{name || id}</Link>
}

function Pill({ status, labels }: { status: string; labels: Record<string, string> }) {
  useLocale()
  return <span className={'work-status-pill admin-status-' + status}>{labels[status] ?? status}</span>
}

function AdminList<T>({ endpoint, title, statuses, extra, children }: {
  endpoint: string; title: string; statuses: Record<string, string>
  extra?: { name: string; label: string; options: Record<string, string> }
  children: (item: T, reload: () => void) => ReactNode
}) {
  useLocale()
  const { params, setFilter, reset } = useUrlFilters()
  const query = useSearchData<Page<T>>('/api/admin/' + endpoint, params)
  function pageUrl(page: number) {
    const next = new URLSearchParams(params)
    next.set('page', String(page))
    return '?' + next
  }
  return <main className="work-page admin-page">
    <AdminHeading title={title} />
    <form className="work-panel admin-filters record-fields" onSubmit={event => event.preventDefault()}>
      <SearchField label={t("Поиск")} name="q" maxLength={150} value={params.get('q') ?? ''} onChange={value => setFilter('q', value)} placeholder={t("Название, имя или ID")} />
      <label>{t("Статус")}<select name="status" value={params.get('status') ?? ''} onChange={event => setFilter('status', event.target.value)}>
        <option value="">{t("Все статусы")}</option>
        {Object.entries(statuses).map(([key, name]) => <option key={key} value={key}>{name}</option>)}
      </select></label>
      {extra && <label>{extra.label}<select name={extra.name} value={params.get(extra.name) ?? ''} onChange={event => setFilter(extra.name, event.target.value)}>
        <option value="">{t("Все")}</option>
        {Object.entries(extra.options).map(([key, value]) => <option key={key} value={key}>{value}</option>)}
      </select></label>}
      <div className="record-actions">
        <button type="button" className="button button-outline" disabled={!params.size} onClick={() => reset()}>{t("Сбросить")}</button>
      </div>
    </form>
    <DataState query={query}>{data => <>
      <p className="record-meta" role="status">{t("Найдено: ")}{data.total}</p>
      {data.items.length ? <div className="admin-list">{data.items.map(item => children(item, query.reload))}</div>
        : <p className="record-message">{t("Записей по этим условиям пока нет.")}</p>}
      {data.total > data.pageSize && <nav className="record-actions" aria-label={t("Страницы списка")}>
        {data.page > 1 && <Link className="button button-outline" to={pageUrl(data.page - 1)}>{t("Предыдущая")}</Link>}
        <span>{t("Страница ")}{data.page}{t(" из ")}{Math.ceil(data.total / data.pageSize)}</span>
        {data.page * data.pageSize < data.total && <Link className="button button-outline" to={pageUrl(data.page + 1)}>{t("Следующая")}</Link>}
      </nav>}
    </>}</DataState>
  </main>
}

function ReasonAction({ label, endpoint, method = 'POST', payload, changed, withUntil = false, explanation }: {
  label: string; endpoint: string; method?: 'POST' | 'PUT'; payload?: (reason: string) => object
  changed: () => void; withUntil?: boolean; explanation?: string
}) {
  useLocale()
  const [open, setOpen] = useState(false)
  const action = useWriteAction()
  return <div className="admin-action">
    {!open ? <button className="button button-outline" onClick={() => setOpen(true)}>{label}</button>
      : <form className="record-fields admin-action-form" onSubmit={event => {
        event.preventDefault()
        const values = new FormData(event.currentTarget)
        const reason = String(values.get('reason')).trim()
        const until = String(values.get('until') ?? '')
        void action.run(async () => {
          const body = { ...(payload ? payload(reason) : { reason }), ...(withUntil ? { until: until ? new Date(until).toISOString() : null } : {}) }
          await apiRequest(endpoint, { method, body: JSON.stringify(body) })
          setOpen(false)
          changed()
        })
      }}>
        {explanation && <p>{explanation}</p>}
        <label>{t("Комментарий / причина")}<textarea name="reason" required maxLength={600} rows={2} /></label>
        {withUntil && <label>{t("Срок (пусто — бессрочно)")}<input type="datetime-local" name="until" /></label>}
        {action.error && <p className="form-error" role="alert">{localizeError(action.error)}</p>}
        <div className="record-actions">
          <button className="button button-red" disabled={action.busy}>{label}</button>
          <button type="button" className="button button-outline" disabled={action.busy} onClick={() => setOpen(false)}>{t("Отмена")}</button>
        </div>
      </form>}
  </div>
}

export function AdminOverview() {
  useLocale()
  const query = useApiData<Record<string, number>>('/api/admin/overview')
  const newReports = useApiData<Page<Report>>('/api/admin/reports?status=new')
  const metrics = [
    { key: 'users', label: t("Аккаунты"), icon: Users, to: '/admin/users' },
    { key: 'restricted', label: t("Ограниченные аккаунты"), icon: ShieldAlert, to: '/admin/users?status=restricted' },
    { key: 'reports', label: t("Открытые жалобы"), icon: Flag, to: '/admin/reports?status=open' },
    { key: 'placements', label: t("Опубликованные площадки"), icon: LayoutGrid, to: '/admin/placements?status=published' },
    { key: 'requests', label: t("Опубликованные заявки"), icon: ClipboardList, to: '/admin/requests?status=published' },
    { key: 'deals', label: t("Активные сделки"), icon: Handshake, to: '/admin/deals?status=active' },
    { key: 'actions', label: t("Действия модераторов"), icon: History, to: '/admin/audit' },
    { key: 'support', label: t("Открытые обращения"), icon: HelpCircle, to: '/admin/support?status=open' },
  ]
  return <main className="work-page admin-page">
    <AdminHeading title={t("Обзор")}><p>{t("Состояние платформы и очередь модерации.")}</p></AdminHeading>
    <div className="work-panel admin-report-shortcut">
      <Link className="button button-red" to="/admin/reports?status=new"><Flag size={16} aria-hidden="true" />{t("Открыть новые жалобы")}</Link>
      <DataState query={newReports} loadingLabel={t("Загружаем количество жалоб…")}>{data => <div className="admin-report-count" role="status">
        <span>{t("Новых жалоб")}</span><strong>{data.total}</strong>
      </div>}</DataState>
    </div>
    <DataState query={query}>{data => <div className="admin-metrics">{metrics.map(({ key, label, icon: Icon, to }) =>
      <Link className="work-panel admin-metric" key={key} to={to}>
        <span className="admin-metric-label">{label}</span>
        <span className="admin-metric-icon"><Icon aria-hidden="true" /></span>
        <strong>{formatNumber(data[key])}</strong>
      </Link>)}</div>}</DataState>
  </main>
}

type AdminUser = {
  id: string; name: string; email: string | null; description: string | null; city: string | null; avatarId: string | null; isAdmin: boolean; restricted: boolean
  restrictionReason: string | null; restrictedUntilUtc: string | null; reportsReceived: number; reportsSent: number
}
type Publication = {
  id: string; ownerId: string; title: string; description: string | null; city: string | null; format: string | null
  price: number | null; status: string; moderationReason: string | null
}
type UserDetails = { account: AdminUser; canRestrict: boolean; placements: Publication[]; requests: Publication[]; reports: {status: string; count: number}[] }

export function AdminUsers() {
  useLocale()
  return <AdminList<AdminUser> title={t("Пользователи")} endpoint="users" statuses={userStatuses}
    extra={{name:'role', label:t("Роль"), options:{admin:t("Администратор"), user:t("Пользователь")}}}>
    {item => <article className="work-panel admin-row" key={item.id}>
      <div><h3><UserLink id={item.id} name={item.name} /></h3><p>{item.email || t("Email не указан")}</p></div>
      <div><span className="record-meta">{item.isAdmin ? t("Администратор") : t("Пользователь")}</span><br />
        <Pill status={item.restricted ? 'restricted' : 'active'} labels={userStatuses} /></div>
      <p>{t("Жалоб на аккаунт: ")}<strong>{item.reportsReceived}</strong></p>
      <Link className="work-text-link" to={'/admin/users/' + encodeURIComponent(item.id)}>{t("Открыть аккаунт")}</Link>
    </article>}
  </AdminList>
}

export function AdminUserDetail() {
  useLocale()
  const { id } = useParams()
  const query = useApiData<UserDetails>('/api/admin/users/' + encodeURIComponent(id ?? ''))
  return <main className="work-page admin-page">
    <Link className="records-back" to="/admin/users">{t("К списку пользователей")}</Link>
    <DataState query={query}>{({account, placements, requests, reports, canRestrict}) => <>
      <AdminHeading title={account.name}><p>{account.email || t("Email не указан")} · {account.isAdmin ? t("Администратор") : t("Пользователь")}</p></AdminHeading>
      <section className="work-panel deal-panel">
        <div className="profile-summary"><Avatar name={account.name} avatarId={account.avatarId} />
          <div><h2>{t("Профиль")}</h2>{account.city && <p>{account.city}</p>}</div>
        </div>
        {account.description && <p className="record-description">{account.description}</p>}
        <Link className="work-text-link" to={'/profiles/' + account.id}>{t("Открыть публичный профиль")}</Link>
      </section>
      <section className="work-panel deal-panel">
        <h2>{t("Доступ к аккаунту")}</h2>
        <div><Pill status={account.restricted ? 'restricted' : 'active'} labels={userStatuses} /></div>
        {account.restrictionReason && <p className="record-description">
          {account.restrictionReason} · {account.restrictedUntilUtc ? displayDate(account.restrictedUntilUtc) : t("Бессрочно")}
        </p>}
        {!canRestrict ? <p>{t("Собственный административный аккаунт ограничить нельзя.")}</p> : account.restricted
          ? <ReasonAction label={t("Разблокировать")} endpoint={'/api/admin/users/' + account.id + '/release'} changed={query.reload} />
          : <ReasonAction label={t("Ограничить доступ")} method="PUT" endpoint={'/api/admin/users/' + account.id + '/restriction'} withUntil
              explanation={t("Защищённые разделы и новые входы будут недоступны до окончания срока или разблокировки.")} changed={query.reload} />}
      </section>
      <section className="work-panel deal-panel"><h2>{t("Статистика жалоб")}</h2>
        <p>{t("Получено: ")}{account.reportsReceived}{t(" · Отправлено: ")}{account.reportsSent}</p>
        {reports.map(report => <p key={report.status}>{reportStatuses[report.status]}: {report.count}</p>)}
      </section>
      {([{title:t("Опубликованные площадки"), items:placements, path:'placements'}, {title:t("Заявки"), items:requests, path:'requests'}]).map(group =>
        <section className="work-panel deal-panel" key={group.path}><h2>{group.title}</h2>
          {group.items.length ? group.items.map(item => <p key={item.id}>
            <Link className="work-text-link" to={'/admin/' + group.path + '?q=' + item.id}>{item.title}</Link> <Pill status={item.status} labels={publicationStatuses} />
          </p>) : <p>{t("Записей пока нет.")}</p>}
        </section>)}
    </>}</DataState>
  </main>
}

type AdminReport = Report & { reporterId: string; reporter: string | null; targetOwnerId: string; moderatorId: string | null }

function ReportRow({ item, changed }: { item: AdminReport; changed: () => void }) {
  useLocale()
  const endpoint = '/api/admin/reports/' + item.id + '/decision'
  const closed = item.status === 'resolved' || item.status === 'rejected'
  const target = item.targetKind === 'profile' ? '/admin/users/' + item.targetId :
    '/admin/' + (item.targetKind === 'placement' ? 'placements' : 'requests') + '?q=' + item.targetId
  return <article className="work-panel admin-record" key={item.id}>
    <div className="admin-record-heading"><div>
      <p className="record-meta">{targetLabels[item.targetKind]} · {displayDate(item.createdAtUtc)}</p>
      <h2><Link to={target}>{item.targetTitle}</Link></h2>
    </div><Pill status={item.status} labels={reportStatuses} /></div>
    <p><strong>{reportReasons[item.reason]}</strong>{t(" · Автор жалобы: ")}<UserLink id={item.reporterId} name={item.reporter} /></p>
    {item.description && <p className="record-description">{item.description}</p>}
    {item.resolution && <p className="record-message">{item.resolution} {item.moderatorId && <>· <UserLink id={item.moderatorId} /></>}</p>}
    {!closed && <div className="record-actions">
      {item.status === 'new' && <ReasonAction label={t("Принять к рассмотрению")} endpoint={endpoint} payload={comment => ({status:'review', comment})} changed={changed} />}
      <ReasonAction label={t("Решить жалобу")} endpoint={endpoint} payload={comment => ({status:'resolved', comment})} changed={changed} />
      <ReasonAction label={t("Отклонить жалобу")} endpoint={endpoint} payload={comment => ({status:'rejected', comment})} changed={changed} />
      {item.targetKind !== 'profile' && <ReasonAction label={t("Скрыть публикацию")} endpoint={endpoint}
        payload={comment => ({status:'resolved', comment, hidePublication:true})} changed={changed}
        explanation={t("Владелец получит уведомление. История связанных сделок будет сохранена.")} />}
    </div>}
  </article>
}

export function AdminReports() {
  useLocale()
  return <AdminList<AdminReport> title={t("Жалобы")} endpoint="reports" statuses={{ open: t("Все необработанные"), ...reportStatuses }}>
    {(item, changed) => <ReportRow item={item} changed={changed} key={item.id} />}
  </AdminList>
}

const formats = { get blogger() { return t("Блогер") }, get banner() { return t("Баннер") }, get bus() { return t("Автобус") }, get screen() { return t("Цифровой экран") }, get facade() { return t("Фасад") }, get stop() { return t("Остановка") }, get car() { return t("Автомобиль") } }
export function AdminPublications({ kind }: { kind: 'placement' | 'request' }) {
  useLocale()
  return <AdminList<Publication> title={kind === 'placement' ? t("Площадки") : t("Заявки")}
    endpoint={kind === 'placement' ? 'placements' : 'requests'} statuses={publicationStatuses}
    extra={{name:'format',label:t("Формат"),options:formats}}>
    {(item, changed) => <article key={item.id} className="work-panel admin-record">
      <div className="admin-record-heading">
        <div><p className="record-meta">{[item.city, item.format && t(formats[item.format as keyof typeof formats] ?? item.format)].filter(Boolean).join(' · ')}</p><h2>{item.title}</h2></div>
        <Pill status={item.status} labels={publicationStatuses} />
      </div>
      <p>{t("Владелец: ")}<UserLink id={item.ownerId} /> · {formatMoney(item.price)}</p>
      <p className="record-meta">ID {item.id}</p>
      {item.description && <p className="record-description">{item.description}</p>}
      {item.moderationReason && <p className="record-message">{item.moderationReason}</p>}
      {kind === 'placement' && item.status === 'published' && <Link className="work-text-link" to={'/catalog/' + item.id}>{t("Открыть площадку и фотографии")}</Link>}
      {item.status === 'published' && <ReasonAction label={t("Скрыть публикацию")} endpoint={'/api/admin/publications/' + kind + '/' + item.id + '/hide'}
        explanation={t("Публикация исчезнет из каталога и публичной ленты.")} changed={changed} />}
    </article>}
  </AdminList>
}

type Deal = { id: string; placementTitle: string; status: string; amountKzt: number; startDate: string; endDate: string; acceptedAtUtc: string
  advertiserId: string; publisherId: string; advertiser: string | null; publisher: string | null; placementId: string; requestId: string }

export function AdminDeals() {
  useLocale()
  return <AdminList<Deal> title={t("Сделки")} endpoint="deals" statuses={dealStatuses}>
    {item => <article key={item.id} className="work-panel admin-record">
      <div className="admin-record-heading"><h2>{item.placementTitle}</h2><Pill status={item.status} labels={dealStatuses} /></div>
      <p>{formatMoney(item.amountKzt)} · {formatPeriod(item.startDate, item.endDate)}</p>
      <p>{t("Рекламодатель: ")}<UserLink id={item.advertiserId} name={item.advertiser} />{t(" · Владелец: ")}<UserLink id={item.publisherId} name={item.publisher} /></p>
      <div className="record-actions">
        <Link className="work-text-link" to={'/admin/placements?q=' + item.placementId}>{t("Площадка")}</Link>
        <Link className="work-text-link" to={'/admin/requests?q=' + item.requestId}>{t("Заявка")}</Link>
      </div>
      <p className="record-meta">{item.id} · {displayDate(item.acceptedAtUtc)}</p>
    </article>}
  </AdminList>
}

type Audit = { id: number; moderatorId: string; targetKind: string; targetId: string; operation: string; reason: string; createdAtUtc: string }
export function AdminAudit() {
  useLocale()
  return <AdminList<Audit> title={t("Журнал действий")} endpoint="audit" statuses={operationLabels}>
    {item => <article key={item.id} className="work-panel admin-record">
      <div className="admin-record-heading"><h2>{operationLabels[item.operation]}</h2><time>{displayDate(item.createdAtUtc)}</time></div>
      <p className="record-description">{item.targetKind === 'support' ? supportAuditReason(item.operation, item.reason) : item.reason}</p>
      <p>{t("Модератор: ")}<UserLink id={item.moderatorId} /> · {targetLabels[item.targetKind]} · {item.targetId}</p>
    </article>}
  </AdminList>
}

function supportAuditReason(operation: string, value: string) {
  if (operation === 'support-reply') return t('Ответ технической поддержки')
  if (operation === 'support-status') return supportStatuses[value] ?? value
  return supportPriorities[value] ?? t('Автоматически')
}
