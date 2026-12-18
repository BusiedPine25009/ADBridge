import { useState } from 'react'
import type { ReactNode } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ClipboardList, Flag, Handshake, History, LayoutGrid, ShieldAlert, Users } from 'lucide-react'
import { DataState, formatMoney, formatPeriod, useApiData, useSearchData } from './WorkspaceRecords'
import { SearchField, useUrlFilters } from './SearchFilters'
import { apiRequest } from './api'
import Avatar from './Avatar'
import { reportReasons, reportStatuses, targetLabels, displayDate } from './Reports'
import type { Report } from './Reports'
import { useWriteAction } from './useWriteAction'
import './admin.css'

const publicationStatuses: Record<string, string> = {
  published: 'Опубликована', private: 'Не опубликована', hidden: 'Скрыта модератором', cancelled: 'Отменена',
  archived: 'В архиве', deleted: 'В корзине',
}
const dealStatuses = { active: 'В работе', completed: 'Завершена', cancelled: 'Отменена' }
const userStatuses = { active: 'Доступен', restricted: 'Ограничен' }
const operationLabels: Record<string, string> = {
  restrict: 'Ограничение аккаунта', release: 'Снятие ограничения', hide: 'Скрытие публикации',
  'report-review': 'Жалоба принята к рассмотрению', 'report-resolved': 'Жалоба решена', 'report-rejected': 'Жалоба отклонена',
}
type Page<T> = { items: T[]; total: number; page: number; pageSize: number }

function AdminHeading({ title, children }: { title: string; children?: ReactNode }) {
  return <div className="work-page-heading"><div><h1>{title}</h1>{children}</div></div>
}

function UserLink({ id, name }: { id: string; name?: string | null }) {
  return <Link className="work-text-link" to={'/admin/users/' + encodeURIComponent(id)}>{name || id}</Link>
}

function Pill({ status, labels }: { status: string; labels: Record<string, string> }) {
  return <span className={'work-status-pill admin-status-' + status}>{labels[status] ?? status}</span>
}

function AdminList<T>({ endpoint, title, statuses, extra, children }: {
  endpoint: string; title: string; statuses: Record<string, string>
  extra?: { name: string; label: string; options: Record<string, string> }
  children: (item: T, reload: () => void) => ReactNode
}) {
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
      <SearchField label="Поиск" name="q" maxLength={150} value={params.get('q') ?? ''} onChange={value => setFilter('q', value)} placeholder="Название, имя или ID" />
      <label>Статус<select name="status" value={params.get('status') ?? ''} onChange={event => setFilter('status', event.target.value)}>
        <option value="">Все статусы</option>
        {Object.entries(statuses).map(([key, name]) => <option key={key} value={key}>{name}</option>)}
      </select></label>
      {extra && <label>{extra.label}<select name={extra.name} value={params.get(extra.name) ?? ''} onChange={event => setFilter(extra.name, event.target.value)}>
        <option value="">Все</option>
        {Object.entries(extra.options).map(([key, value]) => <option key={key} value={key}>{value}</option>)}
      </select></label>}
      <div className="record-actions">
        <button type="button" className="button button-outline" disabled={!params.size} onClick={() => reset()}>Сбросить</button>
      </div>
    </form>
    <DataState query={query}>{data => <>
      <p className="record-meta" role="status">Найдено: {data.total}</p>
      {data.items.length ? <div className="admin-list">{data.items.map(item => children(item, query.reload))}</div>
        : <p className="record-message">Записей по этим условиям пока нет.</p>}
      {data.total > data.pageSize && <nav className="record-actions" aria-label="Страницы списка">
        {data.page > 1 && <Link className="button button-outline" to={pageUrl(data.page - 1)}>Предыдущая</Link>}
        <span>Страница {data.page} из {Math.ceil(data.total / data.pageSize)}</span>
        {data.page * data.pageSize < data.total && <Link className="button button-outline" to={pageUrl(data.page + 1)}>Следующая</Link>}
      </nav>}
    </>}</DataState>
  </main>
}

