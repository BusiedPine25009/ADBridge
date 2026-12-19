import { t, useLocale, matchExplanation, locale, localizeError } from './i18n'
import { useRef, useState } from 'react'
import { ArrowLeft, ArrowUpRight, Bell, Plus, UsersRound } from 'lucide-react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { apiRequest } from './api'
import { DataState, formatMoney, formatPeriod, useApiData, useSearchData } from './WorkspaceRecords'
import { normalizeSearch, SearchField, useUrlFilters } from './SearchFilters'
import type { AdRequest, Catalog } from './WorkspaceRecords'
import Avatar from './Avatar'
import { ReportButton } from './Reports'
import { MatchAvailability } from './MatchAvailability'
import type { Availability } from './MatchAvailability'
import { OfferForm } from './TradingPages'
import { useWriteAction } from './useWriteAction'

type OpenRequest = Pick<AdRequest, 'id' | 'title' | 'description' | 'city' | 'country' | 'format' |
  'startDate' | 'endDate' | 'budgetKzt'> & { isMine: boolean; publishedAtUtc: string }
type Follow = { id: string; name: string; avatarId: string | null }
type Available = { id: string; title: string; city: string | null; format: string | null; priceKzt: number | null }
type FeedPost = Available & {
  kind: 'request' | 'placement'
  ownerId: string
  description: string | null
  createdAtUtc: string
}
type Notice = { id: number; kind: string; targetId: string; isRead: boolean; createdAtUtc: string }

function RequestTerms({ item }: { item: OpenRequest }) {
  useLocale()
  return <dl className="record-values">
    <div><dt>{t("География")}</dt><dd>{[item.city, item.country].filter(Boolean).join(', ') || t("Любая")}</dd></div>
    <div><dt>{t("Бюджет")}</dt><dd>{formatMoney(item.budgetKzt)}</dd></div>
    <div><dt>{t("Период")}</dt><dd>{formatPeriod(item.startDate, item.endDate)}</dd></div>
  </dl>
}

export function OpenRequestsPage() {
  useLocale()
  const { params, setFilter, reset } = useUrlFilters()
  const query = useSearchData<OpenRequest[]>('/api/open-requests', params, 'q,city')
  const formats = useApiData<Record<string, string>>('/api/placement-formats')
  return <main className="work-page records-page">
    <div className="work-page-heading"><h1>{t("Все заявки")}</h1></div>
    <DataState query={formats}>{labels => <>
      <form className="work-panel catalog-tools catalog-filters open-request-filters record-fields" onSubmit={event => event.preventDefault()}>
        <SearchField label={t("Название")} name="q" value={params.get('q') ?? ''} onChange={value => setFilter('q', value)} />
        <SearchField label={t("Город")} name="city" value={params.get('city') ?? ''} onChange={value => setFilter('city', value)} maxLength={100} />
        <label>{t("Формат")}<select name="format" value={params.get('format') ?? ''} onChange={event => setFilter('format', event.target.value)}>
          <option value="">{t("Все форматы")}</option>
          {Object.entries(labels).map(([key, label]) => <option key={key} value={key}>{t(label)}</option>)}
        </select></label>
        <label>{t("Сортировка")}<select name="sort" value={params.get('sort') ?? 'newest'} onChange={event => setFilter('sort', event.target.value === 'newest' ? '' : event.target.value)}>
          <option value="newest">{t("Сначала новые")}</option>
          <option value="oldest">{t("Сначала старые")}</option>
        </select></label>
        <div className="filter-actions"><button type="button" className="button button-outline" disabled={!params.size} onClick={() => reset()}>{t("Сбросить")}</button></div>
      </form>
      <DataState query={query}>{items => items.length > 0 ? <div className="record-grid">
        {items.map(item => <article className="record-card work-interactive-card" key={item.id}>
          <h2><Link to={'/open-requests/' + item.id}>{item.title} <ArrowUpRight size={16} aria-hidden="true" /></Link></h2>
          <p className="record-meta">{item.format ? t(labels[item.format] ?? item.format) : t("Любой формат")} · {' '}
            <time dateTime={item.publishedAtUtc}>{new Date(item.publishedAtUtc).toLocaleDateString(locale())}</time>
          </p>
          <RequestTerms item={item} />
        </article>)}
      </div> : <p className="record-message">{t("Доступных заявок по этим условиям пока нет.")}</p>}</DataState>
    </>}</DataState>
  </main>
}

