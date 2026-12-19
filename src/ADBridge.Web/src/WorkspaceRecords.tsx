import { t, useLocale, locale, localizeError } from './i18n'
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { ArrowLeft, ArrowUpRight, Plus, SlidersHorizontal } from 'lucide-react'
import { Link, useLocation, useNavigate, useOutletContext, useParams, useSearchParams } from 'react-router-dom'
import { apiRequest } from './api'
import { PhotoEditor, PhotoGallery, PlacementCover } from './RecordPhotos'
import type { EditablePhoto } from './RecordPhotos'
import RequestCityFields from './RequestCityFields'
import type { Geography } from './RequestCityFields'
import { AnnouncePlacement, PublishRequest } from './Marketplace'
import { ReportButton } from './Reports'
import RecordConfirmDialog from './RecordConfirmDialog'
import type { OutletTrashContext } from './trash'
import { normalizeSearch, SearchField, useUrlFilters } from './SearchFilters'
import './workspace-records.css'

type BaseRecord = { id: string; title: string; photoIds: string[]; isArchived: boolean; moderationReason?: string | null }
export type Placement = BaseRecord & { description: string | null; city: string | null; country: string | null; address: string | null; format: string | null; priceKzt: number | null; isPublished: boolean; wasPublished: boolean; isMine: boolean; ownerId: string }
export type AdRequest = BaseRecord & {
  description: string | null; city: string | null; country: string | null; format: string | null
  budgetKzt: number | null; startDate: string | null; endDate: string | null; isCancelled: boolean; audience: string | null
}
type RecordKind = 'placement' | 'request'
type Formats = Record<string, string>
export type Catalog = { items: Placement[]; cities: string[] }
type LoadState<T> = { status: 'loading' } | { status: 'ready'; data: T } | { status: 'error'; message: string }

const config = {
  placement: { route: '/catalog', endpoint: '/api/placements', get list() { return t("Каталог площадок") }, get add() { return t("Добавить площадку") }, get edit() { return t("Редактировать площадку") } },
  request: { route: '/requests', endpoint: '/api/ad-requests', get list() { return t("Мои заявки") }, get add() { return t("Создать заявку") }, get edit() { return t("Редактировать заявку") } },
}
const myPlacementsUrl = '/catalog?mine=true'
const draftsUrl = myPlacementsUrl + '&drafts=true'

function placementStatus(item: Placement) {
  if (item.moderationReason) return t("Скрыта модератором")
  if (item.isPublished) return t("Опубликована")
  return item.wasPublished ? t("Снята с публикации") : t("Черновик")
}