function ReasonAction({ label, endpoint, method = 'POST', payload, changed, withUntil = false, explanation }: {
  label: string; endpoint: string; method?: 'POST' | 'PUT'; payload?: (reason: string) => object
  changed: () => void; withUntil?: boolean; explanation?: string
}) {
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
        <label>Комментарий / причина<textarea name="reason" required maxLength={600} rows={2} /></label>
        {withUntil && <label>Срок (пусто — бессрочно)<input type="datetime-local" name="until" /></label>}
        {action.error && <p className="form-error" role="alert">{action.error}</p>}
        <div className="record-actions">
          <button className="button button-red" disabled={action.busy}>{label}</button>
          <button type="button" className="button button-outline" disabled={action.busy} onClick={() => setOpen(false)}>Отмена</button>
        </div>
      </form>}
  </div>
}

export function AdminOverview() {
  const query = useApiData<Record<string, number>>('/api/admin/overview')
  const newReports = useApiData<Page<Report>>('/api/admin/reports?status=new')
  const metrics = [
    { key: 'users', label: 'Аккаунты', icon: Users, to: '/admin/users' },
    { key: 'restricted', label: 'Ограниченные аккаунты', icon: ShieldAlert, to: '/admin/users?status=restricted' },
    { key: 'reports', label: 'Открытые жалобы', icon: Flag, to: '/admin/reports?status=open' },
    { key: 'placements', label: 'Опубликованные площадки', icon: LayoutGrid, to: '/admin/placements?status=published' },
    { key: 'requests', label: 'Опубликованные заявки', icon: ClipboardList, to: '/admin/requests?status=published' },
    { key: 'deals', label: 'Активные сделки', icon: Handshake, to: '/admin/deals?status=active' },
    { key: 'actions', label: 'Действия модераторов', icon: History, to: '/admin/audit' },
  ]
  return <main className="work-page admin-page">
    <AdminHeading title="Обзор"><p>Состояние платформы и очередь модерации.</p></AdminHeading>
    <div className="work-panel admin-report-shortcut">
      <Link className="button button-red" to="/admin/reports?status=new"><Flag size={16} aria-hidden="true" />Открыть новые жалобы</Link>
      <DataState query={newReports} loadingLabel="Загружаем количество жалоб…">{data => <div className="admin-report-count" role="status">
        <span>Новых жалоб</span><strong>{data.total}</strong>
      </div>}</DataState>
    </div>
    <DataState query={query}>{data => <div className="admin-metrics">{metrics.map(({ key, label, icon: Icon, to }) =>
      <Link className="work-panel admin-metric" key={key} to={to}>
        <span className="admin-metric-label">{label}</span>
        <span className="admin-metric-icon"><Icon aria-hidden="true" /></span>
        <strong>{data[key]}</strong>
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
  return <AdminList<AdminUser> title="Пользователи" endpoint="users" statuses={userStatuses}
    extra={{name:'role', label:'Роль', options:{admin:'Администратор', user:'Пользователь'}}}>
    {item => <article className="work-panel admin-row" key={item.id}>
      <div><h3><UserLink id={item.id} name={item.name} /></h3><p>{item.email || 'Email не указан'}</p></div>
      <div><span className="record-meta">{item.isAdmin ? 'Администратор' : 'Пользователь'}</span><br />
        <Pill status={item.restricted ? 'restricted' : 'active'} labels={userStatuses} /></div>
      <p>Жалоб на аккаунт: <strong>{item.reportsReceived}</strong></p>
      <Link className="work-text-link" to={'/admin/users/' + encodeURIComponent(item.id)}>Открыть аккаунт</Link>
    </article>}
  </AdminList>
}

export function AdminUserDetail() {
  const { id } = useParams()
  const query = useApiData<UserDetails>('/api/admin/users/' + encodeURIComponent(id ?? ''))
  return <main className="work-page admin-page">
    <Link className="records-back" to="/admin/users">К списку пользователей</Link>
    <DataState query={query}>{({account, placements, requests, reports, canRestrict}) => <>
      <AdminHeading title={account.name}><p>{account.email || 'Email не указан'} · {account.isAdmin ? 'Администратор' : 'Пользователь'}</p></AdminHeading>
      <section className="work-panel deal-panel">
        <div className="profile-summary"><Avatar name={account.name} avatarId={account.avatarId} />
          <div><h2>Профиль</h2>{account.city && <p>{account.city}</p>}</div>
        </div>
        {account.description && <p className="record-description">{account.description}</p>}
        <Link className="work-text-link" to={'/profiles/' + account.id}>Открыть публичный профиль</Link>
      </section>
      <section className="work-panel deal-panel">
        <h2>Доступ к аккаунту</h2>
        <div><Pill status={account.restricted ? 'restricted' : 'active'} labels={userStatuses} /></div>
        {account.restrictionReason && <p className="record-description">
          {account.restrictionReason} · {account.restrictedUntilUtc ? displayDate(account.restrictedUntilUtc) : 'Бессрочно'}
        </p>}
        {!canRestrict ? <p>Собственный административный аккаунт ограничить нельзя.</p> : account.restricted
          ? <ReasonAction label="Разблокировать" endpoint={'/api/admin/users/' + account.id + '/release'} changed={query.reload} />
          : <ReasonAction label="Ограничить доступ" method="PUT" endpoint={'/api/admin/users/' + account.id + '/restriction'} withUntil
              explanation="Защищённые разделы и новые входы будут недоступны до окончания срока или разблокировки." changed={query.reload} />}
      </section>
      <section className="work-panel deal-panel"><h2>Статистика жалоб</h2>
        <p>Получено: {account.reportsReceived} · Отправлено: {account.reportsSent}</p>
        {reports.map(report => <p key={report.status}>{reportStatuses[report.status]}: {report.count}</p>)}
      </section>
      {([{title:'Опубликованные площадки', items:placements, path:'placements'}, {title:'Заявки', items:requests, path:'requests'}]).map(group =>
        <section className="work-panel deal-panel" key={group.path}><h2>{group.title}</h2>
          {group.items.length ? group.items.map(item => <p key={item.id}>
            <Link className="work-text-link" to={'/admin/' + group.path + '?q=' + item.id}>{item.title}</Link> <Pill status={item.status} labels={publicationStatuses} />
          </p>) : <p>Записей пока нет.</p>}
        </section>)}
    </>}</DataState>
  </main>
}

type AdminReport = Report & { reporterId: string; reporter: string | null; targetOwnerId: string; moderatorId: string | null }

function ReportRow({ item, changed }: { item: AdminReport; changed: () => void }) {
  const endpoint = '/api/admin/reports/' + item.id + '/decision'
  const closed = item.status === 'resolved' || item.status === 'rejected'
  const target = item.targetKind === 'profile' ? '/admin/users/' + item.targetId :
    '/admin/' + (item.targetKind === 'placement' ? 'placements' : 'requests') + '?q=' + item.targetId
  return <article className="work-panel admin-record" key={item.id}>
    <div className="admin-record-heading"><div>
      <p className="record-meta">{targetLabels[item.targetKind]} · {displayDate(item.createdAtUtc)}</p>
      <h2><Link to={target}>{item.targetTitle}</Link></h2>
    </div><Pill status={item.status} labels={reportStatuses} /></div>
    <p><strong>{reportReasons[item.reason]}</strong> · Автор жалобы: <UserLink id={item.reporterId} name={item.reporter} /></p>
    {item.description && <p className="record-description">{item.description}</p>}
    {item.resolution && <p className="record-message">{item.resolution} {item.moderatorId && <>· <UserLink id={item.moderatorId} /></>}</p>}
    {!closed && <div className="record-actions">
      {item.status === 'new' && <ReasonAction label="Принять к рассмотрению" endpoint={endpoint} payload={comment => ({status:'review', comment})} changed={changed} />}
      <ReasonAction label="Решить жалобу" endpoint={endpoint} payload={comment => ({status:'resolved', comment})} changed={changed} />
      <ReasonAction label="Отклонить жалобу" endpoint={endpoint} payload={comment => ({status:'rejected', comment})} changed={changed} />
      {item.targetKind !== 'profile' && <ReasonAction label="Скрыть публикацию" endpoint={endpoint}
        payload={comment => ({status:'resolved', comment, hidePublication:true})} changed={changed}
        explanation="Владелец получит уведомление. История связанных сделок будет сохранена." />}
    </div>}
  </article>
}

export function AdminReports() {
  return <AdminList<AdminReport> title="Жалобы" endpoint="reports" statuses={{ open: 'Все необработанные', ...reportStatuses }}>
    {(item, changed) => <ReportRow item={item} changed={changed} key={item.id} />}
  </AdminList>
}

const formats = { blogger:'Блогер', banner:'Баннер', bus:'Автобус', screen:'Цифровой экран', facade:'Фасад', stop:'Остановка', car:'Автомобиль' }
export function AdminPublications({ kind }: { kind: 'placement' | 'request' }) {
  return <AdminList<Publication> title={kind === 'placement' ? 'Площадки' : 'Заявки'}
    endpoint={kind === 'placement' ? 'placements' : 'requests'} statuses={publicationStatuses}
    extra={{name:'format',label:'Формат',options:formats}}>
    {(item, changed) => <article key={item.id} className="work-panel admin-record">
      <div className="admin-record-heading">
        <div><p className="record-meta">{[item.city, item.format && (formats[item.format as keyof typeof formats] ?? item.format)].filter(Boolean).join(' · ')}</p><h2>{item.title}</h2></div>
        <Pill status={item.status} labels={publicationStatuses} />
      </div>
      <p>Владелец: <UserLink id={item.ownerId} /> · {formatMoney(item.price)}</p>
      <p className="record-meta">ID {item.id}</p>
      {item.description && <p className="record-description">{item.description}</p>}
      {item.moderationReason && <p className="record-message">{item.moderationReason}</p>}
      {kind === 'placement' && item.status === 'published' && <Link className="work-text-link" to={'/catalog/' + item.id}>Открыть площадку и фотографии</Link>}
      {item.status === 'published' && <ReasonAction label="Скрыть публикацию" endpoint={'/api/admin/publications/' + kind + '/' + item.id + '/hide'}
        explanation="Публикация исчезнет из каталога и публичной ленты." changed={changed} />}
    </article>}
  </AdminList>
}

type Deal = { id: string; placementTitle: string; status: string; amountKzt: number; startDate: string; endDate: string; acceptedAtUtc: string
  advertiserId: string; publisherId: string; advertiser: string | null; publisher: string | null; placementId: string; requestId: string }

export function AdminDeals() {
  return <AdminList<Deal> title="Сделки" endpoint="deals" statuses={dealStatuses}>
    {item => <article key={item.id} className="work-panel admin-record">
      <div className="admin-record-heading"><h2>{item.placementTitle}</h2><Pill status={item.status} labels={dealStatuses} /></div>
      <p>{formatMoney(item.amountKzt)} · {formatPeriod(item.startDate, item.endDate)}</p>
      <p>Рекламодатель: <UserLink id={item.advertiserId} name={item.advertiser} /> · Владелец: <UserLink id={item.publisherId} name={item.publisher} /></p>
      <div className="record-actions">
        <Link className="work-text-link" to={'/admin/placements?q=' + item.placementId}>Площадка</Link>
        <Link className="work-text-link" to={'/admin/requests?q=' + item.requestId}>Заявка</Link>
      </div>
      <p className="record-meta">{item.id} · {displayDate(item.acceptedAtUtc)}</p>
    </article>}
  </AdminList>
}

type Audit = { id: number; moderatorId: string; targetKind: string; targetId: string; operation: string; reason: string; createdAtUtc: string }
export function AdminAudit() {
  return <AdminList<Audit> title="Журнал действий" endpoint="audit" statuses={operationLabels}>
    {item => <article key={item.id} className="work-panel admin-record">
      <div className="admin-record-heading"><h2>{operationLabels[item.operation]}</h2><time>{displayDate(item.createdAtUtc)}</time></div>
      <p className="record-description">{item.reason}</p>
      <p>Модератор: <UserLink id={item.moderatorId} /> · {targetLabels[item.targetKind]} · {item.targetId}</p>
    </article>}
  </AdminList>
}
