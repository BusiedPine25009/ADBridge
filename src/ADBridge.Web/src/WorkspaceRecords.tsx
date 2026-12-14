import { useEffect, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { ArrowLeft, ArrowUpRight, Plus, Search, SlidersHorizontal } from 'lucide-react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { apiRequest } from './api'
import RequestCityFields from './RequestCityFields'
import type { Geography } from './RequestCityFields'
import './workspace-records.css'

type BaseRecord = { id: string; title: string }
export type Placement = BaseRecord & { description: string; city: string; format: string; priceKzt: number; isPublished: boolean; isMine: boolean }
export type AdRequest = BaseRecord & {
  description: string | null; city: string | null; country: string | null; format: string | null
  budgetKzt: number | null; startDate: string | null; endDate: string | null; isCancelled: boolean
}
type RecordKind = 'placement' | 'request'
type Formats = Record<string, string>
export type Catalog = { items: Placement[]; cities: string[] }
type LoadState<T> = { status: 'loading' } | { status: 'ready'; data: T } | { status: 'error'; message: string }

const config = {
  placement: { route: '/catalog', endpoint: '/api/placements', list: 'Каталог площадок', add: 'Добавить площадку', edit: 'Редактировать площадку' },
  request: { route: '/requests', endpoint: '/api/ad-requests', list: 'Мои заявки', add: 'Создать заявку', edit: 'Редактировать заявку' },
}
const tenge = new Intl.NumberFormat('ru', { maximumFractionDigits: 0 })
const dates = new Intl.DateTimeFormat('ru', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
const formatDate = (date: string) => dates.format(new Date(date))
export function formatPeriod(start: string | null, end: string | null) {
  if (start && end) return formatDate(start) + ' — ' + formatDate(end)
  if (start) return 'С ' + formatDate(start)
  if (end) return 'По ' + formatDate(end)
  return 'По договорённости'
}

export const formatMoney = (amount: number | null) => amount === null ? 'По договорённости' : tenge.format(amount) + ' ₸'

const errorText = (error: unknown) => error instanceof Error ? error.message : 'Не удалось выполнить запрос.'

export function useApiData<T>(path: string | null) {
  const [version, setVersion] = useState(0)
  const [result, setResult] = useState<{ path: string; version: number; state: LoadState<T> }>()
  useEffect(() => {
    if (!path) return
    const controller = new AbortController()
    void apiRequest<T>(path, { signal: controller.signal }).then(data => {
      if (!controller.signal.aborted) setResult({ path, version, state: { status: 'ready', data } })
    }).catch(error => {
      if (!controller.signal.aborted) setResult({ path, version, state: { status: 'error', message: errorText(error) } })
    })
    return () => controller.abort()
  }, [path, version])
  const state: LoadState<T> = result && result.path === path && result.version === version
    ? result.state : { status: 'loading' }
  return { state, reload: () => setVersion(current => current + 1) }
}

export function DataState<T>({ query, children, loadingLabel = 'Загружаем данные…' }: {
  query: { state: LoadState<T>; reload: () => void }
  children: (data: T) => ReactNode
  loadingLabel?: string
}) {
  if (query.state.status === 'loading') return <p className="record-message" role="status">{loadingLabel}</p>
  if (query.state.status === 'error') {
    return <div className="record-message" role="alert">
      <p>{query.state.message}</p>
      <button type="button" className="button button-outline" onClick={query.reload}>Повторить</button>
    </div>
  }
  return <>{children(query.state.data)}</>
}

function BackLink({ to, children }: { to: string; children: ReactNode }) {
  return <Link className="records-back" to={to}><ArrowLeft size={16} aria-hidden="true" />{children}</Link>
}

function PlacementCard({ item, formats }: { item: Placement; formats: Formats }) {
  return <article className="record-card">
    <p className="record-meta">{item.city} · {formats[item.format] ?? item.format}</p>
    <h2><Link to={'/catalog/' + item.id}>{item.title}<ArrowUpRight size={17} aria-hidden="true" /></Link></h2>
    <p className="record-preview">{item.description}</p>
    <div className="record-card-bottom">
      <strong>{tenge.format(item.priceKzt)} ₸</strong>
      {item.isMine && <span className="record-tag">{item.isPublished ? 'Моя площадка' : 'Снята с публикации'}</span>}
    </div>
  </article>
}

export function CatalogPage() {
  const [params, setParams] = useSearchParams()
  const mine = params.get('mine') === 'true'
  const filterKey = params.toString()
  const query = useApiData<Catalog>('/api/placements' + (filterKey ? '?' + filterKey : ''))
  const formats = useApiData<Formats>('/api/placement-formats')
  const [knownCities, setKnownCities] = useState<{ mine: boolean; items: string[] }>()
  const cities = query.state.status === 'ready' ? query.state.data.cities
    : knownCities?.mine === mine ? knownCities.items : []
  useEffect(() => {
    if (query.state.status === 'ready') setKnownCities({ mine, items: query.state.data.cities })
  }, [mine, query.state])

  function submitFilters(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const next = new URLSearchParams()
    if (mine) next.set('mine', 'true')
    for (const key of ['q', 'city', 'format']) {
      const value = String(form.get(key) ?? '').trim()
      if (value) next.set(key, value)
    }
    setParams(next)
  }

  return <main className="work-page records-page">
    <div className="work-page-heading records-heading">
      <div><h1>Каталог площадок</h1><p>Найдите место для рекламы или опубликуйте свою площадку.</p></div>
      <Link className="button button-red" to="/catalog/new"><Plus size={17} aria-hidden="true" />Добавить площадку</Link>
    </div>
    <DataState query={formats}>{items => <>
      <div className="work-panel catalog-tools">
        <nav className="record-tabs" aria-label="Разделы каталога">
          <Link to="/catalog" aria-current={!mine ? 'page' : undefined}>Опубликованные</Link>
          <Link to="/catalog?mine=true" aria-current={mine ? 'page' : undefined}>Мои площадки</Link>
        </nav>
        <form className="catalog-filters record-fields" onSubmit={submitFilters} key={filterKey}>
          <label>Название<input name="q" defaultValue={params.get('q') ?? ''} maxLength={120} placeholder="Поиск по названию" /></label>
          <div className="record-field">
            <label htmlFor="catalog-city">Город</label>
            <select id="catalog-city" name="city" defaultValue={params.get('city') ?? ''}>
              <option value="">Все города</option>
              {[...new Set([params.get('city') ?? '', ...cities])].filter(Boolean).map(city => <option key={city}>{city}</option>)}
            </select>
          </div>
          <div className="record-field">
            <label htmlFor="catalog-format">Формат</label>
            <select id="catalog-format" name="format" defaultValue={params.get('format') ?? ''}>
              <option value="">Все форматы</option>
              {Object.entries(items).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
            </select>
          </div>
          <div className="filter-actions">
            <button className="button button-dark"><Search size={16} aria-hidden="true" />Найти</button>
            {(params.has('q') || params.has('city') || params.has('format')) && (
              <Link className="filter-reset" to={mine ? '/catalog?mine=true' : '/catalog'}>Сбросить</Link>
            )}
          </div>
        </form>
      </div>
      <DataState query={query}>{catalog => catalog.items.length > 0
        ? <div className="record-grid">{catalog.items.map(item => <PlacementCard key={item.id} item={item} formats={items} />)}</div>
        : <p className="record-message" role="status">
          {params.has('q') || params.has('city') || params.has('format')
            ? 'Площадки по этим фильтрам не найдены.'
            : mine ? 'У вас пока нет площадок.' : 'В каталоге пока нет опубликованных площадок.'}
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
  const formats = useApiData<Formats>('/api/placement-formats').state
  return <section className="work-panel work-request-list" aria-label={title}>
    <div className="work-panel-heading"><h2>{title}</h2>{action}</div>
    {items.length ? <table>
      <thead><tr><th scope="col">Заявка</th><th scope="col">Статус</th><th scope="col">Бюджет</th><th scope="col">Период размещения</th></tr></thead>
      <tbody>{items.map(item => <tr key={item.id}>
        <th scope="row"><Link className="work-request-title" to={'/requests/' + item.id}>
          {item.title} <ArrowUpRight size={16} aria-hidden="true" />
        </Link><span className="work-request-city">{item.city ?? 'Любой город'}{item.country && ' · ' + item.country} · {item.format ? (formats.status === 'ready' ? formats.data[item.format] : 'Формат указан') : 'Любой формат'}</span></th>
        <td data-label="Статус"><span className={'work-status-pill' + (item.isCancelled ? '' : ' work-status-active')}>
          {item.isCancelled ? 'Отменена' : 'Активна'}
        </span></td>
        <td data-label="Бюджет" className="work-request-budget">{formatMoney(item.budgetKzt)}</td>
        <td data-label="Период размещения">{formatPeriod(item.startDate, item.endDate)}</td>
      </tr>)}</tbody>
    </table> : <div className="work-empty">
      <h3>У вас пока нет рекламных заявок</h3>
      <p>Для первой заявки достаточно названия кампании.</p>
      <Link className="work-text-link" to="/requests/new">Создать заявку <ArrowUpRight size={15} aria-hidden="true" /></Link>
    </div>}
  </section>
}

export function RequestsPage() {
  const query = useApiData<AdRequest[]>('/api/ad-requests')
  return <main className="work-page">
    <div className="work-page-heading">
      <div><h1>Мои заявки</h1><p>Ваши рекламные заявки, бюджеты и сроки размещения.</p></div>
      <Link className="button button-red" to="/requests/new"><Plus size={17} aria-hidden="true" />Создать заявку</Link>
    </div>
    <DataState query={query}>{items => <RequestList items={items} title="Список заявок" />}</DataState>
  </main>
}

export function RecordDetail({ kind }: { kind: RecordKind }) {
  const { id } = useParams()
  const { endpoint, route, list, edit } = config[kind]
  const query = useApiData<Placement | AdRequest>(endpoint + '/' + id)
  const formats = useApiData<Formats>('/api/placement-formats')
  const [action, setAction] = useState({ busy: false, error: '', notice: '' })
  const [confirmCancel, setConfirmCancel] = useState(false)

  async function changeStatus(item: Placement | AdRequest) {
    setAction({ busy: true, error: '', notice: '' })
    const path = endpoint + '/' + item.id
    try {
      if ('priceKzt' in item) {
        await apiRequest(path + '/publication', { method: 'PUT', body: JSON.stringify({ isPublished: !item.isPublished }) })
        setAction({ busy: false, error: '', notice: item.isPublished ? 'Площадка снята с публикации.' : 'Площадка опубликована.' })
      } else {
        await apiRequest(path + '/cancel', { method: 'POST' })
        setAction({ busy: false, error: '', notice: 'Заявка отменена.' })
      }
      setConfirmCancel(false)
      query.reload()
    } catch (error) {
      setAction({ busy: false, error: errorText(error), notice: '' })
    }
  }

  return <main className="work-page records-page">
    <BackLink to={route}>{list}</BackLink>
    {action.notice && <p className="record-notice" role="status">{action.notice}</p>}
    <DataState query={formats}>{items => <DataState query={query}>{item => {
      const isPlacement = 'priceKzt' in item
      const canEdit = isPlacement ? item.isMine : !item.isCancelled
      return <>
        <div className="work-page-heading records-heading"><div>
          <p className="record-meta">{item.city ?? 'Любой город'}{!isPlacement && item.country && ' · ' + item.country} · {item.format ? items[item.format] ?? item.format : 'Любой формат'}</p>
          <h1>{item.title}</h1>
        </div></div>
        <div className="record-detail">
          <dl className="record-values">
            <div><dt>{isPlacement ? 'Ориентировочная цена' : 'Бюджет'}</dt>
              <dd>{formatMoney(isPlacement ? item.priceKzt : item.budgetKzt)}</dd></div>
            {!isPlacement && <div><dt>Период размещения</dt><dd>{formatPeriod(item.startDate, item.endDate)}</dd></div>}
            <div><dt>Статус</dt><dd>{isPlacement
              ? item.isPublished ? 'Опубликована' : 'Снята с публикации'
              : item.isCancelled ? 'Отменена' : 'Активна'}</dd></div>
          </dl>
          {item.description && <><h2>Описание</h2><p className="record-description">{item.description}</p></>}
          {action.error && <p className="form-error" role="alert">{action.error}</p>}
          {(canEdit || !isPlacement) && <div className="record-actions">
            {!isPlacement && <Link className="button button-red" to={route + '/' + item.id + '/matches'}>
              <SlidersHorizontal size={16} aria-hidden="true" />Подобрать площадки
            </Link>}
            {canEdit && <Link className={'button ' + (isPlacement ? 'button-red' : 'button-outline')} to={route + '/' + item.id + '/edit'}>{edit}</Link>}
            {isPlacement && <button type="button" className="button button-outline" disabled={action.busy} onClick={() => void changeStatus(item)}>
              {item.isPublished ? 'Снять с публикации' : 'Опубликовать'}
            </button>}
            {!isPlacement && canEdit && !confirmCancel && <button type="button" className="button button-outline" onClick={() => setConfirmCancel(true)}>Отменить заявку</button>}
          </div>}
          {!isPlacement && canEdit && confirmCancel && <div className="cancel-confirm">
            <p>После отмены заявка останется в списке, а редактирование станет недоступно.</p>
            <div className="record-actions">
              <button type="button" className="button button-dark" disabled={action.busy} onClick={() => void changeStatus(item)}>Подтвердить отмену</button>
              <button type="button" className="button button-outline" disabled={action.busy} onClick={() => setConfirmCancel(false)}>Оставить заявку</button>
            </div>
          </div>}
        </div>
      </>
    }}</DataState>}</DataState>
  </main>
}

function RecordForm({ kind, item, formats }: { kind: RecordKind; item?: Placement | AdRequest; formats: Formats }) {
  const { endpoint, route, add, edit } = config[kind]
  const navigate = useNavigate()
  const placement = kind === 'placement'
  const geography = useApiData<Geography>(placement ? null : '/api/request-geography').state
  const request = item && 'budgetKzt' in item ? item : undefined
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    function field(name: string) { return String(data.get(name) ?? '').trim() || null }
    const amount = field('amount')
    const dates = { startDate: field('startDate'), endDate: field('endDate') }
    setError('')
    if (!field('title')) { setError('Введите название.'); return }
    if (!placement && dates.startDate && dates.endDate && dates.endDate < dates.startDate) {
      setError('Дата окончания должна быть не раньше даты начала.')
      return
    }
    const payload = {
      title: field('title'), description: field('description'), city: field('city'), format: field('format'),
      ...(placement ? { priceKzt: Number(amount) } : {
        country: field('country'), budgetKzt: amount === null ? null : Number(amount), ...dates,
      }),
    }

    setBusy(true)
    try {
      if (item) {
        await apiRequest(endpoint + '/' + item.id, { method: 'PUT', body: JSON.stringify(payload) })
        navigate(route + '/' + item.id)
      } else {
        const created = await apiRequest<BaseRecord>(endpoint, { method: 'POST', body: JSON.stringify(payload) })
        navigate(route + '/' + created.id)
      }
    } catch (reason) {
      setError(errorText(reason))
      setBusy(false)
    }
  }

  return <>
    <div className="work-page-heading records-heading"><div><h1>{item ? edit : add}</h1>
      <p>{placement ? 'Опубликованную площадку видят пользователи каталога.' : 'Для заявки достаточно названия. Вы можете добавить условия сейчас или уточнить их позже.'}</p>
    </div></div>
    <form className="record-form record-fields" onSubmit={submit}>
      <label>Название <span className="optional-label">обязательно</span>
        <input name="title" required minLength={placement ? 2 : 1} maxLength={120} defaultValue={item?.title} /></label>
      <label>Описание {!placement && <span className="optional-label">необязательно</span>}
        <textarea name="description" required={placement} maxLength={3000} rows={5} defaultValue={item?.description ?? ''} /></label>
      {placement
        ? <label>Город<input name="city" required minLength={2} maxLength={80} defaultValue={item?.city ?? ''} /></label>
        : <RequestCityFields initialCountry={request?.country} initialCity={request?.city} data={geography.status === 'ready' ? geography.data : undefined} />}
      <div className="record-form-row">
        <div className="record-field"><label htmlFor="editor-format">Формат {!placement && <span className="optional-label">необязательно</span>}</label>
          <select id="editor-format" name="format" required={placement} defaultValue={item?.format ?? ''}>
            <option value="" disabled={placement}>{placement ? 'Выберите формат' : 'Любой формат'}</option>
            {Object.entries(formats).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select></div>
        <label>{placement ? 'Ориентировочная цена, ₸' : 'Бюджет, ₸'} {!placement && <span className="optional-label">необязательно</span>}
          <input name="amount" type="number" inputMode="numeric" required={placement} min={1} max={placement ? 1000000000 : Number.MAX_SAFE_INTEGER} step={1}
            defaultValue={item ? ('priceKzt' in item ? item.priceKzt : item.budgetKzt ?? '') : ''} />
        </label>
      </div>
      {!placement && <div className="record-form-row">
        <label>Дата начала <span className="optional-label">необязательно</span><input name="startDate" type="date" defaultValue={request?.startDate ?? ''} /></label>
        <label>Дата окончания <span className="optional-label">необязательно</span><input name="endDate" type="date" defaultValue={request?.endDate ?? ''} /></label>
      </div>}
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="record-actions">
        <button className="button button-red" disabled={busy}>{busy ? 'Сохраняем…' : item ? 'Сохранить изменения' : placement ? 'Опубликовать площадку' : 'Создать заявку'}</button>
        <Link className="button button-outline" to={item ? route + '/' + item.id : route}>Назад</Link>
      </div>
    </form>
  </>
}

export function RecordEditor({ kind, editing = false }: { kind: RecordKind; editing?: boolean }) {
  const { id } = useParams()
  const { endpoint, route, list } = config[kind]
  const query = useApiData<Placement | AdRequest>(editing ? endpoint + '/' + id : null)
  const formats = useApiData<Formats>('/api/placement-formats')
  return <main className="work-page records-page">
    <BackLink to={editing ? route + '/' + id : route}>{editing ? 'К записи' : list}</BackLink>
    <DataState query={formats}>{items => editing
      ? <DataState query={query}>{item => ('priceKzt' in item ? item.isMine : !item.isCancelled)
        ? <RecordForm kind={kind} item={item} formats={items} key={item.id} />
        : <p className="record-message" role="alert">Эту запись нельзя редактировать.</p>
      }</DataState>
      : <RecordForm kind={kind} formats={items} key={kind} />
    }</DataState>
  </main>
}