export function OpenRequestPage() {
  useLocale()
  const { id } = useParams()
  const query = useApiData<OpenRequest>('/api/open-requests/' + id)
  const formats = useApiData<Record<string, string>>('/api/placement-formats')
  const [responding, setResponding] = useState(false)
  return <main className="work-page records-page" key={id}>
    <Link className="records-back" to="/open-requests"><ArrowLeft size={16} aria-hidden="true" />{t("К каталогу заявок")}</Link>
    <DataState query={query}>{item => <>
      <div className="work-page-heading"><h1>{item.title}</h1></div>
      <section className="work-panel deal-panel">
        <DataState query={formats}>{labels => <p>{item.format ? t(labels[item.format] ?? item.format) : t("Любой формат")}</p>}</DataState>
        <RequestTerms item={item} />
        {item.description && <p className="record-description">{item.description}</p>}
        {item.isMine ? <Link className="work-text-link" to={'/requests/' + item.id}>{t("Управлять публикацией")}</Link>
          : <div className="record-actions record-actions-aligned"><button className="button button-red" aria-expanded={responding}
            onClick={() => setResponding(open => !open)}>{t("Откликнуться")}</button>
            <ReportButton kind="request" id={item.id} /></div>}
        {!item.isMine && responding && <ResponseEditor item={item} key={item.id} />}
      </section>
    </>}</DataState>
  </main>
}

function ResponseEditor({ item }: { item: OpenRequest }) {
  useLocale()
  const sites = useApiData<Catalog>('/api/placements?mine=true')
  const [selected, setSelected] = useState('')
  return <DataState query={sites}>{catalog => {
    const published = catalog.items.filter(site => site.isPublished && !site.isArchived)
    const placement = published.find(site => site.id === selected)
    return published.length > 0 ? <>
      <div className="record-fields"><label>{t("Ваша опубликованная площадка")}<select value={selected} onChange={event => setSelected(event.target.value)}>
          <option value="">{t("Выберите площадку")}</option>
          {published.map(site => <option key={site.id} value={site.id}>{site.title}</option>)}
        </select>
      </label></div>
      {placement && <OfferForm response request={item} placement={placement} key={placement.id} />}
    </> : <p>{t("Опубликуйте площадку, чтобы откликнуться. ")}<Link className="work-text-link" to="/catalog/new">{t("Создать площадку")}</Link></p>
  }}</DataState>
}