const tenge = () => new Intl.NumberFormat(locale(), { maximumFractionDigits: 0 })
const dates = () => new Intl.DateTimeFormat(locale(), { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
const formatDate = (date: string) => dates().format(new Date(date))
export function formatPeriod(start: string | null, end: string | null) {
  if (start && end) return formatDate(start) + ' — ' + formatDate(end)
  if (start) return t("С ") + formatDate(start)
  if (end) return t("По ") + formatDate(end)
  return t("По договорённости")
}

export const formatMoney = (amount: number | null) => amount === null ? t("По договорённости") : tenge().format(amount) + ' ₸'

const errorText = (error: unknown) => error instanceof Error ? error.message : t("Не удалось выполнить запрос.")

export function useApiData<T>(path: string | null, refreshMs = 0, searchFields = '', accessCode?: string) {
  const previousPath = useRef<string | null>(null)
  const [version, setVersion] = useState(0)
  const [result, setResult] = useState<{ path: string; accessCode?: string; version: number; state: LoadState<T> }>()
  useEffect(() => {
    if (!path) return
    const previous = previousPath.current
    previousPath.current = path
    const delay = searchDelay(previous, path, searchFields)
    const controller = new AbortController()
    async function refresh() {
      if (!path) return
      try {
        const data = await apiRequest<T>(path, { signal: controller.signal, headers: accessCode ? { 'X-Support-Code': accessCode } : undefined })
        if (!controller.signal.aborted) setResult({ path, accessCode, version, state: { status: 'ready', data } })
      } catch (error) {
        if (!controller.signal.aborted) setResult(previous => previous?.path === path && previous.accessCode === accessCode &&
          previous.version === version && previous.state.status === 'ready' ? previous
          : { path, accessCode, version, state: { status: 'error', message: errorText(error) } })
      }
    }
    let timer: number | undefined
    async function update() {
      await refresh()
      if (refreshMs && !controller.signal.aborted) timer = window.setTimeout(() => {
        if (document.hidden) timer = window.setTimeout(update, refreshMs)
        else void update()
      }, refreshMs)
    }
    if (delay) timer = window.setTimeout(() => { timer = undefined; void update() }, delay)
    else void update()
    return () => { controller.abort(); window.clearTimeout(timer) }
  }, [path, version, refreshMs, searchFields, accessCode])
  const state: LoadState<T> = result && result.path === path && result.accessCode === accessCode && (result.version === version || (refreshMs > 0 && result.state.status === 'ready'))
    ? result.state : { status: 'loading' }
  return { state, reload: () => setVersion(current => current + 1) }
}

function searchDelay(previous: string | null, path: string, fields: string) {
  if (!previous || !fields || previous.split('?')[0] !== path.split('?')[0]) return 0
  const before = new URLSearchParams(previous.split('?')[1])
  const after = new URLSearchParams(path.split('?')[1])
  const changed = fields.split(',').filter(field => before.get(field) !== after.get(field))
  return changed.length > 0 && changed.every(field => after.get(field)) ? 300 : 0
}

export function useSearchData<T>(endpoint: string, params: URLSearchParams, fields = 'q') {
  const normalized = new URLSearchParams(params)
  for (const field of fields.split(',')) {
    const value = normalizeSearch(normalized.get(field) ?? '')
    if (value) normalized.set(field, value)
    else normalized.delete(field)
  }
  normalized.sort()
  return useApiData<T>(endpoint + (normalized.size ? '?' + normalized : ''), 0, fields)
}

export function DataState<T>({ query, children, loadingLabel = t("Загружаем данные…") }: {
  query: { state: LoadState<T>; reload: () => void }
  children: (data: T) => ReactNode
  loadingLabel?: string
}) {
  useLocale()
  if (query.state.status === 'loading') return <p className="record-message" role="status">{loadingLabel}</p>
  if (query.state.status === 'error') {
    return <div className="record-message" role="alert">
      <p>{localizeError(query.state.message)}</p>
      <button type="button" className="button button-outline" onClick={query.reload}>{t("Повторить")}</button>
    </div>
  }
  return <>{children(query.state.data)}</>
}

function BackLink({ to, children }: { to: string; children: ReactNode }) {
  useLocale()
  return <Link className="records-back" to={to}><ArrowLeft size={16} aria-hidden="true" />{children}</Link>
}

function PlacementCard({ item, formats }: { item: Placement; formats: Formats }) {
  useLocale()
  return <article className="record-card work-interactive-card">
    <PlacementCover id={item.photoIds[0]} />
    <p className="record-meta">{item.city ?? item.country ?? t("География не указана")} · {item.format ? t(formats[item.format] ?? item.format) : t("Формат не указан")}</p>
    <h2><Link to={'/catalog/' + item.id}>{item.title}<ArrowUpRight size={17} aria-hidden="true" /></Link></h2>
    <p className="record-preview">{item.description}</p>
    <div className="record-card-bottom">
      <strong>{formatMoney(item.priceKzt)}</strong>
      {item.isMine && <span className="record-tag">{item.isPublished ? t("Моя площадка") : placementStatus(item)}</span>}
    </div>
  </article>
}

export function CatalogPage() {
  useLocale()
  const { params, setFilter, reset } = useUrlFilters()
  const mine = params.get('mine') === 'true'
  const drafts = mine && params.get('drafts') === 'true'
  const publication = mine ? params.get('published') : null
  const { state } = useLocation()
  const savedDraft = drafts && (state as { savedDraft?: string } | null)?.savedDraft
  const query = useSearchData<Catalog>('/api/placements', params)
  const formats = useApiData<Formats>('/api/placement-formats')
  const [knownCities, setKnownCities] = useState<{ mine: boolean; drafts: boolean; items: string[]; publication: string | null }>()
  const cities = query.state.status === 'ready' ? query.state.data.cities
    : knownCities?.mine === mine && knownCities.drafts === drafts && knownCities.publication === publication ? knownCities.items : []
  useEffect(() => {
    if (query.state.status === 'ready') setKnownCities({ mine, drafts, publication, items: query.state.data.cities })
  }, [mine, drafts, publication, query.state])

  const filtered = params.has('q') || params.has('city') || params.has('format')
  function resetFilters() {
    const next = new URLSearchParams()
    if (mine) next.set('mine', 'true')
    if (drafts) next.set('drafts', 'true')
    if (publication !== null) next.set('published', publication)
    reset(next)
  }

  return <main className="work-page records-page">
    <div className="work-page-heading records-heading">
      <div><h1>{t("Каталог площадок")}</h1><p>{t("Найдите место для рекламы или опубликуйте свою площадку.")}</p></div>
      <Link className="button button-red" to="/catalog/new"><Plus size={17} aria-hidden="true" />{t("Добавить площадку")}</Link>
    </div>
    <DataState query={formats}>{items => <>
      <div className="work-panel catalog-tools">
        <nav className="record-tabs" aria-label={t("Разделы каталога")}>
          <Link to="/catalog" aria-current={!mine ? 'page' : undefined}>{t("Опубликованные")}</Link>
          <Link to={myPlacementsUrl} aria-current={mine ? 'page' : undefined}>{t("Мои площадки")}</Link>
        </nav>
        {mine && <nav className="record-tabs record-subtabs" aria-label={t("Мои площадки")}>
          <Link to={myPlacementsUrl} aria-current={!drafts && publication === null ? 'page' : undefined}>{t("Все мои площадки")}</Link>
          <Link to={myPlacementsUrl + '&published=true'} aria-current={publication === 'true' ? 'page' : undefined}>{t("Опубликованные")}</Link>
          <Link to={myPlacementsUrl + '&published=false'} aria-current={publication === 'false' ? 'page' : undefined}>{t("Неопубликованные")}</Link>
          <Link to={draftsUrl} aria-current={drafts ? 'page' : undefined}>{t("Черновики")}</Link>
        </nav>}
        <form className="catalog-filters record-fields" onSubmit={event => event.preventDefault()}>
          <SearchField label={t("Название")} name="q" value={params.get('q') ?? ''} onChange={value => setFilter('q', value)} placeholder={t("Поиск по названию")} />
          <div className="record-field">
            <label htmlFor="catalog-city">{t("Город")}</label>
            <select id="catalog-city" name="city" value={params.get('city') ?? ''} onChange={event => setFilter('city', event.target.value)}>
              <option value="">{t("Все города")}</option>
              {[...new Set([params.get('city') ?? '', ...cities])].filter(Boolean).map(city => <option key={city}>{city}</option>)}
            </select>
          </div>
          <div className="record-field">
            <label htmlFor="catalog-format">{t("Формат")}</label>
            <select id="catalog-format" name="format" value={params.get('format') ?? ''} onChange={event => setFilter('format', event.target.value)}>
              <option value="">{t("Все форматы")}</option>
              {Object.entries(items).map(([key, label]) => <option key={key} value={key}>{t(label)}</option>)}
            </select>
          </div>
          <div className="filter-actions">
            <button type="button" className="button button-outline" disabled={!filtered} onClick={resetFilters}>{t("Сбросить")}</button>
          </div>
        </form>
      </div>
      {savedDraft && <div className="draft-saved">
        <p className="record-notice" role="status">{t("Черновик сохранён.")}</p>
        <Link className="work-text-link" to={'/catalog/' + savedDraft}>{t("Открыть черновик ")}<ArrowUpRight size={15} aria-hidden="true" /></Link>
      </div>}
      <DataState query={query}>{catalog => catalog.items.length > 0
        ? <div className="record-grid">{catalog.items.map(item => <PlacementCard key={item.id} item={item} formats={items} />)}</div>
        : <p className="record-message" role="status">
          {params.has('q') || params.has('city') || params.has('format')
            ? t("Площадки по этим фильтрам не найдены.")
            : drafts ? t("У вас пока нет черновиков.") : mine ? t("У вас пока нет площадок.") : t("В каталоге пока нет опубликованных площадок.")}
        </p>}
      </DataState>
    </>}</DataState>
  </main>
}

export function RequestList({ items, title, action }: {
  items: AdRequest[]
  title: string
  action?: ReactNode
}) {
  useLocale()
  const formats = useApiData<Formats>('/api/placement-formats').state
  return <section className="work-panel work-request-list" aria-label={title}>
    <div className="work-panel-heading"><h2>{title}</h2>{action}</div>
    {items.length ? <table>
      <thead><tr><th scope="col">{t("Заявка")}</th><th scope="col">{t("Статус")}</th><th scope="col">{t("Бюджет")}</th><th scope="col">{t("Период размещения")}</th></tr></thead>
      <tbody>{items.map(item => <tr key={item.id}>
        <th scope="row"><Link className="work-request-title" to={'/requests/' + item.id}>
          {item.title} <ArrowUpRight size={16} aria-hidden="true" />
        </Link><span className="work-request-city">{item.city ?? t("Любой город")}{item.country && ' · ' + item.country} · {item.format ? (formats.status === 'ready' ? t(formats.data[item.format] ?? item.format) : t("Формат указан")) : t("Любой формат")}</span></th>
        <td data-label={t("Статус")}><span className={'work-status-pill' + (item.isCancelled || item.moderationReason ? '' : ' work-status-active')}>
          {item.moderationReason ? t("Скрыта модератором") : item.isCancelled ? t("Отменена") : t("Активна")}
        </span></td>
        <td data-label={t("Бюджет")} className="work-request-budget">{formatMoney(item.budgetKzt)}</td>
        <td data-label={t("Период размещения")}>{formatPeriod(item.startDate, item.endDate)}</td>
      </tr>)}</tbody>
    </table> : <div className="work-empty">
      <h3>{t("У вас пока нет рекламных заявок")}</h3>
      <p>{t("Для первой заявки достаточно названия кампании.")}</p>
      <Link className="work-text-link" to="/requests/new">{t("Создать заявку ")}<ArrowUpRight size={15} aria-hidden="true" /></Link>
    </div>}
  </section>
}

export function RequestsPage() {
  useLocale()
  const query = useApiData<AdRequest[]>('/api/ad-requests')
  const { params, setFilter, reset } = useUrlFilters()
  const search = params.get('q') ?? ''
  const status = params.get('status') ?? ''
  return <main className="work-page">
    <div className="work-page-heading">
      <div><h1>{t("Мои заявки")}</h1><p>{t("Ваши рекламные заявки, бюджеты и сроки размещения.")}</p></div>
      <Link className="button button-red" to="/requests/new"><Plus size={17} aria-hidden="true" />{t("Создать заявку")}</Link>
    </div>
    <div className="work-panel request-search record-fields">
      <SearchField label={t("Название")} name="q" value={search} onChange={value => setFilter('q', value)} placeholder={t("Поиск по названию")} />
      <label>{t("Статус")}<select value={status} onChange={event => setFilter('status', event.target.value)}><option value="">{t("Все статусы")}</option><option value="active">{t("Активные заявки")}</option><option value="cancelled">{t("Отменённые заявки")}</option></select></label>
      <button type="button" className="button button-outline" disabled={!params.size} onClick={() => reset()}>{t("Сбросить")}</button>
    </div>
    <DataState query={query}>{items => {
      const visible = items.filter(item => normalizeSearch(item.title).includes(normalizeSearch(search)) && (!status || item.isCancelled === (status === 'cancelled')))
      return items.length && !visible.length ? <p className="record-message" role="status">{t("Заявки по этому запросу не найдены.")}</p>
        : <RequestList items={visible} title={t("Список заявок")} />
    }}</DataState>
  </main>
}

function PlacementOfferAction({ placementId }: { placementId: string }) {
  useLocale()
  const [motion, setMotion] = useState<boolean>()
  return <>
    <button type="button" className="button button-red" aria-haspopup="dialog" onClick={event => {
      event.currentTarget.focus()
      setMotion(event.detail > 0)
    }}>{t("Предложить размещение")}</button>
    {motion !== undefined && <PlacementOfferDialog placementId={placementId} motion={motion}
      onDismiss={() => setMotion(undefined)} />}
  </>
}

function PlacementOfferDialog({ placementId, motion, onDismiss }: {
  placementId: string
  motion: boolean
  onDismiss: () => void
}) {
  useLocale()
  const query = useApiData<AdRequest[]>('/api/ad-requests')
  const dialog = useRef<HTMLDialogElement>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const titleId = useId()
  const navigate = useNavigate()

  useLayoutEffect(() => {
    const element = dialog.current
    const opener = document.activeElement
    element?.showModal()
    heading.current?.focus()
    return () => {
      element?.close()
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus()
    }
  }, [])

  return <dialog ref={dialog} className="record-confirm work-motion-surface" data-motion={motion}
    aria-labelledby={titleId} onCancel={event => { event.preventDefault(); onDismiss() }}>
    <h2 id={titleId} ref={heading} tabIndex={-1}>{t("Выберите заявку")}</h2>
    <DataState query={query} loadingLabel={t("Загружаем заявки…")}>{requests => {
      const active = requests.filter(request => !request.isCancelled && !request.isArchived)
      if (!active.length) return <>
        <p>{t("У вас пока нет активных заявок.")}</p>
        <div className="record-actions">
          <Link className="button button-red" to="/requests/new">{t("Создать заявку")}</Link>
          <button type="button" className="button button-outline" onClick={onDismiss}>{t("Закрыть")}</button>
        </div>
      </>
      return <form className="record-fields" onSubmit={event => {
        event.preventDefault()
        const requestId = String(new FormData(event.currentTarget).get('request'))
        if (!active.some(request => request.id === requestId)) return
        const params = new URLSearchParams({ request: requestId, placement: placementId, from: 'catalog' })
        navigate('/offers/new?' + params)
      }}>
        <label>{t("Активная заявка")}<select name="request" defaultValue="" required>
            <option value="" disabled>{t("Выберите заявку")}</option>
            {active.map(request => <option key={request.id} value={request.id}>{request.title}</option>)}
          </select>
        </label>
        <div className="record-actions">
          <button className="button button-red">{t("Продолжить")}</button>
          <button type="button" className="button button-outline" onClick={onDismiss}>{t("Закрыть")}</button>
        </div>
      </form>
    }}</DataState>
    {query.state.status !== 'ready' && <div className="record-actions">
      <button type="button" className="button button-outline" onClick={onDismiss}>{t("Закрыть")}</button>
    </div>}
  </dialog>
}

type ActiveDeal = { id: string; placementTitle: string; amountKzt: number; startDate: string; endDate: string }

export function RecordDetail({ kind }: { kind: RecordKind }) {
  useLocale()
  const { id } = useParams()
  const { endpoint, route, list, edit } = config[kind]
  const query = useApiData<Placement | AdRequest>(endpoint + '/' + id)
  const formats = useApiData<Formats>('/api/placement-formats')
  const [action, setAction] = useState({ busy: false, error: '', notice: '' })
  const [confirmation, setConfirmation] = useState<{ action: 'cancel' | 'trash'; motion: boolean }>()
  const impact = useApiData<ActiveDeal[]>(confirmation?.action === 'trash' ? '/api/trash/impact/' + kind + '/' + id : null)
  const inFlight = useRef(false)
  const navigate = useNavigate()
  const { notifyTrash } = useOutletContext<OutletTrashContext>()

  function openConfirmation(actionName: 'cancel' | 'trash', motion: boolean, opener: HTMLButtonElement) {
    // Some browsers do not focus buttons clicked with a pointer.
    opener.focus()
    setAction({ busy: false, error: '', notice: '' })
    setConfirmation({ action: actionName, motion })
  }

  async function remove(item: Placement | AdRequest, motion: boolean) {
    if (inFlight.current) return
    inFlight.current = true
    setAction({ busy: true, error: '', notice: '' })
    try {
      await apiRequest(endpoint + '/' + item.id, { method: 'DELETE' })
      notifyTrash({ id: item.id, title: item.title, kind }, motion)
      navigate(kind === 'placement' ? '/catalog?mine=true' : route, { replace: true })
      requestAnimationFrame(() => document.getElementById('work-main')?.focus())
    } catch (error) {
      setAction({ busy: false, error: errorText(error), notice: '' })
    } finally {
      inFlight.current = false
    }
  }

  async function changeStatus(item: Placement | AdRequest) {
    if (inFlight.current) return
    inFlight.current = true
    setAction({ busy: true, error: '', notice: '' })
    const path = endpoint + '/' + item.id
    try {
      if ('priceKzt' in item) {
        await apiRequest(path + '/publication', { method: 'PUT', body: JSON.stringify({ isPublished: !item.isPublished }) })
        setAction({ busy: false, error: '', notice: item.isPublished ? t("Площадка снята с публикации.") : t("Площадка опубликована.") })
      } else {
        await apiRequest(path + '/cancel', { method: 'POST' })
        setAction({ busy: false, error: '', notice: t("Заявка отменена.") })
      }
      setConfirmation(undefined)
      query.reload()
    } catch (error) {
      setAction({ busy: false, error: errorText(error), notice: '' })
    } finally {
      inFlight.current = false
    }
  }

  return <main className="work-page records-page">
    <BackLink to={route}>{list}</BackLink>
    {action.notice && <p className="record-notice" role="status">{localizeError(action.notice)}</p>}
    <DataState query={formats}>{items => <DataState query={query}>{item => {
      const isPlacement = 'priceKzt' in item
      const canDelete = !item.isArchived && (!isPlacement || item.isMine)
      const canEdit = canDelete && (isPlacement || !item.isCancelled)
      return <>
        <div className="work-page-heading records-heading"><div>
          <p className="record-meta">{item.city ?? (isPlacement ? t("География не указана") : t("Любой город"))}{item.country && ' · ' + item.country} · {item.format ? t(items[item.format] ?? item.format) : isPlacement ? t("Формат не указан") : t("Любой формат")}</p>
          <h1>{item.title}</h1>
        </div></div>
        <div className="record-detail">
          {isPlacement && <p className="record-meta">
            <Link className="work-text-link" to={item.isMine ? '/account' : '/profiles/' + item.ownerId}>{t("Профиль владельца ")}<ArrowUpRight size={15} aria-hidden="true" /></Link>
          </p>}
          <dl className="record-values">
            <div><dt>{isPlacement ? t("Ориентировочная цена") : t("Бюджет")}</dt>
              <dd>{formatMoney(isPlacement ? item.priceKzt : item.budgetKzt)}</dd></div>
            {!isPlacement && <div><dt>{t("Период размещения")}</dt><dd>{formatPeriod(item.startDate, item.endDate)}</dd></div>}
            {isPlacement && item.address && <div><dt>{t("Адрес")}</dt><dd>{item.address}</dd></div>}
            <div><dt>{t("Статус")}</dt><dd>{item.isArchived ? t("В архиве") : isPlacement
              ? placementStatus(item)
              : item.isCancelled ? t("Отменена") : t("Активна")}</dd></div>
          </dl>
          {item.moderationReason && <p className="form-error" role="status">{t("Скрыта модератором. Причина: ")}{item.moderationReason}</p>}
          {item.description && <><h2>{t("Описание")}</h2><p className="record-description">{item.description}</p></>}
          {isPlacement && item.photoIds.length === 0
            ? <div className="record-no-photo"><PlacementCover /></div>
            : <PhotoGallery ids={item.photoIds} />}
          {action.error && !confirmation && <p className="form-error" role="alert">{localizeError(action.error)}</p>}
          {isPlacement && item.isPublished && !item.isArchived && !item.isMine &&
            <div className="record-actions record-actions-aligned"><PlacementOfferAction placementId={item.id} key={item.id} />
              <ReportButton kind="placement" id={item.id} /></div>}
          {canDelete && <div className="record-actions">
            {!isPlacement && !item.moderationReason && <Link className="button button-red" to={route + '/' + item.id + '/matches'}>
              <SlidersHorizontal size={16} aria-hidden="true" />{t("Подобрать площадки")}</Link>}
            {canEdit && <Link className={'button ' + (isPlacement ? 'button-red' : 'button-outline')} to={route + '/' + item.id + '/edit'}>{edit}</Link>}
            {isPlacement && item.isPublished && <button type="button" className="button button-outline" disabled={action.busy} onClick={() => void changeStatus(item)}>{t("Снять с публикации")}</button>}
            {isPlacement && !item.isPublished && !item.moderationReason && <Link className="button button-outline" to={route + '/' + item.id + '/edit?publish=true'}>{t("Опубликовать")}</Link>}
            {!isPlacement && canEdit && <button type="button" className="button button-outline" aria-haspopup="dialog" onClick={event => openConfirmation('cancel', event.detail > 0, event.currentTarget)}>{t("Отменить заявку")}</button>}
            <button type="button" className="button button-outline" disabled={action.busy} aria-haspopup="dialog" onClick={event => openConfirmation('trash', event.detail > 0, event.currentTarget)}>{t("Удалить")}</button>
          </div>}
          {canEdit && !isPlacement && !item.moderationReason && <PublishRequest item={item} changed={query.reload} />}
          {canEdit && isPlacement && item.isPublished && <AnnouncePlacement id={item.id} key={item.id} />}
          {confirmation && <RecordConfirmDialog action={confirmation.action} motion={confirmation.motion}
            busy={action.busy} error={action.error}
            confirmDisabled={confirmation.action === 'trash' && impact.state.status !== 'ready'}
            offersUrl={isPlacement ? '/offers' : '/offers?direction=outgoing'}
            onConfirm={motion => confirmation.action === 'trash' ? void remove(item, motion) : void changeStatus(item)}
            onDismiss={() => {
              setConfirmation(undefined)
              setAction({ busy: false, error: '', notice: '' })
            }}>
            {confirmation.action === 'trash' && <DataState query={impact} loadingLabel={t("Проверяем связанные сделки…")}>{deals =>
              deals.length > 0 && <div className="trash-impact">
                <p>{t("Есть активные сделки. После удаления записи они останутся активными.")}</p>
                <ul>{deals.map(deal => <li key={deal.id}>
                  <Link to={'/deals/' + deal.id} className="work-text-link">
                    {deal.placementTitle} · {formatMoney(deal.amountKzt)} · {formatPeriod(deal.startDate, deal.endDate)}
                  </Link>
                </li>)}</ul>
              </div>
            }</DataState>}
          </RecordConfirmDialog>}
        </div>
      </>
    }}</DataState>}</DataState>
  </main>
}

function RecordForm({ kind, item, formats }: { kind: RecordKind; item?: Placement | AdRequest; formats: Formats }) {
  useLocale()
  const { endpoint, route, add, edit } = config[kind]
  const navigate = useNavigate()
  const placement = kind === 'placement'
  const geography = useApiData<Geography>('/api/request-geography').state
  const request = item && 'budgetKzt' in item ? item : undefined
  const site = item && 'priceKzt' in item ? item : undefined
  const isDraft = placement && !site?.isPublished && !site?.wasPublished
  const [params] = useSearchParams()
  const [savedId, setSavedId] = useState(item?.id)
  const saving = useRef(false)
  const [photos, setPhotos] = useState<EditablePhoto[]>(() => (item?.photoIds ?? []).map(id => ({ id })))
  const [photosEdited, setPhotosEdited] = useState(false)
  const [photoError, setPhotoError] = useState('')
  const [fieldErrors, setFieldErrors] = useState<{ city?: string; format?: string }>({})
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (saving.current) return
    const data = new FormData(event.currentTarget)
    function field(name: string) { return String(data.get(name) ?? '').trim() || null }
    const publish = placement && (event.nativeEvent as SubmitEvent).submitter?.getAttribute('value') === 'publish'
    const amount = field('amount')
    const dates = { startDate: field('startDate'), endDate: field('endDate') }
    setError('')
    const fields: typeof fieldErrors = {}
    if (placement && (publish || site?.isPublished)) {
      const format = field('format')
      if (!format) fields.format = t("Выберите формат для публикации.")
      else if (format !== 'blogger' && !field('city')) fields.city = t("Укажите город или населённый пункт.")
    }
    setFieldErrors(fields)
    if (fields.format || fields.city) {
      event.currentTarget.querySelector<HTMLElement>(fields.format ? '[name="format"]' : '[name="city"]')?.focus()
      return
    }
    if (!field('title')) { setError(t("Введите название.")); return }
    if (!placement && dates.startDate && dates.endDate && dates.endDate < dates.startDate) {
      setError(t("Дата окончания должна быть не раньше даты начала."))
      return
    }
    const payload = {
      title: field('title'), description: field('description'), city: field('city'), format: field('format'),
      country: field('country'),
      ...(placement ? { priceKzt: amount === null ? null : Number(amount), address: field('address') } : {
        budgetKzt: amount === null ? null : Number(amount), ...dates,
      }),
    }

    saving.current = true
    setBusy(true)
    setPhotoError('')
    let stage: 'text' | 'photos' | 'publish' = 'text'
    try {
      let id = savedId
      if (id) {
        await apiRequest(endpoint + '/' + id, { method: 'PUT', body: JSON.stringify(payload) })
      } else {
        const created = await apiRequest<BaseRecord>(endpoint, { method: 'POST', body: JSON.stringify(payload) })
        id = created.id
        setSavedId(id)
      }
      if (photosEdited) {
        stage = 'photos'
        const uploads = new FormData()
        for (const photo of photos) {
          uploads.append('photoId', photo.id)
          if (photo.file) uploads.append(photo.id, photo.file)
        }
        await apiRequest(endpoint + '/' + id + '/photos', { method: 'PUT', body: uploads })
      }
      if (publish) {
        stage = 'publish'
        await apiRequest(endpoint + '/' + id + '/publication', { method: 'PUT', body: JSON.stringify({ isPublished: true }) })
      }
      if (isDraft && !publish) navigate(draftsUrl, { state: { savedDraft: id } })
      else navigate(route + '/' + id)
    } catch (reason) {
      if (stage === 'photos') setPhotoError(errorText(reason) + t(" Текст сохранён. Можно повторить сохранение."))
      else setError(errorText(reason))
      setBusy(false)
    } finally {
      saving.current = false
    }
  }

  return <>
    <div className="work-page-heading records-heading"><div><h1>{item ? edit : add}</h1>
      <p>{placement ? t("Для черновика достаточно названия. Опубликованную площадку видят пользователи каталога.") : t("Для заявки достаточно названия. Вы можете добавить условия сейчас или уточнить их позже.")}</p>
    </div></div>
    <form className="record-form record-fields" onSubmit={submit} aria-busy={busy}>
      <label>{t("Название ")}<span className="optional-label">{t("обязательно")}</span>
        <input name="title" required minLength={1} maxLength={120} defaultValue={item?.title} /></label>
      <label>{t("Описание ")}<span className="optional-label">{t("необязательно")}</span>
        <textarea name="description" maxLength={3000} rows={5} defaultValue={item?.description ?? ''} /></label>
      <RequestCityFields initialCountry={item?.country} initialCity={item?.city}
        data={geography.status === 'ready' ? geography.data : undefined} cityError={fieldErrors.city} />
      {placement && <label>{t("Адрес ")}<span className="optional-label">{t("необязательно")}</span>
        <input name="address" maxLength={300} defaultValue={site?.address ?? ''} />
      </label>}
      <div className="record-form-row">
        <div className="record-field"><label htmlFor="editor-format">{t("Формат ")}<span className="optional-label">{t("необязательно")}</span></label>
          <select id="editor-format" name="format" defaultValue={item?.format ?? ''}
            aria-invalid={fieldErrors.format ? true : undefined} aria-describedby={fieldErrors.format ? 'editor-format-error' : undefined}
            onChange={() => setFieldErrors({})}>
            <option value="">{placement ? t("Формат не указан") : t("Любой формат")}</option>
            {Object.entries(formats).map(([key, label]) => <option key={key} value={key}>{t(label)}</option>)}
          </select>
          {fieldErrors.format && <small className="record-field-error" id="editor-format-error">{localizeError(fieldErrors.format)}</small>}
        </div>
        <label>{placement ? t("Ориентировочная цена, ₸") : t("Бюджет, ₸")} <span className="optional-label">{t("необязательно")}</span>
          <input name="amount" type="number" inputMode="numeric" min={1} max={placement ? 1000000000 : Number.MAX_SAFE_INTEGER} step={1}
            defaultValue={site?.priceKzt ?? request?.budgetKzt ?? ''} />
        </label>
      </div>
      {!placement && <div className="record-form-row">
        <label>{t("Дата начала ")}<span className="optional-label">{t("необязательно")}</span><input name="startDate" type="date" defaultValue={request?.startDate ?? ''} /></label>
        <label>{t("Дата окончания ")}<span className="optional-label">{t("необязательно")}</span><input name="endDate" type="date" defaultValue={request?.endDate ?? ''} /></label>
      </div>}
      <PhotoEditor photos={photos} disabled={busy} error={photoError} onError={setPhotoError} onChange={items => {
        setPhotos(items)
        setPhotosEdited(true)
        setPhotoError('')
      }} />
      {error && <p className="form-error" role="alert">{localizeError(error)}</p>}
      <div className="record-actions">
        <button className={'button ' + (placement && !site?.isPublished && params.get('publish') === 'true' ? 'button-outline' : 'button-red')}
          disabled={busy}>{busy ? t("Сохраняем…") : isDraft ? t("Сохранить черновик") : item ? t("Сохранить изменения") : t("Создать заявку")}</button>
        {placement && !site?.isPublished && !site?.moderationReason && <button type="submit" value="publish" className={'button ' +
          (params.get('publish') === 'true' ? 'button-red' : 'button-outline')} disabled={busy}>{t("Опубликовать")}</button>}
        <Link className="button button-outline" to={savedId ? route + '/' + savedId : route}>{t("Назад")}</Link>
      </div>
    </form>
  </>
}

export function RecordEditor({ kind, editing = false }: { kind: RecordKind; editing?: boolean }) {
  useLocale()
  const { id } = useParams()
  const { endpoint, route, list } = config[kind]
  const query = useApiData<Placement | AdRequest>(editing ? endpoint + '/' + id : null)
  const formats = useApiData<Formats>('/api/placement-formats')
  return <main className="work-page records-page">
    <BackLink to={editing ? route + '/' + id : route}>{editing ? t("К записи") : list}</BackLink>
    <DataState query={formats}>{items => editing
      ? <DataState query={query}>{item => (!item.isArchived && ('priceKzt' in item ? item.isMine : !item.isCancelled))
        ? <RecordForm kind={kind} item={item} formats={items} key={item.id} />
        : <p className="record-message" role="alert">{t("Эту запись нельзя редактировать.")}</p>
      }</DataState>
      : <RecordForm kind={kind} formats={items} key={kind} />
    }</DataState>
  </main>
}
