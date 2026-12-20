// Список своих заявок, отображение бюджета, дат и фильтра состояния.
import { t, useLocale } from '../Localization/LanguageSettings'
import type { ReactNode } from 'react'
import { ArrowUpRight, Plus } from 'lucide-react'
import { Link } from 'react-router-dom'
import { DataState, useApiData } from '../Api/ApiData'
import { formatMoney, formatPeriod } from '../Localization/DisplayFormatting'
import { normalizeSearch, SearchField, useUrlFilters } from '../Components/SearchFilters'
import type { AdRequest, Formats } from '../Records/RecordTypes'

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