export function SubscriptionsPage() {
  useLocale()
  const people = useApiData<Follow[]>('/api/subscriptions')
  const formats = useApiData<Record<string, string>>('/api/placement-formats')
  const requests = useApiData<AdRequest[]>('/api/ad-requests')
  const [authorId, setAuthorId] = useState('')
  const [authorSearch, setAuthorSearch] = useState('')
  const [filters, setFilters] = useState({ query: '', kind: '', format: '' })
  const [requestId, setRequestId] = useState('')
  const search = new URLSearchParams({ author: authorId, q: filters.query, type: filters.kind, format: filters.format })
  const feed = useSearchData<FeedPost[]>('/api/subscriptions/feed', search)
  const ranked = useApiData<{ items: (Available & { reasons: string[]; explanation: string; clarify: string[]; availability: Availability })[] }>(
    requestId ? '/api/subscriptions/placements/' + requestId + '/recommendations' : null,
  )
  const selectedAuthor = people.state.status === 'ready' ? people.state.data.find(person => person.id === authorId) : undefined
  const clarification: Record<string, string> = {
    price: t("цену"), period: t("период"), country: t("страну"), audienceCountry: t("страну аудитории"),
  }

  return <main className="work-page profile-page subscriptions-page">
    <div className="work-page-heading"><h1>{t("Подписки")}</h1></div>
    <DataState query={people}>{authors => {
      const visible = authors.filter(author => normalizeSearch(author.name).includes(normalizeSearch(authorSearch)))
      return <div className="subscription-authors" role="group" aria-label={t("Авторы подписок")}>
        <button type="button" className="subscription-author" aria-pressed={!authorId} onClick={() => setAuthorId('')}>
          <span className="work-avatar" aria-hidden="true"><UsersRound size={18} /></span><span>{t("Все")}</span>
        </button>
        {visible.map(author => <button type="button" className="subscription-author" aria-pressed={authorId === author.id}
          key={author.id} onClick={() => setAuthorId(author.id)}>
          <Avatar name={author.name} avatarId={author.avatarId} />
          <span>{author.name}</span>
        </button>)}
        {visible.length === 0 && <p className="subscription-empty" role="status">
          {authors.length ? t("Авторы по этому имени не найдены.") : t("У вас пока нет подписок.")}
        </p>}
      </div>
    }}</DataState>
    <section className="work-panel subscription-controls record-fields" aria-label={t("Поиск и фильтры")}>
      <SearchField label={t("Поиск автора")} name="authorSearch" value={authorSearch} onChange={setAuthorSearch} />
      <SearchField label={t("Поиск публикаций")} name="q" value={filters.query} onChange={value => setFilters(previous => ({ ...previous, query: value }))} />
      <div className="record-field"><label htmlFor="subscription-kind">{t("Тип")}</label><select id="subscription-kind" value={filters.kind} onChange={event => setFilters({ ...filters, kind: event.target.value })}>
        <option value="">{t("Все публикации")}</option><option value="request">{t("Заявки")}</option><option value="placement">{t("Свободные площадки")}</option>
      </select></div>
      <div className="record-field"><label htmlFor="subscription-format">{t("Формат")}</label><select id="subscription-format" value={filters.format} onChange={event => setFilters({ ...filters, format: event.target.value })}>
        <option value="">{t("Все форматы")}</option>
        {formats.state.status === 'ready' && Object.entries(formats.state.data).map(([key, label]) =>
          <option key={key} value={key}>{t(label)}</option>)}
      </select></div>
      <div className="filter-actions"><button type="button" className="button button-outline" disabled={!authorId && !authorSearch && !filters.query && !filters.kind && !filters.format}
        onClick={() => { setAuthorId(''); setAuthorSearch(''); setFilters({ query: '', kind: '', format: '' }) }}>{t("Сбросить")}</button></div>
    </section>
    <section className="profile-section">
      <div className="profile-section-heading"><h2>{selectedAuthor ? t("Публикации · ") + selectedAuthor.name : t("Все публикации")}</h2>
        {selectedAuthor && <Link className="work-text-link" to={'/profiles/' + selectedAuthor.id}>{t("Профиль автора ")}<ArrowUpRight size={15} aria-hidden="true" />
        </Link>}
      </div>
      <DataState query={feed}>{posts => posts.length > 0 ? <div className="record-grid">
        {posts.map(post => {
          const author = people.state.status === 'ready' ? people.state.data.find(person => person.id === post.ownerId) : undefined
          const format = formats.state.status === 'ready' && post.format ? formats.state.data[post.format] : null
          return <article key={post.kind + post.id} className="record-card work-interactive-card subscription-post">
            <div className="record-meta">{post.kind === 'request' ? t("Заявка") : t("Площадка свободна")} · {' '}
              <time dateTime={post.createdAtUtc}>{new Date(post.createdAtUtc).toLocaleDateString(locale())}</time>
            </div>
            <h3><Link to={(post.kind === 'request' ? '/open-requests/' : '/catalog/') + post.id}>{post.title}</Link></h3>
            {(format || post.city) && <p className="record-meta">{[format ? t(format) : null, post.city].filter(Boolean).join(' · ')}</p>}
            {post.description && <p className="record-preview">{post.description}</p>}
            <div className="record-card-bottom"><strong>{formatMoney(post.priceKzt)}</strong>
              {author && <Link className="work-text-link" to={'/profiles/' + author.id}>{author.name}</Link>}
            </div>
          </article>
        })}
      </div> : <p className="record-message">{t("Публикаций по этим условиям пока нет.")}</p>}</DataState>
    </section>
    <section className="profile-section">
      <h2>{t("Рекомендации по заявке")}</h2>
      <DataState query={requests}>{items => <div className="record-fields"><label>{t("Подобрать по заявке")}<select value={requestId} onChange={event => setRequestId(event.target.value)}>
          <option value="">{t("Выберите заявку")}</option>
          {items.filter(item => !item.isCancelled && !item.isArchived).map(item =>
            <option key={item.id} value={item.id}>{item.title}</option>)}
        </select>
      </label></div>}</DataState>
      {requestId && ranked.state.status === 'loading' && <p role="status">{t("Подбираем площадки…")}</p>}
      {requestId && ranked.state.status === 'error' && <p className="record-message" role="status">{t("Подбор недоступен. Лента выше отсортирована по времени публикаций.")}{' '}
        <button className="button button-outline" onClick={ranked.reload}>{t("Повторить подбор")}</button>
      </p>}
      {requestId && ranked.state.status === 'ready' && (ranked.state.data.items.length ? <div className="record-grid">
        {ranked.state.data.items.map(site => {
          const clarify = site.clarify.filter(field => field !== 'availability')
          return <article className="record-card work-interactive-card" key={site.id}>
            <h3><Link to={'/catalog/' + site.id}>{site.title} <ArrowUpRight size={16} aria-hidden="true" /></Link></h3>
            {site.explanation && <p>{matchExplanation(site.reasons, site.explanation)}</p>}
            <MatchAvailability status={site.availability} />
            {clarify.length > 0 && <p>{t("Уточнить ")}{clarify.map(field => clarification[field] ?? field).join(', ')}.</p>}
          </article>
        })}
      </div> : <p className="record-message">{t("В подписках нет площадок по этой заявке.")}</p>)}
    </section>
  </main>
}

export function FollowButton({ id, following, changed }: { id: string; following: boolean; changed: () => void }) {
  useLocale()
  const action = useWriteAction()
  return <div>
    <button className={'button ' + (following ? 'button-outline' : 'button-red')} disabled={action.busy}
      onClick={() => void action.run(async () => {
        await apiRequest('/api/subscriptions/' + encodeURIComponent(id), { method: following ? 'DELETE' : 'PUT' })
        changed()
      })}>
      {!following && <Plus size={16} aria-hidden="true" />}{following ? t("Отписаться") : t("Подписаться")}
    </button>
    {action.error && <p className="form-error" role="alert">{localizeError(action.error)}</p>}
  </div>
}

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
